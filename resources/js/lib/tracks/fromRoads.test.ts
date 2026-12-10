import { describe, expect, it } from 'vitest';

import { modelFromRoads } from './fromRoads';
import type { RoadMap } from './fromRoads';

const node = (id: number, x: number, confidence = 0.4) => ({
    node: id,
    samples: 10,
    origin: [x, 0, 0] as [number, number, number],
    a: [x, 0, -7] as [number, number, number],
    b: [x, 0, 7] as [number, number, number],
    confidence,
    provisional: true,
    measured: false,
});

const roads: RoadMap = {
    track: 7,
    matches: 1,
    nodes: [node(53, 0), node(54, 100), node(55, 200), node(300, 500)],
    links: [
        [53, 54, 2],
        [54, 55, 1],
    ],
    confidence: 0.4,
};

describe('modelFromRoads', () => {
    it('walks the road from the node the race starts on and keeps every node as a tile', () => {
        const learned = modelFromRoads(roads, 'Power Plant', [{ place: 54, extra: 0 }])!;
        expect(learned.model.tiles.map((t) => t.place)).toEqual([54, 55, 53, 300 & 0xff]);
        expect(learned.model.tiles[3].extra).toBe(1);
        expect(learned.model.centerline).toHaveLength(2);
        expect(learned.model.centerline[0].width).toBeCloseTo(14);
        expect(learned.confidence).toBe(0.4);
    });

    it('falls back to the first node and gives up on an empty map', () => {
        expect(modelFromRoads(roads, undefined, [])!.model.tiles[0].place).toBe(53);
        expect(modelFromRoads({ ...roads, nodes: [] }, 'x', [])).toBeNull();
    });
});
