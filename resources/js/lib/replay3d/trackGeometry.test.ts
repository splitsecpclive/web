import * as THREE from 'three';
import { describe, expect, it } from 'vitest';

import { branchPath } from '../tracks/branch';
import { downtownCentral } from '../tracks/downtown';
import { PINK_COLOUR, ROAD_COLOUR } from './palette';
import {
    applyColourMode,
    branchGeometry,
    branchMergeIndex,
    branchRange,
    joinHalfWidth,
    onRoad,
    paintAboveRoad,
    ribbonGeometry,
    roadAboveCars,
    roadMesh,
    setClosedRoadFade,
    trackHeightRange,
} from './trackGeometry';

const track = downtownCentral;
const { low, high } = trackHeightRange(track);
const range = branchRange(track)!;
const merge = branchMergeIndex(track);

/** The vertices of one ribbon row, as [left, right] pairs of numbers. */
function ring(geometry: THREE.BufferGeometry, row: number): number[][] {
    const position = geometry.getAttribute('position');
    return [0, 1].map((edge) => {
        const index = row * 2 + edge;
        return [position.getX(index), position.getY(index), position.getZ(index)];
    });
}

function centreOfRow(geometry: THREE.BufferGeometry, row: number): [number, number, number] {
    const [left, right] = ring(geometry, row);
    return [(left[0] + right[0]) / 2, (left[1] + right[1]) / 2, (left[2] + right[2]) / 2];
}

describe('branchRange', () => {
    it('leaves and rejoins the surveyed loop at the measured tiles', () => {
        expect(range).toEqual({ leave: 11, rejoin: 91 });
    });

    it('ends the drawn branch where it first reaches the rejoin tile', () => {
        expect(merge).toBe(237);
        const join = track.tiles.find((tile) => tile.place === 18 && tile.extra === 0)!;
        expect(Math.hypot(branchPath[merge].x - join.tx, branchPath[merge].z - join.tz)).toBeLessThanOrEqual(12);
        // The point before it is still out on the detour.
        expect(Math.hypot(branchPath[merge - 1].x - join.tx, branchPath[merge - 1].z - join.tz)).toBeGreaterThan(12);
    });
});

describe('trackHeightRange', () => {
    it('covers the main road and the branch', () => {
        const heights = [...track.centerline.map((point) => point.y), ...branchPath.map((point) => point.y)];
        expect(low).toBe(Math.min(...heights));
        expect(high).toBe(Math.max(...heights));
    });
});

describe('ribbonGeometry', () => {
    it('draws two vertices per centreline point, all finite', () => {
        const geometry = ribbonGeometry(track, low, high);
        const position = geometry.getAttribute('position');
        expect(position.count).toBe(track.centerline.length * 2);
        for (let index = 0; index < position.count; index += 1) {
            expect(Number.isFinite(position.getX(index))).toBe(true);
            expect(Number.isFinite(position.getY(index))).toBe(true);
            expect(Number.isFinite(position.getZ(index))).toBe(true);
        }
    });

    it('keeps the road at its surveyed width, mirrored into scene space', () => {
        const geometry = ribbonGeometry(track, low, high);
        const point = track.centerline[20];
        const centre = centreOfRow(geometry, 20);
        expect(centre[0]).toBeCloseTo(-point.x);
        expect(centre[1]).toBeCloseTo(point.y);
        expect(centre[2]).toBeCloseTo(-point.z);
        const [left, right] = ring(geometry, 20);
        const drawn = Math.hypot(left[0] - right[0], left[2] - right[2]) / 2;
        // Never wider than the surveyed half-width plus margin.
        expect(drawn).toBeLessThanOrEqual(Math.max(8, point.width) / 2 + 2 + 1e-6);
        expect(drawn).toBeGreaterThan(0);
    });

    it('paints suspect points pink in both colour sets', () => {
        const geometry = ribbonGeometry(track, low, high, undefined, undefined, new Set([3]));
        const base = geometry.userData.baseColours as number[];
        const heights = geometry.userData.heightColours as number[];
        // Six values per point: two edges, three channels.
        expect(base.slice(18, 24)).toEqual([...PINK_COLOUR, ...PINK_COLOUR]);
        expect(heights.slice(18, 24)).toEqual([...PINK_COLOUR, ...PINK_COLOUR]);
        expect(base.slice(0, 3)).toEqual([...ROAD_COLOUR]);
        expect(base.slice(6, 9)).toEqual([...ROAD_COLOUR]);
    });

    it('walks a range forward through the seam', () => {
        const last = track.centerline.length - 1;
        const geometry = ribbonGeometry(track, low, high, last, 3);
        expect(geometry.userData.order).toEqual([last, 0, 1, 2, 3]);
    });
});

