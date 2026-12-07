import * as THREE from 'three';

import { branchPath } from '../tracks/branch';
import { branchWidths } from '../tracks/branchWidth';
import type { TrackModel } from '../tracks/downtown';
import { PINK_COLOUR, ROAD_COLOUR, heightRamp } from './palette';
import { buildRibbon, normalAt, type RibbonRow } from './ribbon';

/**
 * The surveyed width is a minimum, not a boundary: a power play can move a
 * blocker and let a car take a line outside the clean left/right edges, so the
 * road is drawn a little wider. Capped so a narrow section does not become a
 * motorway.
 */
const ROAD_MARGIN = 3.5;

/**
 * The stored width is the spread between the clean left and right reference
 * runs, i.e. centreline to centreline, so it is the road's width: the viewer
 * draws all of it, plus a small margin for a car on the very edge.
 */
const ROAD_WIDTH_SCALE = 1.0;
const MIN_ROAD_WIDTH = 8;

/** How far back from the rejoin the branch's width starts to converge on the road's. */
const JOIN_TAPER = 30;

/** How far along the branch its width takes to open from the road's width at the leave. */
const LEAVE_TAPER = 60;

/** The width of the drawn road at a stored survey width. */
function roadHalfWidth(width: number) {
    return width / 2 + Math.min(ROAD_MARGIN, width * 0.2);
}

/** The half-width the base road is drawn at a point: its surveyed width plus the ribbon's margin. */
export function joinHalfWidth(track: TrackModel, index: number): number {
    return Math.max(MIN_ROAD_WIDTH, track.centerline[index].width * ROAD_WIDTH_SCALE) / 2 + 2;
}

/** The bend cap the base road uses at a point, finite so it can be blended. */
function joinBend(track: TrackModel, index: number): number {
    const points = track.centerline;
    const count = points.length;
    return (
        Math.min(bendRadius(points[(index - 1 + count) % count], points[index], points[(index + 1) % count]), 1e4) *
        0.98
    );
}

/**
 * Where each branch point sits as it joins the road. Over the last JOIN_TAPER
 * metres the centre moves onto the surveyed centreline and along it, so the
 * branch ends on the road's own line. The position moves along the centreline
 * with one parameter, so it cannot jump between segments.
 */
function joinCentres(
    frames: { x: number; y: number; z: number }[],
    toEnd: number[],
    centre: { x: number; y: number; z: number }[],
    rejoin: number,
): { x: number; y: number; z: number }[] {
    const count = centre.length;
    const first = toEnd.findIndex((distance) => distance < JOIN_TAPER);
    if (first < 0) return frames.map((frame) => ({ x: frame.x, y: frame.y, z: frame.z }));
    let start = 0;
    let bestDistance = Number.POSITIVE_INFINITY;
    centre.forEach((point, index) => {
        const distance = Math.hypot(point.x - frames[first].x, point.z - frames[first].z);
        if (distance < bestDistance) {
            bestDistance = distance;
            start = index;
        }
    });
    const steps = (rejoin - start + count) % count;
    return frames.map((frame, index) => {
        if (toEnd[index] >= JOIN_TAPER) return { x: frame.x, y: frame.y, z: frame.z };
        const t = 1 - toEnd[index] / JOIN_TAPER;
        const s = t * t * (3 - 2 * t);
        const k = start + s * steps;
        const i0 = Math.floor(k) % count;
        const i1 = (i0 + 1) % count;
        const f = k - Math.floor(k);
        const a = centre[i0];
        const b = centre[i1];
        const tx = a.x + (b.x - a.x) * f;
        const ty = a.y + (b.y - a.y) * f;
        const tz = a.z + (b.z - a.z) * f;
        return {
            x: frame.x + (tx - frame.x) * s,
            y: frame.y + (ty - frame.y) * s,
            z: frame.z + (tz - frame.z) * s,
        };
    });
}

/** A ribbon along the reconstructed branch, up to where it rejoins the road. */
function smoothBranch<T extends { x: number; z: number; half: number }>(points: T[]): T[] {
    let out = points;
    for (let pass = 0; pass < 4; pass += 1) {
        out = out.map((point, index) => {
            if (index === 0 || index === out.length - 1) return point;
            const a = out[index - 1];
            const b = out[index + 1];
            const smoothHalf = a.half > 0.5 && point.half > 0.5 && b.half > 0.5;
            // A median drops a lone bad sample instead of spreading it into a bulge.
            const median = [a.half, point.half, b.half].sort((u, v) => u - v)[1];
            return {
                ...point,
                x: (a.x + 2 * point.x + b.x) / 4,
                z: (a.z + 2 * point.z + b.z) / 4,
                half: smoothHalf ? median : point.half,
            };
        });
    }
    return out;
}

