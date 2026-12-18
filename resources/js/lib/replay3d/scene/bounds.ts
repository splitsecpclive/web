import type { TrackModel } from '../../tracks/downtown';

/** Where the track lies in scene space, which the camera, light and grid are placed by. */
export interface Bounds {
    cx: number;
    cz: number;
    extent: number;
    /** The free camera's speed at 1x. */
    baseSpeed: number;
}

export function updateBounds(bounds: Bounds, model: TrackModel) {
    const xs = model.centerline.map((point) => -point.x);
    const zs = model.centerline.map((point) => -point.z);
    bounds.cx = (Math.min(...xs) + Math.max(...xs)) / 2;
    bounds.cz = (Math.min(...zs) + Math.max(...zs)) / 2;
    bounds.extent = Math.max(Math.max(...xs) - Math.min(...xs), Math.max(...zs) - Math.min(...zs), 1);
    bounds.baseSpeed = Math.max(bounds.extent * 0.08, 20);
}
