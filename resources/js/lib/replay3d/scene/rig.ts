import * as THREE from 'three';

import type { CameraMode, WorldFrame } from '../types';
import type { Bounds } from './bounds';
import { createFollowCamera } from './followCamera';
import { createFreeCamera } from './freeCamera';

/** A camera in the link: `?camera=x,y,z,yaw,pitch`, or the same in the hash. */
function requestedCamera(): [number, number, number, number, number] | null {
    const requested =
        new URLSearchParams(window.location.search).get('camera') ??
        new URLSearchParams(window.location.hash.replace(/^#/, '')).get('camera');
    const values = requested?.split(',').map(Number) ?? [];
    return values.length === 5 && values.every(Number.isFinite)
        ? (values as [number, number, number, number, number])
        : null;
}

/** The scene's one camera and which of its two ways of being moved is on. */
export function createRig(element: HTMLElement, bounds: Bounds) {
    const camera = new THREE.PerspectiveCamera(48, element.clientWidth / element.clientHeight, 1, 12000);
    const free = createFreeCamera(camera, bounds);
    const following = createFollowCamera(camera);
    const keys = new Set<string>();
    let mode: CameraMode = 'free';

    const target = new THREE.Vector3(bounds.cx, 0, bounds.cz);
    free.reset();
    camera.lookAt(target);
    const requested = requestedCamera();
    if (requested) free.place(...requested);
    (window as unknown as { __replaySetCamera?: unknown }).__replaySetCamera = free.place;

    return {
        camera,
        free,
        following,
        keys,
        get mode() {
            return mode;
        },
        setMode: (next: CameraMode) => {
            if (next === mode) return;
            if (next === 'free') free.adopt();
            mode = next;
            if (next === 'follow') following.snap();
            keys.clear();
        },
        follow: (frames: WorldFrame[] | null, time: number) => {
            if (mode === 'follow') following.follow(frames, time);
        },
        reset: () => {
            if (mode === 'follow') following.reset();
            else free.reset();
        },
    };
}

export type Rig = ReturnType<typeof createRig>;
