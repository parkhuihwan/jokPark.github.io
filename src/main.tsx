import React, { useEffect, useState } from 'react';
import { createRoot } from 'react-dom/client';
import { koreaDate, type Matchday } from '../shared/types';
import './style.css';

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
    if (error instanceof ApiError && error.status === 401) { setSession('out'); setDays([]); setSelected(null); }
    setError(error instanceof Error ? error.message : '연결을 확인하고 다시 시도해주세요.');
  }
  async function loadDays() {
    setLoadingDays(true);
    try { setDays(await api<Matchday[]>('/matchdays')); }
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

  return <><header className="header"><div className="header-inner"><Brand /><div className="account"><span><i /> 관리자</span><button className="text-button" disabled={busy} onClick={() => void run(async () => { await api('/logout', 'POST'); setSession('out'); setDays([]); setSelected(null); })}>로그아웃</button></div></div></header>
    <main className="container">
      {error && <div className="error" role="alert">{error}</div>}{notice && <div className="notice" role="status">{notice}</div>}
      {!day ? <>
        <section className="page-heading"><div><span className="eyebrow green">THE MATCHDAY ARCHIVE</span><h1>우리의 매치데이<span className="heading-dot">.</span></h1><p className="muted">함께 땀 흘린 날들, 한 판씩 쌓이는 우리 팀의 기록.</p></div><button className="primary" disabled={busy || loadingDays} onClick={() => void createToday()}>＋ {days.some(d => d.date === koreaDate()) ? '오늘의 매치데이 열기' : '오늘 매치데이 만들기'}</button></section>
        <section className="stats" aria-label="기록 요약"><div><span>함께한 매치데이</span><strong>{days.length}<small>일</small></strong></div><div><span>기록한 경기</span><strong>{totalMatches}<small>판</small></strong></div><div><span>최근 매치데이</span><strong className="recent-date">{days[0]?.date.replaceAll('-', '.') ?? '아직 없어요'}</strong></div></section>
        <div className="section-title"><h2>매치데이 목록 <span>{days.length}</span></h2><span className="muted">최근 날짜순</span></div>
        {loadingDays ? <div className="empty">기록을 불러오고 있어요…</div> : !days.length ? <section className="empty"><span className="empty-icon">▦</span><h3>첫 매치데이를 기다리고 있어요</h3><p>오늘 함께한 선수와 경기 결과를 남겨보세요.</p><button className="secondary" disabled={busy} onClick={() => void createToday()}>첫 매치데이 만들기 ↗</button></section> : <div className="day-list">{days.map(d => <button className="day-card" key={d.id} onClick={() => { setSelected(d.id); setError(''); setNotice(''); }}><div className="date-tile"><span>{d.date.slice(5, 7)}월</span><strong>{d.date.slice(8)}</strong></div><div className="day-card-body"><h3>{dateLabel(d.date)} {d.date === koreaDate() && <span className="badge">TODAY</span>}</h3><p>{d.players.length}명 참여 <span>·</span> {d.matches.length}경기 기록</p><div className="player-preview">{d.players.slice(0, 6).join(', ') || '참여 선수를 등록해주세요'}{d.players.length > 6 && ` 외 ${d.players.length - 6}명`}</div></div><span className="card-arrow">↗</span></button>)}</div>}
      </> : <MatchdayDetail key={day.id} day={day} busy={busy} back={() => { setSelected(null); setNotice(''); setError(''); }} savePlayers={players => run(async () => { updateDay(await api<Matchday>(`/matchdays/${day.id}/players`, 'PUT', { players })); setNotice('선수 명단을 저장했어요.'); })} saveMatch={async (teamA, teamB, winner) => {
        let saved = false;
        await run(async () => { updateDay(await api<Matchday>(`/matchdays/${day.id}/matches`, 'POST', { teamA, teamB, winner })); setNotice('경기 결과를 기록했어요.'); saved = true; });
        return saved;
      }} />}
      <footer>JOKGU NOTE <span>함께 뛰고, 함께 기록하다.</span></footer>
    </main></>;
}

