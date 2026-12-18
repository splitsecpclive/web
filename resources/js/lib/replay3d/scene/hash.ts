import type * as THREE from 'three';

/**
 * The view is put into the hash once it has been still for half a second,
 * so a refresh or a copied link opens on the same camera and playhead.
 */
export function createHashWriter(camera: THREE.Camera, angles: { yaw: number; pitch: number }, time: number) {
    const snapshot = () => ({ x: camera.position.x, y: camera.position.y, z: camera.position.z, ...angles });
    let settledAt = performance.now();
    let lastTime = time;
    let last = snapshot();
    let written = '';

    const moved = () =>
        Math.abs(camera.position.x - last.x) > 1e-3 ||
        Math.abs(camera.position.y - last.y) > 1e-3 ||
        Math.abs(camera.position.z - last.z) > 1e-3 ||
        Math.abs(angles.yaw - last.yaw) > 1e-5 ||
        Math.abs(angles.pitch - last.pitch) > 1e-5;

    const write = (at: number, heightMap: boolean) => {
        const { x, y, z } = camera.position;
        const { yaw, pitch } = angles;
        const position = `${x.toFixed(1)},${y.toFixed(1)},${z.toFixed(1)}`;
        const signature = `${Math.round(at)}|${heightMap ? 1 : 0}|${position},${yaw.toFixed(5)},${pitch.toFixed(5)}`;
        if (signature === written) return;
        written = signature;
        const hash =
            `#t=${Math.round(at)}` +
            `&camera=${position},${((yaw * 180) / Math.PI).toFixed(0)},${((pitch * 180) / Math.PI).toFixed(0)}` +
            (heightMap ? '&height=1' : '');
        window.history.replaceState(null, '', `${window.location.pathname}${window.location.search}${hash}`);
    };

    return (now: number, at: number, heightMap: boolean) => {
        if (at !== lastTime) {
            lastTime = at;
            settledAt = now;
        }
        if (moved()) {
            last = snapshot();
            settledAt = now;
        }
        if (now - settledAt > 500) write(at, heightMap);
    };
}
