// The base save the website ships (public/saves/fresh.sav): a real, never-played retail profile
// written by the game. These tests keep it fit to build downloads from.
import { readFileSync } from 'node:fs';

import {
    child,
    decodeSave,
    detect,
    keyOf,
    parseContainer,
    parseSave,
    profileFromFilename,
    value,
} from '@splitsecpclive/save-format';
import { describe, expect, it } from 'vitest';

import { MAX_SAVE_BYTES, buildSave, replaceCredentials } from './saveFile';

const template = new Uint8Array(readFileSync(new URL('../../../public/saves/fresh.sav', import.meta.url)));
const plain = (bytes: Uint8Array) => decodeSave(bytes).payload;

function credentialsIn(bytes: Uint8Array) {
    const rv = child(child(parseContainer(plain(bytes)).root, keyOf('Online'))!, keyOf('RVData'))!;
    return {
        login: String(value(rv, keyOf('RVLogin'))!.value),
        password: String(value(rv, keyOf('RVPassword'))!.value),
    };
}

const has = (bytes: Uint8Array, text: string) => Buffer.from(bytes).includes(Buffer.from(text, 'latin1'));
const CREDS = { login: 'Racer One', password: 'k7#mQ2&xPz4+' };

describe('the shipped base save', () => {
    it('is a retail save of a sane size', () => {
        expect(detect(template)).toBe('retail');
        expect(template.length).toBeGreaterThan(50_000);
        expect(template.length).toBeLessThan(MAX_SAVE_BYTES);
    });

    it('is a complete container with no unreadable sections', () => {
        const container = parseContainer(plain(template));
        expect(container.nodes).toBe(232);
        expect(container.coverage).toBeGreaterThan(0.99);
    });

    it('has never been played, so every unlock is ours', () => {
        const save = parseSave(plain(template));
        expect(save.season.completedEvents).toBe(0);
        expect(save.season.totalEvents).toBe(72);
        expect(save.unlockables.unlocked).toBe(0);
    });

    it('stores no password', () => {
        expect(credentialsIn(template).password).toBe('');
    });
});

describe('a download built from the shipped save', () => {
    for (const edition of ['retail', 'revised'] as const) {
        describe(edition, () => {
            const built = buildSave(template, CREDS, { edition });
            const save = parseSave(plain(built.bytes));

            it('is that edition, under the name the game looks for', () => {
                expect(detect(built.bytes)).toBe(edition);
                expect(profileFromFilename(built.filename)).toBe(CREDS.login);
            });

            it('carries the account name and password', () => {
                expect(credentialsIn(built.bytes)).toEqual(CREDS);
            });

            it('has the whole season completed and every car unlocked', () => {
                expect(save.season.completedEvents).toBe(72);
                expect(save.unlockables.unlocked).toBe(16);
                expect(save.season.championship.leaderboard.find((r) => r.playerIndex === 0)?.points).toBe(96);
                for (const episode of save.season.episodes) {
                    expect(episode.stats.find((s) => s.name === 'RivalsWrecked')?.value).toBe(30);
                }
            });

            it('keeps the quick-play flags as they were', () => {
                const before = parseSave(plain(template));
                expect(save.season.quickPlayTracks).toEqual(before.season.quickPlayTracks);
                expect(save.season.quickPlayGameModes).toEqual(before.season.quickPlayGameModes);
            });

            it('is a complete container the same shape as the base', () => {
                const container = parseContainer(plain(built.bytes));
                expect(container.nodes).toBe(232);
                expect(container.coverage).toBeGreaterThan(0.99);
            });

            it('has nothing of the profile the base came from', () => {
                expect(has(built.bytes, 'WentTheFox')).toBe(false);
                expect(has(plain(built.bytes), 'WentTheFox')).toBe(false);
            });
        });
    }

    it('differs from the base only in the credentials and the unlock flags', () => {
        const base = plain(template);
        const out = plain(buildSave(template, { login: 'WentTheFox', password: 'x' }).bytes);
        // Same name, so only the one-character password changes the length.
        expect(out.length).toBe(base.length + 1);
    });

    it('with no unlocks differs only in the credentials', () => {
        const base = plain(template);
        const out = plain(buildSave(template, { login: 'WentTheFox', password: 'x' }, { unlockAll: false }).bytes);
        const at = parseContainer(base).root; // the password sits in Online/RVData
        const rv = child(child(at, keyOf('Online'))!, keyOf('RVData'))!;
        const edit = rv.offset + rv.size - 4; // the node's closing marker
        expect(out.subarray(0, rv.offset)).toEqual(base.subarray(0, rv.offset));
        expect(out.subarray(out.length - (base.length - edit))).toEqual(base.subarray(edit));
    });

    it('is the same every time', () => {
        expect(buildSave(template, CREDS).bytes).toEqual(buildSave(template, CREDS).bytes);
    });

    it('takes every length of name and password the game allows', () => {
        for (const n of [1, 8, 16]) {
            for (const p of [1, 8, 16]) {
                const creds = { login: 'n'.repeat(n), password: 'p'.repeat(p) };
                expect(credentialsIn(buildSave(template, creds).bytes)).toEqual(creds);
            }
        }
    });
});

describe('uploading a build back', () => {
    it('keeps a finished profile and only swaps the credentials', () => {
        const built = buildSave(template, CREDS);
        const swapped = replaceCredentials(built.bytes, { login: 'Other', password: 'other-pw' });
        const before = parseSave(plain(built.bytes));
        const after = parseSave(plain(swapped.bytes));
        expect(after.season).toEqual(before.season);
        expect(after.unlockables).toEqual(before.unlockables);
        expect(credentialsIn(swapped.bytes)).toEqual({ login: 'Other', password: 'other-pw' });
        expect(has(plain(swapped.bytes), CREDS.password)).toBe(false);
    });

    it('works on the base save itself', () => {
        const swapped = replaceCredentials(template, CREDS);
        expect(credentialsIn(swapped.bytes)).toEqual(CREDS);
        expect(parseSave(plain(swapped.bytes)).season.completedEvents).toBe(0);
    });
});
