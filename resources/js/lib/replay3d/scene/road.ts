import * as THREE from 'three';

import type { TrackModel } from '../../tracks/downtown';
import { finishLineMesh } from '../finishLine';
import { edgeLinePoints } from '../ribbon';
import {
    applyColourMode,
    branchGeometry,
    branchMergeIndex,
    branchRange,
    joinHalfWidth,
    ribbonGeometry,
    roadMesh,
    trackHeightRange,
} from '../trackGeometry';
import type { Bounds } from './bounds';
import { tileMeshes } from './tileMeshes';

export interface RoadOptions {
    heightMap: boolean;
    showTiles: boolean;
    /** When the route change opens, if a car has taken it. */
    branch: { start: number } | null;
}

/** The surveyed road, and beside it the stretch a route change closes. */
function roadMeshes(model: TrackModel, heightMap: boolean) {
    const { low, high } = trackHeightRange(model);
    const range = branchRange(model);
    // The old road is its own mesh; the branch sits just above it where
    // they meet, so the branch covers it there.
    // The base road and the old road share their end rings exactly: the base
    // road runs from just before the join round to just after the leave, so
    // no hole opens at either end of the branch.
    const count = model.centerline.length;
    const ribbon = roadMesh(
        range
            ? ribbonGeometry(model, low, high, (range.rejoin - 2 + count) % count, (range.leave + 2) % count)
            : ribbonGeometry(model, low, high),
    );
    applyColourMode(ribbon, heightMap);
    // Inset by a couple of points at each end, so the old road
    // does not overlap the branch's blended stretch.
    const closedRoad = range
        ? roadMesh(ribbonGeometry(model, low, high, (range.leave + 2) % count, (range.rejoin - 2 + count) % count))
        : null;
    if (closedRoad) applyColourMode(closedRoad, heightMap);
    return { ribbon, closedRoad };
}

/** The road a route change opens. */
function branchMesh(model: TrackModel, heightMap: boolean): THREE.Mesh {
    const { low, high } = trackHeightRange(model);
    const range = branchRange(model);
    const mesh = roadMesh(
        branchGeometry(
            low,
            high,
            branchMergeIndex(model),
            range ? { track: model, index: range.rejoin } : undefined,
            range ? joinHalfWidth(model, range.leave) : undefined,
        ),
    );
    mesh.position.y = 0.06;
    applyColourMode(mesh, heightMap);
    return mesh;
}

/** The road's edges, the ground grid and the finish line. */
function scenery(model: TrackModel, { cx, cz, extent }: Bounds): THREE.Object3D[] {
    const edgeMaterial = new THREE.LineBasicMaterial({ color: 0x4f6b86 });
    const edges = ([-1, 1] as const).map((side) => {
        const points = edgeLinePoints(model.centerline, (index) => model.centerline[index].width / 2 + 2, 0.05, side);
        return new THREE.Line(new THREE.BufferGeometry().setFromPoints(points), edgeMaterial);
    });

    const grid = new THREE.GridHelper(extent * 1.6, 32, 0x1f2a36, 0x141c26);
    grid.position.set(cx, -0.2, cz);

    // Finish line: a checkerboard and gate across the road where the
    // centreline starts, which is the line the survey lap began at.
    const finishLine = finishLineMesh(model);
    return finishLine ? [...edges, grid, finishLine] : [...edges, grid];
}

/** Everything about one track model, put into `group`. */
export function buildRoad(group: THREE.Group, model: TrackModel, bounds: Bounds, options: RoadOptions) {
    const { ribbon, closedRoad } = roadMeshes(model, options.heightMap);
    group.add(ribbon);
    if (closedRoad) group.add(closedRoad);
    group.add(...scenery(model, bounds));

    const tiles = tileMeshes(model, options.showTiles);
    group.add(tiles.cells, tiles.quads, tiles.highlight);

    const branch = options.branch ? branchMesh(model, options.heightMap) : null;
    if (branch) group.add(branch);

    return { ribbon, closedRoad, branch, branchStart: options.branch?.start ?? 0, ...tiles };
}

export type Road = ReturnType<typeof buildRoad>;
