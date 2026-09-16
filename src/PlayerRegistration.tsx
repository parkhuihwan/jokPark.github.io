import { useState } from 'react';

export default function PlayerRegistration({ players, busy, back, register, remove }: { players: string[]; busy: boolean; back: () => void; register: (name: string) => Promise<boolean>; remove: (name: string) => Promise<boolean> }) {
  const [name, setName] = useState('');
  const [deleting, setDeleting] = useState<string | null>(null);
  return <>
    <button className="back-button" disabled={busy} onClick={back}>← 이전 화면으로</button>
    <section className="page-heading"><div><span className="eyebrow green">OUR PLAYERS</span><h1>선수 편집</h1><p className="muted">선수를 추가하거나 더 이상 참여하지 않는 선수를 삭제할 수 있어요.</p></div></section>
    <section className="panel"><form className="register-form" onSubmit={e => { e.preventDefault(); void register(name).then(saved => { if (saved) setName(''); }); }}><div><label htmlFor="player-name">선수 이름</label><input id="player-name" value={name} maxLength={30} required placeholder="이름을 입력해주세요" disabled={busy} onChange={e => setName(e.target.value)} /></div><button className="primary" disabled={busy || !name.trim()}>선수 추가</button></form><p className="match-hint">동명이인은 이름 뒤에 구분을 붙여주세요. 등록 후 매치데이에서 참여 여부를 선택합니다.</p></section>
    <section className="panel"><div className="section-title"><h2>등록된 선수 <span>{players.length}</span></h2></div><p className="muted help">삭제해도 이전 경기 기록의 이름은 남아요. 삭제한 선수가 포함된 진행 중 팀 편성은 초기화됩니다.</p>
      {deleting !== null && <div className="delete-confirm" role="group" aria-label="선수 삭제 확인"><p><strong>{deleting}</strong> 선수를 삭제할까요?</p><div><button className="secondary" disabled={busy} onClick={() => setDeleting(null)}>취소</button><button className="delete-confirm-button" disabled={busy} onClick={() => void remove(deleting).then(removed => { if (removed) setDeleting(null); })}>삭제 확인</button></div></div>}
      <div className="roster-grid editable-roster">{players.map(p => <div className="roster-card" key={p}><span className="avatar">{p.slice(0, 1)}</span><span className="editable-player-name">{p}</span><button className="delete-player" aria-label={`${p} 삭제`} disabled={busy} onClick={() => setDeleting(p)}>삭제</button></div>)}</div>{!players.length && <p className="muted">등록된 선수가 없어요. 위에서 선수를 추가해주세요.</p>}</section>
  </>;
}
