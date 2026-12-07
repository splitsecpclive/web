import { useMemo } from 'react';

import type { TrackModel } from '../lib/tracks/downtown';

/**
 * A top-down map of the reconstructed table: the centreline as the road and
 * every tile as a numbered dot. The 3D view cannot show numbers legibly at a
 * useful zoom, so this is where a suspicious tile is looked up. The label is the
 * tile's `place` (the number the game and the notes use); the tooltip has the
 * table index `mapFrames` walks and the `place:extra` key.
 *
 * Positions are drawn the way the 3D view draws them: x is negated, so the map
 * is not mirrored against the scene.
 */
export default function TileMap({ track }: { track: TrackModel }) {
    const view = useMemo(() => {
        const xs = track.tiles.map((tile) => -tile.tx);
        const zs = track.tiles.map((tile) => tile.tz);
        const minX = Math.min(...xs) - 30;
        const maxX = Math.max(...xs) + 30;
        const minZ = Math.min(...zs) - 30;
        const maxZ = Math.max(...zs) + 30;
        const width = maxX - minX;
        const height = maxZ - minZ;
        const road = track.centerline
            .map((point, index) => `${index === 0 ? 'M' : 'L'}${(-point.x).toFixed(1)},${(-point.z).toFixed(1)}`)
            .join(' ');
        return { minX, minZ, width, height, road };
    }, [track]);

    return (
        <div className="tile-map">
            <svg
                viewBox={`${view.minX} ${-view.minZ - view.height} ${view.width} ${view.height}`}
                style={{ width: '100%', height: 'auto', display: 'block', background: '#0b1016' }}
                role="img"
                aria-label="Tile map"
            >
                <path d={`${view.road} Z`} fill="none" stroke="#39424e" strokeWidth={9} strokeLinejoin="round" />
                <path d={`${view.road} Z`} fill="none" stroke="#1c2530" strokeWidth={1} strokeLinejoin="round" />
                {track.tiles.map((tile, index) => (
                    <g key={`${tile.place}:${tile.extra}:${index}`}>
                        <circle cx={-tile.tx} cy={-tile.tz} r={2.4} fill="#e35d5d" />
                        <text
                            x={-tile.tx + 3}
                            y={-tile.tz - 2}
                            fontSize={9}
                            fill="#cfe3f7"
                            stroke="#0b1016"
                            strokeWidth={0.5}
                        >
                            {tile.place}
                            <title>{`place ${tile.place}:${tile.extra} (table index ${index})`}</title>
                        </text>
                    </g>
                ))}
            </svg>
        </div>
    );
}
