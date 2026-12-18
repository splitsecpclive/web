import type { Rig } from './rig';

/**
 * Looking around with the mouse: a click captures the pointer in the free camera, and dragging
 * works where it cannot be captured. Returns what removes the listeners.
 */
export function attachPointer(
    canvas: HTMLCanvasElement,
    rig: Rig,
    on: { lock: (locked: boolean) => void; hint: (shown: boolean) => void },
): () => void {
    let dragging = false;
    let lastX = 0;
    let lastY = 0;

    const onPointerDown = (event: PointerEvent) => {
        if (event.button !== 0) return;
        if (document.pointerLockElement === canvas) {
            // A second click hands the mouse back.
            document.exitPointerLock();
            return;
        }
        if (rig.mode === 'free') {
            // Take the pointer: the camera then follows the mouse without a
            // button held, and the wheel changes the move speed. Where the
            // lock never takes (Remote Desktop, some virtual machines) the
            // same press is also a drag, so the mouse still looks around;
            // a lock that does arrive ends the drag (onLockChange).
            canvas.requestPointerLock()?.catch?.(() => {});
        }
        event.preventDefault();
        dragging = true;
        lastX = event.clientX;
        lastY = event.clientY;
        canvas.setPointerCapture(event.pointerId);
        canvas.style.cursor = 'grabbing';
    };

    // Ends a drag however it was left: the button released outside the
    // canvas or the window, the capture lost (Remote Desktop drops it), the
    // cursor leaving the page, or the window losing focus.
    const stopDrag = (pointerId?: number) => {
        if (!dragging) return;
        dragging = false;
        if (pointerId !== undefined && canvas.hasPointerCapture?.(pointerId)) {
            canvas.releasePointerCapture(pointerId);
        }
        canvas.style.cursor = 'grab';
    };

    const onPointerMove = (event: PointerEvent) => {
        const locked = document.pointerLockElement === canvas;
        // A move with no button held means the release was missed.
        if (dragging && !locked && event.buttons === 0) {
            stopDrag(event.pointerId);
            return;
        }
        if (!dragging && !locked) return;
        const dx = locked ? event.movementX : event.clientX - lastX;
        const dy = locked ? event.movementY : event.clientY - lastY;
        lastX = event.clientX;
        lastY = event.clientY;
        if (rig.mode === 'follow') rig.following.drag(dx, dy);
        else rig.free.look(dx, dy);
    };

    const onPointerUp = (event: PointerEvent) => stopDrag(event.pointerId);
    const onCaptureLost = () => stopDrag();
    const onPageLeave = (event: MouseEvent) => {
        // Only when the cursor leaves the page itself, not a child element.
        if (event.relatedTarget === null) stopDrag();
    };
    const onBlur = () => stopDrag();
    const onContextMenu = (event: MouseEvent) => event.preventDefault();
    const onLockChange = () => {
        const locked = document.pointerLockElement === canvas;
        dragging = false;
        on.lock(locked);
        if (locked) on.hint(false);
    };
    // A refused lock is not an error for the viewer: dragging looks around instead.
    const onLockError = () => on.hint(false);

    document.addEventListener('pointerlockchange', onLockChange);
    document.addEventListener('pointerlockerror', onLockError);
    canvas.addEventListener('pointerdown', onPointerDown);
    canvas.addEventListener('pointermove', onPointerMove);
    canvas.addEventListener('pointerup', onPointerUp);
    canvas.addEventListener('pointercancel', onPointerUp);
    canvas.addEventListener('lostpointercapture', onCaptureLost);
    document.documentElement.addEventListener('mouseleave', onPageLeave);
    canvas.addEventListener('contextmenu', onContextMenu);
    window.addEventListener('blur', onBlur);

    return () => {
        document.removeEventListener('pointerlockchange', onLockChange);
        document.removeEventListener('pointerlockerror', onLockError);
        canvas.removeEventListener('pointerdown', onPointerDown);
        canvas.removeEventListener('pointermove', onPointerMove);
        canvas.removeEventListener('pointerup', onPointerUp);
        canvas.removeEventListener('pointercancel', onPointerUp);
        canvas.removeEventListener('lostpointercapture', onCaptureLost);
        document.documentElement.removeEventListener('mouseleave', onPageLeave);
        canvas.removeEventListener('contextmenu', onContextMenu);
        window.removeEventListener('blur', onBlur);
    };
}