describe('branchGeometry', () => {
    const geometry = branchGeometry(
        low,
        high,
        merge,
        { track, index: range.rejoin },
        joinHalfWidth(track, range.leave),
    );

    it('draws one row per branch point up to the merge', () => {
        expect(geometry.getAttribute('position').count).toBe((merge + 1) * 2);
    });

    it('starts on the first driven branch point', () => {
        const centre = centreOfRow(geometry, 0);
        expect(centre[0]).toBeCloseTo(-branchPath[0].x);
        expect(centre[1]).toBeCloseTo(branchPath[0].y + 0.06);
        expect(centre[2]).toBeCloseTo(-branchPath[0].z);
    });

    it('rejoins the main road with the same centre and width, so there is no seam', () => {
        const road = ribbonGeometry(track, low, high);
        const branch = ring(geometry, merge);
        const main = ring(road, range.rejoin);
        const branchCentre = centreOfRow(geometry, merge);
        const mainCentre = centreOfRow(road, range.rejoin);
        expect(branchCentre[0]).toBeCloseTo(mainCentre[0], 3);
        expect(branchCentre[2]).toBeCloseTo(mainCentre[2], 3);
        // The branch is lifted a few centimetres to stop the surfaces z-fighting.
        expect(branchCentre[1] - mainCentre[1]).toBeCloseTo(0.06, 4);
        // The branch turns onto the road's own cross-direction at the last
        // moment, so the edges line up as well as the centre.
        for (let edge = 0; edge < 2; edge += 1) {
            expect(Math.hypot(branch[edge][0] - main[edge][0], branch[edge][2] - main[edge][2])).toBeLessThan(0.01);
        }
    });

    it('is never wider than the measured half-width allows', () => {
        const position = geometry.getAttribute('position');
        for (let row = 0; row < merge + 1; row += 1) {
            const [left, right] = ring(geometry, row);
            const half = Math.hypot(left[0] - right[0], left[2] - right[2]) / 2;
            expect(Number.isFinite(half)).toBe(true);
            expect(half).toBeGreaterThan(0);
            // The join may pull it to the road's width; otherwise it follows the driven line.
            expect(half).toBeLessThanOrEqual(Math.max(joinHalfWidth(track, range.rejoin), 30));
        }
        expect(position.count).toBe((merge + 1) * 2);
    });
});

describe('onRoad', () => {
    it('accepts a centreline point and the branch, and rejects the void', () => {
        expect(onRoad(track, track.centerline[0].x, track.centerline[0].z)).toBe(true);
        expect(onRoad(track, branchPath[0].x, branchPath[0].z)).toBe(true);
        expect(onRoad(track, track.centerline[0].x + 1000, track.centerline[0].z + 1000)).toBe(false);
    });
});

