import { Button, Input, Label } from 'reactstrap';

import type { CameraMode } from '../../lib/replay3d/types';
import type { Vehicle } from './useReplayData';

function Toggle({
    id,
    label,
    checked,
    onChange,
}: {
    id: string;
    label: string;
    checked: boolean;
    onChange: (checked: boolean) => void;
}) {
    return (
        <div className="form-check ms-2">
            <Input
                id={id}
                type="checkbox"
                className="form-check-input"
                checked={checked}
                onChange={(event) => onChange(event.target.checked)}
            />
            <Label for={id} className="form-check-label small text-secondary">
                {label}
            </Label>
        </div>
    );
}

/** How the 3D view is looked at. */
export default function ViewOptions({
    cameraMode,
    onCameraMode,
    showTiles,
    onShowTiles,
    heightMap,
    onHeightMap,
    onReset,
    followKey,
    onFollowKey,
    vehicles,
}: {
    cameraMode: CameraMode;
    onCameraMode: (mode: CameraMode) => void;
    showTiles: boolean;
    onShowTiles: (shown: boolean) => void;
    heightMap: boolean;
    onHeightMap: (shown: boolean) => void;
    onReset: () => void;
    followKey: string;
    onFollowKey: (key: string) => void;
    vehicles: Vehicle[];
}) {
    return (
        <div className="d-flex flex-wrap align-items-end gap-2 mt-3">
            <div>
                <Label for="camera-mode" className="small text-secondary mb-1">
                    Camera
                </Label>
                <Input
                    id="camera-mode"
                    type="select"
                    value={cameraMode}
                    onChange={(event) => onCameraMode(event.target.value as CameraMode)}
                >
                    <option value="free">Free camera</option>
                    <option value="follow">Follow car</option>
                </Input>
            </div>
            <Toggle id="show-tiles" label="Tile boundaries" checked={showTiles} onChange={onShowTiles} />
            <Toggle id="height-map" label="Height colours" checked={heightMap} onChange={onHeightMap} />
            <div>
                <Label className="small text-secondary mb-1 d-block">&nbsp;</Label>
                <Button color="secondary" size="sm" outline type="button" onClick={onReset}>
                    Reset view
                </Button>
            </div>
            {cameraMode === 'follow' && (
                <div>
                    <Label for="follow-player" className="small text-secondary mb-1">
                        Follow car
                    </Label>
                    <Input
                        id="follow-player"
                        type="select"
                        value={followKey}
                        onChange={(event) => onFollowKey(event.target.value)}
                        style={{ minWidth: 220 }}
                    >
                        {vehicles.map((vehicle) => (
                            <option key={vehicle.key} value={vehicle.key}>
                                {vehicle.name}
                            </option>
                        ))}
                    </Input>
                </div>
            )}
        </div>
    );
}
