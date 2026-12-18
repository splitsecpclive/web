/** What the replay viewer derives from a decoded replay. */
import type { Frame, Replay, ReplayEvent } from './replayFile';
import type { Wreck } from './replay3d/types';

export interface Segment {
    start: number;
    end: number;
    frames: Frame[];
}

const COLORS = ['#0dcaf0', '#ffc107', '#198754', '#dc3545', '#6f42c1', '#fd7e14', '#20c997', '#e83e8c'];

export function seconds(ms: number) {
    const total = Math.max(0, ms) / 1000;
    const minutes = Math.floor(total / 60);
    const remainder = total - minutes * 60;
    return `${minutes}:${remainder.toFixed(3).padStart(6, '0')}`;
}

export function colorForCar(car: number) {
    let hash = 0;
    const text = String(car);
    for (let index = 0; index < text.length; index += 1) {
        hash = (hash * 31 + text.charCodeAt(index)) >>> 0;
    }
    return COLORS[hash % COLORS.length];
}

/** Split a replay into its contiguous races (a rematch can share one file). */
export function segmentsOf(frames: Frame[]): Segment[] {
    const sorted = [...frames].sort((a, b) => a.t - b.t);
    const segments: Segment[] = [];
    let current: Frame[] = [];

    for (const frame of sorted) {
        if (current.length && frame.t - current[current.length - 1].t > 5000) {
            segments.push({
                start: current[0].t,
                end: current[current.length - 1].t,
                frames: current,
            });
            current = [];
        }
        current.push(frame);
    }

    if (current.length) {
        segments.push({
            start: current[0].t,
            end: current[current.length - 1].t,
            frames: current,
        });
    }
    return segments;
}

/**
 * Holds a car's position across race gaps: the first race's first value fills
 * the run-up to the start, and the previous race's last value fills the pauses
 * between races.
 */
function fillGaps(frames: Frame[], start: number, end: number): Frame[] {
    const valid = frames
        .filter((frame) => !(frame.place === 255 && frame.x === 0 && frame.z === 0) && frame.y > -20 && frame.y < 20)
        .sort((a, b) => a.t - b.t);
    if (!valid.length) return [];

    const out: Frame[] = [];
    if (valid[0].t > start) out.push({ ...valid[0], t: start });

    for (let index = 0; index < valid.length; index += 1) {
        const frame = valid[index];
        if (index > 0 && frame.t - valid[index - 1].t > 5000) {
            out.push({ ...valid[index - 1], t: frame.t - 1 });
        }
        out.push(frame);
    }

    if (out.length && out[out.length - 1].t < end) {
        out.push({ ...out[out.length - 1], t: end });
    }
    return out;
}

/** Frames by the game's car object. */
function byCar(frames: Frame[]): Map<number, Frame[]> {
    const grouped = new Map<number, Frame[]>();
    for (const frame of frames) {
        const list = grouped.get(frame.car);
        if (list) list.push(frame);
        else grouped.set(frame.car, [frame]);
    }
    return grouped;
}

/** The game's race number of each car object. */
export function carNumbersOf(replay: Replay): Map<number, number> {
    const map = new Map<number, number>();
    for (const car of replay.cars ?? []) map.set(car.object, car.number);
    return map;
}

/**
 * Who drove each car number. Only `driver` says so: each game sends its
 * player's car and its AI cars alike, so the sender is not the driver. An
 * AI car has its driver's name when the race kept what the games picked
 * them from.
 */
export function driversOf(replay: Replay): Map<number, string> {
    const names = new Map(replay.players.map((player) => [player.pid, player.name]));
    const map = new Map<number, string>();
    for (const car of replay.cars ?? []) {
        const name = car.driver === undefined ? undefined : names.get(car.driver);
        if (name) map.set(car.number, name);
        else if (car.ai) map.set(car.number, car.name ?? `AI ${car.number}`);
    }
    return map;
}

/** Each car over the whole timeline. Colours are keyed by the game's car object, so a car keeps its colour. */
export function carsOf(
    frames: Frame[],
    carNumbers: Map<number, number>,
    drivers: Map<number, string>,
    start: number,
    end: number,
) {
    return [...byCar(frames).entries()]
        .map(([car, groupFrames]) => {
            const filled = fillGaps(groupFrames, start, end);
            const number = carNumbers.get(car) ?? car;
            return {
                key: `car:${car}`,
                car,
                number,
                frames: filled,
                color: colorForCar(car),
                name: drivers.get(number) ?? `Car ${number}`,
            };
        })
        .sort((a, b) => a.number - b.number);
}

/** The events within the timeline, oldest first. */
export function eventsOf(replay: Replay, start: number, end: number): ReplayEvent[] {
    return [...(replay.events ?? [])].filter((event) => event.t >= start && event.t <= end).sort((a, b) => a.t - b.t);
}

/**
 * A wreck holds the car at the crash until its reset teleports it back to
 * the road. Keep that interval so the 3D marker can fade while it waits.
 */
export function wrecksOf(events: ReplayEvent[], end: number): Wreck[] {
    const list: Wreck[] = [];
    const open = new Map<number, number>();
    for (const event of events) {
        if (event.kind === 'wreck') {
            open.set(event.car, event.t);
        } else if (event.kind === 'reset' && open.has(event.car)) {
            list.push({ car: event.car, start: open.get(event.car) as number, end: event.t });
            open.delete(event.car);
        }
    }
    for (const [car, start] of open) list.push({ car, start, end });
    return list;
}

/**
 * The grid the game put each car on, straight from the telemetry: the first
 * race frame, its tile, its position inside that tile, and how long the car
 * then stood still. Slots are about 8 m apart, so this is the number the
 * mapped start has to match. It needs no track model, which makes it the
 * one start view that works for every track.
 */
export function gridOf(frames: Frame[], segments: Segment[], carNumbers: Map<number, number>) {
    if (!segments.length) return [];
    const start = segments[0].start;
    const until = Math.min(segments[0].end, start + 15_000);
    const raced = frames.filter(
        (frame) =>
            frame.t >= start &&
            frame.t <= until &&
            !(frame.place === 255 && frame.x === 0 && frame.z === 0) &&
            frame.y > -20 &&
            frame.y < 20,
    );
    return [...byCar(raced).entries()]
        .map(([car, groupFrames]) => {
            const sorted = groupFrames.sort((a, b) => a.t - b.t);
            const first = sorted[0];
            const moved = sorted.find((frame) => Math.hypot(frame.x - first.x, frame.z - first.z) > 3);
            return {
                car,
                number: carNumbers.get(car) ?? car,
                color: colorForCar(car),
                t: first.t,
                place: first.place,
                extra: first.extra,
                x: first.x,
                y: first.y,
                z: first.z,
                held: moved ? moved.t - first.t : null,
            };
        })
        .sort((a, b) => a.t - b.t || a.number - b.number);
}
