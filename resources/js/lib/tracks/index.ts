import { downtownCentral } from './downtown';
import type { TrackModel } from './downtown';

export type { TrackModel };

/**
 * One of the game's tracks, by the `track` byte the host sends in the lobby
 * (see `server/docs/lobby-car-track-mapping.md`). Race and Elimination share
 * the first eleven; the last four are Survival only.
 */
export interface Track {
    id: number;
    name: string;
    survival: boolean;
    /**
     * The reconstructed tile table and centreline the 3D view needs. Null until
     * a race on that track has been surveyed: the viewer cannot place a car
     * without them, so it shows the raw telemetry instead.
     */
    model: TrackModel | null;
}

const TRACKS: Track[] = [
    { id: 0, name: 'Airport Terminal', survival: false, model: null },
    { id: 1, name: 'Dry Docks', survival: false, model: null },
    { id: 2, name: 'Ferry Wharf', survival: false, model: null },
    { id: 3, name: 'Port Bridge', survival: false, model: null },
    { id: 4, name: 'Downtown Central', survival: false, model: downtownCentral },
    { id: 5, name: 'Expressway', survival: false, model: null },
    { id: 6, name: 'Construction Site', survival: false, model: null },
    { id: 7, name: 'Power Plant', survival: false, model: null },
    { id: 8, name: 'Storm Drain', survival: false, model: null },
    { id: 9, name: 'Canyon', survival: false, model: null },
    { id: 10, name: 'Airplane Graveyard', survival: false, model: null },
    { id: 11, name: 'Downtown Circuit', survival: true, model: null },
    { id: 12, name: 'Storm Drain Speedway', survival: true, model: null },
    { id: 13, name: 'Warehouse Strip', survival: true, model: null },
    { id: 14, name: 'Desert Run', survival: true, model: null },
];

export function trackById(id: number | null | undefined): Track | null {
    if (id === null || id === undefined) return null;
    return TRACKS[id] ?? null;
}

export function trackName(id: number | null | undefined): string {
    if (id === null || id === undefined) return 'Unknown';
    return trackById(id)?.name ?? `Track ${id}`;
}
