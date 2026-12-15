import {
    decodeSave,
    detect,
    encodePayload,
    parseContainer,
    parseSave,
    profileFromFilename,
    keyOf,
    child,
    value,
    type Variant,
} from '@splitsecpclive/save-format';
import { afterEach, describe, expect, it, vi } from 'vitest';

import {
    MAX_SAVE_BYTES,
    SaveFileError,
    TEMPLATE_URL,
    buildSave,
    credentialProblem,
    downloadBytes,
    fetchTemplate,
    SAVE_FOLDERS,
    replaceCredentials,
    saveFilename,
    uploadNotice,
} from './saveFile';
import { fixturePayload } from './saveFixture';

const CREDS = { login: 'Racer One', password: 'k7#mQ2&xPz4+' };

/** Reloaded's cipher, which the library will not write: tests need one to read. */
const RELOADED_KEY = [0x2a, 0x91, 0x24, 0x4c];
const reloaded = (payload: Uint8Array) => payload.map((b, i) => b ^ (i & 0xff) ^ RELOADED_KEY[i & 3]);

const file = (variant: Variant, payload: Uint8Array) =>
    variant === 'reloaded' ? reloaded(payload) : encodePayload(variant, payload);

const plain = (bytes: Uint8Array) => decodeSave(bytes).payload;

function credentialsIn(bytes: Uint8Array) {
    const online = child(parseContainer(plain(bytes)).root, keyOf('Online'))!;
    const rv = child(online, keyOf('RVData'))!;
    return {
        login: String(value(rv, keyOf('RVLogin'))!.value),
        password: String(value(rv, keyOf('RVPassword'))!.value),
    };
}

const contains = (haystack: Uint8Array, needle: string) =>
    Buffer.from(haystack).includes(Buffer.from(needle, 'latin1'));

const fresh = (variant: Variant = 'retail') => file(variant, fixturePayload());
const played = (variant: Variant = 'retail', login = 'OldName', password = 'old-secret-pw') =>
    file(variant, fixturePayload({ played: true, login, password }));

const rejects = (run: () => unknown, message?: RegExp) => {
    let caught: unknown;
    try {
        run();
    } catch (error) {
        caught = error;
    }
    expect(caught).toBeInstanceOf(SaveFileError);
    if (message) expect((caught as Error).message).toMatch(message);
};

describe('the fixture', () => {
    it('is a container the library decodes in every edition', () => {
        for (const variant of ['retail', 'revised', 'reloaded'] as const) {
            expect(detect(fresh(variant))).toBe(variant);
        }
    });

    it('ends the way a real save does: three closing markers in a row, the last closing Root', () => {
        const payload = fixturePayload();
        const view = new DataView(payload.buffer);
        for (let k = 1; k <= 3; k++) expect(view.getUint32(payload.length - 4 * k, true)).toBe(0xbadcadde);
        expect(parseContainer(payload).root.offset + parseContainer(payload).root.size).toBe(payload.length);
    });

    it('is a fresh profile that has not played anything', () => {
        const save = parseSave(fixturePayload());
        expect(save.season.completedEvents).toBe(0);
        expect(save.season.totalEvents).toBe(72);
        expect(save.unlockables.unlocked).toBe(0);
    });
});

describe('credentialProblem', () => {
    it.each([
        ['a typical pair', 'Racer One', 'k7#mQ2&xPz4+'],
        ['one character each', 'a', 'b'],
        ['sixteen characters each', 'a'.repeat(16), 'b'.repeat(16)],
        ['every character the generator uses', 'Racer', 'abcdefghjkmn!#$%&+=?@*.'.slice(0, 16)],
        ['a name with dashes and underscores', 'my_name-1', 'p4ssw0rd'],
    ])('accepts %s', (_, login, password) => {
        expect(credentialProblem({ login, password })).toBeNull();
    });

    it.each([
        ['an empty name', '', 'pw', /account name/i],
        ['a 17 character name', 'n'.repeat(17), 'pw', /16/],
        ['a name with a non-ASCII letter', 'Rácer', 'pw', /ASCII/],
        ['a name with a tab', 'a\tb', 'pw', /ASCII/],
        ['a name with a newline', 'a\nb', 'pw', /ASCII/],
        ['an emoji name', 'Racer🏁', 'pw', /ASCII/],
        ['an empty password', 'Racer', '', /password/i],
        ['a 17 character password', 'Racer', 'p'.repeat(17), /16/],
        ['a password with a space', 'Racer', 'two words', /spaces/],
        ['a password with a non-ASCII letter', 'Racer', 'pässword', /ASCII/],
    ])('refuses %s', (_, login, password, message) => {
        expect(credentialProblem({ login, password })).toMatch(message);
    });

    it('names the name before the password when both are wrong', () => {
        expect(credentialProblem({ login: '', password: '' })).toMatch(/^Game account name/);
    });
});

