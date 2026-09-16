export type TeamId = 'A' | 'B' | 'C' | 'D';
export type Teams = { teamA: string[]; teamB: string[]; teamC?: string[]; teamD?: string[] };
export function teamCount(players: number) { return players <= 10 ? 2 : players <= 14 ? 3 : 4; }
export function teamEntries(teams: Teams): { id: TeamId; players: string[] }[] {
  return (['A', 'B', 'C', 'D'] as const).flatMap(id => {
    const players = teams[`team${id}`];
    return players?.length ? [{ id, players }] : [];
  });
}
export type Match = Teams & {
  id: string;
  winner: TeamId | null;
  revision?: number;
  createdAt: string;
};

export function matchPairings(draft: Teams & { id: string }) {
  const teams = teamEntries(draft);
  return teams.flatMap((team, i) => teams.slice(i + 1).map(opponent => ({
    id: teams.length === 2 ? draft.id : `${draft.id}:${team.id}-${opponent.id}`,
    teamA: team.players,
    teamB: opponent.players,
  })));
}

export type Matchday = {
  id: string;
  date: string;
  players: string[];
  matches: Match[];
  draft?: Teams & { id: string };
};

export type Database = { matchdays: Matchday[]; players?: string[] };

export function koreaDate(now = new Date()): string {
  return new Intl.DateTimeFormat('sv-SE', { timeZone: 'Asia/Seoul' }).format(now);
}
