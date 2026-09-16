import { useState } from 'react';
import { teamCount } from '../shared/types';

export default function ManualMatch({ players, busy, cancel, save }: { players: string[]; busy: boolean; cancel: () => void; save: (groups: string[][]) => Promise<boolean> }) {
  const count = teamCount(players.length);
  const [groups, setGroups] = useState<string[][]>(() => Array.from({ length: count }, () => []));
  const assigned = groups.flat();
  const sizes = groups.map(g => g.length);
  const valid = assigned.length === players.length && Math.min(...sizes) > 0 && Math.max(...sizes) - Math.min(...sizes) <= 1;
  return <div className="manual-editor">
    <div className="section-title"><h3>수동 팀 편성</h3><button className="text-button" disabled={busy} onClick={cancel}>취소</button></div>
    <p className="muted help">각 칸에서 선수 이름을 눌러 배정해주세요. 선택한 이름을 다시 누르면 해제됩니다.<br />{players.length}명 전원을 {count}팀으로 나누고, 인원 차이를 최대 1명으로 맞춰주세요.</p>
    <div className="manual-groups">{groups.map((group, index) => <section className={`team team-${String.fromCharCode(65 + index)} manual-group`} key={index} aria-label={`${index + 1}번 팀 선수 선택`}><div className="team-heading"><h3>{index + 1}번 팀</h3><span>{group.length}명 선택</span></div><div className="player-options">{players.map(player => {
      const selected = group.includes(player);
      return <button type="button" className={`player-option ${selected ? 'chosen' : ''}`} key={player} aria-pressed={selected} disabled={busy || (!selected && assigned.includes(player))} onClick={() => setGroups(current => current.map((g, i) => i !== index ? g : selected ? g.filter(p => p !== player) : [...g, player]))}>{player}</button>;
    })}</div></section>)}</div>
    <div className="form-bottom"><span className="muted">{assigned.length} / {players.length}명 배정{assigned.length === players.length && !valid ? ' · 인원 차이를 1명 이내로 맞춰주세요.' : ''}</span><button className="primary" disabled={busy || !valid} onClick={() => void save(groups).then(saved => { if (saved) cancel(); })}>편성 완료</button></div>
  </div>;
}
