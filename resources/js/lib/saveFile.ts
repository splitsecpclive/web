// Game save files built or edited in the browser. Nothing here is sent anywhere: the game password
// is shown once on the dashboard and is not stored, so a save carrying it can only be made by the
// page that has it. The save format lives in @splitsecpclive/save-format.

import {
    applyUnlocks,
    decodeSave,
    encodePayload,
    filenameForProfile,
    keyOf,
    child,
    parseContainer,
    setOnlineCredentials,
    validateOnlineLogin,
    validateOnlinePassword,
    value,
    type Variant,
} from '@splitsecpclive/save-format';

/** Where the unmodified base save for a new profile is served from. */
export const TEMPLATE_URL = '/saves/fresh.sav';

/** A real save is about 57 kB; anything much larger is not one. */
export const MAX_SAVE_BYTES = 1024 * 1024;

/** The two games that can be saved for: Steam retail (XOR-encrypted) and Revised (plain). */
export type Edition = 'retail' | 'revised';

export class SaveFileError extends Error {
    constructor(message: string) {
        super(message);
        this.name = 'SaveFileError';
    }
}

export interface Credentials {
    login: string;
    password: string;
}

export interface SaveResult {
    bytes: Uint8Array;
    /** `_<hex of the name>.sav`, which is how the game finds a profile. */
    filename: string;
    edition: Edition;
}

/** The first problem with the credentials, in words for the page, or null. */
export function credentialProblem({ login, password }: Credentials): string | null {
    const loginProblem = validateOnlineLogin(login);
    if (loginProblem) return `Game account name: ${loginProblem}`;
    const passwordProblem = validateOnlinePassword(password);
    if (passwordProblem) return `Game password: ${passwordProblem}`;
    return null;
}

/** The name of the file the game looks for: the account name, as hex. */
export function saveFilename(login: string): string {
    return filenameForProfile(login);
}

const toEdition = (variant: Variant): Edition => (variant === 'revised' ? 'revised' : 'retail');

function decode(bytes: Uint8Array, what: string) {
    if (bytes.length === 0) throw new SaveFileError(`${what} is empty.`);
    if (bytes.length > MAX_SAVE_BYTES) throw new SaveFileError(`${what} is too large to be a Split/Second save.`);
    try {
        return decodeSave(bytes);
    } catch {
        throw new SaveFileError(`${what} is not a Split/Second save (Steam, Revised or Reloaded).`);
    }
}

/** The credentials a payload holds, to check what was written. Never shown or logged. */
function stored(payload: Uint8Array): Credentials | null {
    const online = child(parseContainer(payload).root, keyOf('Online'));
    const rv = online ? child(online, keyOf('RVData')) : undefined;
    const login = rv ? value(rv, keyOf('RVLogin')) : undefined;
    const password = rv ? value(rv, keyOf('RVPassword')) : undefined;
    if (!login || !password) return null;
    return { login: String(login.value), password: String(password.value) };
}

/** Writes the credentials, and proves by reading them back that the result is what was asked for. */
function withCredentials(payload: Uint8Array, credentials: Credentials): Uint8Array {
    let edited: Uint8Array;
    try {
        edited = setOnlineCredentials(payload, credentials);
    } catch {
        throw new SaveFileError('This save has no place for online credentials, so it cannot be used.');
    }
    const back = stored(edited);
    if (!back || back.login !== credentials.login || back.password !== credentials.password) {
        throw new SaveFileError('The credentials could not be written into the save.');
    }
    return edited;
}

/**
 * A new profile: the unmodified base save with every singleplayer unlock (the whole season and
 * every car, but not the quick-play block, which crashes the retail game) and the credentials.
 */
export function buildSave(
    template: Uint8Array,
    credentials: Credentials,
    options: { edition?: Edition; unlockAll?: boolean } = {},
): SaveResult {
    const problem = credentialProblem(credentials);
    if (problem) throw new SaveFileError(problem);
    const edition = options.edition ?? 'retail';
    const { payload } = decode(template, 'The base save');

    const unlocked =
        options.unlockAll === false
            ? payload
            : applyUnlocks(payload, { story: true, quickPlay: false, extras: true }).payload;
    const edited = withCredentials(unlocked, credentials);
    return { bytes: encodePayload(edition, edited), filename: saveFilename(credentials.login), edition };
}

/**
 * Someone's own save with only the online credentials replaced. Progress, settings and everything
 * else are kept. Reloaded saves come back as retail, as the library never writes Reloaded.
 */
export function replaceCredentials(file: Uint8Array, credentials: Credentials): SaveResult & { from: Variant } {
    const problem = credentialProblem(credentials);
    if (problem) throw new SaveFileError(problem);
    const { variant, payload } = decode(file, 'That file');
    const edited = withCredentials(payload, credentials);
    const edition = toEdition(variant);
    return { bytes: encodePayload(edition, edited), filename: saveFilename(credentials.login), edition, from: variant };
}

/** Where each game keeps its profiles, for the page. */
export const SAVE_FOLDERS: Record<Edition, string> = {
    retail: 'Documents\\Disney Interactive Studios\\Split Second\\',
    revised: '~/Documents/Disney Interactive Studios/Split Second/',
};

/** What to tell the player about an upload, beyond the file they get back. */
export function uploadNotice(result: { edition: Edition; from: Variant }): string | null {
    if (result.from === 'reloaded') {
        return 'This was a Reloaded save. It is returned as a Steam retail save, the edition the game writes.';
    }
    return null;
}

/** Starts a browser download of the bytes. */
export function downloadBytes(bytes: Uint8Array, filename: string): void {
    const url = URL.createObjectURL(new Blob([bytes as BlobPart], { type: 'application/octet-stream' }));
    const link = Object.assign(document.createElement('a'), { href: url, download: filename });
    document.body.append(link);
    link.click();
    link.remove();
    URL.revokeObjectURL(url);
}

/** The base save, or null when none is deployed. */
export async function fetchTemplate(fetcher: typeof fetch = fetch): Promise<Uint8Array | null> {
    try {
        const response = await fetcher(TEMPLATE_URL, { credentials: 'omit' });
        if (!response.ok) return null;
        const type = response.headers.get('content-type') ?? '';
        // A single-page fallback answers 200 with HTML for a missing file.
        if (type.includes('text/html')) return null;
        const bytes = new Uint8Array(await response.arrayBuffer());
        return bytes.length > 0 && bytes.length <= MAX_SAVE_BYTES ? bytes : null;
    } catch {
        return null;
    }
}
