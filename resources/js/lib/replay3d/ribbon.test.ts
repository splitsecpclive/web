import { describe, expect, it } from 'vitest';

import { branchPath } from '../tracks/branch';
import { buildRibbon, edgeLinePoints, normalAt, type RibbonRow } from './ribbon';

const colour = (value: number): [number, number, number] => [value, value, value];

function row(overrides: Partial<RibbonRow> = {}): RibbonRow {
    return { x: 0, y: 0, z: 0, half: 5, base: colour(0.1), height: colour(0.2), ...overrides };
}

/** Trim float noise so the expectations read like coordinates. */
function round(values: ArrayLike<number>): number[] {
    return Array.from(values, (value) => Math.round(value * 1e6) / 1e6 + 0);
}

describe('normalAt', () => {
    const square = [
        { x: 0, z: 0 },
        { x: 10, z: 0 },
        { x: 10, z: 10 },
        { x: 0, z: 10 },
    ];

    it('wraps across the seam of a closed road', () => {
        const { nx, nz } = normalAt(square, 0, true);
        expect(nx).toBeCloseTo(Math.SQRT1_2);
        expect(nz).toBeCloseTo(Math.SQRT1_2);
    });

    it('clamps at the ends of an open line', () => {
        const { nx, nz } = normalAt(square, 0, false);
        expect(Math.abs(nx)).toBe(0);
        expect(nz).toBe(1);
    });
});

describe('buildRibbon', () => {
    it('draws one quad between two rows, mirrored into scene space', () => {
        const geometry = buildRibbon([row(), row({ x: 10 })]);
        expect(round(geometry.getAttribute('position').array)).toEqual([0, 0, -5, 0, 0, 5, -10, 0, -5, -10, 0, 5]);
        expect(Array.from(geometry.index!.array)).toEqual([0, 3, 1, 0, 2, 3]);
    });

    it('banks the edges by the slope and lifts the whole row', () => {
        const geometry = buildRibbon([row({ y: 1, slope: 0.5, lift: 2 }), row({ x: 10, y: 1, slope: 0.5, lift: 2 })]);
        const position = round(geometry.getAttribute('position').array);
        // Left edge: 1 + 2 + 0.5 * 5, right edge: 1 + 2 - 0.5 * 5.
        expect([position[1], position[4]]).toEqual([5.5, 0.5]);
    });

    it('uses an explicit normal when the caller supplies one', () => {
        const geometry = buildRibbon([row({ nx: 1, nz: 0 }), row({ x: 10, nx: 1, nz: 0 })]);
        expect(round(geometry.getAttribute('position').array)).toEqual([-5, 0, 0, 5, 0, 0, -15, 0, 0, -5, 0, 0]);
    });

    it('keeps both colour sets and the source order on the geometry', () => {
        const geometry = buildRibbon([row({ base: [1, 2, 3], height: [4, 5, 6] })], [7]);
        expect(round(geometry.getAttribute('color').array)).toEqual([1, 2, 3, 1, 2, 3]);
        expect(geometry.userData.baseColours).toEqual([1, 2, 3, 1, 2, 3]);
        expect(geometry.userData.heightColours).toEqual([4, 5, 6, 4, 5, 6]);
        expect(geometry.userData.order).toEqual([7]);
        expect(geometry.userData.pointHeights).toEqual([[4, 5, 6]]);
    });

    it('keeps the geometry finite on the real branch', () => {
        const rows = branchPath.map((point) => row({ x: point.x, y: point.y, z: point.z, half: 7 }));
        const geometry = buildRibbon(rows);
        const position = geometry.getAttribute('position');
        for (let index = 0; index < position.count; index += 1) {
            expect(Number.isFinite(position.getX(index))).toBe(true);
            expect(Number.isFinite(position.getY(index))).toBe(true);
            expect(Number.isFinite(position.getZ(index))).toBe(true);
        }
    });
});

describe('edgeLinePoints', () => {
    const square = [
        { x: 0, y: 0, z: 0 },
        { x: 10, y: 0, z: 0 },
        { x: 10, y: 0, z: 10 },
        { x: 0, y: 0, z: 10 },
    ];

    it('offsets the line to the chosen side, in scene space', () => {
        const edge = edgeLinePoints(square, () => 2, 0.5, 1);
        expect(edge).toHaveLength(4);
        expect(edge[0].x).toBeCloseTo(-Math.SQRT2);
        expect(edge[0].y).toBe(0.5);
        expect(edge[0].z).toBeCloseTo(-Math.SQRT2);
    });
});