describe('saveFilename', () => {
    it('is the hex of the name, as the game looks for it', () => {
        expect(saveFilename('WentTheFox')).toBe('_57656e74546865466f78.sav');
    });

    it('keeps a space, which hex can carry', () => {
        expect(saveFilename('a b')).toBe('_612062.sav');
        expect(profileFromFilename(saveFilename('a b'))).toBe('a b');
    });

    it.each(['a', 'Racer One', 'n'.repeat(16), 'x-y_z'])('round-trips %s', (name) => {
        expect(profileFromFilename(saveFilename(name))).toBe(name);
    });
});

describe('buildSave', () => {
    it('writes the name and password into a retail save', () => {
        const built = buildSave(fresh(), CREDS);
        expect(detect(built.bytes)).toBe('retail');
        expect(built.edition).toBe('retail');
        expect(credentialsIn(built.bytes)).toEqual(CREDS);
        expect(built.filename).toBe(saveFilename(CREDS.login));
    });

    it('writes a Revised save, which is stored unencrypted', () => {
        const built = buildSave(fresh(), CREDS, { edition: 'revised' });
        expect(detect(built.bytes)).toBe('revised');
        expect(built.edition).toBe('revised');
        expect(credentialsIn(built.bytes)).toEqual(CREDS);
        expect(contains(built.bytes, CREDS.password)).toBe(true);
    });

    it('does not leave the password readable in a retail save', () => {
        expect(contains(buildSave(fresh(), CREDS).bytes, CREDS.password)).toBe(false);
    });

    it('defaults to retail', () => {
        expect(buildSave(fresh(), CREDS).edition).toBe('retail');
    });

    it('completes the season: every episode and all 72 events', () => {
        const save = parseSave(plain(buildSave(fresh(), CREDS).bytes));
        expect(save.season.completedEvents).toBe(72);
        expect(save.season.episodes).toHaveLength(12);
        expect(save.season.episodes.flatMap((e) => e.events).every((e) => e.played && e.position === 0)).toBe(true);
        expect(save.season.episodes.map((e) => e.playOrder)).toEqual([...Array(12).keys()]);
        expect(save.season.episodes.every((e) => e.playedComingUpMovie)).toBe(true);
    });

    it('unlocks every car: the Extra events, the points and all 16 DLC flags', () => {
        const save = parseSave(plain(buildSave(fresh(), CREDS).bytes));
        for (const episode of save.season.episodes) {
            expect(episode.stats.find((s) => s.name === 'RivalsWrecked')?.value).toBe(30);
        }
        expect(save.season.championship.leaderboard.find((r) => r.playerIndex === 0)?.points).toBe(96);
        expect(save.unlockables.unlocked).toBe(16);
        expect(save.stats.hasPlayedTutorial).toBe(true);
        expect(save.stats.tutorial.every((t) => t.shown)).toBe(true);
    });

    it('leaves the quick-play flags alone, as setting them crashed the retail game', () => {
        const before = parseSave(fixturePayload());
        const after = parseSave(plain(buildSave(fresh(), CREDS).bytes));
        expect(after.season.quickPlayTracks).toEqual(before.season.quickPlayTracks);
        expect(after.season.quickPlayGameModes).toEqual(before.season.quickPlayGameModes);
        expect(after.season.progFlags).toEqual(before.season.progFlags);
    });

    it('can skip the unlocks, writing only the credentials', () => {
        const built = buildSave(fresh(), CREDS, { unlockAll: false });
        const save = parseSave(plain(built.bytes));
        expect(save.season.completedEvents).toBe(0);
        expect(save.unlockables.unlocked).toBe(0);
        expect(credentialsIn(built.bytes)).toEqual(CREDS);
    });

    it('treats unlockAll: true like the default', () => {
        expect(buildSave(fresh(), CREDS, { unlockAll: true }).bytes).toEqual(buildSave(fresh(), CREDS).bytes);
    });

    it('keeps the settings of the base save', () => {
        const before = parseSave(fixturePayload());
        const after = parseSave(plain(buildSave(fresh(), CREDS).bytes));
        expect(after.online.raceForm).toBe(before.online.raceForm);
        expect(after.online.raceFormGuide).toBe(before.online.raceFormGuide);
        expect(after.online.loginPresent).toBe(true);
        expect(after.online.passwordPresent).toBe(true);
    });

    it('is deterministic', () => {
        expect(buildSave(fresh(), CREDS).bytes).toEqual(buildSave(fresh(), CREDS).bytes);
    });

    it('does not change the base save it was given', () => {
        const template = fresh();
        const copy = template.slice();
        buildSave(template, CREDS);
        buildSave(template, CREDS, { edition: 'revised' });
        expect(template).toEqual(copy);
    });

    it('gives each player their own file name', () => {
        const a = buildSave(fresh(), { login: 'Alice', password: 'pw1' });
        const b = buildSave(fresh(), { login: 'Bob', password: 'pw1' });
        expect(a.filename).not.toBe(b.filename);
        expect(a.filename).toBe('_416c696365.sav');
    });

    it('keeps no trace of one player in the next', () => {
        const first = buildSave(fresh(), { login: 'FirstPlayer', password: 'first-secret' });
        const second = buildSave(fresh(), { login: 'Second', password: 'second-secret' }, { edition: 'revised' });
        expect(contains(second.bytes, 'FirstPlayer')).toBe(false);
        expect(contains(second.bytes, 'first-secret')).toBe(false);
        expect(first.bytes).not.toEqual(second.bytes);
    });

    it.each([
        ['one character each', { login: 'a', password: 'b' }],
        ['sixteen characters each', { login: 'L'.repeat(16), password: 'P'.repeat(16) }],
        ['symbols the generated passwords use', { login: 'x', password: '!#$%&+=?@*.abcdef'.slice(0, 16) }],
        ['a login with spaces', { login: 'a b c', password: 'pw' }],
    ])('handles %s', (_, creds) => {
        for (const edition of ['retail', 'revised'] as const) {
            const built = buildSave(fresh(), creds, { edition });
            expect(credentialsIn(built.bytes)).toEqual(creds);
            expect(parseSave(plain(built.bytes)).season.completedEvents).toBe(72);
        }
    });

    it('takes a base save of any edition, and writes the edition asked for', () => {
        for (const from of ['retail', 'revised', 'reloaded'] as const) {
            for (const edition of ['retail', 'revised'] as const) {
                const built = buildSave(fresh(from), CREDS, { edition });
                expect(detect(built.bytes)).toBe(edition);
                expect(credentialsIn(built.bytes)).toEqual(CREDS);
            }
        }
    });

    it('never writes a Reloaded save', () => {
        for (const from of ['retail', 'revised', 'reloaded'] as const) {
            expect(detect(buildSave(fresh(from), CREDS).bytes)).not.toBe('reloaded');
        }
    });

    it('stays a valid container: every section paired, nothing left over', () => {
        const container = parseContainer(plain(buildSave(fresh(), CREDS).bytes));
        const before = parseContainer(fixturePayload());
        expect(container.nodes).toBe(before.nodes);
        expect(container.rawBytes).toBe(before.rawBytes);
        expect(container.coverage).toBeGreaterThan(0.99);
    });

    it('refuses bad credentials before touching the save', () => {
        rejects(() => buildSave(fresh(), { login: '', password: 'pw' }), /account name/i);
        rejects(() => buildSave(fresh(), { login: 'ok', password: 'x'.repeat(17) }), /16/);
        rejects(() => buildSave(fresh(), { login: 'ok', password: 'a b' }), /spaces/);
    });

    it('refuses a base save that is not a save', () => {
        rejects(() => buildSave(new Uint8Array(), CREDS), /empty/);
        rejects(
            () => buildSave(new TextEncoder().encode('<!doctype html><title>x</title>'), CREDS),
            /not a Split\/Second save/,
        );
        rejects(() => buildSave(new Uint8Array(MAX_SAVE_BYTES + 1), CREDS), /too large/);
    });

    it('refuses a base save with no credential block', () => {
        const bare = file('retail', fixturePayload({ noCredentials: true }));
        rejects(() => buildSave(bare, CREDS), /no place for online credentials/);
    });
});

