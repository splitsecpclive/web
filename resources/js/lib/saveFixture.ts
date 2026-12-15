// A synthetic Split/Second save for tests (its shape follows a real fresh profile). It follows the container grammar documented in
// @splitsecpclive/save-format (node := MAGIC key item* END; values carry no type tag) and the
// member names of the real game, but it is NOT a real save: it holds none of the game's opaque
// blobs and has never been loaded by the game. Tests only; never shipped.

import { MAGIC, TRAILER, keyOf } from '@splitsecpclive/save-format';

type Item = Uint8Array;

const concat = (parts: Item[]): Item => {
    const out = new Uint8Array(parts.reduce((n, p) => n + p.length, 0));
    let at = 0;
    for (const p of parts) {
        out.set(p, at);
        at += p.length;
    }
    return out;
};

const u32 = (n: number): Item => {
    const b = new Uint8Array(4);
    new DataView(b.buffer).setUint32(0, n >>> 0, true);
    return b;
};

const key = (name: string): Item => {
    const k = keyOf(name);
    if (!k) throw new Error(`fixture: the library does not know the member ${name}`);
    return u32(k);
};

export const int = (name: string, n: number): Item => concat([key(name), u32(n)]);
export const bool = (name: string, v: boolean): Item => concat([key(name), Uint8Array.of(v ? 1 : 0)]);
export const float = (name: string, n: number): Item => {
    const b = new Uint8Array(4);
    new DataView(b.buffer).setFloat32(0, n, true);
    return concat([key(name), b]);
};
export const text = (name: string, s: string): Item => {
    const b = new Uint8Array(2 + s.length);
    b[0] = s.length & 0xff;
    b[1] = s.length >> 8;
    for (let i = 0; i < s.length; i++) b[2 + i] = s.charCodeAt(i);
    return concat([key(name), b]);
};
export const node = (name: string, ...items: Item[]): Item => concat([u32(MAGIC), key(name), ...items, u32(TRAILER)]);

export interface FixtureOptions {
    login?: string;
    password?: string;
    /** Leave the save as a never-played profile (-1 times), the way a fresh one is. */
    played?: boolean;
    /** Omit the Online/RVData block, as a save from a build that has none would. */
    noCredentials?: boolean;
}

/** The plain (decrypted) payload: two version words, then the Root node, then the three trailers. */
export function fixturePayload(options: FixtureOptions = {}): Uint8Array {
    const { login = '', password = '', played = false, noCredentials = false } = options;

    const episodes = Array.from({ length: 12 }, (_, e) =>
        node(
            `Episode${e}`,
            int('PlayOrder', played ? e : 0xffffffff),
            bool('PlayedComingUpMovie', played),
            ...Array.from({ length: 6 }, (_, v) =>
                node(
                    `Event${v}`,
                    int('Position', played ? 0 : 0xffffffff),
                    int('Score', played ? 0 : 0xffffffff),
                    float('Time', played ? 100 : -1),
                    bool('ShownUnlockedAnim', played),
                ),
            ),
            node('Episode', int('RivalsWrecked', 0)),
        ),
    );
    const rows = Array.from({ length: 8 }, (_, i) =>
        node(`player${i}`, int('playerIndex', i), int('championshipPoints', 0)),
    );

    const root = node(
        'Root',
        float('FileVersion', 1.01),
        node(
            'SeasonMode',
            float('Version', 1.04),
            int('CurrentEpisode', 0),
            ...episodes,
            node('championship', node('leaderboard', ...rows)),
        ),
        node(
            'GameProgression',
            bool('ShownSeasonModeTutorialVideo', false),
            bool('ShownHelicopterRevengeTutorialVideo', false),
            bool('ShownHelicopterSurvivalTutorialVideo', false),
            bool('ShownDemolitionTutorialVideo', false),
            bool('ShownEliminationTutorialVideo', false),
            bool('ShownNemesisTutorialVide', false),
            bool('ShownTimeTrialTutorialVideo', false),
            bool('HasPlayedTutorial', false),
        ),
        node(
            'Unlockables',
            float('Version', 1.01),
            node('DLC', ...Array.from({ length: 16 }, (_, i) => bool(`Unlock${String(i).padStart(2, '0')}`, false))),
        ),
        node(
            'Online',
            float('Version', 1.01),
            int('RaceForm', 99),
            int('RaceFormGuide', 1),
            ...(noCredentials ? [] : [node('RVData', text('RVLogin', login), text('RVPassword', password))]),
        ),
        // Last, as in a real save: its closing markers are the three the file ends with.
        node('Controls', float('Version', 1.01), node('DecalAnchoviesPC'), node('Controls', int('MaxElements', 32))),
    );
    return concat([Uint8Array.of(4, 0, 3, 0), root]);
}
