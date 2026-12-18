import type { Standing } from '../../lib/replay3d/world';

/** The order of the cars in the corner of the view. */
export default function Standings({ rows }: { rows: Standing[] }) {
    return (
        <div
            style={{
                position: 'absolute',
                left: 12,
                top: 12,
                padding: '6px 8px',
                borderRadius: 4,
                background: 'rgba(9, 11, 14, 0.72)',
                color: '#dee2e6',
                fontSize: 12,
                minWidth: 172,
                pointerEvents: 'none',
            }}
        >
            <div
                style={{ color: '#6c757d', fontSize: 10, marginBottom: 2 }}
                title="Order of the cars as drawn, from the transmitted positions. The game scores AI cars separately and can disagree."
            >
                ORDER AS DRAWN
            </div>
            {rows.map((row) => (
                <div key={row.key} style={{ display: 'flex', alignItems: 'center', gap: 6, lineHeight: 1.6 }}>
                    <span style={{ width: 14, textAlign: 'right', color: '#adb5bd' }}>{row.position}</span>
                    <span style={{ width: 8, height: 8, borderRadius: 999, background: row.color, flex: '0 0 auto' }} />
                    <span
                        style={{
                            flex: '1 1 auto',
                            maxWidth: 106,
                            overflow: 'hidden',
                            textOverflow: 'ellipsis',
                            whiteSpace: 'nowrap',
                        }}
                    >
                        {row.name}
                    </span>
                    <span style={{ color: '#adb5bd', fontVariantNumeric: 'tabular-nums' }}>
                        {row.position === 1 ? `L${row.lap}` : `+${row.gap.toFixed(1)}`}
                    </span>
                </div>
            ))}
        </div>
    );
}
