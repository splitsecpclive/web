import * as THREE from 'three';

/** Frees the geometry and materials of everything under `root`. */
export function disposeObject(root: THREE.Object3D) {
    root.traverse((child) => {
        if (child instanceof THREE.Mesh || child instanceof THREE.Line) {
            child.geometry.dispose();
            const materials = Array.isArray(child.material) ? child.material : [child.material];
            for (const material of materials) material.dispose();
        }
    });
}
