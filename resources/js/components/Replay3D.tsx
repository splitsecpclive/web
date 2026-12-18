import { useEffect, useMemo, useRef, useState } from 'react';
import * as THREE from 'three';

import { finishLineMesh } from '../lib/replay3d/finishLine';
import { ROAD_COLOUR, heightRamp } from '../lib/replay3d/palette';
import { edgeLinePoints } from '../lib/replay3d/ribbon';
import { bandCorners, buildTileOverlay, type BandCorners, type TileHit } from '../lib/replay3d/tileOverlay';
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
} from '../lib/replay3d/trackGeometry';
import { branchPath } from '../lib/tracks/branch';
import { downtownExtras } from '../lib/tracks/downtownExtras';
import type { TrackModel } from '../lib/tracks/downtown';

export interface Replay3DFrame {
    t: number;
    x: number;
    y: number;
    z: number;
    place: number;
    extra: number;
    /** The game's steering axis: 127 is straight, 0 and 254 full lock. */
    steering?: number;
}

export interface Replay3DCar {
    key: string;
    name: string;
    color: string;
    /** The game's car number, for the event feed. */
    car: number;
    /** The game's 0-7 race number, which the wreck events use. */
    number: number;
    frames: Replay3DFrame[];
}

interface WorldFrame {
    t: number;
    x: number;
    y: number;
    z: number;
    place: number;
    extra: number;
    steering: number;
    /** The lap position the frame was matched to, or null when it is unknown. */
    tile: number | null;
}

interface TrailView {
    line: THREE.Line;
    frames: WorldFrame[];
    samples: number;
    /** The same centripetal curve the line is drawn from. */
    curve: THREE.CatmullRomCurve3 | null;
}

interface CarView {
    trails: TrailView[];
    marker: THREE.Group;
    /** A vertical post from the car down to the road, to show the height offset. */
    drop: THREE.Mesh;
    /** Current mapped height and the road height under it, for the readout. */
    debugY?: number;
    debugRoadY?: number | null;
}

interface SceneView {
    renderer: THREE.WebGLRenderer;
    scene: THREE.Scene;
    camera: THREE.PerspectiveCamera;
    cars: CarView[];
    /** The surveyed road, for switching its height ramp on and off. */
    ribbon: THREE.Mesh;
    /** The road a route change opened, once the cars have used it. */
    branch: THREE.Object3D | null;
    /** The surveyed road the route change closes; made see-through on the switch. */
    closedRoad: THREE.Mesh | null;
    branchStart: number;
    /** The tile grid, its cell shading and the hover highlight. */
    cells: THREE.LineSegments;
    quads: THREE.Mesh;
    highlight: THREE.Mesh;
    raf: number;
    setMode: (mode: CameraMode) => void;
    follow: (frames: WorldFrame[] | null, time: number) => void;
    reset: () => void;
    /** Swap the road geometry in place when a live learned map sharpens. */
    setTrack: (track: TrackModel) => void;
}

export type CameraMode = 'free' | 'follow';

/** How many curve samples are drawn between two replay frames. */
const TRAIL_SAMPLES = 6;

/**
 * Player and AI placeholders are car-sized, not lane-wide blocks: the grid is
 * eight cars on a normal road, and an 8 m long box reads as a bus.
 */
const CAR_WIDTH = 1.7;
const CAR_HEIGHT = 1.25;
const CAR_LENGTH = 4.2;

/** Pitch stays just short of straight up or down, where the view would flip. */
const MAX_PITCH = Math.PI / 2 - 0.01;

function clampPitch(radians: number): number {
    return Math.max(-MAX_PITCH, Math.min(MAX_PITCH, radians));
}

/** Yaw is kept to one turn, so a long drag does not leave a number like 392 in the hash. */
function wrapYaw(radians: number): number {
    return Math.atan2(Math.sin(radians), Math.cos(radians));
}

/** The tiles the shipped model never surveyed, by "place:extra". */
const extraTiles = new Map(downtownExtras.map((tile) => [`${tile.place}:${tile.extra}`, tile] as const));

/** How many tiles ahead a frame may be matched, to cover skipped samples. */
const MAX_LOOKAHEAD = 40;

/** A gap this long means the car was wrecked and reset; the path breaks. */
const BREAK_MS = 500;

/**
 * A car that falls is put back on the road without driving there: more than
 * this between two samples is a respawn, not motion. Break the line there.
 */
const RESET_JUMP = 30;

/**
 * Maps tile-local replay positions to the reconstructed world frame.
 *
 * A car reports its position relative to the tile it is in, and the game reuses
 * `place` for different tiles, so `(place, extra)` is matched forward along the
 * lap sequence. A race can pass tiles the reconstruction never saw; for those
 * the car keeps the last measured speed, and the small offset is blended back
 * to the reconstructed tile once a known one returns. That keeps the line
 * continuous instead of snapping by a tile length.
 *
 * The result is a list of pieces: one per unbroken run of updates. A wreck
 * freezes the car until the reset, and the reset jumps it backwards, so the
 * two sides must not be joined.
 */
