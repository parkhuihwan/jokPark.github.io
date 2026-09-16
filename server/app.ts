import express from 'express';
import { createHmac, randomInt, randomUUID, timingSafeEqual } from 'node:crypto';
import { koreaDate, matchPairings, teamCount, teamEntries, type Database, type Matchday, type Teams } from '../shared/types.js';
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
function registry(data: Database) {
  return data.players ?? [...new Set(data.matchdays.flatMap(d => [...d.players, ...d.matches.flatMap(m => teamEntries(m).flatMap(t => t.players))]))];
}
app.get('/api/players', async (_req, res) => { res.json(await store(registry)); });
app.post('/api/players', async (req, res) => {
  const [name] = names([req.body?.name]);
  res.json(await store(data => {
    const players = registry(data);
    if (players.includes(name)) throw new InputError('이미 등록된 선수입니다. 동명이인은 이름을 구분해주세요.');
    data.players = [...players, name];
    return data.players;
  }, true));
});
app.get('/api/matchdays', async (_req, res) => {
  res.json(await store(data => [...data.matchdays].sort((a, b) => b.date.localeCompare(a.date))));
});
app.delete('/api/players', async (req, res) => {
  const [name] = names([req.body?.name]);
  res.json(await store(data => {
    data.players = registry(data).filter(player => player !== name);
    for (const day of data.matchdays) {
      day.players = day.players.filter(player => player !== name);
      if (day.draft && teamEntries(day.draft).some(team => team.players.includes(name))) delete day.draft;
    }
    return { players: data.players, matchdays: [...data.matchdays].sort((a, b) => b.date.localeCompare(a.date)) };
  }, true));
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
    if (players.some(p => !registry(data).includes(p))) throw new InputError('선수 등록 후 참여 명단에서 선택해주세요.');
    data.players = registry(data);
    day.players = players;
    delete day.draft;
    return day;
  }, true));
});
app.post('/api/matchdays/:id/draft', async (req, res) => {
  res.json(await store(data => {
    const day = findDay(data.matchdays, req.params.id);
    if (day.players.length < 2) throw new InputError('참여 선수를 2명 이상 선택해주세요.');
    if (day.draft && matchPairings(day.draft).some(pair => day.matches.some(m => m.id === pair.id))) throw new InputError('현재 편성의 모든 경기 결과를 기록한 뒤 새 매치를 생성해주세요.', 409);
    if (req.body?.mode === 'manual') {
      if (!Array.isArray(req.body.groups) || req.body.groups.length !== teamCount(day.players.length)) throw new InputError('참여 인원에 맞는 팀 수로 편성해주세요.');
      const groups = req.body.groups.map((group: unknown) => names(group)) as string[][];
      const assigned = groups.flat();
      if (groups.some(group => !group.length) || assigned.length !== day.players.length || new Set(assigned).size !== assigned.length || assigned.some(p => !day.players.includes(p))) throw new InputError('참여 선수 전원을 중복 없이 한 팀씩 배정해주세요.');
      const sizes = groups.map(group => group.length);
      if (Math.max(...sizes) - Math.min(...sizes) > 1) throw new InputError('팀별 인원 차이는 최대 1명으로 맞춰주세요.');
      day.draft = { id: randomUUID(), teamA: groups[0], teamB: groups[1], ...(groups[2] ? { teamC: groups[2] } : {}), ...(groups[3] ? { teamD: groups[3] } : {}) };
      return day;
    }
    if (req.body?.mode && req.body.mode !== 'random') throw new InputError('올바른 매치 생성 방식을 선택해주세요.');
    const shuffled = [...day.players];
    for (let i = shuffled.length - 1; i > 0; i--) {
      const j = randomInt(i + 1);
      [shuffled[i], shuffled[j]] = [shuffled[j], shuffled[i]];
    }
    const count = teamCount(shuffled.length);
    let offset = 0;
    const groups = Array.from({ length: count }, (_, i) => {
      const size = Math.floor(shuffled.length / count) + (i < shuffled.length % count ? 1 : 0);
      const group = shuffled.slice(offset, offset + size);
      offset += size;
      return group;
    });
    // Avoid returning the same pairing on a redraw when alternatives exist.
    if (day.draft && shuffled.length > 2) {
      const same = (a: string[], b: string[]) => a.length === b.length && a.every(p => b.includes(p));
      const old = teamEntries(day.draft);
      if (old.length === count && groups.every(group => old.some(t => same(group, t.players)))) {
        const a = randomInt(groups[0].length), b = randomInt(groups[1].length);
        [groups[0][a], groups[1][b]] = [groups[1][b], groups[0][a]];
      }
    }
    const teams: Teams = { teamA: groups[0], teamB: groups[1] };
    if (groups[2]) teams.teamC = groups[2];
    if (groups[3]) teams.teamD = groups[3];
    day.draft = { id: randomUUID(), ...teams };
    return day;
  }, true));
});
app.post('/api/matchdays/:id/matches/:matchId/undo', async (req, res) => {
  res.json(await store(data => {
    const day = findDay(data.matchdays, req.params.id);
    const match = day.matches.find(m => m.id === req.params.matchId);
    if (!match) throw new InputError('경기 기록을 찾을 수 없습니다.', 404);
    if (req.body?.revision !== (match.revision ?? 0)) throw new InputError('경기 결과가 변경됐습니다. 새로고침해주세요.', 409);
    if (match.winner !== null) {
      match.winner = null;
      match.revision = (match.revision ?? 0) + 1;
    }
    return day;
  }, true));
});
app.post('/api/matchdays/:id/matches', async (req, res) => {
  const { winner, draftId, revision } = req.body ?? {};
  if (winner !== 'A' && winner !== 'B' && winner !== 'C' && winner !== 'D') throw new InputError('승리 팀을 선택해주세요.');
  if (typeof draftId !== 'string' || !draftId) throw new InputError('매치를 먼저 생성해주세요.');
  res.json(await store(data => {
    const day = findDay(data.matchdays, req.params.id);
    const existing = day.matches.find(m => m.id === draftId);
    if (existing) {
      if (existing.winner === null) {
        if (revision !== existing.revision) throw new InputError('경기 상태가 변경됐습니다. 새로고침 후 다시 선택해주세요.', 409);
        if (!teamEntries(existing).some(t => t.id === winner)) throw new InputError('편성된 팀 중 승리 팀을 선택해주세요.');
        existing.winner = winner;
        existing.revision = (existing.revision ?? 0) + 1;
        if (day.draft && matchPairings(day.draft).every(pair => day.matches.some(m => m.id === pair.id && m.winner !== null))) delete day.draft;
        return day;
      }
      if (existing.winner !== winner) throw new InputError('이미 다른 결과로 기록된 경기입니다. 새로고침해주세요.', 409);
      return day;
    }
    const pair = day.draft && matchPairings(day.draft).find(pair => pair.id === draftId);
    if (!pair) throw new InputError('팀 편성이 변경됐습니다. 새로고침 후 다시 확인해주세요.', 409);
    if (winner !== 'A' && winner !== 'B') throw new InputError('이 경기에 참여하는 두 팀 중 승리 팀을 선택해주세요.');
    day.matches.push({ ...pair, winner, createdAt: new Date().toISOString() });
    if (day.draft && matchPairings(day.draft).every(pair => day.matches.some(m => m.id === pair.id && m.winner !== null))) delete day.draft;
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
