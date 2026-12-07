import { describe, expect, it } from 'vitest';

import { downtownCentral } from '../tracks/downtown';
import { bandCorners, buildTileOverlay, type TileHit } from './tileOverlay';

const overlay = buildTileOverlay(downtownCentral);

/** A bare tile, for checking the band maths without the whole track. */
function hit(tx: number, tz: number): TileHit {
    return { place: 1, extra: 0, tx, ty: 0, tz, nx: 0, nz: 1, next: null };
}

describe('bandCorners', () => {
    it('spans the overlay width at both tiles, in scene space', () => {
        // The first tile sits at z=0, the second at z=10, both across z.
        const corners = bandCorners(hit(0, 0), hit(0, 10));
        const scene = corners.map(([x, y, z]) => [x + 0, y, z + 0]);
        expect(scene).toEqual([
            [0, 1.4, -13],
            [0, 1.4, 13],
            [0, 1.4, 3],
            [0, 1.4, -23],
        ]);
    });
});

describe('buildTileOverlay', () => {
    it('has one hit per main tile plus the branch extras', () => {
        const main = overlay.hits.filter((tile) => tile.index !== undefined);
        expect(main).toHaveLength(downtownCentral.tiles.length);
        expect(overlay.hits.length).toBeGreaterThan(downtownCentral.tiles.length);
        const keys = overlay.hits.map((tile) => `${tile.place}:${tile.extra}`);
        expect(new Set(keys).size).toBe(keys.length);
    });

    it('draws a tick for every hit', () => {
        expect(overlay.ticks).toHaveLength(overlay.hits.length * 6);
        expect(overlay.ticks.every((value) => Number.isFinite(value))).toBe(true);
    });

    it('links every main tile to the next in the table', () => {
        const main = overlay.hits.filter((tile) => tile.index !== undefined);
        main.forEach((tile, index) => {
            expect(tile.next).toBe(main[index + 1] ?? main[index - 1] ?? null);
        });
    });

    it('gives the branch extras a neighbour along the branch', () => {
        const extra = overlay.hits.find((tile) => tile.place === 231 && tile.extra === 0);
        expect(extra).toBeDefined();
        expect(extra!.index).toBeUndefined();
        expect(extra!.next).not.toBeNull();
    });

    it('keeps every band finite, shaded and short enough not to cut the map', () => {
        expect(overlay.bands.length).toBeGreaterThan(0);
        for (const band of overlay.bands) {
            expect([0.13, 0.2]).toContain(band.shade);
            const [start, , , end] = band.corners;
            for (const corner of band.corners) {
                expect(corner.every((value) => Number.isFinite(value))).toBe(true);
            }
            const length = Math.hypot(start[0] - end[0], start[2] - end[2]);
            expect(length).toBeGreaterThan(0);
            expect(length).toBeLessThanOrEqual(80 + 1e-6);
        }
    });
});
