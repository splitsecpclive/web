import * as THREE from 'three';

import type { TrackModel } from '../tracks/downtown';
import type { WorldFrame } from './types';

/** How many curve samples are drawn between two replay frames. */
const TRAIL_SAMPLES = 6;

/** Splits a replay into its fixed number of laps at the start/finish tile. */
export function splitLaps(frames: WorldFrame[], track: TrackModel): WorldFrame[][] {
    const laps = Math.max(1, track.laps || 1);
    if (!frames.length) return [];
    if (laps === 1) return [frames];

    const start = track.tiles[0]?.place;
    if (start === undefined) return [frames];

    const starts: number[] = [];
    let inRun = false;
    for (let index = 0; index < frames.length; index += 1) {
        const isStart = frames[index].place === start;
        if (isStart && !inRun) starts.push(index);
        inRun = isStart;
    }

    // A car that starts on the line has an extra opening run of the start tile.
    const boundaries = frames[0].place === start ? starts.slice(1) : starts;
    const result: WorldFrame[][] = [];
    let begin = 0;
    for (let lap = 0; lap < laps; lap += 1) {
        const end = boundaries[lap] ?? frames.length;
        if (end > begin) result.push(frames.slice(begin, end));
        begin = end;
    }
    // Cars that start behind the line have more runs than the lap count; never
    // drop the rest of the race.
    if (begin < frames.length) result.push(frames.slice(begin));
    return result.length ? result : [frames];
}

/** Removes the tile-boundary and sample noise from a lap trail. */
export function smooth(frames: WorldFrame[]): WorldFrame[] {
    if (frames.length < 3) return frames;

    const median = frames.map((frame, index) => {
        // A held drift is the one place the raw line matters most: smoothing
        // over half a second rounds the slide off and makes the trail drift
        // away from the car. The packet's steering axis says when.
        if (Math.abs(frame.steering - 127) >= 55) return frame;
        const from = Math.max(0, index - 2);
        const to = Math.min(frames.length, index + 3);
        const xs: number[] = [];
        const ys: number[] = [];
        const zs: number[] = [];
        for (let i = from; i < to; i += 1) {
            if (Math.abs(frames[i].t - frame.t) > 5000) continue;
            xs.push(frames[i].x);
            ys.push(frames[i].y);
            zs.push(frames[i].z);
        }
        if (!xs.length) return frame;
        xs.sort((a, b) => a - b);
        ys.sort((a, b) => a - b);
        zs.sort((a, b) => a - b);
        return { ...frame, x: xs[xs.length >> 1], y: ys[ys.length >> 1], z: zs[zs.length >> 1] };
    });

    return median.map((frame, index) => {
        if (Math.abs(frame.steering - 127) >= 55) return frame;
        const from = Math.max(0, index - 1);
        const to = Math.min(median.length, index + 2);
        let x = 0;
        let y = 0;
        let z = 0;
        let count = 0;
        for (let i = from; i < to; i += 1) {
            if (Math.abs(median[i].t - frame.t) > 5000) continue;
            x += median[i].x;
            y += median[i].y;
            z += median[i].z;
            count += 1;
        }
        if (!count) return frame;
        return { ...frame, x: x / count, y: y / count, z: z / count };
    });
}

/** Index of the last frame at or before `time`, or -1. */
export function indexAt(frames: WorldFrame[], time: number): number {
    if (!frames.length || time < frames[0].t) return -1;
    let low = 0;
    let high = frames.length - 1;
    while (low < high) {
        const middle = (low + high + 1) >> 1;
        if (frames[middle].t <= time) low = middle;
        else high = middle - 1;
    }
    return low;
}

/** Uniform Catmull-Rom between `b` and `c`, with `a`/`d` as neighbours. */
export function catmull(a: number, b: number, c: number, d: number, t: number) {
    const t2 = t * t;
    const t3 = t2 * t;
    return 0.5 * (2 * b + (-a + c) * t + (2 * a - 5 * b + 4 * c - d) * t2 + (-a + 3 * b - 3 * c + d) * t3);
}

