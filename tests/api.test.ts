import { after, test } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtemp, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import request from 'supertest';
import { koreaDate, matchPairings, teamEntries } from '../shared/types.js';

const directory = await mkdtemp(join(tmpdir(), 'jokgu-test-'));
process.env.DATA_FILE = join(directory, 'matchdays.json');
delete process.env.DATABASE_URL;
delete process.env.VERCEL;
const { default: app } = await import('../server/app.js');
const agent = request.agent(app);
after(async () => { await rm(directory, { recursive: true, force: true }); });

test('legacy players, registration, randomized drafts and idempotent results', async () => {
  await request(app).get('/api/players').expect(401);
  await request(app).post('/api/players').send({ name: 'A' }).expect(401);
  await agent.post('/api/login').send({ username: 'admin', password: 'wrong' }).expect(401);
  await agent.post('/api/login').send({ username: 'admin', password: '1234567' }).expect(200);
  await writeFile(process.env.DATA_FILE!, JSON.stringify({ matchdays: [
    { id: 'old', date: '2020-01-01', players: ['A', 'B', 'C', 'D'], matches: [] },
  ] }));
  assert.deepEqual((await agent.get('/api/players')).body, ['A', 'B', 'C', 'D']);
  await agent.post('/api/players').send({ name: ' E ' }).expect(200);
  await agent.post('/api/players').send({ name: 'E' }).expect(400);
  await agent.post('/api/players').send({ name: ' ' }).expect(400);
  await agent.post('/api/players').send({ name: 123 }).expect(400);
  const day = (await agent.post('/api/matchdays').expect(200)).body;
  assert.equal(day.date, koreaDate());
  assert.deepEqual(day.players, ['A', 'B', 'C', 'D']);
  assert.equal((await agent.post('/api/matchdays')).body.id, day.id);
  const endpoint = `/api/matchdays/${day.id}`;
  await agent.put(`${endpoint}/players`).send({ players: ['A', 'A'] }).expect(400);
  await agent.put(`${endpoint}/players`).send({ players: ['unknown'] }).expect(400);
  await agent.put(`${endpoint}/players`).send({ players: ['A', 'B', 'C', 'D', 'E'] }).expect(200);
  const first = (await agent.post(`${endpoint}/draft`).expect(200)).body;
  assert.equal(first.matches.length, 0);
  assert.equal(first.draft.teamA.length, 3);
  assert.equal(first.draft.teamB.length, 2);
  assert.deepEqual([...first.draft.teamA, ...first.draft.teamB].sort(), ['A', 'B', 'C', 'D', 'E']);
  const second = (await agent.post(`${endpoint}/draft`).expect(200)).body;
  assert.notEqual(second.draft.id, first.draft.id);
  assert.notDeepEqual([...second.draft.teamA].sort(), [...first.draft.teamA].sort());
  await agent.post(`${endpoint}/matches`).send({ draftId: first.draft.id, winner: 'A' }).expect(409);
  await agent.post(`${endpoint}/matches`).send({ draftId: second.draft.id, winner: 'C' }).expect(400);
  const result = { draftId: second.draft.id, winner: 'B' };
  await Promise.all([agent.post(`${endpoint}/matches`).send(result).expect(200), agent.post(`${endpoint}/matches`).send(result).expect(200)]);
  let reloaded = (await agent.get('/api/matchdays')).body[0];
  assert.equal(reloaded.matches.length, 1);
  assert.equal(reloaded.draft, undefined);
  assert.deepEqual(reloaded.matches[0].teamB, second.draft.teamB);
  await agent.post(`${endpoint}/matches`).send({ ...result, winner: 'A' }).expect(409);
  await agent.post(`${endpoint}/draft`).expect(200);
  await agent.put(`${endpoint}/players`).send({ players: ['A'] }).expect(200);
  reloaded = (await agent.get('/api/matchdays')).body[0];
  assert.equal(reloaded.draft, undefined);
  assert.equal(reloaded.matches.length, 1);
  assert.equal((await agent.get('/api/players')).body.length, 5);
  await agent.post(`${endpoint}/draft`).expect(400);
  await agent.post('/api/logout').expect(200);
  await agent.get('/api/matchdays').expect(401);
});

