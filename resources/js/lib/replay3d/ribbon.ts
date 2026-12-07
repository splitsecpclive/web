import * as THREE from 'three';

/**
 * One cross-section of a road ribbon, in the survey's own frame. The caller
 * decides where the row sits and how wide it is; this module only turns rows
 * into the strip the viewer draws.
 */
export interface RibbonRow {
    x: number;
    y: number;
    z: number;
    /** Distance from the centre to either edge. */
    half: number;
    /** How much lower the right edge is than the left, in metres. */
    slope?: number;
    /** Extra height above the centre, to keep two surfaces from z-fighting. */
    lift?: number;
    /** Unit normal across the road; derived from the rows when omitted. */
    nx?: number;
    nz?: number;
    base: [number, number, number];
    height: [number, number, number];
}

/** The normal across a road at a point, from the direction of travel. */
export function normalAt(points: { x: number; z: number }[], index: number, wrap: boolean): { nx: number; nz: number } {
    const before = points[wrap ? (index - 1 + points.length) % points.length : Math.max(0, index - 1)];
    const after = points[wrap ? (index + 1) % points.length : Math.min(points.length - 1, index + 1)];
    const dx = after.x - before.x;
    const dz = after.z - before.z;
    const length = Math.hypot(dx, dz) || 1;
    return { nx: -dz / length, nz: dx / length };
}

function upNormals(geometry: THREE.BufferGeometry) {
    const count = geometry.getAttribute('position').count;
    const normals = new Float32Array(count * 3);
    for (let index = 0; index < count; index += 1) normals[index * 3 + 1] = 1;
    geometry.setAttribute('normal', new THREE.BufferAttribute(normals, 3));
}

/**
 * A strip of road: two vertices per row, joined into one quad per pair of rows.
 * Both colour sets are kept on the geometry, so the viewer can switch between
 * the plain and height-map palettes without rebuilding it. `order` maps each
 * row back to the point it came from, which the pink repaint needs.
 */
export function buildRibbon(rows: RibbonRow[], order?: number[]): THREE.BufferGeometry {
    const positions: number[] = [];
    const indices: number[] = [];
    const baseColours: number[] = [];
    const heightColours: number[] = [];
    rows.forEach((row, index) => {
        const normal =
            row.nx !== undefined && row.nz !== undefined ? { nx: row.nx, nz: row.nz } : normalAt(rows, index, false);
        const slope = row.slope ?? 0;
        const lift = row.y + (row.lift ?? 0);
        positions.push(-(row.x + normal.nx * row.half), lift + slope * row.half, -(row.z + normal.nz * row.half));
        positions.push(-(row.x - normal.nx * row.half), lift - slope * row.half, -(row.z - normal.nz * row.half));
        for (let edge = 0; edge < 2; edge += 1) {
            baseColours.push(row.base[0], row.base[1], row.base[2]);
            heightColours.push(row.height[0], row.height[1], row.height[2]);
        }
    });
    for (let index = 0; index + 1 < rows.length; index += 1) {
        const a = index * 2;
        indices.push(a, a + 3, a + 1, a, a + 2, a + 3);
    }
    const geometry = new THREE.BufferGeometry();
    geometry.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
    geometry.setAttribute('color', new THREE.Float32BufferAttribute(baseColours, 3));
    geometry.userData.baseColours = baseColours;
    geometry.userData.heightColours = heightColours;
    geometry.userData.order = order ?? rows.map((_, index) => index);
    geometry.userData.pointHeights = rows.map((row) => row.height);
    geometry.setIndex(indices);
    upNormals(geometry);
    return geometry;
}

/** One side of the road as a line, for the surveyed road's outline. */
export function edgeLinePoints(
    points: { x: number; y: number; z: number }[],
    halfAt: (index: number) => number,
    lift: number,
    side: 1 | -1,
): THREE.Vector3[] {
    return points.map((point, index) => {
        const normal = normalAt(points, index, true);
        const half = halfAt(index) * side;
        return new THREE.Vector3(-(point.x + normal.nx * half), point.y + lift, -(point.z + normal.nz * half));
    });
}
