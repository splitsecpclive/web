import * as THREE from 'three';

import type { Bounds } from './bounds';

/** Pitch stays just short of straight up or down, where the view would flip. */
const MAX_PITCH = Math.PI / 2 - 0.01;

function clampPitch(radians: number): number {
    return Math.max(-MAX_PITCH, Math.min(MAX_PITCH, radians));
}

/** Yaw is kept to one turn, so a long drag does not leave a number like 392 in the hash. */
function wrapYaw(radians: number): number {
    return Math.atan2(Math.sin(radians), Math.cos(radians));
}

/** The camera that flies around the track with the mouse and keys. */
export function createFreeCamera(camera: THREE.PerspectiveCamera, bounds: Bounds) {
    const angles = { yaw: 0, pitch: 0 };
    const forward = new THREE.Vector3();
    const right = new THREE.Vector3();
    const up = new THREE.Vector3();

    /** Above and behind the whole track, looking at its middle. */
    const reset = () => {
        camera.position.set(bounds.cx, bounds.extent * 0.9, bounds.cz + bounds.extent * 0.9);
        const center = new THREE.Vector3(bounds.cx, 0, bounds.cz);
        angles.yaw = Math.atan2(-(center.x - camera.position.x), -(center.z - camera.position.z));
        angles.pitch = Math.asin(
            (center.y - camera.position.y) /
                Math.max(1, new THREE.Vector3().subVectors(center, camera.position).length()),
        );
    };

    /** A screenshot's camera, from the numbers the readout shows: scene space and degrees. */
    const place = (x: number, y: number, z: number, yawDegrees: number, pitchDegrees: number) => {
        camera.position.set(x, y, z);
        angles.yaw = wrapYaw((yawDegrees * Math.PI) / 180);
        angles.pitch = clampPitch((pitchDegrees * Math.PI) / 180);
        camera.quaternion.setFromEuler(new THREE.Euler(angles.pitch, angles.yaw, 0, 'YXZ'));
    };

    /** Carries on from wherever another camera mode left the view. */
    const adopt = () => {
        const euler = new THREE.Euler().setFromQuaternion(camera.quaternion, 'YXZ');
        angles.yaw = euler.y;
        angles.pitch = clampPitch(euler.x);
    };

    const look = (dx: number, dy: number) => {
        angles.yaw = wrapYaw(angles.yaw - dx * 0.0025);
        angles.pitch = clampPitch(angles.pitch - dy * 0.0025);
    };

    /** One frame of movement for the keys held. */
    const move = (keys: Set<string>, speedScale: number, delta: number) => {
        camera.quaternion.setFromEuler(new THREE.Euler(angles.pitch, angles.yaw, 0, 'YXZ'));
        const fast = keys.has('ShiftLeft') || keys.has('ShiftRight') ? 3 : 1;
        const speed = bounds.baseSpeed * speedScale * fast * delta;
        forward.set(0, 0, -1).applyQuaternion(camera.quaternion);
        right.set(1, 0, 0).applyQuaternion(camera.quaternion);
        up.set(0, 1, 0).applyQuaternion(camera.quaternion);

        if (keys.has('KeyW')) camera.position.addScaledVector(forward, speed);
        if (keys.has('KeyS')) camera.position.addScaledVector(forward, -speed);
        if (keys.has('KeyD')) camera.position.addScaledVector(right, speed);
        if (keys.has('KeyA')) camera.position.addScaledVector(right, -speed);
        if (keys.has('KeyE')) camera.position.addScaledVector(up, speed);
        if (keys.has('KeyQ')) camera.position.addScaledVector(up, -speed);

        camera.position.y = Math.max(1, Math.min(bounds.extent * 1.6, camera.position.y));
    };

    return { angles, reset, place, adopt, look, move };
}
