import { describe, expect, it } from 'vitest';

import { combineLive, type LiveLobby, type LiveMatch } from './liveEntries';

const match = (id: string): LiveMatch => ({
    id,
    track: 4,
    mode: 0,
    visibility: 1,
    startedAt: '2026-01-01T12:00:00Z',
    players: [{ pid: 1, name: 'Racer_One', car: 'Musclecar_01' }],
});

const lobby = (id: number, matchId: string | null = null): LiveLobby => ({
    id,
    mode: 'race',
    min: 1,
    max: 6,
    players: [{ name: 'Racer_One', standin: false }],
    matchId,
});

describe('combineLive', () => {
    it('shows a live race once in its lobby row and keeps standalone races', () => {
        const live = match('match-1');
        const entries = combineLive([live, match('match-2')], [lobby(10, 'match-1'), lobby(11)]);
        expect(entries.map((entry) => entry.key)).toEqual(['lobby-10', 'match-match-2', 'lobby-11']);
        expect(entries[0].match).toBe(live);
        expect(entries[2].match).toBeNull();
        expect(entries.filter((entry) => entry.match?.id === 'match-1')).toHaveLength(1);
    });

    it('does not repeat a match if two lobbies name it', () => {
        const entries = combineLive([match('match-1')], [lobby(10, 'match-1'), lobby(11, 'match-1')]);
        expect(entries.filter((entry) => entry.match !== null)).toHaveLength(1);
    });
});
