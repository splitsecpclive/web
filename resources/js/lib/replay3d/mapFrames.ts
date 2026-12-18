import { downtownExtras } from '../tracks/downtownExtras';
import type { TrackModel } from '../tracks/downtown';
import type { Replay3DFrame, WorldFrame } from './types';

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

type Point = { x: number; z: number };
/** The correction that puts the frame at `index` exactly on its tile. */
type Anchor = { index: number; dx: number; dz: number };
/** A frame's tile: its index on the lap, or null for one the model lacks. */
type Match = number | null;

const extraOf = (frame: Replay3DFrame) => extraTiles.get(`${frame.place}:${frame.extra}`) ?? null;

/** The candidate the fewest steps along the lap from where the car was. */
function closestTile(candidates: number[], distanceTo: (candidate: number) => number, limit: number): Match {
    let best: Match = null;
    let nearest = limit;
    for (const candidate of candidates) {
        const distance = distanceTo(candidate);
        if (distance < nearest) {
            nearest = distance;
            best = candidate;
        }
    }
    return best;
}

/** Matches each frame's `(place, extra)` forward along the lap sequence. */
function matchTiles(frames: Replay3DFrame[], tiles: TrackModel['tiles']): Match[] {
    const byKey = new Map<string, number[]>();
    tiles.forEach((tile, index) => {
        const key = `${tile.place}:${tile.extra}`;
        const list = byKey.get(key);
        if (list) list.push(index);
        else byKey.set(key, [index]);
    });

    let pointer: Match = null;
    return frames.map((frame) => {
        const candidates = byKey.get(`${frame.place}:${frame.extra}`) ?? [];
        const from: Match = pointer;
        let best: Match;
        if (candidates.length === 1) {
            // Tile keys are unique, so the only candidate is the match. The
            // lookahead below is for repeated keys and must not reject this one
            // just because a long branch passed since the last matched tile.
            best = candidates[0];
        } else if (from === null) {
            // The race starts near the start/finish tile, so the first frame
            // belongs to the instance closest to index 0.
            best = closestTile(
                candidates,
                (candidate) => Math.min(candidate, tiles.length - candidate),
                Number.POSITIVE_INFINITY,
            );
        } else {
            best = closestTile(
                candidates,
                (candidate) => (candidate - from + tiles.length) % tiles.length,
                MAX_LOOKAHEAD,
            );
        }
        if (best !== null) pointer = best;
        return best;
    });
}

/** The unbroken runs of updates, as `[from, to)` index ranges. */
function cutPieces(frames: Replay3DFrame[]): { from: number; to: number }[] {
    const cuts: { from: number; to: number }[] = [];
    let from = 0;
    for (let index = 1; index <= frames.length; index += 1) {
        if (index === frames.length || frames[index].t - frames[index - 1].t > BREAK_MS) {
            cuts.push({ from, to: index });
            from = index;
        }
    }
    return cuts;
}

/**
 * A continuous line, advancing by the local deltas inside a tile and at the
 * last speed across an unknown one.
 */
function tracePath(piece: Replay3DFrame[], ends: Match[], tiles: TrackModel['tiles']): Point[] {
    const path: Point[] = [];
    let speed: Point | null = null;
    for (let index = 0; index < piece.length; index += 1) {
        const frame = piece[index];
        const end = ends[index];
        const tile = end === null ? extraOf(frame) : tiles[end];
        if (index === 0) {
            path.push({ x: frame.x + (tile?.tx ?? 0), z: frame.z + (tile?.tz ?? 0) });
            continue;
        }
        const previous = piece[index - 1];
        const last = path[index - 1];
        const dt = (frame.t - previous.t) / 1000;
        let x = last.x;
        let z = last.z;
        if (frame.place === previous.place && frame.extra === previous.extra) {
            x = last.x + frame.x - previous.x;
            z = last.z + frame.z - previous.z;
        } else if (speed && dt > 0) {
            x = last.x + speed.x * dt;
            z = last.z + speed.z * dt;
        }
        if (dt > 0) speed = { x: (x - last.x) / dt, z: (z - last.z) / dt };
        path.push({ x, z });
    }
    return path;
}

