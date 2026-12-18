import { useEffect, useState } from 'react';
import { Card, CardBody } from 'reactstrap';

import type { CameraMode } from '../../lib/replay3d/types';
import type { TrackModel } from '../../lib/tracks';
import Replay3D from '../Replay3D';
import Transport from './Transport';
import type { useReplayData } from './useReplayData';
import type { Timeline } from './useTimeline';
import ViewOptions from './ViewOptions';

/** The car the follow camera rides with: the first one, until another is picked. */
function useFollowedCar(vehicles: { key: string }[]) {
    const [followKey, setFollowKey] = useState('');
    useEffect(() => {
        if (!vehicles.length) {
            if (followKey) setFollowKey('');
            return;
        }
        if (!vehicles.some((vehicle) => vehicle.key === followKey)) {
            setFollowKey(vehicles[0]?.key ?? '');
        }
    }, [vehicles, followKey]);
    return [followKey, setFollowKey] as const;
}

/** The 3D view with its playback and camera controls. */
export default function Viewport({
    track,
    data,
    timeline,
    showTiles,
    onShowTiles,
}: {
    track: TrackModel;
    data: ReturnType<typeof useReplayData>;
    timeline: Timeline;
    showTiles: boolean;
    onShowTiles: (shown: boolean) => void;
}) {
    const [cameraMode, setCameraMode] = useState<CameraMode>('free');
    // Height ramp, off unless the link says otherwise; the viewer keeps it in the hash.
    const [heightMap, setHeightMap] = useState(
        () => new URLSearchParams(window.location.hash.replace(/^#/, '')).get('height') === '1',
    );
    const [resetToken, setResetToken] = useState(0);
    const [followKey, setFollowKey] = useFollowedCar(data.vehicles);

    return (
        <Card className="mb-3">
            <CardBody>
                <Replay3D
                    track={track}
                    cars={data.cars}
                    time={timeline.shownTime}
                    mode={cameraMode}
                    followKey={followKey}
                    segments={data.segmentRanges}
                    wrecks={data.wrecks}
                    showTiles={showTiles}
                    heightMap={heightMap}
                    resetToken={resetToken}
                />
                <Transport timeline={timeline} />
                <ViewOptions
                    cameraMode={cameraMode}
                    onCameraMode={setCameraMode}
                    showTiles={showTiles}
                    onShowTiles={onShowTiles}
                    heightMap={heightMap}
                    onHeightMap={setHeightMap}
                    onReset={() => setResetToken((value) => value + 1)}
                    followKey={followKey}
                    onFollowKey={setFollowKey}
                    vehicles={data.vehicles}
                />
            </CardBody>
        </Card>
    );
}
