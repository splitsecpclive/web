import { useMemo } from 'react';

import type { CameraMode, Replay3DCar, Wreck } from '../lib/replay3d/types';
import { branchOf, buildWorld, standingsAt } from '../lib/replay3d/world';
import type { TrackModel } from '../lib/tracks/downtown';
import { CaptureHint, ControlsHelp, SpeedNotice } from './replay3d/SceneOverlays';
import Standings from './replay3d/Standings';
import { useReplayScene } from './replay3d/useReplayScene';

export type { CameraMode };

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
    wrecks?: Wreck[];
    showTiles?: boolean;
    /** Paint the road and the cars by elevation, for reading height in a shot. */
    heightMap?: boolean;
    /** Bumped by the page's reset button. */
    resetToken?: number;
}) {
    const world = useMemo(() => buildWorld(cars, track, segments), [cars, track, segments]);
    const branch = useMemo(() => branchOf(world), [world]);
    const standings = useMemo(() => standingsAt(world, track, time), [world, track, time]);
    const options = { track, world, branch, time, mode, followKey, wrecks, showTiles, heightMap, resetToken };
    const { mount, status } = useReplayScene(options);
    const { locked, speedLabel } = status;

    const help =
        mode === 'follow'
            ? `Following ${cars.find((car) => car.key === followKey)?.name ?? 'player'} · Drag to orbit · Scroll to zoom`
            : locked
              ? `Mouse looks · WASD move · Q/E down/up · Shift faster · Scroll: ${speedLabel}`
              : `Click to capture the mouse, or drag to look · WASD move · Q/E down/up · Scroll: ${speedLabel}`;

    return (
        <div style={{ position: 'relative', width: '100%', height: 560, borderRadius: 6, overflow: 'hidden' }}>
            <div ref={mount} style={{ width: '100%', height: '100%', background: '#090b0e' }} />
            {status.speedNotice && locked && <SpeedNotice label={speedLabel} />}
            {!locked && status.hint && <CaptureHint />}
            <Standings rows={standings} />
            <ControlsHelp text={help} />
        </div>
    );
}
