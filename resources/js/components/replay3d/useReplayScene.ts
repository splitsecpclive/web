import { useEffect, useRef, useState } from 'react';

import { buildCarViews } from '../../lib/replay3d/scene/carViews';
import { createScene, type SceneView } from '../../lib/replay3d/scene/createScene';
import { updateCars } from '../../lib/replay3d/scene/updateCars';
import { applyColourMode, setClosedRoadFade } from '../../lib/replay3d/trackGeometry';
import type { CameraMode, WorldCar, Wreck } from '../../lib/replay3d/types';
import type { TrackModel } from '../../lib/tracks/downtown';

interface Options {
    track: TrackModel;
    world: WorldCar[];
    branch: { start: number } | null;
    time: number;
    mode: CameraMode;
    followKey: string;
    wrecks: Wreck[];
    showTiles: boolean;
    heightMap: boolean;
    resetToken: number;
}

/** A value the render loop can read the latest of. */
function useLatest<T>(value: T) {
    const ref = useRef(value);
    ref.current = value;
    return ref;
}

/** What the scene says about the mouse, for the overlays. */
function useSceneStatus() {
    const speed = useRef(2.5);
    const [speedLabel, setSpeedLabel] = useState('2.50x');
    const [locked, setLocked] = useState(false);
    const [hint, setHint] = useState(false);
    const [speedNotice, setSpeedNotice] = useState(false);
    const noticeTimer = useRef<number | null>(null);
    const events = {
        lock: setLocked,
        hint: setHint,
        speed: () => {
            setSpeedLabel(`${speed.current.toFixed(2)}x`);
            setSpeedNotice(true);
            if (noticeTimer.current !== null) window.clearTimeout(noticeTimer.current);
            noticeTimer.current = window.setTimeout(() => setSpeedNotice(false), 900);
        },
    };
    return { speed, speedLabel, locked, hint, speedNotice, noticeTimer, events };
}

/** Keeps a 3D scene in the returned `mount` element in step with the props. */
export function useReplayScene(options: Options) {
    const { track, world, branch, time, mode, followKey, wrecks, showTiles, heightMap, resetToken } = options;
    const mount = useRef<HTMLDivElement>(null);
    const view = useRef<SceneView | null>(null);
    const status = useSceneStatus();
    // The hash is written from the render loop; it reads the playhead from here.
    const sources = {
        time: useLatest(time),
        speed: status.speed,
        heightMap: useLatest(heightMap),
        showTiles: useLatest(showTiles),
        track: useLatest(track),
        branch: useLatest(branch),
    };

    useEffect(() => {
        const road = view.current?.road;
        if (!road) return;
        road.cells.visible = showTiles;
        road.quads.visible = showTiles;
        if (!showTiles) road.highlight.visible = false;
    }, [showTiles]);

    useEffect(() => {
        if (resetToken > 0) view.current?.reset();
    }, [resetToken]);

    useEffect(() => {
        const element = mount.current;
        if (!element) return;
        const scene = createScene(element, sources, status.events);
        view.current = scene;
        return () => {
            if (status.noticeTimer.current !== null) window.clearTimeout(status.noticeTimer.current);
            scene.dispose();
            view.current = null;
        };
    }, []);

    useEffect(() => {
        view.current?.setTrack(track);
    }, [track]);

    useEffect(() => {
        if (view.current) buildCarViews(view.current, world, track, sources.heightMap.current);
    }, [world, branch]);

    useEffect(() => {
        view.current?.setMode(mode);
    }, [mode]);

    useEffect(() => {
        const state = view.current;
        if (!state) return;
        const { ribbon, closedRoad, branch: branchRoad, branchStart } = state.road;
        applyColourMode(ribbon, heightMap);
        if (branchRoad) applyColourMode(branchRoad, heightMap);
        if (closedRoad) {
            applyColourMode(closedRoad, heightMap);
            setClosedRoadFade(closedRoad, sources.time.current >= branchStart);
        }
        // Trails carry both colour sets; swap whichever the mode needs.
        for (const car of state.cars) {
            for (const trail of car.trails) applyColourMode(trail.line, heightMap);
        }
    }, [heightMap]);

    useEffect(() => {
        const state = view.current;
        if (!state) return;
        updateCars(state.cars, world, { track, time, wrecks, heightMap });
        const { branch: branchRoad, closedRoad, branchStart } = state.road;
        if (branchRoad) branchRoad.visible = time >= branchStart;
        // Once the route change opens, the old road turns see-through, so
        // whatever runs under it shows through.
        if (closedRoad) setClosedRoadFade(closedRoad, time >= branchStart);
        const followed = world.find((car) => car.key === followKey);
        state.follow(followed?.smoothed ?? null, time);
    }, [time, world, followKey, mode, wrecks]);

    return { mount, status };
}
