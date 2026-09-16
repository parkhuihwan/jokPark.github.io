import { after, test } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtemp, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import request from 'supertest';
import { koreaDate, teamEntries } from '../shared/types.js';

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

test('team count boundaries, balanced sizes, C/D results and persistence', async () => {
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
    if (count === 11) await agent.post(`${endpoint}/matches`).send({ draftId: draft.id, winner: 'D' }).expect(400);
    const winner = teams.at(-1)!.id;
    const saved = (await agent.post(`${endpoint}/matches`).send({ draftId: draft.id, winner }).expect(200)).body;
    assert.equal(saved.matches.at(-1).winner, winner);
    assert.deepEqual(teamEntries(saved.matches.at(-1)), teams);
  }
});

test('Korea date boundary', () => {
  assert.equal(koreaDate(new Date('2026-09-15T14:59:00Z')), '2026-09-15');
  assert.equal(koreaDate(new Date('2026-09-15T15:00:00Z')), '2026-09-16');
});