export function branchGeometry(
    low: number,
    high: number,
    to?: number,
    join?: { track: TrackModel; index: number },
    leaveHalf?: number,
): THREE.BufferGeometry {
    const frames = smoothBranch(to === undefined ? branchPath : branchPath.slice(0, Math.max(2, to + 1)));
    const toEnd = Array.from({ length: frames.length }, () => 0);
    for (let index = frames.length - 2; index >= 0; index -= 1) {
        toEnd[index] =
            toEnd[index + 1] + Math.hypot(frames[index + 1].x - frames[index].x, frames[index + 1].z - frames[index].z);
    }
    const fromStart = Array.from({ length: frames.length }, () => 0);
    for (let index = 1; index < frames.length; index += 1) {
        fromStart[index] =
            fromStart[index - 1] +
            Math.hypot(frames[index].x - frames[index - 1].x, frames[index].z - frames[index - 1].z);
    }
    const centres = join ? joinCentres(frames, toEnd, join.track.centerline, join.index) : null;
    const joinCap = join ? joinBend(join.track, join.index) : undefined;
    const joinHalf = join ? Math.min(joinHalfWidth(join.track, join.index), joinCap ?? Infinity) : undefined;
    // The road's own cross-direction at the rejoin, so the last ring can line up
    // with it exactly instead of leaving a thin wedge along the seam.
    const joinNormal = join ? normalAt(join.track.centerline, join.index, true) : null;
    // Over the join the surface flattens to the road's own cross-section: a
    // banked branch lit against the flat road reads as a colour step.
    const weightAt = (index: number) =>
        joinHalf !== undefined && toEnd[index] < JOIN_TAPER
            ? (() => {
                  const t = 1 - toEnd[index] / JOIN_TAPER;
                  return t * t * (3 - 2 * t);
              })()
            : 0;
    const halves = frames.map((frame, index) => {
        const previous = frames[Math.max(0, index - 1)];
        const next = frames[Math.min(frames.length - 1, index + 1)];
        const stored = frame.half;
        // Draw the widest line any branch lap took, but keep the bank measured
        // between the two reference runs: the surface passes through both of
        // them and continues at that slope out to the wider edge.
        const surveyedWidth = Math.max(
            MIN_ROAD_WIDTH,
            (branchWidths[`${frame.place}:${frame.extra}`] ?? 20) * ROAD_WIDTH_SCALE,
        );
        const radius = bendRadius(previous, frame, next);
        // The point's own measured half-width is the driven line; the tile-wide
        // survey is only a fallback, since it is far wider than the lines here.
        let wanted = stored > 0.5 ? stored : roadHalfWidth(surveyedWidth);
        const weight = weightAt(index);
        if (joinHalf !== undefined) wanted += (joinHalf - wanted) * weight;
        // Where the branch leaves the road it starts at the road's width, so
        // the road's end under it is not left as a square step.
        if (leaveHalf !== undefined && fromStart[index] < LEAVE_TAPER) {
            const t = 1 - fromStart[index] / LEAVE_TAPER;
            wanted += (leaveHalf - wanted) * t * t * (3 - 2 * t);
        }
        const branchCap = Math.min(radius, 1e4) * 0.98;
        const cap = joinCap === undefined ? branchCap : branchCap + weight * (joinCap - branchCap);
        return Math.min(wanted, cap);
    });
    // The bend cap changes quickly on a tight curve and notches the inside
    // edge; smoothing the widths along the branch rounds that off. The ends
    // stay put, so the join keeps the road's exact width.
    let smoothHalves = halves;
    for (let pass = 0; pass < 6; pass += 1) {
        smoothHalves = smoothHalves.map((value, index) =>
            index === 0 || index === smoothHalves.length - 1
                ? value
                : (smoothHalves[index - 1] + 2 * value + smoothHalves[index + 1]) / 4,
        );
    }
    const rows: RibbonRow[] = frames.map((frame, index) => {
        const weight = weightAt(index);
        const half = smoothHalves[index];
        const stored = frame.half;
        const slope = (stored > 0.5 ? (frame.bank ?? 0) / (2 * stored) : 0) * (1 - weight);
        const own = normalAt(frames, index, false);
        // Over the join the cross-section turns onto the road's, so the seam
        // closes on the same ring rather than crossing at a slight angle.
        const normal =
            joinNormal && weight > 0
                ? {
                      nx: own.nx + (joinNormal.nx - own.nx) * weight,
                      nz: own.nz + (joinNormal.nz - own.nz) * weight,
                  }
                : own;
        // Lift the branch a few centimetres off the main ribbon: where the two
        // surfaces are the same road they are coplanar, and coplanar faces
        // z-fight. The offset is too small to see as a step.
        const centre = centres ? centres[index] : frame;
        return {
            x: centre.x,
            y: centre.y,
            z: centre.z,
            half,
            slope,
            lift: 0.06,
            ...normal,
            base: ROAD_COLOUR,
            height: heightRamp(frame.y, low, high),
        };
    });
    return buildRibbon(rows);
}

