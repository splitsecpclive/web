import type { CSSProperties } from 'react';

const centred: CSSProperties = {
    position: 'absolute',
    inset: 0,
    display: 'flex',
    alignItems: 'center',
    justifyContent: 'center',
    pointerEvents: 'none',
};

const bubble: CSSProperties = {
    borderRadius: 6,
    border: '1px solid rgba(120, 170, 220, 0.55)',
    color: '#e8f1fb',
};

/** The new speed, for a moment after the wheel changes it. */
export function SpeedNotice({ label }: { label: string }) {
    return (
        <div style={centred}>
            <div
                style={{
                    ...bubble,
                    padding: '10px 20px',
                    background: 'rgba(9, 11, 14, 0.85)',
                    fontSize: 30,
                    fontWeight: 700,
                    fontVariantNumeric: 'tabular-nums',
                }}
            >
                {label}
            </div>
        </div>
    );
}

/** Shown to someone scrolling before they have taken the pointer. */
export function CaptureHint() {
    return (
        <div style={{ ...centred, background: 'rgba(4, 7, 11, 0.45)' }}>
            <div
                style={{
                    ...bubble,
                    padding: '14px 22px',
                    background: 'rgba(9, 11, 14, 0.92)',
                    fontSize: 16,
                    fontWeight: 600,
                    textAlign: 'center',
                    lineHeight: 1.4,
                }}
            >
                Click to move the camera
                <div style={{ marginTop: 3, fontSize: 12, fontWeight: 400, color: '#9fb6cc' }}>Esc to stop</div>
            </div>
        </div>
    );
}

export function ControlsHelp({ text }: { text: string }) {
    return (
        <div
            style={{
                position: 'absolute',
                left: 12,
                bottom: 12,
                padding: '4px 8px',
                borderRadius: 4,
                background: 'rgba(9, 11, 14, 0.72)',
                color: '#adb5bd',
                fontSize: 12,
                pointerEvents: 'none',
            }}
        >
            {text}
        </div>
    );
}