/**
 * Every frame whose tile is known is exact. Each correction is spread over its
 * neighbours: a tile boundary can step a few metres (the survey's tile origins
 * carry that much error), and anchoring every frame exactly turns the step into
 * a kink that the trail curve then exaggerates into a loop. The motion stays in
 * the path; only the correction is smoothed.
 */
function smoothedAnchors(piece: Replay3DFrame[], ends: Match[], tiles: TrackModel['tiles'], path: Point[]): Anchor[] {
    const anchors: Anchor[] = [];
    for (let index = 0; index < piece.length; index += 1) {
        const end = ends[index];
        const tile = end === null ? extraOf(piece[index]) : tiles[end];
        if (!tile) continue;
        anchors.push({
            index,
            dx: piece[index].x + tile.tx - path[index].x,
            dz: piece[index].z + tile.tz - path[index].z,
        });
    }
    return anchors.map((anchor, index) => {
        const window = anchors.slice(Math.max(0, index - 3), index + 4);
        return {
            index: anchor.index,
            dx: window.reduce((sum, item) => sum + item.dx, 0) / window.length,
            dz: window.reduce((sum, item) => sum + item.dz, 0) / window.length,
        };
    });
}

/** The correction at `index`, blended by time between the anchors around it. */
function correctionAt(
    piece: Replay3DFrame[],
    index: number,
    before: Anchor | null,
    after: Anchor | null,
): { dx: number; dz: number } {
    if (!before) return { dx: after?.dx ?? 0, dz: after?.dz ?? 0 };
    if (!after) return { dx: before.dx, dz: before.dz };
    const span = piece[after.index].t - piece[before.index].t;
    const part = span > 0 ? (piece[index].t - piece[before.index].t) / span : 1;
    const blend = Math.min(1, Math.max(0, part));
    return { dx: before.dx + (after.dx - before.dx) * blend, dz: before.dz + (after.dz - before.dz) * blend };
}

function mapPiece(piece: Replay3DFrame[], ends: Match[], tiles: TrackModel['tiles']): WorldFrame[] {
    const path = tracePath(piece, ends, tiles);
    const anchors = smoothedAnchors(piece, ends, tiles, path);
    let anchor = -1;
    return piece.map((frame, index) => {
        while (anchor + 1 < anchors.length && anchors[anchor + 1].index <= index) anchor += 1;
        const before = anchor >= 0 ? anchors[anchor] : null;
        const { dx, dz } = correctionAt(piece, index, before, anchors[anchor + 1] ?? null);
        const end = ends[index];
        return {
            t: frame.t,
            x: path[index].x + dx,
            y: frame.y + (end === null ? (extraOf(frame)?.ty ?? 0) : tiles[end].ty),
            z: path[index].z + dz,
            place: frame.place,
            extra: frame.extra,
            steering: frame.steering ?? 127,
            tile: end,
        };
    });
}

/**
 * A fall respawn moves the car without driving; break the line there instead of
 * drawing the jump across the map.
 */
function splitAtRespawns(frames: WorldFrame[]): WorldFrame[][] {
    const runs: WorldFrame[][] = [];
    let run: WorldFrame[] = [];
    for (const frame of frames) {
        const last = run[run.length - 1];
        if (last && Math.hypot(frame.x - last.x, frame.z - last.z) > RESET_JUMP) {
            runs.push(run);
            run = [];
        }
        run.push(frame);
    }
    if (run.length) runs.push(run);
    return runs;
}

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
export function mapFrames(frames: Replay3DFrame[], track: TrackModel): WorldFrame[][] {
    const { tiles } = track;
    const valid = frames.filter(
        (frame) => !(frame.place === 255 && frame.x === 0 && frame.z === 0) && frame.y > -20 && frame.y < 20,
    );
    if (!valid.length || !tiles.length) return [];

    const matches = matchTiles(valid, tiles);
    return cutPieces(valid).flatMap(({ from, to }) =>
        splitAtRespawns(mapPiece(valid.slice(from, to), matches.slice(from, to), tiles)),
    );
}