/** The lowest and highest road point, for the height-map ramp. */
export function trackHeightRange(track: TrackModel): { low: number; high: number } {
    const heights = [...track.centerline.map((point) => point.y), ...branchPath.map((point) => point.y)];
    return { low: Math.min(...heights), high: Math.max(...heights) };
}

/** The tile where the route change rejoins the surveyed road: place 18, where the branch meets the old road. */
function rejoinTile(track: TrackModel): { tx: number; tz: number } | null {
    return track.tiles.find((tile) => tile.place === 18 && tile.extra === 0) ?? null;
}

/** Where the route change leaves and rejoins the surveyed loop, as indices. */
export function branchMergeIndex(track: TrackModel): number {
    const join = rejoinTile(track);
    let far = 0;
    let farDistance = -1;
    const distances = branchPath.map((point) => {
        let best = Number.POSITIVE_INFINITY;
        for (const other of track.centerline) {
            best = Math.min(best, Math.hypot(point.x - other.x, point.z - other.z));
        }
        return best;
    });
    distances.forEach((distance, index) => {
        if (distance > farDistance) {
            farDistance = distance;
            far = index;
        }
    });
    // After the far side of the detour the branch comes back onto the main
    // road; that is where the two surfaces become one.
    for (let index = far; index < distances.length; index += 1) {
        const gap = join ? Math.hypot(branchPath[index].x - join.tx, branchPath[index].z - join.tz) : distances[index];
        if (gap <= 12) return index;
    }
    return branchPath.length - 1;
}

export function branchRange(track: TrackModel): { leave: number; rejoin: number } | null {
    const points = track.centerline;
    if (points.length < 4 || branchPath.length < 2) return null;
    const nearest = (target: { x: number; z: number }) => {
        let best = 0;
        let bestDistance = Number.POSITIVE_INFINITY;
        points.forEach((point, index) => {
            const distance = Math.hypot(point.x - target.x, point.z - target.z);
            if (distance < bestDistance) {
                bestDistance = distance;
                best = index;
            }
        });
        return best;
    };
    const join = rejoinTile(track);
    const leave = nearest(branchPath[0]);
    const rejoin = join ? nearest({ x: join.tx, z: join.tz }) : nearest(branchPath[branchMergeIndex(track)]);
    return leave === rejoin ? null : { leave, rejoin };
}

/**
 * Radius of the circle through three points: how tightly the road bends. A
 * ribbon wider than the bend folds over itself on the inside of the corner,
 * which draws the dark wedges that look like torn geometry.
 */
function bendRadius(
    previous: { x: number; z: number },
    point: { x: number; z: number },
    next: { x: number; z: number },
): number {
    const a = Math.hypot(point.x - previous.x, point.z - previous.z);
    const b = Math.hypot(next.x - point.x, next.z - point.z);
    const c = Math.hypot(next.x - previous.x, next.z - previous.z);
    const area =
        Math.abs((point.x - previous.x) * (next.z - previous.z) - (point.z - previous.z) * (next.x - previous.x)) / 2;
    if (area < 0.01) return Number.POSITIVE_INFINITY;
    return (a * b * c) / (4 * area);
}

