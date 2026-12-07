/** The road's own shade: the surveyed road and the branch are drawn the same. */
export const ROAD_COLOUR: [number, number, number] = [0.16, 0.19, 0.23];

/** Anything the viewer needs to stand out against the road: bad road, off-road cars. */
export const PINK_COLOUR: [number, number, number] = [1, 0.08, 0.6];

/** A height-map ramp: deep blue low, red high, for reading elevation in a flat shot. */
export function heightRamp(value: number, min: number, max: number): [number, number, number] {
    const stops: [number, number, number][] = [
        [0.1, 0.25, 0.85],
        [0.1, 0.75, 0.85],
        [0.2, 0.85, 0.35],
        [0.95, 0.85, 0.15],
        [0.9, 0.2, 0.15],
    ];
    const t = Math.max(0, Math.min(1, (value - min) / Math.max(0.001, max - min)));
    const scaled = t * (stops.length - 1);
    const index = Math.min(stops.length - 2, Math.floor(scaled));
    const part = scaled - index;
    return [
        stops[index][0] + (stops[index + 1][0] - stops[index][0]) * part,
        stops[index][1] + (stops[index + 1][1] - stops[index][1]) * part,
        stops[index][2] + (stops[index + 1][2] - stops[index][2]) * part,
    ];
}