describe('replaceCredentials', () => {
    const NEW = { login: 'NewName', password: 'n3w-passw0rd' };

    it('replaces the name and the password', () => {
        const result = replaceCredentials(played(), NEW);
        expect(credentialsIn(result.bytes)).toEqual(NEW);
        expect(result.filename).toBe(saveFilename('NewName'));
    });

    it('keeps the progress exactly as it was', () => {
        const original = parseSave(plain(played()));
        const after = parseSave(plain(replaceCredentials(played(), NEW).bytes));
        expect(after.season).toEqual(original.season);
        expect(after.unlockables).toEqual(original.unlockables);
        expect(after.stats).toEqual(original.stats);
        expect(after.online.raceForm).toBe(original.online.raceForm);
    });

    it('does not complete anything that was not completed', () => {
        const after = parseSave(plain(replaceCredentials(fresh(), NEW).bytes));
        expect(after.season.completedEvents).toBe(0);
        expect(after.unlockables.unlocked).toBe(0);
    });

    it('changes nothing but the two strings: the bytes around them are identical', () => {
        const original = plain(played());
        const after = plain(replaceCredentials(played(), NEW).bytes);
        const online = child(parseContainer(original).root, keyOf('Online'))!;
        const rv = child(online, keyOf('RVData'))!;
        const start = rv.offset + 8;
        const oldTail = original.length - (rv.offset + rv.size - 4);
        expect(after.subarray(0, start)).toEqual(original.subarray(0, start));
        expect(after.subarray(after.length - oldTail)).toEqual(original.subarray(original.length - oldTail));
    });

    it('moves the length by the difference in the two strings', () => {
        const original = plain(played('retail', 'Old', 'oldpw'));
        const after = plain(replaceCredentials(played('retail', 'Old', 'oldpw'), NEW).bytes);
        const delta = NEW.login.length - 'Old'.length + (NEW.password.length - 'oldpw'.length);
        expect(after.length).toBe(original.length + delta);
    });

    it('leaves no trace of the old credentials', () => {
        const result = replaceCredentials(played('revised', 'PreviousUser', 'previous-secret'), NEW);
        expect(contains(result.bytes, 'PreviousUser')).toBe(false);
        expect(contains(result.bytes, 'previous-secret')).toBe(false);
    });

    it.each([
        ['retail', 'retail'],
        ['revised', 'revised'],
        ['reloaded', 'retail'],
    ] as const)('writes a %s save back as %s', (from, edition) => {
        const result = replaceCredentials(played(from), NEW);
        expect(result.from).toBe(from);
        expect(result.edition).toBe(edition);
        expect(detect(result.bytes)).toBe(edition);
        expect(credentialsIn(result.bytes)).toEqual(NEW);
        expect(parseSave(plain(result.bytes)).season.completedEvents).toBe(72);
    });

    it('fills credentials into a save that had none set', () => {
        const result = replaceCredentials(fresh(), NEW);
        expect(credentialsIn(result.bytes)).toEqual(NEW);
    });

    it('is idempotent', () => {
        const once = replaceCredentials(played(), NEW);
        const twice = replaceCredentials(once.bytes, NEW);
        expect(twice.bytes).toEqual(once.bytes);
    });

    it('can be done again with other credentials', () => {
        const once = replaceCredentials(played(), NEW);
        const other = { login: 'Third', password: 'third-pw' };
        const twice = replaceCredentials(once.bytes, other);
        expect(credentialsIn(twice.bytes)).toEqual(other);
        expect(contains(twice.bytes, NEW.password)).toBe(false);
        expect(parseSave(plain(twice.bytes)).season.completedEvents).toBe(72);
    });

    it('does not change the file it was given', () => {
        const input = played();
        const copy = input.slice();
        replaceCredentials(input, NEW);
        expect(input).toEqual(copy);
    });

    it.each([
        ['one character each', { login: 'a', password: 'b' }],
        ['sixteen characters each', { login: 'L'.repeat(16), password: 'P'.repeat(16) }],
    ])('handles %s', (_, creds) => {
        expect(credentialsIn(replaceCredentials(played(), creds).bytes)).toEqual(creds);
    });

    it('refuses bad credentials', () => {
        rejects(() => replaceCredentials(played(), { login: 'x'.repeat(17), password: 'pw' }), /16/);
        rejects(() => replaceCredentials(played(), { login: 'ok', password: '' }), /password/i);
    });

    it('refuses files that are not saves', () => {
        rejects(() => replaceCredentials(new Uint8Array(), NEW), /empty/);
        rejects(() => replaceCredentials(new TextEncoder().encode('hello'), NEW), /not a Split\/Second save/);
        rejects(() => replaceCredentials(new Uint8Array(500).fill(7), NEW), /not a Split\/Second save/);
        rejects(() => replaceCredentials(new Uint8Array(MAX_SAVE_BYTES + 1), NEW), /too large/);
    });

    it('refuses a damaged save', () => {
        const damaged = played();
        rejects(() => replaceCredentials(damaged.subarray(0, damaged.length - 20), NEW), /not a Split\/Second save/);
        const flipped = played();
        flipped[flipped.length - 1] ^= 0xff;
        rejects(() => replaceCredentials(flipped, NEW), /not a Split\/Second save/);
    });

    it('refuses a save with no credential block', () => {
        rejects(
            () => replaceCredentials(file('retail', fixturePayload({ noCredentials: true })), NEW),
            /no place for online credentials/,
        );
    });

    it('refuses the config file, which is a container but not a profile', () => {
        // The global settings file shares the container and has no Online block.
        const bare = file('revised', fixturePayload({ noCredentials: true }));
        rejects(() => replaceCredentials(bare, NEW));
    });
});

