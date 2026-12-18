import { useMemo } from 'react';

import {
    carNumbersOf,
    carsOf,
    driversOf,
    eventsOf,
    gridOf,
    segmentsOf,
    wrecksOf,
    type Segment,
} from '../../lib/replayData';
import type { Replay } from '../../lib/replayFile';
import { trackById } from '../../lib/tracks';
import { modelFromRoads } from '../../lib/tracks/fromRoads';
import type { RoadMap } from '../../lib/tracks/fromRoads';

/** The track the replay was raced on: surveyed, or learned from the recorded matches. */
function useTrack(replay: Replay, roads: RoadMap | null) {
    const track = trackById(replay.track);
    // The learned model only needs the race's first tile to pick where the road
    // starts. Keying the memo on that frame instead of the whole live array
    // keeps the track object stable as batches append, so the 3D view is not
    // rebuilt (and its camera reset) on every update.
    const firstFrame = replay.frames[0];
    const learned = useMemo(
        () => (track?.model || !roads ? null : modelFromRoads(roads, track?.name, firstFrame ? [firstFrame] : [])),
        [track, roads, firstFrame],
    );
    return { track, model: track?.model ?? learned?.model ?? null, confidence: learned?.confidence ?? null };
}

function useCars(replay: Replay, segments: Segment[], start: number, end: number) {
    const frames = useMemo(() => segments.flatMap((segment) => segment.frames), [segments]);
    const carNumbers = useMemo(() => carNumbersOf(replay), [replay.cars]);
    const drivers = useMemo(() => driversOf(replay), [replay.cars, replay.players]);
    const cars = useMemo(
        () => carsOf(frames, carNumbers, drivers, start, end),
        [frames, carNumbers, drivers, start, end],
    );
    const vehicles = useMemo(
        () =>
            cars.map((car) => ({
                key: car.key,
                name: car.name,
                car: car.car,
                number: car.number,
                total: car.frames.length,
                color: car.color,
            })),
        [cars],
    );
    return { carNumbers, drivers, cars, vehicles };
}

export type Vehicle = ReturnType<typeof useCars>['vehicles'][number];

export function useReplayData(replay: Replay, roads: RoadMap | null) {
    const track = useTrack(replay, roads);
    const segments = useMemo(() => segmentsOf(replay.frames), [replay.frames]);
    const segmentRanges = useMemo(
        () => segments.map((segment) => ({ start: segment.start, end: segment.end })),
        [segments],
    );
    const timelineStart = segments[0]?.start ?? 0;
    const timelineEnd = segments[segments.length - 1]?.end ?? 0;
    const cars = useCars(replay, segments, timelineStart, timelineEnd);
    const events = useMemo(
        () => eventsOf(replay, timelineStart, timelineEnd),
        [replay.events, timelineStart, timelineEnd],
    );
    const wrecks = useMemo(() => wrecksOf(events, timelineEnd), [events, timelineEnd]);
    const grid = useMemo(
        () => gridOf(replay.frames, segments, cars.carNumbers),
        [replay.frames, segments, cars.carNumbers],
    );
    return { ...track, ...cars, segmentRanges, timelineStart, timelineEnd, events, wrecks, grid };
}
