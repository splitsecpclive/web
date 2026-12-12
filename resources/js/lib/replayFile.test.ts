import { describe, expect, it } from 'vitest';

import schema from '../../schemas/replay-v2.json';
import { REPLAY_FORMAT, REPLAY_VERSION, ReplayFileError, parseReplayFile } from './replayFile';

const FRAME = {
    t: 0,
    sender: 5000,
    car: 7,
    x: 1,
    y: 2,
    z: 3,
    steering: 127,
    place: 2,
    extra: 0,
};

const ID = '123e4567-e89b-42d3-a456-426614174000';

const file = (extra: Record<string, unknown> = {}) =>
    JSON.stringify({
        format: 'splitsecpclive-replay',
        version: 2,
        id: ID,
        cell: 512,
        track: 4,
        players: [{ pid: 5000, name: 'Racer_One', car: 'Musclecar_01' }],
        frames: [FRAME],
        events: [{ t: 5, kind: 'takedown', car: 1, by: 0 }],
        cars: [{ number: 0, object: 7, sender: 5000 }],
        ...extra,
    });

describe('the replay schema', () => {
    it('is the version and format the reader opens', () => {
        expect(schema.properties.format.const).toBe(REPLAY_FORMAT);
        expect(schema.properties.version.const).toBe(REPLAY_VERSION);
    });

    it('requires only what a downloaded file has', () => {
        const sample = JSON.parse(file()) as Record<string, unknown>;
        for (const key of schema.required) expect(sample).toHaveProperty(key);
        for (const key of schema.properties.frames.items.required) expect(FRAME).toHaveProperty(key);
    });
});

describe('parseReplayFile', () => {
    it('opens a file that carries its schema', () => {
        expect(parseReplayFile(file({ schema })).id).toBe(ID);
    });

    it('reads a downloaded replay', () => {
        const replay = parseReplayFile(file());
        expect(replay.id).toBe(ID);
        expect(replay.track).toBe(4);
        expect(replay.frames).toEqual([FRAME]);
        expect(replay.events).toEqual([{ t: 5, kind: 'takedown', car: 1, by: 0 }]);
    });

    it('still opens a version 1 file with a numeric id', () => {
        expect(parseReplayFile(file({ version: 1, id: 12 })).id).toBe('12');
    });

    it('keeps who drives a car only when the file says so', () => {
        const replay = parseReplayFile(
            file({
                cars: [
                    { number: 0, object: 7, sender: 5000, driver: 5000, ai: false },
                    { number: 2, object: 8, sender: 5000, ai: true },
                    { number: 4, object: 9, sender: 5000 },
                ],
            }),
        );
        expect(replay.cars).toEqual([
            { number: 0, object: 7, sender: 5000, driver: 5000 },
            { number: 2, object: 8, sender: 5000, ai: true },
            { number: 4, object: 9, sender: 5000 },
        ]);
    });

    it("keeps an AI car's driver name when the file has one", () => {
        const replay = parseReplayFile(
            file({
                cars: [
                    { number: 2, object: 8, sender: 5000, ai: true, name: 'PATEL' },
                    { number: 3, object: 9, sender: 5001, ai: true, name: '' },
                    { number: 4, object: 10, sender: 5000, ai: true, name: 7 },
                ],
            }),
        );
        expect(replay.cars).toEqual([
            { number: 2, object: 8, sender: 5000, ai: true, name: 'PATEL' },
            { number: 3, object: 9, sender: 5001, ai: true },
            { number: 4, object: 10, sender: 5000, ai: true },
        ]);
    });

    it('keeps only the fields the viewer uses', () => {
        const replay = parseReplayFile(
            file({
                frames: [{ ...FRAME, packet: 'ff00' }],
                station: 'prudp:/address=1.2.3.4',
            }),
        );
        expect(replay.frames[0]).toEqual(FRAME);
        expect(JSON.stringify(replay)).not.toContain('1.2.3.4');
    });

    it.each([
        ['not JSON', 'nope'],
        ['another format', JSON.stringify({ format: 'other', version: 1 })],
        ['a newer version', file({ version: 3 })],
        ['no frames', file({ frames: [] })],
        ['a broken position', file({ frames: [{ ...FRAME, x: 'far' }] })],
        ['an unknown event', file({ events: [{ t: 0, kind: 'explode', car: 1 }] })],
    ])('refuses %s', (_, text) => {
        expect(() => parseReplayFile(text)).toThrow(ReplayFileError);
    });
});
