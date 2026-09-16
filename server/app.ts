import express from 'express';
import { createHmac, randomUUID, timingSafeEqual } from 'node:crypto';
import { koreaDate, type Matchday } from '../shared/types.js';
import { store } from './store.js';

const app = express();
app.disable('x-powered-by');
app.use(express.json({ limit: '32kb' }));
app.use('/api', (_req, res, next) => { res.set('Cache-Control', 'no-store'); next(); });
const cookieOptions = { httpOnly: true, sameSite: 'strict' as const, secure: !!process.env.VERCEL, path: '/' };
function signature(value: string) {
  const secret = process.env.SESSION_SECRET || (!process.env.VERCEL ? 'local-jokgu-development-secret' : '');
  if (secret.length < 32 && process.env.VERCEL) throw new Error('SESSION_SECRET을 32자 이상으로 설정해주세요.');
  return createHmac('sha256', secret).update(value).digest('hex');
}
function authorized(cookie = '') {
  const token = cookie.split(';').map(x => x.trim()).find(x => x.startsWith('jokgu_session='))?.slice(14);
  if (!token) return false;
  const [expiry, hash] = token.split('.');
  if (!expiry || !hash || !/^\d+$/.test(expiry) || Number(expiry) <= Date.now()) return false;
  const expected = Buffer.from(signature(expiry));
  const actual = Buffer.from(hash);
  return actual.length === expected.length && timingSafeEqual(actual, expected);
}
app.post('/api/login', (req, res) => {
  if (req.body?.username !== 'admin' || req.body?.password !== '1234567') {
    res.status(401).json({ error: '아이디 또는 비밀번호를 확인해주세요.' });
    return;
  }
  const expiry = String(Date.now() + 7 * 24 * 60 * 60 * 1000);
  res.cookie('jokgu_session', `${expiry}.${signature(expiry)}`, { ...cookieOptions, maxAge: 7 * 24 * 60 * 60 * 1000 });
  res.json({ ok: true });
});
app.post('/api/logout', (_req, res) => { res.clearCookie('jokgu_session', cookieOptions).json({ ok: true }); });
app.use('/api', (req, res, next) => {
  if (!authorized(req.headers.cookie)) { res.status(401).json({ error: '로그인이 필요합니다.' }); return; }
  next();
});
app.get('/api/session', (_req, res) => { res.json({ username: 'admin' }); });
app.get('/api/matchdays', async (_req, res) => {
  res.json(await store(data => [...data.matchdays].sort((a, b) => b.date.localeCompare(a.date))));
});
app.post('/api/matchdays', async (_req, res) => {
  const day = await store(data => {
    const date = koreaDate();
    const existing = data.matchdays.find(d => d.date === date);
    if (existing) return existing;
    const latest = [...data.matchdays].sort((a, b) => b.date.localeCompare(a.date))[0];
    const created: Matchday = { id: randomUUID(), date, players: [...(latest?.players ?? [])], matches: [] };
    data.matchdays.push(created);
    return created;
  }, true);
  res.json(day);
});
class InputError extends Error { constructor(message: string, public status = 400) { super(message); } }
function names(value: unknown): string[] {
  if (!Array.isArray(value) || value.length > 100 || value.some(x => typeof x !== 'string' || !x.trim() || x.trim().length > 30)) {
    throw new InputError('선수 이름은 1~30자, 최대 100명까지 입력해주세요.');
  }
  const cleaned = (value as string[]).map(x => x.trim());
  if (new Set(cleaned).size !== cleaned.length) throw new InputError('선수 이름이 중복되었습니다. 동명이인은 구분해서 입력해주세요.');
  return cleaned;
}
function findDay(days: Matchday[], id: string) {
  const day = days.find(d => d.id === id);
  if (!day) throw new InputError('매치데이를 찾을 수 없습니다.', 404);
  return day;
}
app.put('/api/matchdays/:id/players', async (req, res) => {
  const players = names(req.body?.players);
  res.json(await store(data => {
    const day = findDay(data.matchdays, req.params.id);
    const used = day.matches.flatMap(m => [...m.teamA, ...m.teamB]);
    if (used.some(p => !players.includes(p))) throw new InputError('이미 경기에 기록된 선수는 명단에서 제외할 수 없습니다.');
    day.players = players;
    return day;
  }, true));
});
app.post('/api/matchdays/:id/matches', async (req, res) => {
  const teamA = names(req.body?.teamA);
  const teamB = names(req.body?.teamB);
  const winner = req.body?.winner;
  if (!teamA.length || !teamB.length) throw new InputError('양 팀에 선수를 한 명 이상 선택해주세요.');
  if (teamA.some(p => teamB.includes(p))) throw new InputError('한 선수는 한 팀에만 속할 수 있습니다.');
  if (winner !== 'A' && winner !== 'B') throw new InputError('승리 팀을 선택해주세요.');
  res.json(await store(data => {
    const day = findDay(data.matchdays, req.params.id);
    if ([...teamA, ...teamB].some(p => !day.players.includes(p))) throw new InputError('명단에 등록된 선수만 선택할 수 있습니다.');
    day.matches.push({ id: randomUUID(), teamA, teamB, winner, createdAt: new Date().toISOString() });
    return day;
  }, true));
});
app.use('/api', (_req, res) => { res.status(404).json({ error: '요청한 API를 찾을 수 없습니다.' }); });
app.use((error: Error, _req: express.Request, res: express.Response, _next: express.NextFunction) => {
  if (error instanceof InputError) { res.status(error.status).json({ error: error.message }); return; }
  if (error instanceof SyntaxError) { res.status(400).json({ error: '입력 형식을 확인해주세요.' }); return; }
  console.error(error.message);
  res.status(500).json({ error: '저장소에 연결하지 못했습니다. 서버 설정을 확인한 뒤 다시 시도해주세요.' });
});
export default app;
