import type { TrackModel } from '../tracks/downtown';
import type { WorldFrame } from './types';

export interface Centreline {
    points: { x: number; z: number }[];
    arc: number[];
    length: number;
}

/** The centreline with its cumulative arc length, for ranking the cars. */
export function centrelineOf(track: TrackModel): Centreline {
    const points = track.centerline.map((point) => ({ x: point.x, z: point.z }));
    if (!points.length) return { points, arc: [], length: 0 };

    const arc = [0];
    for (let index = 1; index < points.length; index += 1) {
        arc.push(
            arc[index - 1] + Math.hypot(points[index].x - points[index - 1].x, points[index].z - points[index - 1].z),
        );
    }
    const first = points[0];
    const last = points[points.length - 1];
    const length = arc[arc.length - 1] + Math.hypot(first.x - last.x, first.z - last.z);
    return { points, arc, length };
}

/** The centreline point nearest to a position, looking `span` points either side of `hint`. */
function nearestPoint({ points }: Centreline, x: number, z: number, hint: number, span: number): number {
    const count = points.length;
    let best = hint;
    let bestDistance = Number.POSITIVE_INFINITY;
    for (let step = -span; step <= span; step += 1) {
        const index = (((hint + step) % count) + count) % count;
        const distance = Math.hypot(points[index].x - x, points[index].z - z);
        if (distance < bestDistance) {
            bestDistance = distance;
            best = index;
        }
    }
    return best;
}

/** Distance along the lap, measured on the two segments that touch the nearest point. */
function arcAt({ points, arc, length }: Centreline, x: number, z: number, index: number): number {
    const count = points.length;
    let value = arc[index];
    let nearestDistance = Number.POSITIVE_INFINITY;
    for (const base of [(index - 1 + count) % count, index]) {
        const next = (base + 1) % count;
        const start = points[base];
        const end = points[next];
        const dx = end.x - start.x;
        const dz = end.z - start.z;
        const square = dx * dx + dz * dz;
        if (square === 0) continue;
        const part = Math.min(1, Math.max(0, ((x - start.x) * dx + (z - start.z) * dz) / square));
        const distance = Math.hypot(x - (start.x + dx * part), z - (start.z + dz * part));
        if (distance < nearestDistance) {
            nearestDistance = distance;
            const from = arc[base];
            const to = next === 0 ? length : arc[next];
            value = from + (to - from) * part;
        }
    }
    return value;
}

/**
 * How far along the race each frame is, in metres. The lap comes from the
 * matched tile index wrapping past the start tile, not from the arc: the arc
 * jumps at every tile change, so a car standing still near the line used to
 * gain laps. A car waiting on the grid behind the line starts at a small
 * negative value, not almost a lap ahead.
 */
export function progressOf(frames: WorldFrame[], centre: Centreline, tiles: number): number[] {
    const { points, length } = centre;
    const count = points.length;
    if (!count || !length || !frames.length) return frames.map(() => 0);

    const out: number[] = [];
    let index = nearestPoint(centre, frames[0].x, frames[0].z, 0, count);
    let lap = 0;
    let previousTile: number | null = null;
    let first = true;
    for (const frame of frames) {
        index = nearestPoint(centre, frame.x, frame.z, index, 12);
        // A reset leaves the car far from the last point; look at the whole lap.
        if (Math.hypot(points[index].x - frame.x, points[index].z - frame.z) > 80) {
            index = nearestPoint(centre, frame.x, frame.z, 0, count);
        }
        if (frame.tile !== null) {
            if (first) {
                // A car on the grid behind the line is on the lap before the first.
                lap = frame.tile > tiles * 0.6 ? -1 : 0;
                first = false;
            } else if (previousTile !== null && previousTile > tiles * 0.6 && frame.tile < tiles * 0.4) {
                lap += 1;
            }
            previousTile = frame.tile;
        }
        let value = arcAt(centre, frame.x, frame.z, index);
        // Near the seam the projection can land on the wrong end of the lap: the
        // car is 20 m behind the line but the nearest centreline point is 20 m
        // after it. Take the copy of the arc nearest the tile the car reported.
        if (frame.tile !== null && tiles > 0) {
            const expected = (frame.tile / tiles) * length;
            value += Math.round((expected - value) / length) * length;
        }
        out.push(lap * length + value);
    }
    return out;
}