/** Interpolated position at `time`, or null outside the frames. */
export function positionAt(frames: WorldFrame[], time: number): THREE.Vector3 | null {
    const index = indexAt(frames, time);
    if (index < 0) return null;

    const frame = frames[index];
    const next = frames[index + 1] ?? null;
    if (!next) return new THREE.Vector3(-frame.x, frame.y + 1.2, -frame.z);

    const span = Math.max(1, next.t - frame.t);
    const ratio = Math.min(1, Math.max(0, (time - frame.t) / span));
    const before = frames[Math.max(0, index - 1)];
    const after = frames[Math.min(frames.length - 1, index + 2)];
    // Follow the same curve as the trail, so the marker cannot cut a corner
    // the line rounds (or lag a sample behind it).
    return new THREE.Vector3(
        -catmull(before.x, frame.x, next.x, after.x, ratio),
        catmull(before.y, frame.y, next.y, after.y, ratio) + 1.2,
        -catmull(before.z, frame.z, next.z, after.z, ratio),
    );
}

/** Unit travel direction at `index`, looking past stationary grid frames. */
export function velocityAt(frames: WorldFrame[], index: number): THREE.Vector2 | null {
    const current = frames[index];
    if (!current) return null;

    // A short lookahead: a long one points along the chord of the next corner
    // instead of where the car is actually going.
    for (let step = 1; step <= 12; step += 1) {
        const next = frames[index + step];
        if (!next) break;
        const vx = -(next.x - current.x);
        const vz = -(next.z - current.z);
        const length = Math.hypot(vx, vz);
        if (length > 0.5) return new THREE.Vector2(vx / length, vz / length);
    }

    for (let step = 1; step <= 12; step += 1) {
        const previous = frames[index - step];
        if (!previous) break;
        const vx = -(current.x - previous.x);
        const vz = -(current.z - previous.z);
        const length = Math.hypot(vx, vz);
        if (length > 0.5) return new THREE.Vector2(vx / length, vz / length);
    }

    return null;
}

/** How far `time` is from the frame at `index` towards the next one, 0 to 1. */
export function ratioAt(frames: WorldFrame[], index: number, time: number): number {
    const next = frames[index + 1];
    if (!next) return 0;
    return Math.min(1, Math.max(0, (time - frames[index].t) / Math.max(1, next.t - frames[index].t)));
}

/** Interpolates one of a car's per-frame numbers at `time`. */
export function numberAt(values: number[], frames: WorldFrame[], time: number): number | null {
    const index = indexAt(frames, time);
    if (index < 0 || index >= values.length) return null;
    const next = frames[index + 1];
    if (!next) return values[index];
    const span = Math.max(1, next.t - frames[index].t);
    const part = Math.min(1, Math.max(0, (time - frames[index].t) / span));
    return values[index] + ((values[index + 1] ?? values[index]) - values[index]) * part;
}

export function trailGeometry(frames: WorldFrame[]): {
    geometry: THREE.BufferGeometry;
    samples: number;
    curve: THREE.CatmullRomCurve3 | null;
} {
    const points = frames.map((frame) => new THREE.Vector3(-frame.x, frame.y + 1.2, -frame.z));
    const samples = points.length >= 3 ? TRAIL_SAMPLES : 1;
    const curve = points.length >= 3 ? new THREE.CatmullRomCurve3(points, false, 'centripetal') : null;
    const drawn = curve ? curve.getPoints((points.length - 1) * samples) : points;
    const positions = new Float32Array(drawn.length * 3);
    drawn.forEach((point, index) => {
        positions[index * 3] = point.x;
        positions[index * 3 + 1] = point.y;
        positions[index * 3 + 2] = point.z;
    });
    const geometry = new THREE.BufferGeometry();
    geometry.setAttribute('position', new THREE.BufferAttribute(positions, 3));
    geometry.setDrawRange(0, 0);
    return { geometry, samples, curve };
}
