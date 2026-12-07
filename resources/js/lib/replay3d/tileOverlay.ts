import { branchPath } from '../tracks/branch';
import { downtownExtras } from '../tracks/downtownExtras';
import type { TrackModel } from '../tracks/downtown';
import { normalAt } from './ribbon';

/** Half the overlay's width: wider than the road, so its edges stay visible. */
const HALF_ROAD = 13;
/** The overlay floats above the road, so the road never hides it. */
const LIFT = 1.4;
/** Tiles further apart than this are not joined: the band would cut across the map. */
const MAX_BAND = 80;
/** An extra tile is only part of the branch when its centre is this close to it. */
const EXTRA_REACH = 40;

/** A point in the scene's mirrored frame (x negated), as the road meshes are drawn. */
export type ScenePoint = [number, number, number];
export type BandCorners = [ScenePoint, ScenePoint, ScenePoint, ScenePoint];

export interface TileHit {
    place: number;
    extra: number;
    /** Table index on the main road; undefined for the branch's extra tiles. */
    index?: number;
    tx: number;
    ty: number;
    tz: number;
    /** Unit normal across the tile's crossing, in survey space. */
    nx: number;
    nz: number;
    /** The next tile along this tile's own route, for the hover band. */
    next: TileHit | null;
}

export interface TileBand {
    corners: BandCorners;
    shade: number;
}

export interface TileOverlay {
    /** Every tile the overlay can point at, main road first. */
    hits: TileHit[];
    /** The crossing line of every hit, as line-segment endpoints. */
    ticks: number[];
    /** The shaded bands between consecutive tiles. */
    bands: TileBand[];
}

/** The two ends of a tile's crossing, in scene space. */
function crossing(hit: TileHit): [ScenePoint, ScenePoint] {
    const y = hit.ty + LIFT;
    return [
        [-(hit.tx + hit.nx * HALF_ROAD), y, -(hit.tz + hit.nz * HALF_ROAD)],
        [-(hit.tx - hit.nx * HALF_ROAD), y, -(hit.tz - hit.nz * HALF_ROAD)],
    ];
}

/** The quad between two tiles' crossings, in scene space. */
export function bandCorners(a: TileHit, b: TileHit = a): BandCorners {
    const [aLeft, aRight] = crossing(a);
    const [bLeft, bRight] = crossing(b);
    return [aLeft, aRight, bRight, bLeft];
}

/** The crossing normal for a main-table tile: the centreline segment it sits on. */
function mainNormal(track: TrackModel, tile: { tx: number; tz: number }): { nx: number; nz: number } {
    let best = { distance: Number.POSITIVE_INFINITY, nx: 0, nz: 0 };
    for (let index = 0; index < track.centerline.length; index += 1) {
        const a = track.centerline[index];
        const b = track.centerline[(index + 1) % track.centerline.length];
        const vx = b.x - a.x;
        const vz = b.z - a.z;
        const length2 = vx * vx + vz * vz || 1;
        const part = Math.max(0, Math.min(1, ((tile.tx - a.x) * vx + (tile.tz - a.z) * vz) / length2));
        const distance = Math.hypot(tile.tx - (a.x + vx * part), tile.tz - (a.z + vz * part));
        if (distance < best.distance) {
            const length = Math.sqrt(length2);
            best = { distance, nx: -vz / length, nz: vx / length };
        }
    }
    return { nx: best.nx, nz: best.nz };
}

/**
 * The tile grid drawn over the road. The game only sends a tile id and the
 * position inside that tile's frame — no bounds, no shape — so each tile's
 * crossing is measured against the road it belongs to: the centreline for the
 * main table, the branch's own direction for the extra tiles.
 */
export function buildTileOverlay(track: TrackModel): TileOverlay {
    const mainHits: TileHit[] = track.tiles.map((tile, index) => ({
        place: tile.place,
        extra: tile.extra,
        index,
        tx: tile.tx,
        ty: tile.ty,
        tz: tile.tz,
        ...mainNormal(track, tile),
        next: null,
    }));
    mainHits.forEach((hit, index) => {
        hit.next = mainHits[index + 1] ?? mainHits[index - 1] ?? null;
    });

    const extraHits: TileHit[] = [];
    for (const extra of downtownExtras) {
        let best = -1;
        let bestDistance = EXTRA_REACH;
        branchPath.forEach((point, index) => {
            const distance = Math.hypot(point.x - extra.tx, point.z - extra.tz);
            if (distance < bestDistance) {
                bestDistance = distance;
                best = index;
            }
        });
        if (best < 0) continue;
        extraHits.push({
            place: extra.place,
            extra: extra.extra,
            tx: extra.tx,
            ty: extra.ty,
            tz: extra.tz,
            ...normalAt(branchPath, best, false),
            next: null,
        });
    }

    const byKey = new Map<string, TileHit>();
    for (const hit of [...mainHits, ...extraHits]) byKey.set(`${hit.place}:${hit.extra}`, hit);
    // The branch's own order of tiles, so its extras can be joined into bands.
    const keys: string[] = [];
    for (const point of branchPath) {
        const key = `${point.place}:${point.extra}`;
        if (keys[keys.length - 1] !== key) keys.push(key);
    }
    const sequence = keys.map((key) => byKey.get(key) ?? null);
    sequence.forEach((hit, slot) => {
        // A main-table tile keeps its table band; only extras follow the branch.
        if (!hit || hit.index !== undefined) return;
        hit.next = sequence[slot + 1] ?? sequence[slot - 1] ?? null;
    });

    const ticks: number[] = [];
    for (const hit of [...mainHits, ...extraHits]) {
        const [left, right] = crossing(hit);
        ticks.push(...left, ...right);
    }

    const bands: TileBand[] = [];
    const addBand = (a: TileHit, b: TileHit, shade: number) => {
        if (Math.hypot(a.tx - b.tx, a.tz - b.tz) > MAX_BAND) return;
        bands.push({ corners: bandCorners(a, b), shade });
    };
    for (let index = 0; index + 1 < mainHits.length; index += 1) {
        addBand(mainHits[index], mainHits[index + 1], index % 2 === 0 ? 0.13 : 0.2);
    }
    for (let slot = 0; slot + 1 < sequence.length; slot += 1) {
        const a = sequence[slot];
        const b = sequence[slot + 1];
        if (!a || !b) continue;
        // A band between two main tiles is already drawn from the table.
        if (a.index !== undefined && b.index !== undefined) continue;
        addBand(a, b, slot % 2 === 0 ? 0.13 : 0.2);
    }

    return { hits: [...mainHits, ...extraHits], ticks, bands };
}
