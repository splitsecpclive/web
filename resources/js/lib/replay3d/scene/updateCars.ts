import * as THREE from 'three';

import { branchPath } from '../../tracks/branch';
import type { TrackModel } from '../../tracks/downtown';
import { indexAt, positionAt, ratioAt, velocityAt } from '../motion';
import { heightRamp } from '../palette';
import { onRoad, trackHeightRange } from '../trackGeometry';
import type { WorldCar, Wreck } from '../types';
import type { CarView, TrailView } from './carViews';

export interface Moment {
    track: TrackModel;
    time: number;
    wrecks: Wreck[];
    heightMap: boolean;
}

/** Draws each trail up to the playhead, faded while the car is wrecked. */
function drawTrail(trail: TrailView, time: number, wrecked: boolean) {
    const drawn = indexAt(trail.frames, time);
    if (drawn < 0) {
        trail.line.visible = false;
        return;
    }
    trail.line.visible = true;
    const material = trail.line.material as THREE.LineBasicMaterial;
    if (material.transparent !== wrecked) {
        material.transparent = wrecked;
        material.needsUpdate = true;
    }
    material.opacity = wrecked ? 0.15 : 1;
    const ratio = ratioAt(trail.frames, drawn, time);
    const total = trail.line.geometry.getAttribute('position').count;
    // Draw through the interpolated marker, not just the last
    // sample behind it, so the line never trails a gap.
    const reach = drawn * trail.samples + 1 + Math.round(ratio * trail.samples);
    trail.line.geometry.setDrawRange(0, Math.min(total, reach));
}

/**
 * Where the car is and which way it heads. Rides the same curve as the drawn
 * trail: any position that is interpolated differently cuts corners and looks
 * like drift.
 */
function poseAt(car: WorldCar, view: CarView, time: number) {
    let position: THREE.Vector3 | null = null;
    let direction: THREE.Vector2 | null = null;
    const active = view.trails.find(
        (trail) =>
            trail.curve &&
            trail.frames.length > 1 &&
            time >= trail.frames[0].t &&
            time <= trail.frames[trail.frames.length - 1].t,
    );
    if (active?.curve) {
        const index = indexAt(active.frames, time);
        const ratio = ratioAt(active.frames, index, time);
        const u = Math.min(1, Math.max(0, (index + ratio) / (active.frames.length - 1)));
        position = active.curve.getPoint(u);
        const tangent = active.curve.getTangent(u);
        if (Math.hypot(tangent.x, tangent.z) > 1e-4) direction = new THREE.Vector2(tangent.x, tangent.z);
    }
    if (!position) position = positionAt(car.smoothed, time);
    if (!direction) direction = velocityAt(car.smoothed, indexAt(car.smoothed, time));
    return { position, direction, frames: active?.frames ?? car.smoothed };
}

/** The road height nearest to a position, on either road. */
function roadHeightAt(track: TrackModel, position: THREE.Vector3): number | null {
    let height: number | null = null;
    let nearest = Number.POSITIVE_INFINITY;
    for (const path of [track.centerline, branchPath]) {
        for (const point of path) {
            const dx = -point.x - position.x;
            const dz = -point.z - position.z;
            const distance = dx * dx + dz * dz;
            if (distance < nearest) {
                nearest = distance;
                height = point.y;
            }
        }
    }
    return height;
}

/** Drop line: straight down to the nearest surveyed road height, so an offset between car and road is obvious. */
function placeDrop(view: CarView, position: THREE.Vector3, { track, heightMap }: Moment) {
    if (!heightMap) {
        view.drop.visible = false;
        return;
    }
    const roadY = roadHeightAt(track, position);
    if (roadY !== null && Math.abs(position.y - roadY) > 0.3) {
        view.drop.position.set(position.x, (position.y + roadY) / 2, position.z);
        view.drop.scale.set(1, Math.abs(position.y - roadY), 1);
        view.drop.visible = true;
    } else {
        view.drop.visible = false;
    }
    view.debugY = position.y;
    view.debugRoadY = roadY;
}

/**
 * Pink off the road; in height mode, the car's elevation in the same ramp the
 * road uses, so a flat screenshot still shows the climb; else its own colour.
 */
function paintMarker(
    view: CarView,
    position: THREE.Vector3,
    color: string,
    wrecked: boolean,
    { track, heightMap }: Moment,
    { low, high }: { low: number; high: number },
) {
    const baseColour = new THREE.Color();
    view.marker.traverse((object) => {
        if (!(object instanceof THREE.Mesh)) return;
        const material = object.material as THREE.MeshStandardMaterial;
        if (material.transparent !== wrecked) {
            material.transparent = wrecked;
            material.needsUpdate = true;
        }
        material.opacity = wrecked ? 0.18 : 1;
        material.depthWrite = !wrecked;
        if (!onRoad(track, -position.x, -position.z)) {
            material.color.setRGB(1, 0.1, 0.62);
            material.emissive.setRGB(1, 0.1, 0.62);
        } else if (heightMap) {
            const [r, g, b] = heightRamp(position.y, low, high);
            material.color.setRGB(r, g, b);
            material.emissive.setRGB(r, g, b);
        } else {
            baseColour.set(color);
            if (!material.color.equals(baseColour)) {
                material.color.copy(baseColour);
                material.emissive.copy(baseColour);
            }
        }
    });
}

/** Moves every car and its trails to the playhead. */
export function updateCars(views: CarView[], world: WorldCar[], moment: Moment) {
    const { time, wrecks } = moment;
    const heights = trackHeightRange(moment.track);
    world.forEach((car, index) => {
        const view = views[index];
        if (!view) return;

        // Between a wreck and its reset the game holds the car at the
        // wreck, then teleports it back to the road. Fade it instead of
        // showing a solid car sitting on the wreck or sliding to the reset.
        const wrecked = wrecks.some((wreck) => wreck.car === car.number && time >= wreck.start && time <= wreck.end);
        for (const trail of view.trails) drawTrail(trail, time, wrecked);

        const { position, direction, frames } = poseAt(car, view, time);
        view.marker.visible = position !== null;
        if (!position) return;
        view.marker.position.set(position.x, position.y - 1.2, position.z);
        placeDrop(view, position, moment);
        paintMarker(view, position, car.color, wrecked, moment, heights);
        if (direction) {
            // The steering byte tells the drift side: 127 is straight,
            // 0 and 254 are full lock. A sliding car's nose points into
            // the slide, not along its velocity, so angle the box the
            // way the wheel is turned.
            const frame = frames[indexAt(frames, time)];
            const centered = ((frame?.steering ?? 127) - 127) / 127;
            const slip = Math.abs(centered) > 0.25 ? -centered * 0.3 : 0;
            view.marker.rotation.y = Math.atan2(direction.x, direction.y) + slip;
        }
    });
}
