import * as THREE from 'three';

import type { TrackModel } from '../../tracks/downtown';
import type { CameraMode, WorldFrame } from '../types';
import { updateBounds, type Bounds } from './bounds';
import type { CarView } from './carViews';
import { attachControls } from './controls';
import { disposeObject } from './dispose';
import { createHashWriter } from './hash';
import { attachPointer } from './pointer';
import { createReadout } from './readout';
import { createRig, type Rig } from './rig';
import { buildRoad, type Road } from './road';
import { attachTileHover } from './tileHover';

/** What the scene reads, live, from the component that owns it. */
export interface SceneSources {
    time: { current: number };
    speed: { current: number };
    heightMap: { current: boolean };
    showTiles: { current: boolean };
    track: { current: TrackModel };
    branch: { current: { start: number } | null };
}

export interface SceneEvents {
    lock: (locked: boolean) => void;
    hint: (shown: boolean) => void;
    speed: () => void;
}

export interface SceneView {
    scene: THREE.Scene;
    road: Road;
    cars: CarView[];
    setMode: (mode: CameraMode) => void;
    follow: (frames: WorldFrame[] | null, time: number) => void;
    reset: () => void;
    /** Swap the road geometry in place when a live learned map sharpens. */
    setTrack: (track: TrackModel) => void;
    dispose: () => void;
}

function createRenderer(element: HTMLElement) {
    const renderer = new THREE.WebGLRenderer({ antialias: true });
    renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
    renderer.setSize(element.clientWidth, element.clientHeight);
    const style = renderer.domElement.style;
    style.display = 'block';
    style.width = '100%';
    style.height = '100%';
    style.cursor = 'grab';
    style.touchAction = 'none';
    element.appendChild(renderer.domElement);
    return renderer;
}

/** The lights, and the group the road is rebuilt in. */
function createWorldObjects(bounds: Bounds) {
    const scene = new THREE.Scene();
    scene.background = new THREE.Color('#090b0e');
    scene.fog = new THREE.Fog('#090b0e', 900, 3600);
    scene.add(new THREE.HemisphereLight(0xf4f8ff, 0x1b2733, 1.6));
    const sun = new THREE.DirectionalLight(0xffffff, 2.2);
    scene.add(sun);
    const trackGroup = new THREE.Group();
    scene.add(trackGroup);

    // Rebuilds only the road, grid and tile overlay, keeping the renderer,
    // camera and mouse capture alive when a live learned map sharpens.
    const applyTrack = (model: TrackModel, sources: SceneSources): Road => {
        for (const child of trackGroup.children.slice()) {
            trackGroup.remove(child);
            disposeObject(child);
        }
        updateBounds(bounds, model);
        sun.position.set(bounds.cx - bounds.extent, bounds.extent * 1.5, bounds.cz - bounds.extent);
        return buildRoad(trackGroup, model, bounds, {
            heightMap: sources.heightMap.current,
            showTiles: sources.showTiles.current,
            branch: sources.branch.current,
        });
    };
    return { scene, applyTrack };
}

function observeSize(element: HTMLElement, renderer: THREE.WebGLRenderer, camera: THREE.PerspectiveCamera) {
    const observer = new ResizeObserver(() => {
        const width = element.clientWidth;
        const height = element.clientHeight;
        if (!width || !height) return;
        camera.aspect = width / height;
        camera.updateProjectionMatrix();
        renderer.setSize(width, height);
    });
    observer.observe(element);
    return observer;
}

/** Draws until the returned function is called. */
function runLoop(
    renderer: THREE.WebGLRenderer,
    rig: Rig,
    state: SceneView,
    sources: SceneSources,
    readout: ReturnType<typeof createReadout>,
) {
    const writeHash = createHashWriter(rig.camera, rig.free.angles, sources.time.current);
    let previous = performance.now();
    const animate = (now: number) => {
        const delta = Math.min(0.1, (now - previous) / 1000);
        previous = now;
        writeHash(now, sources.time.current, sources.heightMap.current);
        if (rig.mode === 'free') rig.free.move(rig.keys, sources.speed.current, delta);
        readout.update(now, rig.camera, rig.free.angles.yaw, rig.free.angles.pitch, state.cars[0]);
        renderer.render(state.scene, rig.camera);
        raf = requestAnimationFrame(animate);
    };
    let raf = requestAnimationFrame(animate);
    return () => cancelAnimationFrame(raf);
}

/** The 3D view in `element`: renderer, camera and road. The cars are added by `buildCarViews`. */
export function createScene(element: HTMLElement, sources: SceneSources, events: SceneEvents): SceneView {
    const renderer = createRenderer(element);
    const canvas = renderer.domElement;
    const bounds: Bounds = { cx: 0, cz: 0, extent: 1, baseSpeed: 20 };
    updateBounds(bounds, sources.track.current);
    const rig = createRig(element, bounds);
    const { scene, applyTrack } = createWorldObjects(bounds);
    let builtTrack = sources.track.current;

    const state: SceneView = {
        scene,
        road: applyTrack(builtTrack, sources),
        cars: [],
        setMode: rig.setMode,
        follow: rig.follow,
        reset: rig.reset,
        setTrack: (nextTrack) => {
            if (nextTrack === builtTrack) return;
            const previousId = builtTrack.id;
            builtTrack = nextTrack;
            state.road = applyTrack(nextTrack, sources);
            if (previousId !== nextTrack.id) {
                rig.following.forget();
                rig.following.snap();
                rig.reset();
            }
        },
        dispose: () => {
            stopLoop();
            observer.disconnect();
            for (const detach of attached) detach();
            readout.remove();
            disposeObject(scene);
            renderer.dispose();
            canvas.remove();
        },
    };

    const attached = [
        attachPointer(canvas, rig, events),
        attachControls(canvas, rig, sources.speed, events),
        attachTileHover(element, canvas, rig.camera, () => state.road),
    ];
    const readout = createReadout(element);
    const observer = observeSize(element, renderer, rig.camera);
    const stopLoop = runLoop(renderer, rig, state, sources, readout);
    return state;
}