describe('roadAboveCars', () => {
    const road = [
        { x: 0, y: 5, z: 0 },
        { x: 0, y: 5, z: 10 },
        { x: 0, y: 5, z: 20 },
    ];

    it('flags a point the road hovers over a car', () => {
        const suspect = roadAboveCars(road, [], [{ smoothed: [{ x: 0, y: 0, z: 5 }] }]);
        expect([...suspect]).toEqual([0]);
    });

    it('ignores a car at the same height, far away, or on the other route', () => {
        expect([...roadAboveCars(road, [], [{ smoothed: [{ x: 0, y: 4.5, z: 5 }] }])]).toEqual([]);
        expect([...roadAboveCars(road, [], [{ smoothed: [{ x: 100, y: 0, z: 5 }] }])]).toEqual([]);
        const other = [{ x: 5, z: 5 }];
        expect([...roadAboveCars(road, other, [{ smoothed: [{ x: 5, y: 0, z: 5 }] }])]).toEqual([]);
    });

    it('ignores a road many metres above: that is an overpass, not a bad road', () => {
        const high = road.map((point) => ({ ...point, y: 20 }));
        expect([...roadAboveCars(high, [], [{ smoothed: [{ x: 0, y: 0, z: 5 }] }])]).toEqual([]);
    });
});

describe('paintAboveRoad', () => {
    it('repaints suspect points pink and leaves the rest on the base colour', () => {
        const geometry = ribbonGeometry(track, low, high);
        paintAboveRoad(geometry, new Set([2]), ROAD_COLOUR, false);
        const base = geometry.userData.baseColours as number[];
        const heights = geometry.userData.heightColours as number[];
        expect(base.slice(12, 18)).toEqual([...PINK_COLOUR, ...PINK_COLOUR]);
        expect(heights.slice(12, 18)).toEqual([...PINK_COLOUR, ...PINK_COLOUR]);
        expect(base.slice(0, 3)).toEqual([...ROAD_COLOUR]);
        expect(geometry.getAttribute('color').count).toBe(track.centerline.length * 2);
    });
});

describe('roadMesh', () => {
    it('carries a lit and a flat material, both unfogged and double-sided', () => {
        const geometry = new THREE.BufferGeometry();
        const mesh = roadMesh(geometry);
        expect(mesh.geometry).toBe(geometry);
        expect(mesh.material).toBe(mesh.userData.standard);
        const standard = mesh.userData.standard as THREE.MeshStandardMaterial;
        const basic = mesh.userData.basic as THREE.MeshBasicMaterial;
        expect(standard.fog).toBe(false);
        expect(standard.side).toBe(THREE.DoubleSide);
        expect(basic.fog).toBe(false);
        expect(basic.side).toBe(THREE.DoubleSide);
        expect(basic.vertexColors).toBe(true);
    });
});

describe('applyColourMode', () => {
    it('swaps the attribute and the material together', () => {
        const geometry = new THREE.BufferGeometry();
        geometry.userData.baseColours = [1, 2, 3];
        geometry.userData.heightColours = [4, 5, 6];
        const standard = new THREE.MeshStandardMaterial();
        const basic = new THREE.MeshBasicMaterial();
        const mesh = new THREE.Mesh(geometry, standard);
        mesh.userData.standard = standard;
        mesh.userData.basic = basic;

        applyColourMode(mesh, true);
        expect(mesh.material).toBe(basic);
        expect(Array.from(geometry.getAttribute('color').array)).toEqual([4, 5, 6]);

        applyColourMode(mesh, false);
        expect(mesh.material).toBe(standard);
        expect(Array.from(geometry.getAttribute('color').array)).toEqual([1, 2, 3]);
    });
});

describe('setClosedRoadFade', () => {
    it('fades the old road only while the branch is open', () => {
        const standard = new THREE.MeshStandardMaterial();
        const basic = new THREE.MeshBasicMaterial();
        const mesh = new THREE.Mesh(new THREE.BufferGeometry(), standard);
        mesh.userData.standard = standard;
        mesh.userData.basic = basic;

        setClosedRoadFade(mesh, true);
        for (const material of [standard, basic]) {
            expect(material.transparent).toBe(true);
            expect(material.opacity).toBe(0.25);
            expect(material.depthWrite).toBe(false);
        }

        setClosedRoadFade(mesh, false);
        for (const material of [standard, basic]) {
            expect(material.transparent).toBe(false);
            expect(material.opacity).toBe(1);
            expect(material.depthWrite).toBe(true);
        }
    });
});
