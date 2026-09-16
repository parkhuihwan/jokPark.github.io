import React, { useEffect, useState } from 'react';
import { createRoot } from 'react-dom/client';
import { koreaDate, type Matchday } from '../shared/types';
import './style.css';
import './players.css';
import MatchdayDetail from './MatchdayDetail';
import PlayerRegistration from './PlayerRegistration';

class ApiError extends Error { constructor(message: string, public status: number) { super(message); } }
async function api<T>(path: string, method = 'GET', body?: unknown): Promise<T> {
  const response = await fetch(`/api${path}`, {
    method, credentials: 'same-origin',
    headers: body === undefined ? {} : { 'Content-Type': 'application/json' },
    body: body === undefined ? undefined : JSON.stringify(body),
  });
  const data = await response.json();
  if (!response.ok) throw new ApiError(data.error || '요청을 처리하지 못했습니다.', response.status);
  return data;
}
function dateLabel(date: string) {
  return new Intl.DateTimeFormat('ko-KR', { month: 'long', day: 'numeric', weekday: 'long', timeZone: 'Asia/Seoul' }).format(new Date(`${date}T12:00:00+09:00`));
}
function Brand() { return <div className="brand"><span className="brand-icon" aria-hidden="true">◈</span> 족구노트<span className="brand-en">JOKGU NOTE</span></div>; }