export function ribbonGeometry(
    track: TrackModel,
    low: number,
    high: number,
    from?: number,
    to?: number,
    suspect?: Set<number>,
): THREE.BufferGeometry {
    const points = track.centerline;
    const count = points.length;
    const order: number[] = [];
    if (from === undefined || to === undefined) {
        for (let index = 0; index < count; index += 1) order.push(index);
    } else {
        for (let index = from; ; index = (index + 1) % count) {
            order.push(index);
            if (index === to) break;
            if (order.length > count) break;
        }
    }

    const rows: RibbonRow[] = order.map((index) => {
        const previous = points[(index - 1 + count) % count];
        const next = points[(index + 1) % count];
        // The base road keeps its surveyed width; the margin is only for the
        // route-change branch (branchGeometry). A ribbon wider than the bend
        // folds over itself on the inside of the corner, so the corner caps it.
        const wanted = Math.max(MIN_ROAD_WIDTH, points[index].width * ROAD_WIDTH_SCALE) / 2 + 2;
        const pink = suspect?.has(index) ?? false;
        return {
            x: points[index].x,
            y: points[index].y,
            z: points[index].z,
            half: Math.min(wanted, bendRadius(previous, points[index], next) * 0.98),
            ...normalAt(points, index, true),
            base: pink ? PINK_COLOUR : ROAD_COLOUR,
            height: pink ? PINK_COLOUR : heightRamp(points[index].y, low, high),
        };
    });
    return buildRibbon(rows, order);
}

/**
 * Whether a world position has road under it: the surveyed ribbon (with its
 * width) or the branch. Used to paint anything off the road bright pink.
 */
function segmentDistance(x: number, z: number, ax: number, az: number, bx: number, bz: number): number {
    const dx = bx - ax;
    const dz = bz - az;
    const length = dx * dx + dz * dz;
    const part = length > 0 ? Math.max(0, Math.min(1, ((x - ax) * dx + (z - az) * dz) / length)) : 0;
    return Math.hypot(x - (ax + dx * part), z - (az + dz * part));
}

/** Test against the drawn segments, not circles at the points: that is the surface. */
export function onRoad(track: TrackModel, x: number, z: number): boolean {
    const points = track.centerline;
    for (let index = 0; index < points.length; index += 1) {
        const a = points[index];
        const b = points[(index + 1) % points.length];
        const halfA = Math.max(MIN_ROAD_WIDTH, a.width * ROAD_WIDTH_SCALE) / 2 + 2;
        const halfB = Math.max(MIN_ROAD_WIDTH, b.width * ROAD_WIDTH_SCALE) / 2 + 2;
        if (segmentDistance(x, z, a.x, a.z, b.x, b.z) <= Math.max(halfA, halfB)) return true;
    }
    for (let index = 0; index + 1 < branchPath.length; index += 1) {
        const a = branchPath[index];
        const b = branchPath[index + 1];
        const halfA = (branchWidths[`${a.place}:${a.extra}`] ?? 20) / 2;
        const halfB = (branchWidths[`${b.place}:${b.extra}`] ?? 20) / 2;
        if (segmentDistance(x, z, a.x, a.z, b.x, b.z) <= Math.max(halfA, halfB) + 3) return true;
    }
    return false;
}

function nearestDistance(points: { x: number; z: number }[], x: number, z: number): number {
    let best = Number.POSITIVE_INFINITY;
    for (const point of points) {
        const distance = (point.x - x) ** 2 + (point.z - z) ** 2;
        if (distance < best) best = distance;
    }
    return Math.sqrt(best);
}

/**
 * Road points that sit above a car passing under them. The path the car is
 * actually driving is the only one that can be wrong: the branch jumps over the
 * main road, and a car underneath it there is a real overpass, not a bad road.
 *
 * For the branch the lower edge is tested, not the middle, because the ribbon
 * is banked.
 */