// oxlint-disable-next-line max-lines-per-function -- Predates the limit: split when next changed.
function mapFrames(frames: Replay3DFrame[], track: TrackModel): WorldFrame[][] {
    const { tiles } = track;
    const valid = frames.filter(
        (frame) => !(frame.place === 255 && frame.x === 0 && frame.z === 0) && frame.y > -20 && frame.y < 20,
    );
    if (!valid.length || !tiles.length) return [];

    const byKey = new Map<string, number[]>();
    tiles.forEach((tile, index) => {
        const key = `${tile.place}:${tile.extra}`;
        const list = byKey.get(key);
        if (list) list.push(index);
        else byKey.set(key, [index]);
    });
    const extraOf = (frame: Replay3DFrame) => extraTiles.get(`${frame.place}:${frame.extra}`) ?? null;

    const matches: (number | null)[] = [];
    let pointer: number | null = null;
    for (const frame of valid) {
        const candidates = byKey.get(`${frame.place}:${frame.extra}`) ?? [];
        let best: number | null = null;
        if (candidates.length === 1) {
            // Tile keys are unique, so the only candidate is the match. The
            // lookahead below is for repeated keys and must not reject this one
            // just because a long branch passed since the last matched tile.
            best = candidates[0];
        } else if (pointer === null) {
            // The race starts near the start/finish tile, so the first frame
            // belongs to the instance closest to index 0.
            let nearest = Number.POSITIVE_INFINITY;
            for (const candidate of candidates) {
                const distance = Math.min(candidate, tiles.length - candidate);
                if (distance < nearest) {
                    nearest = distance;
                    best = candidate;
                }
            }
        } else {
            let nearest = MAX_LOOKAHEAD;
            for (const candidate of candidates) {
                const step = (candidate - pointer + tiles.length) % tiles.length;
                if (step < nearest) {
                    nearest = step;
                    best = candidate;
                }
            }
        }
        matches.push(best);
        if (best !== null) pointer = best;
    }

    const cuts: { from: number; to: number }[] = [];
    let from = 0;
    for (let index = 1; index <= valid.length; index += 1) {
        if (index === valid.length || valid[index].t - valid[index - 1].t > BREAK_MS) {
            cuts.push({ from, to: index });
            from = index;
        }
    }

    const world: WorldFrame[][] = [];
    for (const cut of cuts) {
        const piece = valid.slice(cut.from, cut.to);
        const ends = matches.slice(cut.from, cut.to);

        // First pass: a continuous line, advancing by the local deltas inside a
        // tile and at the last speed across an unknown one.
        const path: { x: number; z: number }[] = [];
        let speed: { x: number; z: number } | null = null;
        for (let index = 0; index < piece.length; index += 1) {
            const frame = piece[index];
            const tile = ends[index] === null ? extraOf(frame) : tiles[ends[index] as number];
            if (index === 0) {
                path.push({ x: frame.x + (tile?.tx ?? 0), z: frame.z + (tile?.tz ?? 0) });
                continue;
            }
            const previous = piece[index - 1];
            const last = path[index - 1];
            const dt = (frame.t - previous.t) / 1000;
            let x: number;
            let z: number;
            if (frame.place === previous.place && frame.extra === previous.extra) {
                x = last.x + frame.x - previous.x;
                z = last.z + frame.z - previous.z;
            } else if (speed && dt > 0) {
                x = last.x + speed.x * dt;
                z = last.z + speed.z * dt;
            } else {
                x = last.x;
                z = last.z;
            }
            if (dt > 0) speed = { x: (x - last.x) / dt, z: (z - last.z) / dt };
            path.push({ x, z });
        }

        // Second pass: every frame whose tile is known is exact; the offset is
        // blended over the frames between two known tiles.
        const anchors: { index: number; dx: number; dz: number }[] = [];
        for (let index = 0; index < piece.length; index += 1) {
            const end = ends[index];
            if (end === null) {
                const extra = extraOf(piece[index]);
                if (!extra) continue;
                anchors.push({
                    index,
                    dx: piece[index].x + extra.tx - path[index].x,
                    dz: piece[index].z + extra.tz - path[index].z,
                });
                continue;
            }
            const tile = tiles[end];
            anchors.push({
                index,
                dx: piece[index].x + tile.tx - path[index].x,
                dz: piece[index].z + tile.tz - path[index].z,
            });
        }
        // Spread each correction over its neighbours. A tile boundary can step a
        // few metres (the survey's tile origins carry that much error), and
        // anchoring every frame exactly turns the step into a kink that the trail
        // curve then exaggerates into a loop. The motion stays in `path`; only the
        // correction is smoothed.
        const corrections = anchors.map((anchor) => ({ ...anchor }));
        for (let index = 0; index < anchors.length; index += 1) {
            const window = corrections.slice(Math.max(0, index - 3), index + 4);
            anchors[index].dx = window.reduce((sum, item) => sum + item.dx, 0) / window.length;
            anchors[index].dz = window.reduce((sum, item) => sum + item.dz, 0) / window.length;
        }

        const mapped: WorldFrame[] = [];
        let anchor = -1;
        for (let index = 0; index < piece.length; index += 1) {
            while (anchor + 1 < anchors.length && anchors[anchor + 1].index <= index) anchor += 1;
            const before = anchor >= 0 ? anchors[anchor] : null;
            const after = anchors[anchor + 1] ?? null;
            let dx = 0;
            let dz = 0;
            if (!before) {
                dx = after?.dx ?? 0;
                dz = after?.dz ?? 0;
            } else if (!after) {
                dx = before.dx;
                dz = before.dz;
            } else {
                const span = piece[after.index].t - piece[before.index].t;
                const part = span > 0 ? (piece[index].t - piece[before.index].t) / span : 1;
                dx = before.dx + (after.dx - before.dx) * Math.min(1, Math.max(0, part));
                dz = before.dz + (after.dz - before.dz) * Math.min(1, Math.max(0, part));
            }
            mapped.push({
                t: piece[index].t,
                x: path[index].x + dx,
                y:
                    piece[index].y +
                    (ends[index] === null ? (extraOf(piece[index])?.ty ?? 0) : tiles[ends[index] as number].ty),
                z: path[index].z + dz,
                place: piece[index].place,
                extra: piece[index].extra,
                steering: piece[index].steering ?? 127,
                tile: ends[index],
            });
        }
        // A fall respawn moves the car without driving; break the line there
        // instead of drawing the jump across the map.
        let run: WorldFrame[] = [];
        for (const frame of mapped) {
            if (
                run.length &&
                Math.hypot(frame.x - run[run.length - 1].x, frame.z - run[run.length - 1].z) > RESET_JUMP
            ) {
                world.push(run);
                run = [];
            }
            run.push(frame);
        }
        if (run.length) world.push(run);
    }
    return world;
}

