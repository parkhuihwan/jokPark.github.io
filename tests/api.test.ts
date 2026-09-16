import { after, test } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import request from 'supertest';
import { koreaDate } from '../shared/types.js';

const directory = await mkdtemp(join(tmpdir(), 'jokgu-test-'));
process.env.DATA_FILE = join(directory, 'matchdays.json');
delete process.env.DATABASE_URL;
delete process.env.VERCEL;
const { default: app } = await import('../server/app.js');
const agent = request.agent(app);
after(async () => { await rm(directory, { recursive: true, force: true }); });

test('login, persisted records, roster carryover, validation and logout', async () => {
  await request(app).get('/api/matchdays').expect(401);
  await request(app).post('/api/matchdays').expect(401);
  await agent.post('/api/login').send({ username: 'admin', password: 'wrong' }).expect(401);
  const login = await agent.post('/api/login').send({ username: 'admin', password: '1234567' }).expect(200);
  assert.match(String(login.headers['set-cookie']), /HttpOnly/);
  await agent.get('/api/session').expect(200);
  await request(app).get('/api/session').set('Cookie', 'jokgu_session=9999999999999.invalid').expect(401);
  await request(app).get('/api/session').set('Cookie', 'jokgu_session=1.invalid').expect(401);
  await writeFile(process.env.DATA_FILE!, JSON.stringify({ matchdays: [
    { id: 'older', date: '2020-01-01', players: ['옛선수'], matches: [] },
    { id: 'previous', date: '2020-01-02', players: ['민수', '준호', '지훈', '현우'], matches: [] },
  ] }));
  const created = await agent.post('/api/matchdays').expect(200);
  const day = created.body;
  assert.equal(day.date, koreaDate());
  assert.deepEqual(day.players, ['민수', '준호', '지훈', '현우']);
  const duplicate = await agent.post('/api/matchdays').expect(200);
  assert.equal(duplicate.body.id, day.id);
  const list = await agent.get('/api/matchdays').expect(200);
  assert.equal(list.body.length, 3);
  assert.equal(list.body[0].id, day.id);
  const endpoint = `/api/matchdays/${day.id}`;
  await agent.put(`${endpoint}/players`).send({ players: ['민수', ' 민수 '] }).expect(400);
  await agent.put(`${endpoint}/players`).send({ players: [123] }).expect(400);
  await agent.put(`${endpoint}/players`).send({ players: ['   '] }).expect(400);
  await agent.put('/api/matchdays/missing/players').send({ players: [] }).expect(404);
  await agent.put(`${endpoint}/players`).send({ players: ['민수', '준호', '지훈', '현우', ' 새선수 '] }).expect(200);
  const match = { teamA: ['민수', '준호'], teamB: ['지훈', '현우'], winner: 'A' };
  await agent.post(`${endpoint}/matches`).send({ ...match, teamB: ['민수'] }).expect(400);
  await agent.post(`${endpoint}/matches`).send({ ...match, teamA: [] }).expect(400);
  await agent.post(`${endpoint}/matches`).send({ ...match, teamA: ['미등록'] }).expect(400);
  await agent.post(`${endpoint}/matches`).send({ ...match, winner: 'C' }).expect(400);
  await agent.post(`${endpoint}/matches`).send({ ...match, teamA: ['민수', '민수'] }).expect(400);
  await agent.post(`${endpoint}/matches`).send(match).expect(200);
  await agent.put(`${endpoint}/players`).send({ players: ['민수', '준호'] }).expect(400);
  await Promise.all([
    agent.post(`${endpoint}/matches`).send({ ...match, winner: 'B' }).expect(200),
    agent.post(`${endpoint}/matches`).send(match).expect(200),
  ]);
  const persisted = JSON.parse(await readFile(process.env.DATA_FILE!, 'utf8'));
  assert.equal(persisted.matchdays.find((d: { id: string }) => d.id === day.id).matches.length, 3);
  const freshSession = request.agent(app);
  await freshSession.post('/api/login').send({ username: 'admin', password: '1234567' }).expect(200);
  const reloaded = await freshSession.get('/api/matchdays').expect(200);
  assert.equal(reloaded.body[0].matches.length, 3);
  assert.deepEqual(reloaded.body[0].matches[0].teamA, match.teamA);
  assert.ok(reloaded.body[0].players.includes('새선수'));
  await agent.post('/api/logout').expect(200);
  await agent.get('/api/matchdays').expect(401);
});

test('matchday date uses Korea time across UTC midnight', () => {
  assert.equal(koreaDate(new Date('2026-09-15T14:59:00Z')), '2026-09-15');
  assert.equal(koreaDate(new Date('2026-09-15T15:00:00Z')), '2026-09-16');
});