export function roadAboveCars(
    points: { x: number; y: number; z: number; bank?: number }[],
    other: { x: number; z: number }[],
    world: { smoothed: { x: number; y: number; z: number }[] }[],
): Set<number> {
    const suspect = new Set<number>();
    const count = points.length;
    for (const car of world) {
        for (const frame of car.smoothed) {
            if (frame.y < -40) continue;
            // Project onto the road surface, not onto the nearest point: the
            // points are metres apart, and on a ramp the nearest one is already
            // higher or lower than the surface under the car.
            let bestIndex = -1;
            let bestPart = 0;
            let bestDistance = Number.POSITIVE_INFINITY;
            for (let index = 0; index < count; index += 1) {
                const a = points[index];
                const b = points[(index + 1) % count];
                const dx = b.x - a.x;
                const dz = b.z - a.z;
                const length2 = dx * dx + dz * dz;
                let part = 0;
                if (length2 > 0) {
                    part = ((frame.x - a.x) * dx + (frame.z - a.z) * dz) / length2;
                    part = Math.max(0, Math.min(1, part));
                }
                const distance = Math.hypot(frame.x - (a.x + dx * part), frame.z - (a.z + dz * part));
                if (distance < bestDistance) {
                    bestDistance = distance;
                    bestIndex = index;
                    bestPart = part;
                }
            }
            if (bestIndex < 0 || bestDistance > 12) continue;
            // A car nearer to the other route is driving that one instead.
            if (nearestDistance(other, frame.x, frame.z) < bestDistance) continue;
            const a = points[bestIndex];
            const b = points[(bestIndex + 1) % count];
            const surface = a.y + (b.y - a.y) * bestPart;
            const bank = (a.bank ?? 0) + ((b.bank ?? 0) - (a.bank ?? 0)) * bestPart;
            const lower = surface - Math.abs(bank) / 2;
            // A difference of many metres is a road underneath, not a road
            // hovering over a car: the branch crosses above the main line and
            // the jumps leave the ground. Only a small gap is a real error.
            if (lower > frame.y + 1.5 && lower - frame.y < 8) suspect.add(bestIndex);
        }
    }
    return suspect;
}

/**
 * Repaint a road mesh from its stored per-point colours, turning hot pink every
 * point where the road sits above a car. The geometry is built before the cars
 * are known, so this runs again once they are.
 */
export function paintAboveRoad(
    geometry: THREE.BufferGeometry,
    suspect: Set<number>,
    base: [number, number, number],
    heightMap: boolean,
): void {
    const order = geometry.userData.order as number[] | undefined;
    const heights = geometry.userData.pointHeights as number[][] | undefined;
    if (!order || !heights) return;
    const baseColours: number[] = [];
    const heightColours: number[] = [];
    for (let slot = 0; slot < order.length; slot += 1) {
        const pink = suspect.has(order[slot]);
        for (let edge = 0; edge < 2; edge += 1) {
            if (pink) {
                baseColours.push(...PINK_COLOUR);
                heightColours.push(...PINK_COLOUR);
            } else {
                baseColours.push(base[0], base[1], base[2]);
                heightColours.push(heights[slot][0], heights[slot][1], heights[slot][2]);
            }
        }
    }
    geometry.userData.baseColours = baseColours;
    geometry.userData.heightColours = heightColours;
    geometry.setAttribute('color', new THREE.Float32BufferAttribute(heightMap ? heightColours : baseColours, 3));
}

/** A road surface whose colours can switch between lit and flat (height map). */
export function roadMesh(geometry: THREE.BufferGeometry): THREE.Mesh {
    const mesh = new THREE.Mesh(
        geometry,
        new THREE.MeshStandardMaterial({
            color: 0xffffff,
            vertexColors: true,
            roughness: 0.95,
            metalness: 0.05,
            side: THREE.DoubleSide,
            // Road surfaces ignore fog: distance should not change their shade.
            fog: false,
        }),
    );
    mesh.userData.standard = mesh.material;
    mesh.userData.basic = new THREE.MeshBasicMaterial({
        vertexColors: true,
        side: THREE.DoubleSide,
        fog: false,
    });
    return mesh;
}

/** Objects whose geometry carries both colour sets: road meshes and trails. */
type ColourCarrier = THREE.Mesh | THREE.Line;

/** Swap between the plain and height-map palettes, and the matching material. */
export function applyColourMode(object: ColourCarrier, heightMap: boolean): void {
    const { geometry } = object;
    const base = geometry.userData.baseColours as number[] | undefined;
    const height = geometry.userData.heightColours as number[] | undefined;
    const colours = heightMap ? height : base;
    if (colours) geometry.setAttribute('color', new THREE.Float32BufferAttribute(colours, 3));
    const material = object.userData[heightMap ? 'basic' : 'standard'] as THREE.Material | undefined;
    if (material) object.material = material;
}

/** The closed road fades out once the branch opens, so what runs under it shows. */
export function setClosedRoadFade(mesh: THREE.Mesh, fading: boolean): void {
    for (const material of [mesh.userData.standard, mesh.userData.basic] as THREE.Material[]) {
        material.transparent = fading;
        material.opacity = fading ? 0.25 : 1;
        material.depthWrite = !fading;
        material.needsUpdate = true;
    }
}
