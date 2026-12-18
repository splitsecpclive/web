import * as THREE from 'three';

import { bandCorners, type BandCorners, type TileHit } from '../tileOverlay';
import type { Road } from './road';

/** The tile nearest a point on the ground, within reach. Main tiles come first, so they win a tie. */
function tileAt(hits: TileHit[], point: THREE.Vector3): TileHit | null {
    let hit: TileHit | null = null;
    let bestDistance = 16;
    for (const tile of hits) {
        const distance = Math.hypot(-tile.tx - point.x, -tile.tz - point.z);
        if (distance < bestDistance) {
            bestDistance = distance;
            hit = tile;
        }
    }
    return hit;
}

function highlightBand(highlight: THREE.Mesh, corners: BandCorners) {
    const vertex = [corners[0], corners[1], corners[2], corners[0], corners[2], corners[3]];
    const attribute = highlight.geometry.getAttribute('position') as THREE.BufferAttribute;
    vertex.forEach((corner, slot) => attribute.setXYZ(slot, corner[0], corner[1] + 0.15, corner[2]));
    attribute.needsUpdate = true;
    highlight.visible = true;
}

/** Names the tile under the cursor while the tile boundaries are shown. Returns what removes it. */
export function attachTileHover(
    element: HTMLElement,
    canvas: HTMLCanvasElement,
    camera: THREE.Camera,
    road: () => Road,
): () => void {
    const tooltip = document.createElement('div');
    tooltip.style.cssText =
        'position:absolute;pointer-events:none;padding:2px 6px;border-radius:3px;' +
        'background:rgba(9,11,14,0.88);color:#dbeafe;font-size:12px;white-space:nowrap;display:none;' +
        'border:1px solid rgba(120,170,220,0.5)';
    element.appendChild(tooltip);

    const raycaster = new THREE.Raycaster();
    const ground = new THREE.Plane(new THREE.Vector3(0, 1, 0), 0);
    const hitPoint = new THREE.Vector3();
    const hide = () => {
        tooltip.style.display = 'none';
        road().highlight.visible = false;
    };
    const show = (hit: TileHit, event: PointerEvent, rect: DOMRect) => {
        tooltip.textContent =
            hit.index !== undefined
                ? `place ${hit.place}:${hit.extra} · index ${hit.index}`
                : `place ${hit.place}:${hit.extra} · branch tile`;
        tooltip.style.display = 'block';
        tooltip.style.left = `${event.clientX - rect.left + 14}px`;
        tooltip.style.top = `${event.clientY - rect.top + 14}px`;
        highlightBand(road().highlight, bandCorners(hit, hit.next ?? hit));
    };
    const onHover = (event: PointerEvent) => {
        if (!road().cells.visible || document.pointerLockElement === canvas) {
            hide();
            return;
        }
        const rect = canvas.getBoundingClientRect();
        const ndc = new THREE.Vector2(
            ((event.clientX - rect.left) / rect.width) * 2 - 1,
            -((event.clientY - rect.top) / rect.height) * 2 + 1,
        );
        raycaster.setFromCamera(ndc, camera);
        const hit = raycaster.ray.intersectPlane(ground, hitPoint) ? tileAt(road().overlay.hits, hitPoint) : null;
        if (hit) show(hit, event, rect);
        else hide();
    };
    canvas.addEventListener('pointermove', onHover);
    canvas.addEventListener('pointerleave', hide);

    return () => {
        canvas.removeEventListener('pointermove', onHover);
        canvas.removeEventListener('pointerleave', hide);
        tooltip.remove();
    };
}
