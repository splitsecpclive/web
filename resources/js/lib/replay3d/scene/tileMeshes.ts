import * as THREE from 'three';

import type { TrackModel } from '../../tracks/downtown';
import { buildTileOverlay } from '../tileOverlay';

/**
 * Tile cells: a band of road from each tile's crossing to the next one,
 * drawn as a quad and tinted alternately. The game only sends a tile id
 * and the position inside that tile's frame — no bounds, no shape — so
 * the crossing line is measured against the road it belongs to.
 */
export function tileMeshes(model: TrackModel, visible: boolean) {
    const overlay = buildTileOverlay(model);
    const cellGeometry = new THREE.BufferGeometry();
    cellGeometry.setAttribute('position', new THREE.Float32BufferAttribute(overlay.ticks, 3));
    const cells = new THREE.LineSegments(
        cellGeometry,
        new THREE.LineBasicMaterial({ color: 0x4a6f96, transparent: true, opacity: 0.85 }),
    );
    cells.visible = visible;

    const positions: number[] = [];
    const colours: number[] = [];
    for (const band of overlay.bands) {
        const tint = [band.shade * 0.8, band.shade, band.shade * 1.35];
        const [a, b, c, d] = band.corners;
        for (const corner of [a, b, c, a, c, d]) {
            positions.push(corner[0], corner[1], corner[2]);
            colours.push(...tint);
        }
    }
    const quadGeometry = new THREE.BufferGeometry();
    quadGeometry.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
    quadGeometry.setAttribute('color', new THREE.Float32BufferAttribute(colours, 3));
    const quads = new THREE.Mesh(
        quadGeometry,
        new THREE.MeshBasicMaterial({
            vertexColors: true,
            transparent: true,
            opacity: 0.5,
            depthWrite: false,
            side: THREE.DoubleSide,
        }),
    );
    quads.visible = visible;
    quads.renderOrder = 4;

    const highlightGeometry = new THREE.BufferGeometry();
    highlightGeometry.setAttribute(
        'position',
        new THREE.Float32BufferAttribute(
            Array.from({ length: 18 }, () => 0),
            3,
        ),
    );
    const highlight = new THREE.Mesh(
        highlightGeometry,
        new THREE.MeshBasicMaterial({
            color: 0x3f8fbf,
            transparent: true,
            opacity: 0.55,
            depthWrite: false,
            side: THREE.DoubleSide,
        }),
    );
    highlight.visible = false;
    highlight.renderOrder = 6;

    return { overlay, cells, quads, highlight };
}
