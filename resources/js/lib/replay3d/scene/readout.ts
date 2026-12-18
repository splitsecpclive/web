import type * as THREE from 'three';

import type { CarView } from './carViews';

/** The camera's numbers in a corner, which `?camera=` takes back. */
export function createReadout(element: HTMLElement) {
    const readout = document.createElement('div');
    readout.style.cssText =
        'position:absolute;right:10px;bottom:10px;padding:3px 7px;border-radius:4px;' +
        'background:rgba(9,11,14,0.75);color:#8fa8c0;font-size:11px;' +
        'font-variant-numeric:tabular-nums;pointer-events:none;white-space:nowrap';
    element.appendChild(readout);
    let written = 0;

    return {
        remove: () => readout.remove(),
        update: (now: number, camera: THREE.Camera, yaw: number, pitch: number, car: CarView | undefined) => {
            const { x, y, z } = camera.position;
            (window as unknown as { __replayCamera?: unknown }).__replayCamera = { x, y, z, yaw, pitch };
            if (now - written <= 200) return;
            written = now;
            readout.textContent =
                `x ${x.toFixed(0)} y ${y.toFixed(0)} ` +
                `z ${z.toFixed(0)} · yaw ${((yaw * 180) / Math.PI).toFixed(0)}° ` +
                `pitch ${((pitch * 180) / Math.PI).toFixed(0)}°` +
                (car?.debugY !== undefined
                    ? ` · car y ${car.debugY.toFixed(1)} road ${(car.debugRoadY ?? NaN).toFixed(1)}`
                    : '');
        },
    };
}
