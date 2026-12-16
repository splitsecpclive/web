export interface LivePlayer {
    pid: number;
    name: string;
    car: string | null;
}

export interface LiveMatch {
    id: string;
    track: number | null;
    mode: number | null;
    visibility: number | null;
    startedAt: string;
    players: LivePlayer[];
}

export interface LiveLobby {
    id: number;
    mode: string | null;
    min: number;
    max: number;
    players: { name: string; standin: boolean }[];
    matchId: string | null;
}

export interface LiveEntry {
    key: string;
    lobby: LiveLobby | null;
    match: LiveMatch | null;
}

/**
 * One row per lobby or live race: a lobby whose race is live uses the match's map and players, a
 * public live race with no open lobby still gets a row of its own, and races come before open
 * lobbies. Each live match is shown once.
 */
export function combineLive(liveMatches: LiveMatch[], liveLobbies: LiveLobby[]): LiveEntry[] {
    const entries: LiveEntry[] = [];
    const matched = new Set<string>();
    for (const lobby of liveLobbies) {
        const match =
            lobby.matchId && !matched.has(lobby.matchId)
                ? (liveMatches.find((live) => live.id === lobby.matchId) ?? null)
                : null;
        if (match) matched.add(match.id);
        entries.push({ key: `lobby-${lobby.id}`, lobby, match });
    }
    for (const match of liveMatches) {
        if (!matched.has(match.id)) {
            entries.push({ key: `match-${match.id}`, lobby: null, match });
        }
    }
    return entries.sort((a, b) => Number(b.match !== null) - Number(a.match !== null));
}
