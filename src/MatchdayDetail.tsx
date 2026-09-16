import { useEffect, useState } from 'react';
import type { Matchday, TeamId } from '../shared/types';
import { koreaDate, matchPairings, teamCount, teamEntries } from '../shared/types';
import ManualMatch from './ManualMatch';

type Props = {
  day: Matchday; players: string[]; busy: boolean;
  back: () => void; register: () => void;
  savePlayers: (players: string[]) => Promise<boolean>;
  generate: (groups?: string[][]) => Promise<boolean>;
  saveMatch: (draftId: string, winner: TeamId, revision?: number) => Promise<void>;
  undoMatch: (matchId: string, revision: number) => Promise<void>;
};

export default function MatchdayDetail({ day, players, busy, back, register, savePlayers, generate, saveMatch, undoMatch }: Props) {
  const [editing, setEditing] = useState(day.players.length === 0);
  const [selected, setSelected] = useState(day.players);
  const [manual, setManual] = useState(false);
  const pairings = day.draft ? matchPairings(day.draft) : [];
  const started = pairings.some(pair => day.matches.some(m => m.id === pair.id));
  const completed = pairings.filter(pair => day.matches.some(m => m.id === pair.id && m.winner !== null)).length;
  useEffect(() => { setSelected(day.players); }, [day.players]);
  const label = new Intl.DateTimeFormat('ko-KR', { month: 'long', day: 'numeric', weekday: 'long', timeZone: 'Asia/Seoul' }).format(new Date(`${day.date}T12:00:00+09:00`));
  return <>
    <button className="back-button" disabled={busy} onClick={back}>← 매치데이 목록</button>
    <section className="page-heading detail-heading"><div><span className="eyebrow green">MATCHDAY / {day.date.slice(0, 4)}</span><h1>{label}</h1><p className="muted">{day.players.length}명의 선수 · {day.matches.length}판의 경기</p></div><span className="date-badge">{day.date === koreaDate() ? '오늘의 매치데이' : day.date}</span></section>
    <section className="panel"><div className="section-title"><h2><span className="step">01</span> 참여 선수 <span>{day.players.length}</span></h2><button className="primary roster-edit" disabled={busy} aria-expanded={editing} onClick={() => { setEditing(!editing); setSelected(day.players); }}>{editing ? '편집 취소' : '명단 편집'}</button></div>
      <p className="muted help">{editing ? '오늘 함께할 선수를 눌러 선택해주세요. 다시 누르면 선택이 해제됩니다.' : '최근 매치데이의 명단으로 시작해요. 오늘 함께할 선수를 확인해주세요.'}</p>
      {editing ? <>
        <div className="section-title"><span className="field-title">전체 선수 · {players.length}명</span><button className="secondary" disabled={busy} onClick={register}>선수 편집</button></div>
        <div className="roster-grid" aria-label="참여 선수 선택">{players.map(p => <button type="button" className={`roster-card ${selected.includes(p) ? 'selected' : ''}`} aria-pressed={selected.includes(p)} disabled={busy} key={p} onClick={() => setSelected(current => current.includes(p) ? current.filter(x => x !== p) : [...current, p])}><span className="avatar">{p.slice(0, 1)}</span><span>{p}</span><span className="selection-mark" aria-hidden="true">{selected.includes(p) ? '✓' : '＋'}</span></button>)}</div>
        {!players.length && <div className="inline-empty">등록된 선수가 없어요. 선수 편집 버튼으로 먼저 추가해주세요.</div>}
        {day.draft && <p className="draft-note">명단을 저장하면 현재 팀 편성은 초기화됩니다. 이전 경기 기록은 유지됩니다.</p>}
        <div className="form-bottom"><span className="muted">{selected.length}명 선택됨</span><button className="primary" disabled={busy} onClick={() => void savePlayers(selected).then(saved => { if (saved) setEditing(false); })}>참여 명단 저장</button></div>
      </> : <div className="roster">{day.players.length ? day.players.map(p => <span className="player-pill" key={p}><span className="avatar">{p.slice(0, 1)}</span>{p}</span>) : <p className="muted">명단 편집에서 참여 선수를 선택해주세요.</p>}</div>}
    </section>
    <section className="panel"><div className="section-title"><h2><span className="step">02</span> 오늘의 매치</h2><span className="badge neutral">GAME {String(day.matches.length + 1).padStart(2, '0')}</span></div>
      <div className="generate-heading"><p className="muted help">참여 {day.players.length}명을 {teamCount(day.players.length)}팀으로 편성해요. 랜덤으로 나누거나 직접 선수를 배정할 수 있어요.<br />모든 팀이 서로 한 번씩 경기해요. 2팀은 1경기, 3팀은 3경기, 4팀은 6경기입니다.<br />각 경기에서 승리한 선수들 아래의 버튼을 눌러주세요.</p><div className="generate-actions"><button className="primary" disabled={busy || editing || day.players.length < 2 || started} onClick={() => void generate().then(saved => { if (saved) setManual(false); })}>＋ 랜덤 매치 생성</button><button className="secondary" disabled={busy || editing || day.players.length < 2 || started} aria-expanded={manual} onClick={() => setManual(true)}>＋ 수동 매치 생성</button></div></div>
      {editing ? <div className="inline-empty">참여 명단을 저장하거나 편집을 취소한 뒤 매치를 생성해주세요.</div> : manual ? <ManualMatch key={JSON.stringify(day.players)} players={day.players} busy={busy} cancel={() => setManual(false)} save={groups => generate(groups)} /> : !day.draft ? <div className="inline-empty">{day.players.length < 2 ? '참여 선수를 2명 이상 선택해주세요.' : '랜덤 또는 수동 매치 생성 버튼으로 팀을 편성해주세요.'}</div> : <>
        <p className="round-progress" role="status">{pairings.length}경기 중 {completed}경기 기록 완료</p>
        <div className="round-matches">{pairings.map((pair, index) => {
          const result = day.matches.find(m => m.id === pair.id);
          return <article className="round-match" key={pair.id}><div className="section-title"><h3>{index + 1}번째 경기</h3>{result?.winner && <span className="badge">기록 완료</span>}</div>
            <div className="teams">{teamEntries(pair).map(({ id: team, players: names }) => <section className={`team team-${team}`} key={team}><div className="team-heading"><span className="team-dot" aria-hidden="true" /><span>{names.length}명</span></div><div className="roster">{names.map(p => <span className="player-pill" key={p}>{p}</span>)}</div>{result?.winner ? <span className={`result-tag ${result.winner === team ? 'win' : ''}`}>{result.winner === team ? '승' : '패'}</span> : <button className={`win-button win-${team}`} disabled={busy} onClick={() => void saveMatch(pair.id, team, result?.revision)}>승리</button>}</section>)}</div>
          </article>;
        })}</div>
        <p className="match-hint">{started ? '현재 편성의 모든 경기 결과를 입력하면 다음 매치를 생성할 수 있어요.' : '결과를 기록하기 전에는 다시 생성하여 팀을 바꿀 수 있어요.'}</p>
      </>}
    </section>
    <section><div className="section-title history-title"><h2>이날의 경기 <span>{day.matches.length}</span></h2><span className="muted">경기 순서대로</span></div>{!day.matches.length ? <div className="empty compact"><h3>아직 기록된 경기가 없어요</h3><p>매치를 생성하고 첫 번째 경기를 시작해보세요.</p></div> : <div className="match-list">{day.matches.map((match, index) => <article className={`match-card multi-match ${match.winner === null ? 'awaiting-result' : ''}`} key={match.id}>
      <div className="record-heading"><div className="game-number">GAME <strong>{String(index + 1).padStart(2, '0')}</strong></div>{match.winner === null ? <span className="badge">결과 다시 선택</span> : <button className="secondary undo-button" disabled={busy} onClick={() => void undoMatch(match.id, match.revision ?? 0)}>되돌리기</button>}</div>
      {match.winner === null && <p className="match-hint">승리한 선수들 아래의 버튼을 눌러주세요.</p>}
      <div className="history-teams">{teamEntries(match).sort((a, b) => Number(b.id === match.winner) - Number(a.id === match.winner)).map(team => <div className={`match-team history-team-${team.id}`} key={team.id}>{match.winner !== null && <div className="record-result"><span className={`result-tag ${match.winner === team.id ? 'win' : ''}`}>{match.winner === team.id ? '승' : '패'}</span></div>}<div className="record-players">{team.players.map(player => <span key={player}>{player}</span>)}</div>{match.winner === null && <button className={`win-button win-${team.id}`} disabled={busy} onClick={() => void saveMatch(match.id, team.id, match.revision)}>승리</button>}</div>)}</div>
    </article>)}</div>}</section>
  </>;
}
