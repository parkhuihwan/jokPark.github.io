import { useState } from 'react';

export default function PlayerRegistration({ players, busy, back, register }: { players: string[]; busy: boolean; back: () => void; register: (name: string) => Promise<boolean> }) {
  const [name, setName] = useState('');
  return <>
    <button className="back-button" disabled={busy} onClick={back}>← 이전 화면으로</button>
    <section className="page-heading"><div><span className="eyebrow green">OUR PLAYERS</span><h1>선수 등록</h1><p className="muted">한 번 등록한 선수는 매치데이 명단에서 선택할 수 있어요.</p></div></section>
    <section className="panel"><form className="register-form" onSubmit={e => { e.preventDefault(); void register(name).then(saved => { if (saved) setName(''); }); }}><div><label htmlFor="player-name">선수 이름</label><input id="player-name" value={name} maxLength={30} required placeholder="이름을 입력해주세요" disabled={busy} onChange={e => setName(e.target.value)} /></div><button className="primary" disabled={busy || !name.trim()}>선수 추가</button></form><p className="match-hint">동명이인은 이름 뒤에 구분을 붙여주세요. 등록 후 매치데이에서 참여 여부를 선택합니다.</p></section>
    <section className="panel"><div className="section-title"><h2>등록된 선수 <span>{players.length}</span></h2></div><div className="roster-grid">{players.map(p => <div className="roster-card" key={p}><span className="avatar">{p.slice(0, 1)}</span><span>{p}</span></div>)}</div>{!players.length && <p className="muted">첫 선수를 등록해주세요.</p>}</section>
  </>;
}
