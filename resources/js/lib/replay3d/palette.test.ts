import { describe, expect, it } from 'vitest';

import { PINK_COLOUR, ROAD_COLOUR, heightRamp } from './palette';

describe('heightRamp', () => {
    it('clamps to the ends of the range', () => {
        expect(heightRamp(-100, 0, 10)).toEqual(heightRamp(0, 0, 10));
        expect(heightRamp(100, 0, 10)).toEqual(heightRamp(10, 0, 10));
    });

    it('moves from blue at the bottom to red at the top', () => {
        const low = heightRamp(0, 0, 10);
        const high = heightRamp(10, 0, 10);
        expect(low[2]).toBeGreaterThan(low[0]);
        expect(high[0]).toBeGreaterThan(high[2]);
    });

    it('never leaves the 0-1 colour range', () => {
        for (let value = -5; value <= 15; value += 0.5) {
            for (const channel of heightRamp(value, 0, 10)) {
                expect(channel).toBeGreaterThanOrEqual(0);
                expect(channel).toBeLessThanOrEqual(1);
            }
        }
    });

    it('survives a flat road without dividing by zero', () => {
        expect(heightRamp(3, 3, 3).every((channel) => Number.isFinite(channel))).toBe(true);
    });
});

describe('road colours', () => {
    it('keeps the road and the warning colour distinct', () => {
        expect(ROAD_COLOUR).not.toEqual(PINK_COLOUR);
        expect(ROAD_COLOUR.every((channel) => channel < 0.5)).toBe(true);
        expect(PINK_COLOUR[0]).toBeGreaterThan(0.9);
    });
});
