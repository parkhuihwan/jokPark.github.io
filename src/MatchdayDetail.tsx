import { useEffect, useState } from 'react';
import type { Matchday, TeamId } from '../shared/types';
import { koreaDate, teamCount, teamEntries } from '../shared/types';

type Props = {
  day: Matchday; players: string[]; busy: boolean;
  back: () => void; register: () => void;
  savePlayers: (players: string[]) => Promise<boolean>;
  generate: () => Promise<void>;
  saveMatch: (draftId: string, winner: TeamId) => Promise<void>;
};

export default function MatchdayDetail({ day, players, busy, back, register, savePlayers, generate, saveMatch }: Props) {
  const [editing, setEditing] = useState(day.players.length === 0);
  const [selected, setSelected] = useState(day.players);
  useEffect(() => { setSelected(day.players); }, [day.players]);
  const label = new Intl.DateTimeFormat('ko-KR', { month: 'long', day: 'numeric', weekday: 'long', timeZone: 'Asia/Seoul' }).format(new Date(`${day.date}T12:00:00+09:00`));
  return <>
    <button className="back-button" disabled={busy} onClick={back}>← 매치데이 목록</button>
    <section className="page-heading detail-heading"><div><span className="eyebrow green">MATCHDAY / {day.date.slice(0, 4)}</span><h1>{label}</h1><p className="muted">{day.players.length}명의 선수 · {day.matches.length}판의 경기</p></div><span className="date-badge">{day.date === koreaDate() ? '오늘의 매치데이' : day.date}</span></section>
    <section className="panel"><div className="section-title"><h2><span className="step">01</span> 참여 선수 <span>{day.players.length}</span></h2><button className="primary roster-edit" disabled={busy} aria-expanded={editing} onClick={() => { setEditing(!editing); setSelected(day.players); }}>{editing ? '편집 취소' : '명단 편집'}</button></div>
      <p className="muted help">{editing ? '오늘 함께할 선수를 눌러 선택해주세요. 다시 누르면 선택이 해제됩니다.' : '최근 매치데이의 명단으로 시작해요. 오늘 함께할 선수를 확인해주세요.'}</p>
      {editing ? <>
        <div className="section-title"><span className="field-title">전체 선수 · {players.length}명</span><button className="secondary" disabled={busy} onClick={register}>＋ 선수 등록</button></div>
        <div className="roster-grid" aria-label="참여 선수 선택">{players.map(p => <button type="button" className={`roster-card ${selected.includes(p) ? 'selected' : ''}`} aria-pressed={selected.includes(p)} disabled={busy} key={p} onClick={() => setSelected(current => current.includes(p) ? current.filter(x => x !== p) : [...current, p])}><span className="avatar">{p.slice(0, 1)}</span><span>{p}</span><span className="selection-mark" aria-hidden="true">{selected.includes(p) ? '✓' : '＋'}</span></button>)}</div>
        {!players.length && <div className="inline-empty">등록된 선수가 없어요. 선수 등록 버튼으로 먼저 추가해주세요.</div>}
        {day.draft && <p className="draft-note">명단을 저장하면 현재 팀 편성은 초기화됩니다. 이전 경기 기록은 유지됩니다.</p>}
        <div className="form-bottom"><span className="muted">{selected.length}명 선택됨</span><button className="primary" disabled={busy} onClick={() => void savePlayers(selected).then(saved => { if (saved) setEditing(false); })}>참여 명단 저장</button></div>
      </> : <div className="roster">{day.players.length ? day.players.map(p => <span className="player-pill" key={p}><span className="avatar">{p.slice(0, 1)}</span>{p}</span>) : <p className="muted">명단 편집에서 참여 선수를 선택해주세요.</p>}</div>}
    </section>
    <section className="panel"><div className="section-title"><h2><span className="step">02</span> 오늘의 매치</h2><span className="badge neutral">GAME {String(day.matches.length + 1).padStart(2, '0')}</span></div>
      <div className="generate-heading"><p className="muted help">참여 {day.players.length}명을 무작위로 {teamCount(day.players.length)}팀에 배정해요. 팀별 인원 차이는 최대 1명이에요.<br />10명 이하 2팀 · 11~14명 3팀 · 15명 이상 4팀<br />경기가 끝나면 승리한 팀의 버튼을 눌러 기록해주세요.</p><button className="primary" disabled={busy || editing || day.players.length < 2} onClick={() => void generate()}>{day.draft ? '↻ 매치 다시 생성' : '＋ 매치 생성'}</button></div>
      {editing ? <div className="inline-empty">참여 명단을 저장하거나 편집을 취소한 뒤 매치를 생성해주세요.</div> : !day.draft ? <div className="inline-empty">{day.players.length < 2 ? '참여 선수를 2명 이상 선택해주세요.' : '매치 생성 버튼을 누르면 팀 편성이 나타납니다.'}</div> : <>
        <div className="teams">{teamEntries(day.draft).map(({ id: team, players: names }) => <section className={`team team-${team}`} key={team}><div className="team-heading"><h3><span className="team-dot" />{team}팀</h3><span>{names.length}명</span></div><div className="roster">{names.map(p => <span className="player-pill" key={p}>{p}</span>)}</div><button className={`win-button win-${team}`} disabled={busy} onClick={() => void saveMatch(day.draft!.id, team)}>{team}팀 승리 · 결과 기록</button></section>)}</div>
        <p className="match-hint">다시 생성하면 팀만 바뀌며, 승리 팀을 누르기 전에는 경기 결과가 기록되지 않아요.</p>
      </>}
    </section>
    <section><div className="section-title history-title"><h2>이날의 경기 <span>{day.matches.length}</span></h2><span className="muted">경기 순서대로</span></div>{!day.matches.length ? <div className="empty compact"><h3>아직 기록된 경기가 없어요</h3><p>매치를 생성하고 첫 번째 경기를 시작해보세요.</p></div> : <div className="match-list">{day.matches.map((match, index) => <article className="match-card multi-match" key={match.id}><div className="game-number">GAME <strong>{String(index + 1).padStart(2, '0')}</strong></div><div className="history-teams">{teamEntries(match).map(team => <div className="match-team" key={team.id}><h3>{team.id}팀 <span className={`result-tag ${match.winner === team.id ? 'win' : ''}`}>{match.winner === team.id ? '승' : '패'}</span></h3><p>{team.players.join(' · ')}</p></div>)}</div></article>)}</div>}</section>
  </>;
}