test('team count boundaries, balanced round-robin pairings and independent results', async () => {
  await agent.post('/api/login').send({ username: 'admin', password: '1234567' }).expect(200);
  const players = Array.from({ length: 20 }, (_, i) => `Player${i + 1}`);
  for (const name of players) await agent.post('/api/players').send({ name }).expect(200);
  const day = (await agent.post('/api/matchdays')).body;
  const endpoint = `/api/matchdays/${day.id}`;
  for (const count of [2, 3, 9, 10, 11, 12, 13, 14, 15, 16, 17, 20]) {
    const roster = players.slice(0, count);
    await agent.put(`${endpoint}/players`).send({ players: roster }).expect(200);
    const draft = (await agent.post(`${endpoint}/draft`).expect(200)).body.draft;
    const teams = teamEntries(draft);
    assert.equal(teams.length, count <= 10 ? 2 : count <= 14 ? 3 : 4);
    const sizes = teams.map(t => t.players.length);
    assert.ok(Math.max(...sizes) - Math.min(...sizes) <= 1);
    assert.deepEqual(teams.flatMap(t => t.players).sort(), [...roster].sort());
    const reloaded = (await agent.get('/api/matchdays')).body[0];
    assert.deepEqual(reloaded.draft, draft);
    const pairs = matchPairings(draft);
    assert.equal(pairs.length, teams.length * (teams.length - 1) / 2);
    assert.equal(new Set(pairs.map(p => p.id)).size, pairs.length);
    for (const team of teams) assert.equal(pairs.filter(p => [p.teamA, p.teamB].some(names => names.join() === team.players.join())).length, teams.length - 1);
    await agent.post(`${endpoint}/matches`).send({ draftId: pairs[0].id, winner: 'D' }).expect(400);
    for (let i = 0; i < pairs.length; i++) {
      const pair = pairs[i];
      const winner = i % 2 ? 'B' : 'A';
      const saved = (await agent.post(`${endpoint}/matches`).send({ draftId: pair.id, winner }).expect(200)).body;
      assert.equal(saved.matches.at(-1).winner, winner);
      assert.deepEqual(teamEntries(saved.matches.at(-1)), teamEntries(pair));
      if (i < pairs.length - 1) {
        assert.deepEqual(saved.draft, draft);
        await agent.post(`${endpoint}/draft`).expect(409);
        assert.deepEqual((await agent.get('/api/matchdays')).body[0].draft, draft);
      } else assert.equal(saved.draft, undefined);
    }
  }
});

test('undo preserves teams, order and draft; revision prevents stale result writes', async () => {
  await agent.post('/api/login').send({ username: 'admin', password: '1234567' }).expect(200);
  const day = (await agent.post('/api/matchdays')).body;
  const endpoint = `/api/matchdays/${day.id}`;
  const active = (await agent.post(`${endpoint}/draft`).expect(200)).body.draft;
  const original = day.matches[0];
  const undone = (await agent.post(`${endpoint}/matches/${original.id}/undo`).send({ revision: 0 }).expect(200)).body;
  assert.equal(undone.matches.length, day.matches.length);
  assert.equal(undone.matches[0].winner, null);
  assert.equal(undone.matches[0].revision, 1);
  assert.deepEqual(teamEntries(undone.matches[0]), teamEntries(original));
  assert.deepEqual(undone.draft, active);
  await agent.post(`${endpoint}/matches/${original.id}/undo`).send({ revision: 0 }).expect(409);
  await agent.post(`${endpoint}/matches`).send({ draftId: original.id, winner: original.winner }).expect(409);
  await agent.post(`${endpoint}/matches`).send({ draftId: original.id, winner: 'D', revision: 1 }).expect(400);
  assert.equal((await agent.get('/api/matchdays')).body[0].matches[0].winner, null);
  const correctedWinner = original.winner === 'A' ? 'B' : 'A';
  await Promise.all([1, 2].map(() => agent.post(`${endpoint}/matches`).send({ draftId: original.id, winner: correctedWinner, revision: 1 }).expect(200)));
  const saved = (await agent.get('/api/matchdays')).body[0];
  assert.equal(saved.matches.length, day.matches.length);
  assert.equal(saved.matches[0].winner, correctedWinner);
  assert.equal(saved.matches[0].revision, 2);
  assert.equal(saved.matches[0].id, original.id);
  assert.deepEqual(saved.draft, active);
  assert.deepEqual(saved.matches.slice(1), day.matches.slice(1));
  await agent.post(`${endpoint}/matches/missing/undo`).send({ revision: 0 }).expect(404);
  await request(app).post(`${endpoint}/matches/${original.id}/undo`).send({ revision: 2 }).expect(401);
});

