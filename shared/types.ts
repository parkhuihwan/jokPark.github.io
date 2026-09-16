export type Match = {
  id: string;
  teamA: string[];
  teamB: string[];
  winner: 'A' | 'B';
  createdAt: string;
};

export type Matchday = {
  id: string;
  date: string;
  players: string[];
  matches: Match[];
};

export type Database = { matchdays: Matchday[] };

export function koreaDate(now = new Date()): string {
  return new Intl.DateTimeFormat('sv-SE', { timeZone: 'Asia/Seoul' }).format(now);
}
