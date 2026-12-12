/**
 * A decoded replay, as the viewer draws it and as the download saves it. The file holds only what
 * the viewer already receives: car frames, race events, players and the track. Never a packet, a
 * station URL or an address (the game server's raw `.race` files keep those, and are never served).
 */

export interface Player {
    pid: number;
    name: string;
    car: string | null;
}

export interface Frame {
    t: number;
    sender: number;
    car: number;
    x: number;
    y: number;
    z: number;
    steering: number;
    place: number;
    extra: number;
}

export interface ReplayEvent {
    t: number;
    kind: 'powerplay' | 'wreck' | 'reset' | 'takedown';
    car: number;
    by?: number;
}

export interface ReplayCar {
    number: number;
    object: number;
    /** The game that runs the car: its player's car or one of its AI cars. */
    sender: number;
    /** Who drives it, only when the games said so. */
    driver?: number;
    /** Known to be an AI car. */
    ai?: boolean;
    /** An AI car's driver, as the games picked them. */
    name?: string;
}

export interface Replay {
    /** The match's UUID; version 1 files carry their old sequential number as a string. */
    id: string;
    cell: number;
    /** The track byte from the tunnel, 0-14; null when the host never sent it. */
    track?: number | null;
    players: Player[];
    frames: Frame[];
    events?: ReplayEvent[];
    cars?: ReplayCar[];
}

/** What a downloaded file says it is (`src/http/handlers/replay.rs`). */
export const REPLAY_FORMAT = 'splitsecpclive-replay';
export const REPLAY_VERSION = 2;
/** Version 1 files carry the match's old sequential number instead of its UUID. */
const REPLAY_VERSION_LEGACY = 1;
/** Far more than a real race; a bigger file is not one of ours. */
export const MAX_REPLAY_BYTES = 100 * 1024 * 1024;

const KINDS = new Set(['powerplay', 'wreck', 'reset', 'takedown']);

export class ReplayFileError extends Error {}

const isObject = (value: unknown): value is Record<string, unknown> =>
    typeof value === 'object' && value !== null && !Array.isArray(value);

function number(value: unknown, what: string): number {
    if (typeof value !== 'number' || !Number.isFinite(value)) {
        throw new ReplayFileError(`The replay has a broken ${what}.`);
    }
    return value;
}

function list(value: unknown, what: string): unknown[] {
    if (value === undefined) return [];
    if (!Array.isArray(value)) throw new ReplayFileError(`The replay's ${what} are broken.`);
    return value;
}

function entry(value: unknown, what: string): Record<string, unknown> {
    if (!isObject(value)) throw new ReplayFileError(`The replay has a broken ${what}.`);
    return value;
}

/**
 * Reads a replay file chosen by the visitor. Everything is checked and copied field by field, so
 * the viewer gets exactly the shape it expects whatever the file holds.
 */
export function parseReplayFile(text: string): Replay {
    let data: unknown;
    try {
        data = JSON.parse(text);
    } catch {
        throw new ReplayFileError('That is not a replay file: it is not JSON.');
    }
    if (!isObject(data) || data.format !== REPLAY_FORMAT) {
        throw new ReplayFileError('That is not a splitsecpclive replay file.');
    }
    if (data.version !== REPLAY_VERSION && data.version !== REPLAY_VERSION_LEGACY) {
        throw new ReplayFileError('This replay file is from a newer version of the site.');
    }

    const track = data.track === null || data.track === undefined ? null : number(data.track, 'track');
    const players = list(data.players, 'players').map((value) => {
        const player = entry(value, 'player');
        return {
            pid: number(player.pid, 'player'),
            name: typeof player.name === 'string' ? player.name.slice(0, 64) : '?',
            car: typeof player.car === 'string' ? player.car.slice(0, 64) : null,
        };
    });
    const frames = list(data.frames, 'frames').map((value) => {
        const frame = entry(value, 'frame');
        return {
            t: number(frame.t, 'frame time'),
            sender: number(frame.sender, 'frame'),
            car: number(frame.car, 'frame'),
            x: number(frame.x, 'position'),
            y: number(frame.y, 'position'),
            z: number(frame.z, 'position'),
            steering: number(frame.steering, 'frame'),
            place: number(frame.place, 'frame'),
            extra: number(frame.extra, 'frame'),
        };
    });
    if (frames.length === 0) throw new ReplayFileError('This replay has no car positions to play.');
    const events = list(data.events, 'events').map((value) => {
        const event = entry(value, 'event');
        if (typeof event.kind !== 'string' || !KINDS.has(event.kind)) {
            throw new ReplayFileError('The replay has an unknown race event.');
        }
        return {
            t: number(event.t, 'event time'),
            kind: event.kind as ReplayEvent['kind'],
            car: number(event.car, 'event'),
            ...(event.by === undefined || event.by === null ? {} : { by: number(event.by, 'event') }),
        };
    });
    const cars = list(data.cars, 'cars').map((value) => {
        const car = entry(value, 'car');
        return {
            number: number(car.number, 'car'),
            object: number(car.object, 'car'),
            sender: number(car.sender, 'car'),
            ...(car.driver === undefined || car.driver === null ? {} : { driver: number(car.driver, 'car') }),
            ...(car.ai === true ? { ai: true } : {}),
            ...(typeof car.name === 'string' && car.name !== '' ? { name: car.name.slice(0, 64) } : {}),
        };
    });

    return {
        id:
            typeof data.id === 'string'
                ? data.id.slice(0, 64)
                : typeof data.id === 'number' && Number.isFinite(data.id)
                  ? String(data.id)
                  : '',
        cell: data.cell === undefined ? 512 : number(data.cell, 'cell size'),
        track,
        players,
        frames,
        events,
        cars,
    };
}
