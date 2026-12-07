import { describe, expect, it } from 'vitest';

import { downtownCentral } from '../tracks/downtown';
import { finishLineMesh } from './finishLine';

describe('finishLineMesh', () => {
    it('is null without a centreline', () => {
        expect(finishLineMesh({ ...downtownCentral, centerline: [] })).toBeNull();
    });

    it('draws a checkered strip and a gate across the start line', () => {
        const mesh = finishLineMesh(downtownCentral);
        expect(mesh).not.toBeNull();
        const geometry = mesh!.geometry;
        const position = geometry.getAttribute('position');
        const colour = geometry.getAttribute('color');
        // 8x4 ground squares plus an 8x6 banner, six vertices each.
        expect(position.count).toBe((8 * 4 + 8 * 6) * 6);
        expect(colour.count).toBe(position.count);

        const start = downtownCentral.centerline[0];
        for (let index = 0; index < position.count; index += 1) {
            expect(Number.isFinite(position.getX(index))).toBe(true);
            expect(position.getZ(index)).toBeLessThanOrEqual(-start.z + 30);
            expect(position.getY(index)).toBeGreaterThan(start.y);
        }

        // The squares alternate white and near-black.
        const shades = new Set<number>();
        for (let index = 0; index < colour.count; index += 1) shades.add(Number(colour.getX(index).toFixed(2)));
        expect([...shades].sort((a, b) => a - b)).toEqual([0.07, 1]);
        expect(mesh!.renderOrder).toBe(3);
    });

    it('spans wider than the road so both edges are visible', () => {
        const mesh = finishLineMesh(downtownCentral)!;
        const position = mesh.geometry.getAttribute('position');
        const start = downtownCentral.centerline[0];
        let widest = 0;
        for (let index = 0; index < position.count; index += 1) {
            widest = Math.max(widest, Math.hypot(position.getX(index) + start.x, position.getZ(index) + start.z));
        }
        expect(widest).toBeGreaterThanOrEqual(20);
    });
});
