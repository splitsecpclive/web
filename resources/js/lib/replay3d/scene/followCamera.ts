import * as THREE from 'three';

import { indexAt, positionAt, velocityAt } from '../motion';
import type { WorldFrame } from '../types';

/** The camera that rides behind one car; dragging orbits it and the wheel changes its distance. */
export function createFollowCamera(camera: THREE.PerspectiveCamera) {
    let yaw = 0;
    let pitch = 0.28;
    let distance = 16;
    const forward = new THREE.Vector3(0, 0, -1);
    let lastFrames: WorldFrame[] | null = null;
    let lastTime = 0;
    let snapNext = false;

    /** Which way the car is going; unchanged while it stands still. */
    const turn = (frames: WorldFrame[], now: number) => {
        const index = indexAt(frames, now);
        const a = frames[Math.max(0, index - 2)];
        const b = frames[Math.min(frames.length - 1, index + 2)];
        // World x is negated for display (the same transform as the trail),
        // so the forward vector must be too, or the follow camera swings to
        // the wrong side of every corner.
        let vx = -(b.x - a.x);
        let vz = -(b.z - a.z);
        if (Math.hypot(vx, vz) < 0.5) {
            const direction = velocityAt(frames, index);
            if (direction) {
                vx = direction.x;
                vz = direction.y;
            }
        }
        const length = Math.hypot(vx, vz);
        if (length > 1e-6) forward.set(vx / length, 0, vz / length);
    };

    const follow = (frames: WorldFrame[] | null, now: number, snap = false) => {
        if (!frames || !frames.length) return;
        const position = positionAt(frames, now);
        if (!position) return;

        lastFrames = frames;
        lastTime = now;
        turn(frames, now);

        const behind = forward
            .clone()
            .multiplyScalar(-1)
            .applyAxisAngle(new THREE.Vector3(0, 1, 0), yaw);
        const horizontal = distance * Math.cos(pitch);
        const vertical = distance * Math.sin(pitch);
        const desired = new THREE.Vector3(
            position.x + behind.x * horizontal,
            position.y + vertical + 1.5,
            position.z + behind.z * horizontal,
        );
        camera.position.lerp(desired, snap || snapNext ? 1 : 0.2);
        snapNext = false;
        camera.lookAt(position.x, position.y + 1, position.z);
    };

    /** Shows a changed orbit or distance at once. */
    const again = () => {
        if (lastFrames) follow(lastFrames, lastTime, true);
    };

    return {
        follow,
        /** Jump to the car at the next update instead of gliding there. */
        snap: () => {
            snapNext = true;
        },
        forget: () => {
            lastFrames = null;
            lastTime = 0;
        },
        reset: () => {
            yaw = 0;
            pitch = 0.28;
            distance = 16;
            again();
        },
        drag: (dx: number, dy: number) => {
            yaw -= dx * 0.005;
            pitch = Math.max(-0.1, Math.min(1.2, pitch - dy * 0.005));
            again();
        },
        zoom: (deltaY: number) => {
            distance = Math.max(10, Math.min(60, distance * Math.exp(deltaY * 0.001)));
            again();
        },
    };
}