function App() {
  const [session, setSession] = useState<'loading' | 'out' | 'in'>('loading');
  const [players, setPlayers] = useState<string[]>([]);
  const [registration, setRegistration] = useState(false);
  const [days, setDays] = useState<Matchday[]>([]);
  const [selected, setSelected] = useState<string | null>(null);
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const [loadingDays, setLoadingDays] = useState(false);
  const [notice, setNotice] = useState('');
  const [username, setUsername] = useState('');
  const [password, setPassword] = useState('');
  const day = days.find(d => d.id === selected);
  const totalMatches = days.reduce((sum, d) => sum + d.matches.length, 0);

  function fail(error: unknown) {
    if (error instanceof ApiError && error.status === 401) { setSession('out'); setDays([]); setSelected(null); setRegistration(false); }
    setError(error instanceof Error ? error.message : '연결을 확인하고 다시 시도해주세요.');
  }
  async function loadDays() {
    setLoadingDays(true);
    try { const [days, players] = await Promise.all([api<Matchday[]>('/matchdays'), api<string[]>('/players')]); setDays(days); setPlayers(players); }
    finally { setLoadingDays(false); }
  }
  useEffect(() => {
    void api('/session').then(async () => { setSession('in'); await loadDays(); })
      .catch(error => { setSession('out'); if (!(error instanceof ApiError && error.status === 401)) fail(error); });
  }, []);
  async function run(action: () => Promise<void>) {
    setBusy(true); setError(''); setNotice('');
    try { await action(); } catch (error) { fail(error); } finally { setBusy(false); }
  }
  function updateDay(updated: Matchday) {
    setDays(current => [...current.filter(d => d.id !== updated.id), updated].sort((a, b) => b.date.localeCompare(a.date)));
  }
  async function createToday() {
    await run(async () => {
      const created = await api<Matchday>('/matchdays', 'POST');
      updateDay(created); setSelected(created.id);
    });
  }

  if (session === 'loading') return <div className="loading-screen"><Brand /><p>기록장을 열고 있어요…</p></div>;
  if (session === 'out') return <div className="login-layout">
    <section className="login-story"><Brand /><div className="story-copy"><span className="eyebrow">OUR GAME, OUR RECORD.</span><h1>함께 뛴 오늘,<br />오래 남을 기록.</h1><p>한 판의 승부부터 하루의 추억까지.<br />우리의 족구 이야기를 차곡차곡 남겨보세요.</p></div><div className="court" aria-hidden="true"><div className="court-line" /><span className="ball">◈</span></div><span className="story-footer">작은 기록이 쌓여, 우리의 경기가 됩니다.</span></section>
    <main className="login-main"><form className="login-form" onSubmit={event => { event.preventDefault(); void run(async () => { await api('/login', 'POST', { username, password }); setSession('in'); setPassword(''); await loadDays(); }); }}>
      <span className="eyebrow green">WELCOME BACK</span><h2>족구노트에 오신 걸 환영해요</h2><p className="muted">로그인하고 오늘의 경기를 기록해보세요.</p>
      <label htmlFor="username">아이디</label><input id="username" autoComplete="username" placeholder="아이디를 입력하세요" required value={username} onChange={e => setUsername(e.target.value)} />
      <label htmlFor="password">비밀번호</label><input id="password" type="password" autoComplete="current-password" placeholder="비밀번호를 입력하세요" required value={password} onChange={e => setPassword(e.target.value)} />
      {error && <div className="error" role="alert">{error}</div>}<button className="primary login-submit" disabled={busy}>{busy ? '로그인 중…' : '로그인 →'}</button><p className="login-caption">우리 팀만의 작은 경기 기록장</p>
    </form></main>
  </div>;

  return <><header className="header"><div className="header-inner"><Brand /><div className="account"><button className="secondary header-register" disabled={busy} onClick={() => { setRegistration(true); setError(''); setNotice(''); }}>선수 편집</button><span><i /> 관리자</span><button className="text-button" disabled={busy} onClick={() => void run(async () => { await api('/logout', 'POST'); setSession('out'); setDays([]); setSelected(null); setRegistration(false); })}>로그아웃</button></div></div></header>
    <main className="container">
      {error && <div className="error" role="alert">{error}</div>}{notice && <div className="notice" role="status">{notice}</div>}
      {registration ? <PlayerRegistration players={players} busy={busy} back={() => { setRegistration(false); setNotice(''); setError(''); }} register={async name => { let saved = false; await run(async () => { setPlayers(await api<string[]>('/players', 'POST', { name })); setNotice('선수를 등록했어요.'); saved = true; }); return saved; }} remove={async name => {
        let removed = false;
        await run(async () => { const data = await api<{ players: string[]; matchdays: Matchday[] }>('/players', 'DELETE', { name }); setPlayers(data.players); setDays(data.matchdays); setNotice('선수를 삭제했어요. 이전 경기 기록은 유지됩니다.'); removed = true; });
        return removed;
      }} /> : !day ? <>
        <section className="page-heading"><div><span className="eyebrow green">THE MATCHDAY ARCHIVE</span><h1>우리의 매치데이<span className="heading-dot">.</span></h1><p className="muted">함께 땀 흘린 날들, 한 판씩 쌓이는 우리 팀의 기록.</p></div><button className="primary" disabled={busy || loadingDays} onClick={() => void createToday()}>＋ {days.some(d => d.date === koreaDate()) ? '오늘의 매치데이 열기' : '오늘 매치데이 만들기'}</button></section>
        <section className="stats" aria-label="기록 요약"><div><span>함께한 매치데이</span><strong>{days.length}<small>일</small></strong></div><div><span>기록한 경기</span><strong>{totalMatches}<small>판</small></strong></div><div><span>최근 매치데이</span><strong className="recent-date">{days[0]?.date.replaceAll('-', '.') ?? '아직 없어요'}</strong></div></section>
        <div className="section-title"><h2>매치데이 목록 <span>{days.length}</span></h2><span className="muted">최근 날짜순</span></div>
        {loadingDays ? <div className="empty">기록을 불러오고 있어요…</div> : !days.length ? <section className="empty"><span className="empty-icon">▦</span><h3>첫 매치데이를 기다리고 있어요</h3><p>오늘 함께한 선수와 경기 결과를 남겨보세요.</p><button className="secondary" disabled={busy} onClick={() => void createToday()}>첫 매치데이 만들기 ↗</button></section> : <div className="day-list">{days.map(d => <button className="day-card" key={d.id} onClick={() => { setSelected(d.id); setError(''); setNotice(''); }}><div className="date-tile"><span>{d.date.slice(5, 7)}월</span><strong>{d.date.slice(8)}</strong></div><div className="day-card-body"><h3>{dateLabel(d.date)} {d.date === koreaDate() && <span className="badge">TODAY</span>}</h3><p>{d.players.length}명 참여 <span>·</span> {d.matches.length}경기 기록</p><div className="player-preview">{d.players.slice(0, 6).join(', ') || '참여 선수를 등록해주세요'}{d.players.length > 6 && ` 외 ${d.players.length - 6}명`}</div></div><span className="card-arrow">↗</span></button>)}</div>}
      </> : <MatchdayDetail key={day.id} day={day} players={players} busy={busy} register={() => { setRegistration(true); setNotice(''); }} back={() => { setSelected(null); setNotice(''); setError(''); }} savePlayers={async players => {
        let saved = false;
        await run(async () => { updateDay(await api<Matchday>(`/matchdays/${day.id}/players`, 'PUT', { players })); setNotice('참여 명단을 저장했어요.'); saved = true; });
        return saved;
      }} generate={async groups => {
        let saved = false;
        await run(async () => { updateDay(await api<Matchday>(`/matchdays/${day.id}/draft`, 'POST', groups ? { mode: 'manual', groups } : { mode: 'random' })); saved = true; });
        return saved;
      }} undoMatch={(matchId, revision) => run(async () => {
        updateDay(await api<Matchday>(`/matchdays/${day.id}/matches/${matchId}/undo`, 'POST', { revision })); setNotice('결과를 되돌렸어요. 해당 경기에서 승리한 선수들을 다시 선택해주세요.');
      })} saveMatch={(draftId, winner, revision) => run(async () => {
        updateDay(await api<Matchday>(`/matchdays/${day.id}/matches`, 'POST', { draftId, winner, revision })); setNotice('경기 결과를 기록했어요.');
      })} />}
      <footer>JOKGU NOTE <span>함께 뛰고, 함께 기록하다.</span></footer>
    </main></>;
}

createRoot(document.getElementById('root')!).render(<React.StrictMode><App /></React.StrictMode>);