describe('fetchTemplate', () => {
    const response = (body: Uint8Array | string, init: { status?: number; type?: string } = {}) =>
        ({
            ok: (init.status ?? 200) < 400,
            status: init.status ?? 200,
            headers: new Headers({ 'content-type': init.type ?? 'application/octet-stream' }),
            arrayBuffer: async () => (typeof body === 'string' ? new TextEncoder().encode(body) : body).slice().buffer,
        }) as unknown as Response;
    const using = (r: Response | Error) =>
        vi.fn(async () => (r instanceof Error ? Promise.reject(r) : r)) as unknown as typeof fetch;

    it('returns the bytes of the base save', async () => {
        const bytes = fresh();
        const fetcher = using(response(bytes));
        expect(await fetchTemplate(fetcher)).toEqual(bytes);
        expect(fetcher).toHaveBeenCalledWith(TEMPLATE_URL, { credentials: 'omit' });
    });

    it('is null when the file is not deployed', async () => {
        expect(await fetchTemplate(using(response('nope', { status: 404 })))).toBeNull();
        expect(await fetchTemplate(using(response('boom', { status: 500 })))).toBeNull();
    });

    it('is null when a fallback page answers instead', async () => {
        expect(await fetchTemplate(using(response('<html></html>', { type: 'text/html; charset=utf-8' })))).toBeNull();
    });

    it('is null for an empty or oversized body', async () => {
        expect(await fetchTemplate(using(response(new Uint8Array())))).toBeNull();
        expect(await fetchTemplate(using(response(new Uint8Array(MAX_SAVE_BYTES + 1))))).toBeNull();
    });

    it('is null when the request fails', async () => {
        expect(await fetchTemplate(using(new TypeError('offline')))).toBeNull();
    });
});