/** Splits a replay into its fixed number of laps at the start/finish tile. */
function splitLaps(frames: WorldFrame[], track: TrackModel): WorldFrame[][] {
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
function smooth(frames: WorldFrame[]): WorldFrame[] {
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
function indexAt(frames: WorldFrame[], time: number): number {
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
function catmull(a: number, b: number, c: number, d: number, t: number) {
    const t2 = t * t;
    const t3 = t2 * t;
    return 0.5 * (2 * b + (-a + c) * t + (2 * a - 5 * b + 4 * c - d) * t2 + (-a + 3 * b - 3 * c + d) * t3);
}

/** Interpolated position at `time`, or null outside the frames. */
function positionAt(frames: WorldFrame[], time: number): THREE.Vector3 | null {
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
function velocityAt(frames: WorldFrame[], index: number): THREE.Vector2 | null {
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

interface Centreline {
    points: { x: number; z: number }[];
    arc: number[];
    length: number;
}

/** The centreline with its cumulative arc length, for ranking the cars. */
function centrelineOf(track: TrackModel): Centreline {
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

/**
 * How far along the race each frame is, in metres. The lap comes from the
 * matched tile index wrapping past the start tile, not from the arc: the arc
 * jumps at every tile change, so a car standing still near the line used to
 * gain laps. A car waiting on the grid behind the line starts at a small
 * negative value, not almost a lap ahead.
 */
function progressOf(frames: WorldFrame[], centre: Centreline, tiles: number): number[] {
    const { points, arc, length } = centre;
    const count = points.length;
    if (!count || !length || !frames.length) return frames.map(() => 0);

    const nearest = (x: number, z: number, hint: number, span: number) => {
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
    };

    // Distance along the two segments that touch the nearest point.
    const along = (x: number, z: number, index: number) => {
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
    };

    const out: number[] = [];
    let index = nearest(frames[0].x, frames[0].z, 0, count);
    let lap = 0;
    let previousTile: number | null = null;
    let first = true;
    for (const frame of frames) {
        index = nearest(frame.x, frame.z, index, 12);
        // A reset leaves the car far from the last point; look at the whole lap.
        if (Math.hypot(points[index].x - frame.x, points[index].z - frame.z) > 80) {
            index = nearest(frame.x, frame.z, 0, count);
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
        let value = along(frame.x, frame.z, index);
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

/** Interpolates one of a car's per-frame numbers at `time`. */
function numberAt(values: number[], frames: WorldFrame[], time: number): number | null {
    const index = indexAt(frames, time);
    if (index < 0 || index >= values.length) return null;
    const next = frames[index + 1];
    if (!next) return values[index];
    const span = Math.max(1, next.t - frames[index].t);
    const part = Math.min(1, Math.max(0, (time - frames[index].t) / span));
    return values[index] + ((values[index + 1] ?? values[index]) - values[index]) * part;
}

function trailGeometry(frames: WorldFrame[]): {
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

const MOVE_KEYS = new Set(['KeyW', 'KeyA', 'KeyS', 'KeyD', 'KeyQ', 'KeyE']);

// oxlint-disable-next-line max-lines-per-function -- Predates the limit: split when next changed.
export default function Replay3D({
    track,
    cars,
    time,
    mode,
    followKey,
    segments,
    wrecks = [],
    showTiles = false,
    heightMap = false,
    resetToken = 0,
}: {
    track: TrackModel;
    cars: Replay3DCar[];
    time: number;
    mode: CameraMode;
    followKey: string;
    segments: { start: number; end: number }[];
    wrecks?: { car: number; start: number; end: number }[];
    showTiles?: boolean;
    /** Paint the road and the cars by elevation, for reading height in a shot. */
    heightMap?: boolean;
    /** Bumped by the page's reset button. */
    resetToken?: number;
}) {
    const mount = useRef<HTMLDivElement>(null);
    const view = useRef<SceneView | null>(null);
    const speedRef = useRef(2.5);
    // The hash is written from the render loop; it reads the playhead from here.
    const timeRef = useRef(time);
    timeRef.current = time;
    const [speedLabel, setSpeedLabel] = useState('2.50x');
    const [locked, setLocked] = useState(false);
    const [hint, setHint] = useState(false);
    const [speedNotice, setSpeedNotice] = useState(false);
    const speedNoticeTimer = useRef<number | null>(null);
    const showTilesRef = useRef(showTiles);
    showTilesRef.current = showTiles;
    const heightMapRef = useRef(heightMap);
    heightMapRef.current = heightMap;
    const trackRef = useRef(track);
    trackRef.current = track;
    const world = useMemo(() => {
        const centre = centrelineOf(track);
        return cars.map((car) => {
            const pieces = mapFrames(car.frames, track);
            const laps: WorldFrame[][] = [];
            const smoothed: WorldFrame[] = [];
            for (const piece of pieces) {
                const races = segments.length
                    ? segments.map((segment) =>
                          piece.filter((frame) => frame.t >= segment.start && frame.t <= segment.end),
                      )
                    : [piece];
                for (const part of races) {
                    if (!part.length) continue;
                    laps.push(...splitLaps(part, track).map(smooth));
                    // Hold the marker still across a break instead of
                    // sliding it from the wreck to the reset point.
                    if (smoothed.length && part[0].t > smoothed[smoothed.length - 1].t) {
                        smoothed.push({ ...smoothed[smoothed.length - 1], t: part[0].t - 1 });
                    }
                    smoothed.push(...smooth(part));
                }
            }
            const frames = pieces.flat();
            if (smoothed.length && frames.length && smoothed[smoothed.length - 1].t < frames[frames.length - 1].t) {
                smoothed.push({ ...smoothed[smoothed.length - 1], t: frames[frames.length - 1].t });
            }
            const progress = progressOf(smoothed, centre, track.tiles.length);
            // The game hands the car to the AI once it crosses the line for the
            // last lap, and keeps sending positions while it drives away. Cut
            // the car's data at its own finish: everything after that is not the
            // player driving.
            const finishAt = (track.laps || 1) * centre.length;
            let crossing = progress.findIndex((value) => value >= finishAt);
            if (crossing < 0) crossing = progress.length;
            const finishTime = crossing < smoothed.length ? smoothed[crossing].t : Number.POSITIVE_INFINITY;
            return {
                ...car,
                frames: frames.filter((frame) => frame.t <= finishTime),
                smoothed: smoothed.slice(0, crossing + 1),
                laps,
                progress: progress.slice(0, crossing + 1),
            };
        });
    }, [cars, track, segments]);

    /**
     * When the route change is taken: the first frame of any car whose tile is
     * 231, the branch's own first tile. The branch road itself is fixed
     * geometry (branch.ts); its local positions jump too much to draw live.
     */
    const branch = useMemo(() => {
        let start = Number.POSITIVE_INFINITY;
        for (const car of world) {
            for (const frame of car.smoothed) {
                if (frame.place === 231) start = Math.min(start, frame.t);
            }
        }
        if (!Number.isFinite(start) || !branchPath.length) return null;
        return { start };
    }, [world]);
    const branchRef = useRef(branch);
    branchRef.current = branch;

    // Live race order: progress along the centreline, with the laps counted.
    const standings = useMemo(() => {
        const centre = centrelineOf(track);
        const rows = world
            .map((car) => {
                const progress = numberAt(car.progress, car.smoothed, time);
                const before = numberAt(car.progress, car.smoothed, time - 1200);
                return {
                    key: car.key,
                    name: car.name,
                    color: car.color,
                    progress,
                    speed: progress !== null && before !== null ? (progress - before) / 1.2 : 0,
                };
            })
            .filter((row) => row.progress !== null);
        rows.sort((a, b) => (b.progress as number) - (a.progress as number));
        const leader = rows[0];
        const speed = leader && leader.speed > 8 ? leader.speed : 40;
        return rows.map((row, index) => {
            const progress = row.progress as number;
            return {
                key: row.key,
                name: row.name,
                color: row.color,
                position: index + 1,
                lap: Math.max(1, Math.floor(progress / Math.max(1, centre.length)) + 1),
                gap: index === 0 || !leader ? 0 : Math.max(0, ((leader.progress as number) - progress) / speed),
            };
        });
    }, [world, track, time]);

    useEffect(() => {
        const current = view.current;
        if (!current) return;
        current.cells.visible = showTiles;
        current.quads.visible = showTiles;
        if (!showTiles) current.highlight.visible = false;
    }, [showTiles]);

    useEffect(() => {
        if (resetToken > 0) view.current?.reset();
    }, [resetToken]);

    // oxlint-disable-next-line max-lines-per-function -- Predates the limit: split when next changed.
    useEffect(() => {
        const element = mount.current;
        if (!element) return;

        const scene = new THREE.Scene();
        scene.background = new THREE.Color('#090b0e');
        scene.fog = new THREE.Fog('#090b0e', 900, 3600);

        const renderer = new THREE.WebGLRenderer({ antialias: true });
        renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
        renderer.setSize(element.clientWidth, element.clientHeight);
        renderer.domElement.style.display = 'block';
        renderer.domElement.style.width = '100%';
        renderer.domElement.style.height = '100%';
        renderer.domElement.style.cursor = 'grab';
        renderer.domElement.style.touchAction = 'none';
        element.appendChild(renderer.domElement);

        const camera = new THREE.PerspectiveCamera(48, element.clientWidth / element.clientHeight, 1, 12000);

        let cx = 0;
        let cz = 0;
        let extent = 1;
        let baseSpeed = 20;
        const updateBounds = (model: TrackModel) => {
            const xs = model.centerline.map((point) => -point.x);
            const zs = model.centerline.map((point) => -point.z);
            cx = (Math.min(...xs) + Math.max(...xs)) / 2;
            cz = (Math.min(...zs) + Math.max(...zs)) / 2;
            extent = Math.max(Math.max(...xs) - Math.min(...xs), Math.max(...zs) - Math.min(...zs), 1);
            baseSpeed = Math.max(extent * 0.08, 20);
        };
        updateBounds(trackRef.current);
        const target = new THREE.Vector3(cx, 0, cz);
        camera.position.set(cx, extent * 0.9, cz + extent * 0.9);
        camera.lookAt(target);

        let yaw = Math.atan2(-(target.x - camera.position.x), -(target.z - camera.position.z));
        let pitch = Math.asin(
            (target.y - camera.position.y) /
                Math.max(1, new THREE.Vector3().subVectors(target, camera.position).length()),
        );
        // A screenshot's camera can be reproduced exactly: ?camera=x,y,z,yaw,pitch
        // takes the numbers the readout shows, in scene space and degrees.
        const applyCamera = (x: number, y: number, z: number, yawDegrees: number, pitchDegrees: number) => {
            camera.position.set(x, y, z);
            yaw = wrapYaw((yawDegrees * Math.PI) / 180);
            pitch = clampPitch((pitchDegrees * Math.PI) / 180);
            camera.quaternion.setFromEuler(new THREE.Euler(pitch, yaw, 0, 'YXZ'));
        };
        const requestedCamera =
            new URLSearchParams(window.location.search).get('camera') ??
            new URLSearchParams(window.location.hash.replace(/^#/, '')).get('camera');
        if (requestedCamera) {
            const values = requestedCamera.split(',').map(Number);
            if (values.length === 5 && values.every(Number.isFinite)) {
                applyCamera(values[0], values[1], values[2], values[3], values[4]);
            }
        }
        (window as unknown as { __replaySetCamera?: unknown }).__replaySetCamera = applyCamera;
        const keys = new Set<string>();
        let cameraMode: CameraMode = 'free';
        let followSnap = false;
        const setMode = (next: CameraMode) => {
            if (next === cameraMode) return;
            if (next === 'free') {
                const euler = new THREE.Euler().setFromQuaternion(camera.quaternion, 'YXZ');
                yaw = euler.y;
                pitch = clampPitch(euler.x);
            }
            cameraMode = next;
            if (next === 'follow') followSnap = true;
            keys.clear();
        };
        let followYaw = 0;
        let followPitch = 0.28;
        let followDistance = 16;
        let followForward = new THREE.Vector3(0, 0, -1);
        let lastFollowFrames: WorldFrame[] | null = null;
        let lastFollowTime = 0;

        const resetFree = () => {
            camera.position.set(cx, extent * 0.9, cz + extent * 0.9);
            const center = new THREE.Vector3(cx, 0, cz);
            yaw = Math.atan2(-(center.x - camera.position.x), -(center.z - camera.position.z));
            pitch = Math.asin(
                (center.y - camera.position.y) /
                    Math.max(1, new THREE.Vector3().subVectors(center, camera.position).length()),
            );
        };

        const follow = (frames: WorldFrame[] | null, now: number, snap = false) => {
            if (cameraMode !== 'follow' || !frames || !frames.length) return;
            const position = positionAt(frames, now);
            if (!position) return;

            lastFollowFrames = frames;
            lastFollowTime = now;

            const index = indexAt(frames, now);
            const a = frames[Math.max(0, index - 2)];
            const b = frames[Math.min(frames.length - 1, index + 2)];
            // World x is negated for display (the same transform as the trail),
            // so the forward vector must be too, or the follow camera swings to
            // the wrong side of every corner.
            let vx = -(b.x - a.x);
            let vz = -(b.z - a.z);
            if (Math.hypot(vx, vz) < 0.5) {
                const direction = velocityAt(frames, index);
                if (direction) {
                    vx = direction.x;
                    vz = direction.y;
                }
            }
            const length = Math.hypot(vx, vz);
            if (length > 1e-6) {
                followForward.set(vx / length, 0, vz / length);
            }

            const behind = followForward
                .clone()
                .multiplyScalar(-1)
                .applyAxisAngle(new THREE.Vector3(0, 1, 0), followYaw);
            const horizontal = followDistance * Math.cos(followPitch);
            const vertical = followDistance * Math.sin(followPitch);
            const desired = new THREE.Vector3(
                position.x + behind.x * horizontal,
                position.y + vertical + 1.5,
                position.z + behind.z * horizontal,
            );
            camera.position.lerp(desired, snap || followSnap ? 1 : 0.2);
            followSnap = false;
            camera.lookAt(position.x, position.y + 1, position.z);
        };

        const reset = () => {
            if (cameraMode === 'follow') {
                followYaw = 0;
                followPitch = 0.28;
                followDistance = 16;
                if (lastFollowFrames) follow(lastFollowFrames, lastFollowTime, true);
            } else {
                resetFree();
            }
        };
        let dragging = false;
        let lastX = 0;
        let lastY = 0;

        const onPointerDown = (event: PointerEvent) => {
            if (event.button !== 0) return;
            if (document.pointerLockElement === renderer.domElement) {
                // A second click hands the mouse back.
                document.exitPointerLock();
                return;
            }
            if (cameraMode === 'free') {
                // Take the pointer: the camera then follows the mouse without a
                // button held, and the wheel changes the move speed. Where the
                // lock never takes (Remote Desktop, some virtual machines) the
                // same press is also a drag, so the mouse still looks around;
                // a lock that does arrive ends the drag (onLockChange).
                renderer.domElement.requestPointerLock()?.catch?.(() => {});
            }
            event.preventDefault();
            dragging = true;
            lastX = event.clientX;
            lastY = event.clientY;
            renderer.domElement.setPointerCapture(event.pointerId);
            renderer.domElement.style.cursor = 'grabbing';
        };

        // Ends a drag however it was left: the button released outside the
        // canvas or the window, the capture lost (Remote Desktop drops it), the
        // cursor leaving the page, or the window losing focus.
        const stopDrag = (pointerId?: number) => {
            if (!dragging) return;
            dragging = false;
            if (pointerId !== undefined && renderer.domElement.hasPointerCapture?.(pointerId)) {
                renderer.domElement.releasePointerCapture(pointerId);
            }
            renderer.domElement.style.cursor = 'grab';
        };

        const onPointerMove = (event: PointerEvent) => {
            const locked = document.pointerLockElement === renderer.domElement;
            // A move with no button held means the release was missed.
            if (dragging && !locked && event.buttons === 0) {
                stopDrag(event.pointerId);
                return;
            }
            if (!dragging && !locked) return;
            const dx = locked ? event.movementX : event.clientX - lastX;
            const dy = locked ? event.movementY : event.clientY - lastY;
            lastX = event.clientX;
            lastY = event.clientY;
            if (cameraMode === 'follow') {
                followYaw -= dx * 0.005;
                followPitch = Math.max(-0.1, Math.min(1.2, followPitch - dy * 0.005));
                if (lastFollowFrames) follow(lastFollowFrames, lastFollowTime, true);
            } else {
                yaw = wrapYaw(yaw - dx * 0.0025);
                pitch = clampPitch(pitch - dy * 0.0025);
            }
        };

        const onPointerUp = (event: PointerEvent) => stopDrag(event.pointerId);
        const onCaptureLost = () => stopDrag();
        const onPageLeave = (event: MouseEvent) => {
            // Only when the cursor leaves the page itself, not a child element.
            if (event.relatedTarget === null) stopDrag();
        };

        const onKeyDown = (event: KeyboardEvent) => {
            if (event.ctrlKey || event.metaKey || event.altKey) return;
            const target = event.target as HTMLElement | null;
            if (target) {
                const tag = target.tagName;
                const type = tag === 'INPUT' ? (target as HTMLInputElement).type : '';
                if (
                    tag === 'TEXTAREA' ||
                    (tag === 'INPUT' && type !== 'range' && type !== 'checkbox' && type !== 'button')
                ) {
                    return;
                }
            }
            if (MOVE_KEYS.has(event.code) || event.code === 'ShiftLeft' || event.code === 'ShiftRight') {
                event.preventDefault();
                keys.add(event.code);
            }
        };

        const onKeyUp = (event: KeyboardEvent) => {
            keys.delete(event.code);
        };

        const onBlur = () => {
            keys.clear();
            stopDrag();
        };
        const onContextMenu = (event: MouseEvent) => event.preventDefault();
        const onWheel = (event: WheelEvent) => {
            if (cameraMode === 'follow') {
                event.preventDefault();
                followDistance = Math.max(10, Math.min(60, followDistance * Math.exp(event.deltaY * 0.001)));
                if (lastFollowFrames) follow(lastFollowFrames, lastFollowTime, true);
                return;
            }
            event.preventDefault();
            if (document.pointerLockElement !== renderer.domElement) {
                // Scrolling before the pointer is taken says how to take it.
                setHint(true);
                return;
            }
            speedRef.current = Math.max(0.01, Math.min(10, speedRef.current * Math.exp(-event.deltaY * 0.0015)));
            setSpeedLabel(`${speedRef.current.toFixed(2)}x`);
            setSpeedNotice(true);
            if (speedNoticeTimer.current !== null) window.clearTimeout(speedNoticeTimer.current);
            speedNoticeTimer.current = window.setTimeout(() => setSpeedNotice(false), 900);
        };

        const onLockChange = () => {
            const locked = document.pointerLockElement === renderer.domElement;
            dragging = false;
            setLocked(locked);
            if (locked) setHint(false);
        };
        document.addEventListener('pointerlockchange', onLockChange);
        // A refused lock is not an error for the viewer: dragging looks around instead.
        const onLockError = () => setHint(false);
        document.addEventListener('pointerlockerror', onLockError);

        // Once the pointer is captured the page must not scroll at all, however
        // the wheel event is routed.
        const onAnyWheel = (event: WheelEvent) => {
            if (document.pointerLockElement === renderer.domElement) event.preventDefault();
        };
        document.addEventListener('wheel', onAnyWheel, { passive: false });

        renderer.domElement.addEventListener('pointerdown', onPointerDown);
        renderer.domElement.addEventListener('pointermove', onPointerMove);
        renderer.domElement.addEventListener('pointerup', onPointerUp);
        renderer.domElement.addEventListener('pointercancel', onPointerUp);
        renderer.domElement.addEventListener('lostpointercapture', onCaptureLost);
        document.documentElement.addEventListener('mouseleave', onPageLeave);
        renderer.domElement.addEventListener('contextmenu', onContextMenu);
        renderer.domElement.addEventListener('wheel', onWheel, { passive: false });
        window.addEventListener('keydown', onKeyDown);
        window.addEventListener('keyup', onKeyUp);
        window.addEventListener('blur', onBlur);

        scene.add(new THREE.HemisphereLight(0xf4f8ff, 0x1b2733, 1.6));
        const sun = new THREE.DirectionalLight(0xffffff, 2.2);
        sun.position.set(cx - extent, extent * 1.5, cz - extent);
        scene.add(sun);

        const trackGroup = new THREE.Group();
        scene.add(trackGroup);
        const disposeObject = (object: THREE.Object3D) => {
            object.traverse((child) => {
                if (child instanceof THREE.Mesh || child instanceof THREE.Line) {
                    child.geometry.dispose();
                    const materials = Array.isArray(child.material) ? child.material : [child.material];
                    for (const material of materials) material.dispose();
                }
            });
        };

        let currentState: SceneView | null = null;
        let builtTrack: TrackModel | null = null;
        let ribbon!: THREE.Mesh;
        let closedRoad: THREE.Mesh | null = null;
        let cells!: THREE.LineSegments;
        let quads!: THREE.Mesh;
        let highlight!: THREE.Mesh;
        let highlightGeometry!: THREE.BufferGeometry;
        let overlay!: ReturnType<typeof buildTileOverlay>;
        let branchMesh: THREE.Object3D | null = null;
        let branchAt = 0;

        // Rebuilds only the road, grid and tile overlay, keeping the renderer,
        // camera and mouse capture alive when a live learned map sharpens.
        const applyTrack = (model: TrackModel) => {
            for (const child of trackGroup.children.slice()) {
                trackGroup.remove(child);
                disposeObject(child);
            }
            updateBounds(model);
            sun.position.set(cx - extent, extent * 1.5, cz - extent);

            const { low: lowHeight, high: highHeight } = trackHeightRange(model);
            const range = branchRange(model);
            // The old road is its own mesh; the branch sits just above it where
            // they meet, so the branch covers it there.
            // The base road and the old road share their end rings exactly: the base
            // road runs from just before the join round to just after the leave, so
            // no hole opens at either end of the branch.
            const count = model.centerline.length;
            ribbon = roadMesh(
                range
                    ? ribbonGeometry(
                          model,
                          lowHeight,
                          highHeight,
                          (range.rejoin - 2 + count) % count,
                          (range.leave + 2) % count,
                      )
                    : ribbonGeometry(model, lowHeight, highHeight),
            );
            applyColourMode(ribbon, heightMapRef.current);
            trackGroup.add(ribbon);
            closedRoad = range
                ? roadMesh(
                      // Inset by a couple of points at each end, so the old road
                      // does not overlap the branch's blended stretch.
                      ribbonGeometry(
                          model,
                          lowHeight,
                          highHeight,
                          (range.leave + 2) % model.centerline.length,
                          (range.rejoin - 2 + model.centerline.length) % model.centerline.length,
                      ),
                  )
                : null;
            if (closedRoad) {
                applyColourMode(closedRoad, heightMapRef.current);
                trackGroup.add(closedRoad);
            }

            const edgeMaterial = new THREE.LineBasicMaterial({ color: 0x4f6b86 });
            for (const side of [-1, 1] as const) {
                const points = edgeLinePoints(
                    model.centerline,
                    (index) => model.centerline[index].width / 2 + 2,
                    0.05,
                    side,
                );
                trackGroup.add(new THREE.Line(new THREE.BufferGeometry().setFromPoints(points), edgeMaterial));
            }

            const grid = new THREE.GridHelper(extent * 1.6, 32, 0x1f2a36, 0x141c26);
            grid.position.set(cx, -0.2, cz);
            trackGroup.add(grid);

            // Finish line: a checkerboard and gate across the road where the
            // centreline starts, which is the line the survey lap began at.
            const finishLine = finishLineMesh(model);
            if (finishLine) trackGroup.add(finishLine);

            // Tile cells: a band of road from each tile's crossing to the next one,
            // drawn as a quad and tinted alternately. The game only sends a tile id
            // and the position inside that tile's frame — no bounds, no shape — so
            // the crossing line is measured against the road it belongs to.
            overlay = buildTileOverlay(model);
            const cellGeometry = new THREE.BufferGeometry();
            cellGeometry.setAttribute('position', new THREE.Float32BufferAttribute(overlay.ticks, 3));
            cells = new THREE.LineSegments(
                cellGeometry,
                new THREE.LineBasicMaterial({ color: 0x4a6f96, transparent: true, opacity: 0.85 }),
            );
            cells.visible = showTilesRef.current;
            trackGroup.add(cells);

            const quadPositions: number[] = [];
            const quadColours: number[] = [];
            for (const band of overlay.bands) {
                const tint = [band.shade * 0.8, band.shade, band.shade * 1.35];
                const [a, b, c, d] = band.corners;
                for (const corner of [a, b, c, a, c, d]) {
                    quadPositions.push(corner[0], corner[1], corner[2]);
                    quadColours.push(...tint);
                }
            }
            const quadGeometry = new THREE.BufferGeometry();
            quadGeometry.setAttribute('position', new THREE.Float32BufferAttribute(quadPositions, 3));
            quadGeometry.setAttribute('color', new THREE.Float32BufferAttribute(quadColours, 3));
            quads = new THREE.Mesh(
                quadGeometry,
                new THREE.MeshBasicMaterial({
                    vertexColors: true,
                    transparent: true,
                    opacity: 0.5,
                    depthWrite: false,
                    side: THREE.DoubleSide,
                }),
            );
            quads.visible = showTilesRef.current;
            quads.renderOrder = 4;
            trackGroup.add(quads);

            highlightGeometry = new THREE.BufferGeometry();
            highlightGeometry.setAttribute(
                'position',
                new THREE.Float32BufferAttribute(
                    Array.from({ length: 18 }, () => 0),
                    3,
                ),
            );
            highlight = new THREE.Mesh(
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
            trackGroup.add(highlight);

            branchMesh = null;
            branchAt = 0;
            const branch = branchRef.current;
            if (branch) {
                const mesh = roadMesh(
                    branchGeometry(
                        lowHeight,
                        highHeight,
                        branchMergeIndex(model),
                        range ? { track: model, index: range.rejoin } : undefined,
                        range ? joinHalfWidth(model, range.leave) : undefined,
                    ),
                );
                mesh.position.y = 0.06;
                applyColourMode(mesh, heightMapRef.current);
                trackGroup.add(mesh);
                branchMesh = mesh;
                branchAt = branch.start;
            }

            if (currentState) {
                currentState.ribbon = ribbon;
                currentState.closedRoad = closedRoad;
                currentState.branch = branchMesh;
                currentState.branchStart = branchAt;
                currentState.cells = cells;
                currentState.quads = quads;
                currentState.highlight = highlight;
            }
        };

        applyTrack(trackRef.current);
        builtTrack = trackRef.current;
        const setTrack = (nextTrack: TrackModel) => {
            if (nextTrack === builtTrack && currentState) return;
            const previousId = builtTrack?.id;
            builtTrack = nextTrack;
            applyTrack(nextTrack);
            if (previousId !== undefined && previousId !== nextTrack.id) {
                lastFollowFrames = null;
                lastFollowTime = 0;
                followSnap = true;
                reset();
            }
        };

        const tooltip = document.createElement('div');
        tooltip.style.cssText =
            'position:absolute;pointer-events:none;padding:2px 6px;border-radius:3px;' +
            'background:rgba(9,11,14,0.88);color:#dbeafe;font-size:12px;white-space:nowrap;display:none;' +
            'border:1px solid rgba(120,170,220,0.5)';
        element.appendChild(tooltip);

        const readout = document.createElement('div');
        readout.style.cssText =
            'position:absolute;right:10px;bottom:10px;padding:3px 7px;border-radius:4px;' +
            'background:rgba(9,11,14,0.75);color:#8fa8c0;font-size:11px;' +
            'font-variant-numeric:tabular-nums;pointer-events:none;white-space:nowrap';
        element.appendChild(readout);
        let lastReadout = 0;

        const raycaster = new THREE.Raycaster();
        const ground = new THREE.Plane(new THREE.Vector3(0, 1, 0), 0);
        const hitPoint = new THREE.Vector3();
        const hideTooltip = () => {
            tooltip.style.display = 'none';
            highlight.visible = false;
        };
        const showTooltip = (text: string, event: PointerEvent, rect: DOMRect) => {
            tooltip.textContent = text;
            tooltip.style.display = 'block';
            tooltip.style.left = `${event.clientX - rect.left + 14}px`;
            tooltip.style.top = `${event.clientY - rect.top + 14}px`;
        };
        const showBand = (corners: BandCorners) => {
            const vertex = [corners[0], corners[1], corners[2], corners[0], corners[2], corners[3]];
            const attribute = highlightGeometry.getAttribute('position') as THREE.BufferAttribute;
            vertex.forEach((corner, slot) => attribute.setXYZ(slot, corner[0], corner[1] + 0.15, corner[2]));
            attribute.needsUpdate = true;
            highlight.visible = true;
        };
        const onHover = (event: PointerEvent) => {
            if (!cells.visible || document.pointerLockElement === renderer.domElement) {
                hideTooltip();
                return;
            }
            const rect = renderer.domElement.getBoundingClientRect();
            const ndc = new THREE.Vector2(
                ((event.clientX - rect.left) / rect.width) * 2 - 1,
                -((event.clientY - rect.top) / rect.height) * 2 + 1,
            );
            raycaster.setFromCamera(ndc, camera);
            if (!raycaster.ray.intersectPlane(ground, hitPoint)) {
                hideTooltip();
                return;
            }
            // Main tiles come first, so a main tile wins a tie with a branch one.
            let hit: TileHit | null = null;
            let bestDistance = 16;
            for (const tile of overlay.hits) {
                const distance = Math.hypot(-tile.tx - hitPoint.x, -tile.tz - hitPoint.z);
                if (distance < bestDistance) {
                    bestDistance = distance;
                    hit = tile;
                }
            }
            if (!hit) {
                hideTooltip();
                return;
            }
            showTooltip(
                hit.index !== undefined
                    ? `place ${hit.place}:${hit.extra} · index ${hit.index}`
                    : `place ${hit.place}:${hit.extra} · branch tile`,
                event,
                rect,
            );
            showBand(bandCorners(hit, hit.next ?? hit));
        };
        renderer.domElement.addEventListener('pointermove', onHover);
        renderer.domElement.addEventListener('pointerleave', hideTooltip);

        const resize = () => {
            const width = element.clientWidth;
            const height = element.clientHeight;
            if (!width || !height) return;
            camera.aspect = width / height;
            camera.updateProjectionMatrix();
            renderer.setSize(width, height);
        };
        const observer = new ResizeObserver(resize);
        observer.observe(element);

        const state: SceneView = {
            renderer,
            scene,
            camera,
            cars: [],
            raf: 0,
            setMode,
            follow,
            reset,
            setTrack,
            ribbon,
            branch: branchMesh,
            closedRoad,
            branchStart: branchAt,
            cells,
            quads,
            highlight,
        };
        currentState = state;
        view.current = state;

        let previous = performance.now();
        const forward = new THREE.Vector3();
        const right = new THREE.Vector3();
        const up = new THREE.Vector3();
        // The view is put into the hash once it has been still for half a second,
        // so a refresh or a copied link opens on the same camera and playhead.
        let settledAt = previous;
        let lastTime = timeRef.current;
        let lastCamera = { x: camera.position.x, y: camera.position.y, z: camera.position.z, yaw, pitch };
        let writtenHash = '';
        const animate = (now: number) => {
            const delta = Math.min(0.1, (now - previous) / 1000);
            previous = now;
            if (timeRef.current !== lastTime) {
                lastTime = timeRef.current;
                settledAt = now;
            }
            if (
                Math.abs(camera.position.x - lastCamera.x) > 1e-3 ||
                Math.abs(camera.position.y - lastCamera.y) > 1e-3 ||
                Math.abs(camera.position.z - lastCamera.z) > 1e-3 ||
                Math.abs(yaw - lastCamera.yaw) > 1e-5 ||
                Math.abs(pitch - lastCamera.pitch) > 1e-5
            ) {
                lastCamera = { x: camera.position.x, y: camera.position.y, z: camera.position.z, yaw, pitch };
                settledAt = now;
            }
            if (now - settledAt > 500) {
                const signature =
                    `${Math.round(timeRef.current)}|${heightMapRef.current ? 1 : 0}|` +
                    `${camera.position.x.toFixed(1)},${camera.position.y.toFixed(1)},` +
                    `${camera.position.z.toFixed(1)},${yaw.toFixed(5)},${pitch.toFixed(5)}`;
                if (signature !== writtenHash) {
                    writtenHash = signature;
                    const hash =
                        `#t=${Math.round(timeRef.current)}` +
                        `&camera=${camera.position.x.toFixed(1)},${camera.position.y.toFixed(1)},` +
                        `${camera.position.z.toFixed(1)},${((yaw * 180) / Math.PI).toFixed(0)},` +
                        `${((pitch * 180) / Math.PI).toFixed(0)}` +
                        (heightMapRef.current ? '&height=1' : '');
                    window.history.replaceState(
                        null,
                        '',
                        `${window.location.pathname}${window.location.search}${hash}`,
                    );
                }
            }

            if (cameraMode === 'free') {
                camera.quaternion.setFromEuler(new THREE.Euler(pitch, yaw, 0, 'YXZ'));
                const speed =
                    baseSpeed * speedRef.current * (keys.has('ShiftLeft') || keys.has('ShiftRight') ? 3 : 1) * delta;
                forward.set(0, 0, -1).applyQuaternion(camera.quaternion);
                right.set(1, 0, 0).applyQuaternion(camera.quaternion);
                up.set(0, 1, 0).applyQuaternion(camera.quaternion);

                if (keys.has('KeyW')) camera.position.addScaledVector(forward, speed);
                if (keys.has('KeyS')) camera.position.addScaledVector(forward, -speed);
                if (keys.has('KeyD')) camera.position.addScaledVector(right, speed);
                if (keys.has('KeyA')) camera.position.addScaledVector(right, -speed);
                if (keys.has('KeyE')) camera.position.addScaledVector(up, speed);
                if (keys.has('KeyQ')) camera.position.addScaledVector(up, -speed);

                camera.position.y = Math.max(1, Math.min(extent * 1.6, camera.position.y));
            }

            (window as unknown as { __replayCamera?: unknown }).__replayCamera = {
                x: camera.position.x,
                y: camera.position.y,
                z: camera.position.z,
                yaw,
                pitch,
            };
            if (now - lastReadout > 200) {
                lastReadout = now;
                readout.textContent =
                    `x ${camera.position.x.toFixed(0)} y ${camera.position.y.toFixed(0)} ` +
                    `z ${camera.position.z.toFixed(0)} · yaw ${((yaw * 180) / Math.PI).toFixed(0)}° ` +
                    `pitch ${((pitch * 180) / Math.PI).toFixed(0)}°` +
                    (state.cars[0]?.debugY !== undefined
                        ? ` · car y ${state.cars[0].debugY.toFixed(1)} road ${(state.cars[0].debugRoadY ?? NaN).toFixed(1)}`
                        : '');
            }
            renderer.render(scene, camera);
            state.raf = requestAnimationFrame(animate);
        };
        state.raf = requestAnimationFrame(animate);

        return () => {
            cancelAnimationFrame(state.raf);
            if (speedNoticeTimer.current !== null) window.clearTimeout(speedNoticeTimer.current);
            observer.disconnect();
            renderer.domElement.removeEventListener('pointerdown', onPointerDown);
            renderer.domElement.removeEventListener('pointermove', onPointerMove);
            renderer.domElement.removeEventListener('pointermove', onHover);
            document.removeEventListener('pointerlockchange', onLockChange);
            document.removeEventListener('pointerlockerror', onLockError);
            document.removeEventListener('wheel', onAnyWheel);
            readout.remove();
            tooltip.remove();
            renderer.domElement.removeEventListener('pointerup', onPointerUp);
            renderer.domElement.removeEventListener('pointercancel', onPointerUp);
            renderer.domElement.removeEventListener('lostpointercapture', onCaptureLost);
            document.documentElement.removeEventListener('mouseleave', onPageLeave);
            renderer.domElement.removeEventListener('contextmenu', onContextMenu);
            renderer.domElement.removeEventListener('wheel', onWheel);
            window.removeEventListener('keydown', onKeyDown);
            window.removeEventListener('keyup', onKeyUp);
            window.removeEventListener('blur', onBlur);
            scene.traverse((object) => {
                if (object instanceof THREE.Mesh || object instanceof THREE.Line) {
                    object.geometry.dispose();
                    const materials = Array.isArray(object.material) ? object.material : [object.material];
                    for (const material of materials) material.dispose();
                }
            });
            renderer.dispose();
            renderer.domElement.remove();
            currentState = null;
            view.current = null;
        };
    }, []);

    useEffect(() => {
        view.current?.setTrack(track);
    }, [track]);

    useEffect(() => {
        const state = view.current;
        if (!state) return;
        const heightPoints = [...track.centerline.map((point) => point.y), ...branchPath.map((point) => point.y)];
        const low = Math.min(...heightPoints);
        const high = Math.max(...heightPoints);

        for (const car of state.cars) {
            for (const trail of car.trails) {
                state.scene.remove(trail.line);
                trail.line.geometry.dispose();
                const materials = Array.isArray(trail.line.material) ? trail.line.material : [trail.line.material];
                for (const material of materials) material.dispose();
            }
            state.scene.remove(car.drop);
            car.drop.geometry.dispose();
            (car.drop.material as THREE.Material).dispose();
            state.scene.remove(car.marker);
            car.marker.traverse((object) => {
                if (object instanceof THREE.Mesh || object instanceof THREE.Line) {
                    object.geometry.dispose();
                    const materials = Array.isArray(object.material) ? object.material : [object.material];
                    for (const material of materials) material.dispose();
                }
            });
        }

        state.cars = world.map((car) => {
            const trails = car.laps.map((frames) => {
                const { geometry, samples, curve } = trailGeometry(frames);
                // Flat car colour by default; the elevation ramp in height mode.
                const trailPositions = geometry.getAttribute('position');
                const baseColours: number[] = [];
                const heightColours: number[] = [];
                const base = new THREE.Color(car.color);
                const offRoad = frames.map((frame) => !onRoad(track, frame.x, frame.z));
                for (let vertex = 0; vertex < trailPositions.count; vertex += 1) {
                    const frame = Math.min(frames.length - 1, Math.floor(vertex / samples));
                    if (offRoad[frame]) {
                        baseColours.push(1, 0.1, 0.62);
                        heightColours.push(1, 0.1, 0.62);
                        continue;
                    }
                    baseColours.push(base.r, base.g, base.b);
                    const [r, g, b] = heightRamp(trailPositions.getY(vertex) - 1.2, low, high);
                    heightColours.push(r, g, b);
                }
                geometry.setAttribute('color', new THREE.Float32BufferAttribute(baseColours, 3));
                geometry.userData.baseColours = baseColours;
                geometry.userData.heightColours = heightColours;
                const line = new THREE.Line(
                    geometry,
                    new THREE.LineBasicMaterial({ color: 0xffffff, vertexColors: true }),
                );
                applyColourMode(line, heightMapRef.current);
                line.visible = false;
                state.scene.add(line);
                return { line, frames, samples, curve };
            });

            const marker = new THREE.Group();
            const box = new THREE.Mesh(
                new THREE.BoxGeometry(CAR_WIDTH, CAR_HEIGHT, CAR_LENGTH),
                new THREE.MeshStandardMaterial({
                    color: car.color,
                    emissive: new THREE.Color(car.color),
                    emissiveIntensity: 0.35,
                    roughness: 0.4,
                    metalness: 0.2,
                }),
            );
            box.position.y = CAR_HEIGHT / 2;
            marker.add(box);

            marker.visible = false;
            state.scene.add(marker);

            // A thin post, not a Line: WebGL ignores line width, and this has to
            // be readable from a few hundred metres away.
            const drop = new THREE.Mesh(
                new THREE.CylinderGeometry(0.3, 0.3, 1, 10, 1, true),
                new THREE.MeshBasicMaterial({
                    color: 0xff2fa0,
                    depthWrite: false,
                    side: THREE.DoubleSide,
                }),
            );
            drop.visible = false;
            state.scene.add(drop);

            return { trails, marker, drop };
        });

        // The cars are only known now, so this is where the road can be checked
        // for sitting above one. The closed road is drawn from the same
        // centreline, so it shares the main road's set.
        const painted = heightMapRef.current;
        const above = roadAboveCars(track.centerline, branchPath, world);
        const branchAbove =
            state.branch instanceof THREE.Mesh ? roadAboveCars(branchPath, track.centerline, world) : null;
        const roads: [THREE.Mesh, Set<number>][] = [[state.ribbon, above]];
        if (state.closedRoad) roads.push([state.closedRoad, above]);
        if (state.branch instanceof THREE.Mesh && branchAbove) roads.push([state.branch, branchAbove]);
        for (const [mesh, suspect] of roads) paintAboveRoad(mesh.geometry, suspect, ROAD_COLOUR, painted);
    }, [world, branch]);

    useEffect(() => {
        view.current?.setMode(mode);
    }, [mode]);

    useEffect(() => {
        const state = view.current;
        if (!state) return;
        applyColourMode(state.ribbon, heightMap);
        if (state.branch instanceof THREE.Mesh) applyColourMode(state.branch, heightMap);
        if (state.closedRoad) {
            applyColourMode(state.closedRoad, heightMap);
            setClosedRoadFade(state.closedRoad, timeRef.current >= state.branchStart);
        }
        // Trails carry both colour sets; swap whichever the mode needs.
        for (const car of state.cars) {
            for (const trail of car.trails) applyColourMode(trail.line, heightMap);
        }
    }, [heightMap]);

    useEffect(() => {
        const state = view.current;
        if (!state) return;
        const { low, high } = trackHeightRange(track);
        const baseColour = new THREE.Color();

        world.forEach((car, index) => {
            const viewCar = state.cars[index];
            if (!viewCar) return;

            // Between a wreck and its reset the game holds the car at the
            // wreck, then teleports it back to the road. Fade it instead of
            // showing a solid car sitting on the wreck or sliding to the reset.
            const wrecked = wrecks.some(
                (wreck) => wreck.car === car.number && time >= wreck.start && time <= wreck.end,
            );

            viewCar.trails.forEach((trail) => {
                const drawn = indexAt(trail.frames, time);
                if (drawn < 0) {
                    trail.line.visible = false;
                    return;
                }
                trail.line.visible = true;
                const material = trail.line.material as THREE.LineBasicMaterial;
                if (material.transparent !== wrecked) {
                    material.transparent = wrecked;
                    material.needsUpdate = true;
                }
                material.opacity = wrecked ? 0.15 : 1;
                const next = trail.frames[drawn + 1];
                const ratio = next
                    ? Math.min(
                          1,
                          Math.max(0, (time - trail.frames[drawn].t) / Math.max(1, next.t - trail.frames[drawn].t)),
                      )
                    : 0;
                const total = trail.line.geometry.getAttribute('position').count;
                // Draw through the interpolated marker, not just the last
                // sample behind it, so the line never trails a gap.
                const reach = drawn * trail.samples + 1 + Math.round(ratio * trail.samples);
                trail.line.geometry.setDrawRange(0, Math.min(total, reach));
            });

            // Ride the same curve as the drawn trail: any position that is
            // interpolated differently cuts corners and looks like drift.
            let position: THREE.Vector3 | null = null;
            let direction: THREE.Vector2 | null = null;
            const active = viewCar.trails.find(
                (trail) =>
                    trail.curve &&
                    trail.frames.length > 1 &&
                    time >= trail.frames[0].t &&
                    time <= trail.frames[trail.frames.length - 1].t,
            );
            if (active?.curve) {
                const index = indexAt(active.frames, time);
                const next = active.frames[index + 1];
                const ratio = next
                    ? Math.min(
                          1,
                          Math.max(0, (time - active.frames[index].t) / Math.max(1, next.t - active.frames[index].t)),
                      )
                    : 0;
                const u = Math.min(1, Math.max(0, (index + ratio) / (active.frames.length - 1)));
                position = active.curve.getPoint(u);
                const tangent = active.curve.getTangent(u);
                if (Math.hypot(tangent.x, tangent.z) > 1e-4) {
                    direction = new THREE.Vector2(tangent.x, tangent.z);
                }
            }
            if (!position) position = positionAt(car.smoothed, time);
            if (!direction) direction = velocityAt(car.smoothed, indexAt(car.smoothed, time));
            viewCar.marker.visible = position !== null;
            if (position) {
                viewCar.marker.position.set(position.x, position.y - 1.2, position.z);
                // Drop line: straight down to the nearest surveyed road height,
                // so an offset between car and road is obvious in any view.
                if (heightMap) {
                    let roadY = null;
                    let nearest = Number.POSITIVE_INFINITY;
                    for (const path of [track.centerline, branchPath]) {
                        for (const point of path) {
                            const dx = -point.x - position.x;
                            const dz = -point.z - position.z;
                            const distance = dx * dx + dz * dz;
                            if (distance < nearest) {
                                nearest = distance;
                                roadY = point.y;
                            }
                        }
                    }
                    if (roadY !== null && Math.abs(position.y - roadY) > 0.3) {
                        const height = Math.abs(position.y - roadY);
                        viewCar.drop.position.set(position.x, (position.y + roadY) / 2, position.z);
                        viewCar.drop.scale.set(1, height, 1);
                        viewCar.drop.visible = true;
                    } else {
                        viewCar.drop.visible = false;
                    }
                    viewCar.debugY = position.y;
                    viewCar.debugRoadY = roadY;
                } else {
                    viewCar.drop.visible = false;
                }
                viewCar.marker.traverse((object) => {
                    if (!(object instanceof THREE.Mesh)) return;
                    const material = object.material as THREE.MeshStandardMaterial;
                    if (material.transparent !== wrecked) {
                        material.transparent = wrecked;
                        material.needsUpdate = true;
                    }
                    material.opacity = wrecked ? 0.18 : 1;
                    material.depthWrite = !wrecked;
                    // Height mode paints the car by its elevation, the same ramp
                    // the road uses, so a flat screenshot still shows the climb.
                    if (!onRoad(track, -position.x, -position.z)) {
                        material.color.setRGB(1, 0.1, 0.62);
                        material.emissive.setRGB(1, 0.1, 0.62);
                    } else if (heightMap) {
                        const [r, g, b] = heightRamp(position.y, low, high);
                        material.color.setRGB(r, g, b);
                        material.emissive.setRGB(r, g, b);
                    } else {
                        baseColour.set(car.color);
                        if (!material.color.equals(baseColour)) {
                            material.color.copy(baseColour);
                            material.emissive.copy(baseColour);
                        }
                    }
                });
                if (direction) {
                    // The steering byte tells the drift side: 127 is straight,
                    // 0 and 254 are full lock. A sliding car's nose points into
                    // the slide, not along its velocity, so angle the box the
                    // way the wheel is turned.
                    const steeringFrames = active?.frames ?? car.smoothed;
                    const frame = steeringFrames[indexAt(steeringFrames, time)];
                    const centered = ((frame?.steering ?? 127) - 127) / 127;
                    const slip = Math.abs(centered) > 0.25 ? -centered * 0.3 : 0;
                    viewCar.marker.rotation.y = Math.atan2(direction.x, direction.y) + slip;
                }
            }
        });

        if (state.branch) state.branch.visible = time >= state.branchStart;
        // Once the route change opens, the old road turns see-through, so
        // whatever runs under it shows through.
        if (state.closedRoad) setClosedRoadFade(state.closedRoad, time >= state.branchStart);
        // Once the route change opens, the old road is gone: the branch replaces it.

        const followed = world.find((car) => car.key === followKey);
        state.follow(followed?.smoothed ?? null, time);
    }, [time, world, followKey, mode, wrecks]);

    return (
        <div style={{ position: 'relative', width: '100%', height: 560, borderRadius: 6, overflow: 'hidden' }}>
            <div ref={mount} style={{ width: '100%', height: '100%', background: '#090b0e' }} />
            {speedNotice && locked && (
                <div
                    style={{
                        position: 'absolute',
                        inset: 0,
                        display: 'flex',
                        alignItems: 'center',
                        justifyContent: 'center',
                        pointerEvents: 'none',
                    }}
                >
                    <div
                        style={{
                            padding: '10px 20px',
                            borderRadius: 6,
                            background: 'rgba(9, 11, 14, 0.85)',
                            border: '1px solid rgba(120, 170, 220, 0.55)',
                            color: '#e8f1fb',
                            fontSize: 30,
                            fontWeight: 700,
                            fontVariantNumeric: 'tabular-nums',
                        }}
                    >
                        {speedLabel}
                    </div>
                </div>
            )}
            {!locked && hint && (
                <div
                    style={{
                        position: 'absolute',
                        inset: 0,
                        display: 'flex',
                        alignItems: 'center',
                        justifyContent: 'center',
                        background: 'rgba(4, 7, 11, 0.45)',
                        pointerEvents: 'none',
                    }}
                >
                    <div
                        style={{
                            padding: '14px 22px',
                            borderRadius: 6,
                            background: 'rgba(9, 11, 14, 0.92)',
                            border: '1px solid rgba(120, 170, 220, 0.55)',
                            color: '#e8f1fb',
                            fontSize: 16,
                            fontWeight: 600,
                            textAlign: 'center',
                            lineHeight: 1.4,
                        }}
                    >
                        Click to move the camera
                        <div style={{ marginTop: 3, fontSize: 12, fontWeight: 400, color: '#9fb6cc' }}>Esc to stop</div>
                    </div>
                </div>
            )}
            <div
                style={{
                    position: 'absolute',
                    left: 12,
                    top: 12,
                    padding: '6px 8px',
                    borderRadius: 4,
                    background: 'rgba(9, 11, 14, 0.72)',
                    color: '#dee2e6',
                    fontSize: 12,
                    minWidth: 172,
                    pointerEvents: 'none',
                }}
            >
                <div
                    style={{ color: '#6c757d', fontSize: 10, marginBottom: 2 }}
                    title="Order of the cars as drawn, from the transmitted positions. The game scores AI cars separately and can disagree."
                >
                    ORDER AS DRAWN
                </div>
                {standings.map((row) => (
                    <div key={row.key} style={{ display: 'flex', alignItems: 'center', gap: 6, lineHeight: 1.6 }}>
                        <span style={{ width: 14, textAlign: 'right', color: '#adb5bd' }}>{row.position}</span>
                        <span
                            style={{
                                width: 8,
                                height: 8,
                                borderRadius: 999,
                                background: row.color,
                                flex: '0 0 auto',
                            }}
                        />
                        <span
                            style={{
                                flex: '1 1 auto',
                                maxWidth: 106,
                                overflow: 'hidden',
                                textOverflow: 'ellipsis',
                                whiteSpace: 'nowrap',
                            }}
                        >
                            {row.name}
                        </span>
                        <span style={{ color: '#adb5bd', fontVariantNumeric: 'tabular-nums' }}>
                            {row.position === 1 ? `L${row.lap}` : `+${row.gap.toFixed(1)}`}
                        </span>
                    </div>
                ))}
            </div>
            <div
                style={{
                    position: 'absolute',
                    left: 12,
                    bottom: 12,
                    padding: '4px 8px',
                    borderRadius: 4,
                    background: 'rgba(9, 11, 14, 0.72)',
                    color: '#adb5bd',
                    fontSize: 12,
                    pointerEvents: 'none',
                }}
            >
                {mode === 'follow'
                    ? `Following ${cars.find((car) => car.key === followKey)?.name ?? 'player'} · Drag to orbit · Scroll to zoom`
                    : locked
                      ? `Mouse looks · WASD move · Q/E down/up · Shift faster · Scroll: ${speedLabel}`
                      : `Click to capture the mouse, or drag to look · WASD move · Q/E down/up · Scroll: ${speedLabel}`}
            </div>
        </div>
    );
}