test('player deletion persists without resurrecting historical names and preserves records', async () => {
  await agent.post('/api/login').send({ username: 'admin', password: '1234567' }).expect(200);
  const day = (await agent.post('/api/matchdays')).body;
  const endpoint = `/api/matchdays/${day.id}`;
  await agent.post(`${endpoint}/draft`).expect(200);
  await request(app).delete('/api/players').send({ name: 'Player1' }).expect(401);
  await agent.delete('/api/players').send({ name: '' }).expect(400);
  const removed = (await agent.delete('/api/players').send({ name: 'Player1' }).expect(200)).body;
  assert.ok(!removed.players.includes('Player1'));
  const updated = removed.matchdays.find((d: { id: string }) => d.id === day.id);
  assert.ok(!updated.players.includes('Player1'));
  assert.equal(updated.draft, undefined);
  assert.deepEqual(updated.matches, day.matches);
  assert.ok(!(await agent.get('/api/players')).body.includes('Player1'));
  await agent.put(`${endpoint}/players`).send({ players: ['Player1'] }).expect(400);
  await agent.delete('/api/players').send({ name: 'Player1' }).expect(200);
  await agent.post('/api/players').send({ name: 'Player1' }).expect(200);
  assert.ok((await agent.get('/api/players')).body.includes('Player1'));
  assert.ok(!(await agent.get('/api/matchdays')).body[0].players.includes('Player1'));
  const roster = (await agent.get('/api/players')).body;
  for (const name of roster) await agent.delete('/api/players').send({ name }).expect(200);
  assert.deepEqual((await agent.get('/api/players')).body, []);
  assert.deepEqual((await agent.get('/api/matchdays')).body[0].matches, day.matches);
});

test('manual teams validate membership, duplicates, count and balance; preserve exact choices', async () => {
  const players = Array.from({ length: 15 }, (_, i) => `Manual${i + 1}`);
  for (const name of players) await agent.post('/api/players').send({ name }).expect(200);
  const day = (await agent.post('/api/matchdays')).body;
  const endpoint = `/api/matchdays/${day.id}`;
  for (const count of [4, 11, 15]) {
    const roster = players.slice(0, count);
    await agent.put(`${endpoint}/players`).send({ players: roster }).expect(200);
    const number = count < 11 ? 2 : count < 15 ? 3 : 4;
    const groups = Array.from({ length: number }, (_, i) => roster.filter((_, j) => j % number === i));
    await agent.post(`${endpoint}/draft`).send({ mode: 'manual', groups: groups.slice(1) }).expect(400);
    await agent.post(`${endpoint}/draft`).send({ mode: 'manual', groups: [groups[0], ...groups.slice(1).map(g => [groups[0][0], ...g.slice(1)])] }).expect(400);
    await agent.post(`${endpoint}/draft`).send({ mode: 'manual', groups: [['Unknown', ...groups[0].slice(1)], ...groups.slice(1)] }).expect(400);
    const unbalanced = groups.map(g => [...g]);
    unbalanced[0].push(unbalanced[1].pop()!);
    await agent.post(`${endpoint}/draft`).send({ mode: 'manual', groups: unbalanced }).expect(400);
    const created = (await agent.post(`${endpoint}/draft`).send({ mode: 'manual', groups }).expect(200)).body;
    assert.deepEqual(teamEntries(created.draft).map(t => t.players), groups);
    assert.deepEqual((await agent.get('/api/matchdays')).body[0].draft, created.draft);
    const pairs = matchPairings(created.draft);
    for (const pair of pairs) await agent.post(`${endpoint}/matches`).send({ draftId: pair.id, winner: 'B' }).expect(200);
    assert.equal((await agent.get('/api/matchdays')).body[0].draft, undefined);
  }
});

test('Korea date boundary', () => {
  assert.equal(koreaDate(new Date('2026-09-15T14:59:00Z')), '2026-09-15');
  assert.equal(koreaDate(new Date('2026-09-15T15:00:00Z')), '2026-09-16');
});