type DetailProps = {
  day: Matchday; busy: boolean; back: () => void;
  savePlayers: (players: string[]) => Promise<void>;
  saveMatch: (a: string[], b: string[], winner: 'A' | 'B') => Promise<boolean>;
};
function MatchdayDetail({ day, busy, back, savePlayers, saveMatch }: DetailProps) {
  const [playerText, setPlayerText] = useState(day.players.join('\n'));
  const [editing, setEditing] = useState(day.players.length === 0);
  const [teamA, setTeamA] = useState<string[]>([]);
  const [teamB, setTeamB] = useState<string[]>([]);
  const [winner, setWinner] = useState<'A' | 'B' | ''>('');
  useEffect(() => {
    setPlayerText(day.players.join('\n'));
    setTeamA(current => current.filter(p => day.players.includes(p)));
    setTeamB(current => current.filter(p => day.players.includes(p)));
  }, [day.players]);
  const dirty = playerText !== day.players.join('\n');
  function choose(player: string, team: 'A' | 'B') {
    const setter = team === 'A' ? setTeamA : setTeamB;
    setter(current => current.includes(player) ? current.filter(p => p !== player) : [...current, player]);
  }
  return <>
    <button className="back-button" disabled={busy} onClick={back}>← 매치데이 목록</button>
    <section className="page-heading detail-heading"><div><span className="eyebrow green">MATCHDAY / {day.date.slice(0, 4)}</span><h1>{dateLabel(day.date)}</h1><p className="muted">{day.players.length}명의 선수 · {day.matches.length}판의 경기</p></div><span className="date-badge">{day.date === koreaDate() ? '오늘의 매치데이' : day.date}</span></section>
    <section className="panel"><div className="section-title"><h2><span className="step">01</span> 참여 선수 <span>{day.players.length}</span></h2><button className="text-button" disabled={busy} onClick={() => { setEditing(!editing); setPlayerText(day.players.join('\n')); }}>{editing ? '접기' : '명단 편집'}</button></div>
      <p className="muted help">최근 매치데이의 명단으로 시작해요. 오늘 함께할 선수를 확인해주세요.</p>
      {editing ? <form onSubmit={e => { e.preventDefault(); void savePlayers(playerText.split(/[\n,]/).map(p => p.trim()).filter(Boolean)); }}><label htmlFor="players">선수 이름 <span className="muted">· 줄바꿈 또는 쉼표로 구분</span></label><textarea id="players" rows={4} placeholder={'김민수\n이준호\n박지훈\n최현우'} value={playerText} onChange={e => setPlayerText(e.target.value)} disabled={busy} /><div className="form-bottom"><span className="muted">동명이인은 이름 뒤에 구분을 붙여주세요.</span><button className="secondary" disabled={busy || !dirty}>명단 저장</button></div></form> : <div className="roster">{day.players.length ? day.players.map(p => <span className="player-pill" key={p}><span className="avatar">{p.slice(0, 1)}</span>{p}</span>) : <p className="muted">참여 선수를 추가해주세요.</p>}</div>}
    </section>
    <section className="panel"><div className="section-title"><h2><span className="step">02</span> 경기 기록하기</h2><span className="badge neutral">GAME {String(day.matches.length + 1).padStart(2, '0')}</span></div><p className="muted help">각 팀의 선수를 선택하고, 승리한 팀을 기록해주세요.</p>
      {day.players.length < 2 ? <div className="inline-empty">선수를 2명 이상 등록하면 경기를 기록할 수 있어요.</div> : <form onSubmit={e => { e.preventDefault(); if (!winner) return; void saveMatch(teamA, teamB, winner).then(saved => { if (saved) { setTeamA([]); setTeamB([]); setWinner(''); } }); }}>
        {dirty && <p className="draft-note">선수 명단 변경사항을 먼저 저장해주세요.</p>}
        <fieldset disabled={busy || dirty} className="match-fields"><legend className="sr-only">경기 구성</legend><div className="teams">{(['A', 'B'] as const).map(team => { const own = team === 'A' ? teamA : teamB; const other = team === 'A' ? teamB : teamA; return <section className={`team team-${team}`} key={team}><div className="team-heading"><h3><span className="team-dot" />{team}팀</h3><span>{own.length}명 선택</span></div><div className="player-options">{day.players.map(p => <label key={p} className={`player-option ${own.includes(p) ? 'chosen' : ''} ${other.includes(p) ? 'unavailable' : ''}`}><input type="checkbox" checked={own.includes(p)} disabled={other.includes(p)} onChange={() => choose(p, team)} /><span>{p}</span></label>)}</div></section>; })}</div>
        <div className="result-picker"><span className="field-title">승리 팀</span><div className="winner-options">{(['A', 'B'] as const).map(team => <label className={`winner-option ${winner === team ? 'selected' : ''}`} key={team}><input type="radio" name="winner" value={team} checked={winner === team} onChange={() => setWinner(team)} /><span>{team}팀 승리</span></label>)}</div><button className="primary" disabled={!teamA.length || !teamB.length || !winner}>{busy ? '저장 중…' : '경기 결과 저장 ↗'}</button></div></fieldset>
      </form>}
    </section>
    <section><div className="section-title history-title"><h2>이날의 경기 <span>{day.matches.length}</span></h2><span className="muted">경기 순서대로</span></div>{!day.matches.length ? <div className="empty compact"><h3>아직 기록된 경기가 없어요</h3><p>첫 번째 경기의 결과를 남겨보세요.</p></div> : <div className="match-list">{day.matches.map((match, index) => <article className="match-card" key={match.id}><div className="game-number">GAME <strong>{String(index + 1).padStart(2, '0')}</strong></div><div className={`match-team ${match.winner === 'A' ? 'won' : ''}`}><h3>A팀 <span className={`result-tag ${match.winner === 'A' ? 'win' : ''}`}>{match.winner === 'A' ? '승' : '패'}</span></h3><p>{match.teamA.join(' · ')}</p></div><span className="versus">VS</span><div className={`match-team ${match.winner === 'B' ? 'won' : ''}`}><h3>B팀 <span className={`result-tag ${match.winner === 'B' ? 'win' : ''}`}>{match.winner === 'B' ? '승' : '패'}</span></h3><p>{match.teamB.join(' · ')}</p></div></article>)}</div>}</section>
  </>;
}

createRoot(document.getElementById('root')!).render(<React.StrictMode><App /></React.StrictMode>);
