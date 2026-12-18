import { useState } from 'react';

import type { Replay } from '../lib/replayFile';
import type { Track } from '../lib/tracks';
import type { RoadMap } from '../lib/tracks/fromRoads';
import { PlayerList, VehicleLegend } from './replay/Drivers';
import RaceEvents from './replay/RaceEvents';
import StartGrid from './replay/StartGrid';
import { NoMap, TileMapCard } from './replay/TrackNotes';
import { useReplayData } from './replay/useReplayData';
import { useTimeline } from './replay/useTimeline';
import Viewport from './replay/Viewport';

/** What the page is showing, and how much the map can be trusted. */
function summary(track: Track | null, name: string | null, confidence: number | null, matches: number) {
    if (name === null) {
        return `Race telemetry from ${track ? track.name : 'an unknown track'}. There is no reconstructed map for this track yet, so the cars cannot be placed in 3D; the timeline, the raw grid and the race events are below.`;
    }
    const learned =
        confidence === null
            ? ''
            : ` The layout is built from the ${matches} recorded ${matches === 1 ? 'match' : 'matches'} on this track and sharpens with every one; confidence ${Math.round(confidence * 100)}%.`;
    return `${confidence === null ? 'Reconstructed' : 'Learned'} 3D view of ${name}. Each car is drawn as a continuous line along the timeline; the positions are decoded from the race tunnel, and no packets or player addresses are shown.${learned}`;
}

/**
 * Plays a decoded replay: the 3D view when the track has a map, the timeline, grid and events.
 * With `live`, frames keep arriving: the playhead rides a short delay behind the newest
 * frame until the viewer scrubs back, and the scrubber's end grows with the race.
 */
export default function ReplayViewer({
    replay,
    roads = null,
    live = false,
}: {
    replay: Replay;
    roads?: RoadMap | null;
    live?: boolean;
}) {
    const data = useReplayData(replay, roads);
    const { track, model, confidence, events, grid, vehicles, drivers, timelineStart } = data;
    const timeline = useTimeline(timelineStart, data.timelineEnd, live);
    const [showTiles, setShowTiles] = useState(false);

    return (
        <>
            <p className="text-secondary">{summary(track, model?.name ?? null, confidence, roads?.matches ?? 0)}</p>
            {replay.players.length > 0 && <PlayerList players={replay.players} />}
            {model ? (
                <Viewport
                    track={model}
                    data={data}
                    timeline={timeline}
                    showTiles={showTiles}
                    onShowTiles={setShowTiles}
                />
            ) : (
                <NoMap track={track} />
            )}
            {model && showTiles && <TileMapCard track={model} />}
            {grid.length > 0 && <StartGrid grid={grid} />}
            {events.length > 0 && (
                <RaceEvents events={events} drivers={drivers} start={timelineStart} onJump={timeline.jump} />
            )}
            <VehicleLegend vehicles={vehicles} />
        </>
    );
}
