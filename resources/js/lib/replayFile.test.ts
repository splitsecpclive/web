import { describe, expect, it } from 'vitest';

import { ReplayFileError, parseReplayFile } from './replayFile';

const FRAME = { t: 0, sender: 5000, car: 7, x: 1, y: 2, z: 3, steering: 127, place: 2, extra: 0 };

const file = (extra: Record<string, unknown> = {}) =>
    JSON.stringify({
        format: 'splitsecpclive-replay',
        version: 1,
        id: 12,
        cell: 512,
        track: 4,
        players: [{ pid: 5000, name: 'Racer_One', car: 'Musclecar_01' }],
        frames: [FRAME],
        events: [{ t: 5, kind: 'takedown', car: 1, by: 0 }],
        cars: [{ number: 0, object: 7, sender: 5000 }],
        ...extra,
    });

describe('parseReplayFile', () => {
    it('reads a downloaded replay', () => {
        const replay = parseReplayFile(file());
        expect(replay.id).toBe(12);
        expect(replay.track).toBe(4);
        expect(replay.frames).toEqual([FRAME]);
        expect(replay.events).toEqual([{ t: 5, kind: 'takedown', car: 1, by: 0 }]);
    });

    it('keeps only the fields the viewer uses', () => {
        const replay = parseReplayFile(
            file({ frames: [{ ...FRAME, packet: 'ff00' }], station: 'prudp:/address=1.2.3.4' }),
        );
        expect(replay.frames[0]).toEqual(FRAME);
        expect(JSON.stringify(replay)).not.toContain('1.2.3.4');
    });

    it.each([
        ['not JSON', 'nope'],
        ['another format', JSON.stringify({ format: 'other', version: 1 })],
        ['a newer version', file({ version: 2 })],
        ['no frames', file({ frames: [] })],
        ['a broken position', file({ frames: [{ ...FRAME, x: 'far' }] })],
        ['an unknown event', file({ events: [{ t: 0, kind: 'explode', car: 1 }] })],
    ])('refuses %s', (_, text) => {
        expect(() => parseReplayFile(text)).toThrow(ReplayFileError);
    });
});
