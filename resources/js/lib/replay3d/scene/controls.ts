import type { Rig } from './rig';

const MOVE_KEYS = new Set(['KeyW', 'KeyA', 'KeyS', 'KeyD', 'KeyQ', 'KeyE', 'ShiftLeft', 'ShiftRight']);

/** True for a field the keys are being typed into. */
function isTyping(target: EventTarget | null): boolean {
    const element = target as HTMLElement | null;
    if (!element) return false;
    const tag = element.tagName;
    const type = tag === 'INPUT' ? (element as HTMLInputElement).type : '';
    return tag === 'TEXTAREA' || (tag === 'INPUT' && type !== 'range' && type !== 'checkbox' && type !== 'button');
}

/** The movement keys and the wheel. Returns what removes the listeners. */
export function attachControls(
    canvas: HTMLCanvasElement,
    rig: Rig,
    speed: { current: number },
    on: { hint: (shown: boolean) => void; speed: () => void },
): () => void {
    const onKeyDown = (event: KeyboardEvent) => {
        if (event.ctrlKey || event.metaKey || event.altKey || isTyping(event.target)) return;
        if (MOVE_KEYS.has(event.code)) {
            event.preventDefault();
            rig.keys.add(event.code);
        }
    };
    const onKeyUp = (event: KeyboardEvent) => {
        rig.keys.delete(event.code);
    };
    const onBlur = () => rig.keys.clear();

    const onWheel = (event: WheelEvent) => {
        event.preventDefault();
        if (rig.mode === 'follow') {
            rig.following.zoom(event.deltaY);
            return;
        }
        if (document.pointerLockElement !== canvas) {
            // Scrolling before the pointer is taken says how to take it.
            on.hint(true);
            return;
        }
        speed.current = Math.max(0.01, Math.min(10, speed.current * Math.exp(-event.deltaY * 0.0015)));
        on.speed();
    };
    // Once the pointer is captured the page must not scroll at all, however
    // the wheel event is routed.
    const onAnyWheel = (event: WheelEvent) => {
        if (document.pointerLockElement === canvas) event.preventDefault();
    };

    document.addEventListener('wheel', onAnyWheel, { passive: false });
    canvas.addEventListener('wheel', onWheel, { passive: false });
    window.addEventListener('keydown', onKeyDown);
    window.addEventListener('keyup', onKeyUp);
    window.addEventListener('blur', onBlur);

    return () => {
        document.removeEventListener('wheel', onAnyWheel);
        canvas.removeEventListener('wheel', onWheel);
        window.removeEventListener('keydown', onKeyDown);
        window.removeEventListener('keyup', onKeyUp);
        window.removeEventListener('blur', onBlur);
    };
}
