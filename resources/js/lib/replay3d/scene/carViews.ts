import * as THREE from 'three';

import { branchPath } from '../../tracks/branch';
import type { TrackModel } from '../../tracks/downtown';
import { trailGeometry } from '../motion';
import { ROAD_COLOUR, heightRamp } from '../palette';
import { applyColourMode, onRoad, paintAboveRoad, roadAboveCars } from '../trackGeometry';
import type { WorldCar, WorldFrame } from '../types';
import { disposeObject } from './dispose';
import type { SceneView } from './createScene';

/**
 * Player and AI placeholders are car-sized, not lane-wide blocks: the grid is
 * eight cars on a normal road, and an 8 m long box reads as a bus.
 */
const CAR_WIDTH = 1.7;
const CAR_HEIGHT = 1.25;
const CAR_LENGTH = 4.2;

export interface TrailView {
    line: THREE.Line;
    frames: WorldFrame[];
    samples: number;
    /** The same centripetal curve the line is drawn from. */
    curve: THREE.CatmullRomCurve3 | null;
}

export interface CarView {
    trails: TrailView[];
    marker: THREE.Group;
    /** A vertical post from the car down to the road, to show the height offset. */
    drop: THREE.Mesh;
    /** Current mapped height and the road height under it, for the readout. */
    debugY?: number;
    debugRoadY?: number | null;
}

/** The elevation range the height colours span. */
function heightSpan(track: TrackModel) {
    const heights = [...track.centerline.map((point) => point.y), ...branchPath.map((point) => point.y)];
    return { low: Math.min(...heights), high: Math.max(...heights) };
}

/** One lap's line, carrying both its car colour and its elevation colours. */
function trailView(frames: WorldFrame[], color: string, track: TrackModel): TrailView {
    const { low, high } = heightSpan(track);
    const { geometry, samples, curve } = trailGeometry(frames);
    // Flat car colour by default; the elevation ramp in height mode.
    const positions = geometry.getAttribute('position');
    const baseColours: number[] = [];
    const heightColours: number[] = [];
    const base = new THREE.Color(color);
    const offRoad = frames.map((frame) => !onRoad(track, frame.x, frame.z));
    for (let vertex = 0; vertex < positions.count; vertex += 1) {
        const frame = Math.min(frames.length - 1, Math.floor(vertex / samples));
        if (offRoad[frame]) {
            baseColours.push(1, 0.1, 0.62);
            heightColours.push(1, 0.1, 0.62);
            continue;
        }
        baseColours.push(base.r, base.g, base.b);
        const [r, g, b] = heightRamp(positions.getY(vertex) - 1.2, low, high);
        heightColours.push(r, g, b);
    }
    geometry.setAttribute('color', new THREE.Float32BufferAttribute(baseColours, 3));
    geometry.userData.baseColours = baseColours;
    geometry.userData.heightColours = heightColours;
    const line = new THREE.Line(geometry, new THREE.LineBasicMaterial({ color: 0xffffff, vertexColors: true }));
    line.visible = false;
    return { line, frames, samples, curve };
}

function carMarker(color: string): THREE.Group {
    const marker = new THREE.Group();
    const box = new THREE.Mesh(
        new THREE.BoxGeometry(CAR_WIDTH, CAR_HEIGHT, CAR_LENGTH),
        new THREE.MeshStandardMaterial({
            color,
            emissive: new THREE.Color(color),
            emissiveIntensity: 0.35,
            roughness: 0.4,
            metalness: 0.2,
        }),
    );
    box.position.y = CAR_HEIGHT / 2;
    marker.add(box);
    marker.visible = false;
    return marker;
}

/** A thin post, not a Line: WebGL ignores line width, and this has to be readable from a few hundred metres away. */
function dropPost(): THREE.Mesh {
    const drop = new THREE.Mesh(
        new THREE.CylinderGeometry(0.3, 0.3, 1, 10, 1, true),
        new THREE.MeshBasicMaterial({ color: 0xff2fa0, depthWrite: false, side: THREE.DoubleSide }),
    );
    drop.visible = false;
    return drop;
}

/**
 * The cars are only known now, so this is where the road can be checked for
 * sitting above one. The closed road is drawn from the same centreline, so it
 * shares the main road's set.
 */
function paintRoadsAboveCars(view: SceneView, world: WorldCar[], track: TrackModel, heightMap: boolean) {
    const { ribbon, closedRoad, branch } = view.road;
    const above = roadAboveCars(track.centerline, branchPath, world);
    const roads: [THREE.Mesh, Set<number>][] = [[ribbon, above]];
    if (closedRoad) roads.push([closedRoad, above]);
    if (branch) roads.push([branch, roadAboveCars(branchPath, track.centerline, world)]);
    for (const [mesh, suspect] of roads) paintAboveRoad(mesh.geometry, suspect, ROAD_COLOUR, heightMap);
}

/** Replaces the trails and markers with those of `world`. */
export function buildCarViews(view: SceneView, world: WorldCar[], track: TrackModel, heightMap: boolean) {
    for (const car of view.cars) {
        const objects = [...car.trails.map((trail) => trail.line), car.drop, car.marker];
        for (const object of objects) {
            view.scene.remove(object);
            disposeObject(object);
        }
    }

    view.cars = world.map((car) => {
        const trails = car.laps.map((frames) => {
            const trail = trailView(frames, car.color, track);
            applyColourMode(trail.line, heightMap);
            view.scene.add(trail.line);
            return trail;
        });
        const marker = carMarker(car.color);
        const drop = dropPost();
        view.scene.add(marker, drop);
        return { trails, marker, drop };
    });

    paintRoadsAboveCars(view, world, track, heightMap);
}
