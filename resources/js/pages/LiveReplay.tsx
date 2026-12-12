import { Link } from '@inertiajs/react';
import { useEffect, useRef, useState } from 'react';

import Layout from '../components/Layout';
import ReplayViewer from '../components/ReplayViewer';
import type { Frame, Player, Replay, ReplayCar, ReplayEvent } from '../lib/replayFile';
import type { RoadMap } from '../lib/tracks/fromRoads';

interface LiveSnapshot {
    track: number | null;
    phase: string;
    next: string | null;
    frames: Frame[];
    events?: ReplayEvent[];
    cars?: ReplayCar[];
    roads?: RoadMap | null;
}

interface LiveBatch {
    seq: number;
    frames: Frame[];
    events?: ReplayEvent[];
    cars?: ReplayCar[] | null;
    meta?: {
        track: number | null;
        phase: string;
        next?: string | null;
        roads?: RoadMap | null;
    } | null;
}

function parse<T>(event: Event): T | null {
    try {
        return JSON.parse((event as MessageEvent).data) as T;
    } catch {
        return null;
    }
}

/**
 * A match still being raced, drawn by the replay viewer from the stream
 * instead of a recording: a snapshot on joining (the race's last half
 * minute), then batches as the tunnel decodes them, and the road map the
 * server builds from this race so far. The viewer rides a short delay
 * behind the live edge; when the race ends, this page links to the replay.
 */
export default function LiveReplay({
    id,
    players: initialPlayers,
    track: initialTrack,
    roads: initialRoads,
}: {
    id: string;
    players: Player[];
    track: number | null;
    roads?: RoadMap | null;
}) {
    const [frames, setFrames] = useState<Frame[]>([]);
    const [events, setEvents] = useState<ReplayEvent[]>([]);
    const [cars, setCars] = useState<ReplayCar[]>([]);
    const [players, setPlayers] = useState<Player[]>(initialPlayers);
    const [track, setTrack] = useState<number | null>(initialTrack);
    const [roads, setRoads] = useState<RoadMap | null>(initialRoads ?? null);
    const [ended, setEnded] = useState(false);
    const [next, setNext] = useState<string | null>(null);
    const seq = useRef(0);

    useEffect(() => {
        const source = new EventSource(`/matches/${id}/live/events`);
        source.addEventListener('snapshot', (event) => {
            const data = parse<{ snapshot: LiveSnapshot; players: Player[] }>(event);
            if (!data) return;
            const snapshot = data.snapshot;
            seq.current = Number((event as MessageEvent).lastEventId) || seq.current;
            setFrames(snapshot.frames ?? []);
            setEvents(snapshot.events ?? []);
            setCars(snapshot.cars ?? []);
            setPlayers(data.players);
            if (snapshot.track !== null && snapshot.track !== undefined) setTrack(snapshot.track);
            if (snapshot.roads) setRoads(snapshot.roads);
            if (snapshot.next) setNext(snapshot.next);
            if (snapshot.phase === 'ended') setEnded(true);
        });
        source.addEventListener('batch', (event) => {
            const batch = parse<LiveBatch>(event);
            if (!batch || batch.seq <= seq.current) return;
            seq.current = batch.seq;
            if (batch.frames?.length) setFrames((prev) => [...prev, ...batch.frames]);
            const batchEvents = batch.events;
            if (batchEvents?.length) setEvents((prev) => [...prev, ...batchEvents]);
            if (batch.cars) setCars(batch.cars);
            if (batch.meta) {
                if (batch.meta.track !== null && batch.meta.track !== undefined) setTrack(batch.meta.track);
                if (batch.meta.roads) setRoads(batch.meta.roads);
                if (batch.meta.next) setNext(batch.meta.next);
                if (batch.meta.phase === 'ended') setEnded(true);
            }
        });
        source.addEventListener('meta', (event) => {
            const data = parse<{ players: Player[] }>(event);
            if (data) setPlayers(data.players);
        });
        source.addEventListener('ended', (event) => {
            const data = parse<{ next: string | null }>(event);
            setEnded(true);
            if (data?.next) setNext(data.next);
            source.close();
        });
        return () => source.close();
    }, [id]);

    const replay: Replay = { id, cell: 512, track, players, frames, events, cars };

    return (
        <Layout title={`Live #${id.slice(0, 8)}`} wide>
            <div className="d-flex align-items-center gap-2 mb-3">
                {ended ? (
                    <span className="badge text-bg-secondary">Ended</span>
                ) : (
                    <span className="badge text-bg-danger">
                        <span
                            className="d-inline-block rounded-circle bg-white me-1"
                            style={{ width: 8, height: 8, verticalAlign: 'middle' }}
                        />
                        Live
                    </span>
                )}
                <span className="text-secondary small">
                    {ended
                        ? 'This race has finished.'
                        : 'Watching as it is raced, a moment behind the cars.'}
                </span>
            </div>
            {frames.length === 0 && !ended && (
                <p className="text-secondary">Waiting for the first car updates…</p>
            )}
            <ReplayViewer replay={replay} roads={roads} live={!ended} />
            {ended && (
                <p className="mt-3">
                    <Link href={`/matches/${id}`}>Watch the replay</Link>
                    {next && (
                        <>
                            {' · '}
                            <Link href={`/matches/${next}`}>Next race, live</Link>
                        </>
                    )}
                </p>
            )}
        </Layout>
    );
}
