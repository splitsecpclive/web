import * as THREE from 'three';

import type { TrackModel } from '../tracks/downtown';

/**
 * The finish line: a checkerboard across the road where the centreline starts,
 * which is the line the survey lap crossed, plus a gate above it so the line
 * can be spotted at the default zoom.
 */
export function finishLineMesh(track: TrackModel): THREE.Mesh | null {
    const start = track.centerline[0];
    if (!start) return null;
    const ahead = track.centerline[1] ?? start;
    const along = Math.hypot(ahead.x - start.x, ahead.z - start.z) || 1;
    const ux = (ahead.x - start.x) / along;
    const uz = (ahead.z - start.z) / along;
    const nx = -uz;
    const nz = ux;
    const half = Math.max(20, start.width / 2 + 15);
    const depth = 16;
    const corner = (sideSign: number, alongSign: number): [number, number, number] => [
        -(start.x + nx * half * sideSign + ux * (depth / 2) * alongSign),
        start.y + 0.8,
        -(start.z + nz * half * sideSign + uz * (depth / 2) * alongSign),
    ];

    const columns = 8;
    const rows = 4;
    const positions: number[] = [];
    const colours: number[] = [];
    const pushQuad = (quad: [number, number, number][], shade: number) => {
        for (const point of [quad[0], quad[1], quad[2], quad[0], quad[2], quad[3]]) {
            positions.push(point[0], point[1], point[2]);
            colours.push(shade, shade, shade);
        }
    };

    // The squares are geometry, not a texture: crisp at any zoom and impossible
    // for the canvas to come out blank.
    for (let column = 0; column < columns; column += 1) {
        for (let row = 0; row < rows; row += 1) {
            const s0 = -1 + (2 * column) / columns;
            const s1 = -1 + (2 * (column + 1)) / columns;
            const a0 = -1 + (2 * row) / rows;
            const a1 = -1 + (2 * (row + 1)) / rows;
            const shade = (column + row) % 2 === 0 ? 1 : 0.07;
            pushQuad([corner(s0, a0), corner(s1, a0), corner(s1, a1), corner(s0, a1)], shade);
        }
    }

    // A banner over the road as well: a flat strip this far out is only a few
    // pixels, the gate is what can be spotted at the default zoom.
    const bannerHeight = 24;
    const bannerRows = 6;
    const banner = (side: number, up: number): [number, number, number] => [
        -(start.x + nx * half * side),
        start.y + 1 + up * bannerHeight,
        -(start.z + nz * half * side),
    ];
    for (let column = 0; column < columns; column += 1) {
        for (let row = 0; row < bannerRows; row += 1) {
            const s0 = -1 + (2 * column) / columns;
            const s1 = -1 + (2 * (column + 1)) / columns;
            const h0 = row / bannerRows;
            const h1 = (row + 1) / bannerRows;
            const shade = (column + row) % 2 === 0 ? 1 : 0.07;
            pushQuad([banner(s0, h0), banner(s1, h0), banner(s1, h1), banner(s0, h1)], shade);
        }
    }

    const geometry = new THREE.BufferGeometry();
    geometry.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
    geometry.setAttribute('color', new THREE.Float32BufferAttribute(colours, 3));
    const mesh = new THREE.Mesh(geometry, new THREE.MeshBasicMaterial({ vertexColors: true, side: THREE.DoubleSide }));
    mesh.renderOrder = 3;
    return mesh;
}
