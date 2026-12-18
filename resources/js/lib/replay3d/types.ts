export interface Replay3DFrame {
    t: number;
    x: number;
    y: number;
    z: number;
    place: number;
    extra: number;
    /** The game's steering axis: 127 is straight, 0 and 254 full lock. */
    steering?: number;
}

export interface Replay3DCar {
    key: string;
    name: string;
    color: string;
    /** The game's car number, for the event feed. */
    car: number;
    /** The game's 0-7 race number, which the wreck events use. */
    number: number;
    frames: Replay3DFrame[];
}

export interface WorldFrame {
    t: number;
    x: number;
    y: number;
    z: number;
    place: number;
    extra: number;
    steering: number;
    /** The lap position the frame was matched to, or null when it is unknown. */
    tile: number | null;
}

/** A car with its frames mapped onto the track, as the scene draws it. */
export interface WorldCar extends Omit<Replay3DCar, 'frames'> {
    frames: WorldFrame[];
    smoothed: WorldFrame[];
    laps: WorldFrame[][];
    progress: number[];
}

export interface Wreck {
    car: number;
    start: number;
    end: number;
}

export type CameraMode = 'free' | 'follow';