describe('downloadBytes', () => {
    afterEach(() => vi.unstubAllGlobals());

    it('hands the bytes to the browser under the given name and cleans up', () => {
        const link: Record<string, unknown> = { click: vi.fn(), remove: vi.fn() };
        const body = { append: vi.fn() };
        const create = vi.fn(() => 'blob:x');
        const revoke = vi.fn();
        vi.stubGlobal('document', { createElement: vi.fn(() => link), body });
        vi.stubGlobal('URL', { createObjectURL: create, revokeObjectURL: revoke });

        downloadBytes(Uint8Array.of(1, 2, 3), '_61.sav');

        expect(link.href).toBe('blob:x');
        expect(link.download).toBe('_61.sav');
        expect(body.append).toHaveBeenCalledWith(link);
        expect(link.click).toHaveBeenCalledOnce();
        expect(link.remove).toHaveBeenCalledOnce();
        expect(revoke).toHaveBeenCalledWith('blob:x');
        const blob = (create.mock.calls[0] as unknown as [Blob])[0];
        expect(blob.size).toBe(3);
    });
});

describe('uploadNotice', () => {
    it('explains a Reloaded save coming back as retail', () => {
        expect(uploadNotice({ edition: 'retail', from: 'reloaded' })).toMatch(/Reloaded.*retail/);
    });

    it.each(['retail', 'revised'] as const)('says nothing for a %s save', (variant) => {
        expect(uploadNotice({ edition: variant, from: variant })).toBeNull();
    });
});

describe('SAVE_FOLDERS', () => {
    it('names a folder for each edition we write', () => {
        expect(Object.keys(SAVE_FOLDERS).sort()).toEqual(['retail', 'revised']);
        expect(SAVE_FOLDERS.retail).toContain('Split Second');
        expect(SAVE_FOLDERS.revised).toContain('Split Second');
    });
});
