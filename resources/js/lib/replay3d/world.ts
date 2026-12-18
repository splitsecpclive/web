import { branchPath } from '../tracks/branch';
import type { TrackModel } from '../tracks/downtown';
import { mapFrames } from './mapFrames';
import { numberAt, smooth, splitLaps } from './motion';
import { centrelineOf, progressOf } from './progress';
import type { Centreline } from './progress';
import type { Replay3DCar, WorldCar, WorldFrame } from './types';

type Segment = { start: number; end: number };

/** A car's pieces split into laps for the trails, and joined up for its marker. */
function lapsAndPath(pieces: WorldFrame[][], segments: Segment[], track: TrackModel) {
    const laps: WorldFrame[][] = [];
    const smoothed: WorldFrame[] = [];
    for (const piece of pieces) {
        const races = segments.length
            ? segments.map((segment) => piece.filter((frame) => frame.t >= segment.start && frame.t <= segment.end))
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
    return { laps, smoothed };
}

function worldCar(car: Replay3DCar, track: TrackModel, segments: Segment[], centre: Centreline): WorldCar {
    const pieces = mapFrames(car.frames, track);
    const { laps, smoothed } = lapsAndPath(pieces, segments, track);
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
}

export function buildWorld(cars: Replay3DCar[], track: TrackModel, segments: Segment[]): WorldCar[] {
    const centre = centrelineOf(track);
    return cars.map((car) => worldCar(car, track, segments, centre));
}

/**
 * When the route change is taken: the first frame of any car whose tile is
 * 231, the branch's own first tile. The branch road itself is fixed
 * geometry (branch.ts); its local positions jump too much to draw live.
 */
export function branchOf(world: WorldCar[]): { start: number } | null {
    let start = Number.POSITIVE_INFINITY;
    for (const car of world) {
        for (const frame of car.smoothed) {
            if (frame.place === 231) start = Math.min(start, frame.t);
        }
    }
    if (!Number.isFinite(start) || !branchPath.length) return null;
    return { start };
}

export type Standing = ReturnType<typeof standingsAt>[number];

/** Live race order: progress along the centreline, with the laps counted. */
export function standingsAt(world: WorldCar[], track: TrackModel, time: number) {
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
}
