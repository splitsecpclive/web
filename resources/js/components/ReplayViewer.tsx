import { Pause, Play, RotateCcw } from 'lucide-react';
import { useEffect, useMemo, useState } from 'react';
import { Button, Card, CardBody, Input, Label } from 'reactstrap';

import { trackById } from '../lib/tracks';
import { modelFromRoads } from '../lib/tracks/fromRoads';
import type { RoadMap } from '../lib/tracks/fromRoads';
import type { Frame, Replay, ReplayEvent } from '../lib/replayFile';
import CarName from './CarName';
import Replay3D from './Replay3D';
import type { CameraMode } from './Replay3D';
import TileMap from './TileMap';

interface Segment {
    start: number;
    end: number;
    frames: Frame[];
}

const COLORS = ['#0dcaf0', '#ffc107', '#198754', '#dc3545', '#6f42c1', '#fd7e14', '#20c997', '#e83e8c'];

/** How far behind the newest frame a live view rides, so every car has a next frame to interpolate through. */
const LIVE_DELAY_MS = 1500;

function seconds(ms: number) {
    const total = Math.max(0, ms) / 1000;
    const minutes = Math.floor(total / 60);
    const remainder = total - minutes * 60;
    return `${minutes}:${remainder.toFixed(3).padStart(6, '0')}`;
}

function colorForCar(car: number) {
    let hash = 0;
    const text = String(car);
    for (let index = 0; index < text.length; index += 1) {
        hash = (hash * 31 + text.charCodeAt(index)) >>> 0;
    }
    return COLORS[hash % COLORS.length];
}

/** Split a replay into its contiguous races (a rematch can share one file). */
function segmentsOf(frames: Frame[]): Segment[] {
    const sorted = [...frames].sort((a, b) => a.t - b.t);
    const segments: Segment[] = [];
    let current: Frame[] = [];

    for (const frame of sorted) {
        if (current.length && frame.t - current[current.length - 1].t > 5000) {
            segments.push({
                start: current[0].t,
                end: current[current.length - 1].t,
                frames: current,
            });
            current = [];
        }
        current.push(frame);
    }

    if (current.length) {
        segments.push({
            start: current[0].t,
            end: current[current.length - 1].t,
            frames: current,
        });
    }
    return segments;
}

/**
 * Holds a car's position across race gaps: the first race's first value fills
 * the run-up to the start, and the previous race's last value fills the pauses
 * between races.
 */
function fillGaps(frames: Frame[], start: number, end: number): Frame[] {
    const valid = frames
        .filter((frame) => !(frame.place === 255 && frame.x === 0 && frame.z === 0) && frame.y > -20 && frame.y < 20)
        .sort((a, b) => a.t - b.t);
    if (!valid.length) return [];

    const out: Frame[] = [];
    if (valid[0].t > start) out.push({ ...valid[0], t: start });

    for (let index = 0; index < valid.length; index += 1) {
        const frame = valid[index];
        if (index > 0 && frame.t - valid[index - 1].t > 5000) {
            out.push({ ...valid[index - 1], t: frame.t - 1 });
        }
        out.push(frame);
    }

    if (out.length && out[out.length - 1].t < end) {
        out.push({ ...out[out.length - 1], t: end });
    }
    return out;
}

/** One event line: each car by its driver's name when the replay says who drove it, else by the game's car number. */
function EventText({ event, drivers }: { event: ReplayEvent; drivers: Map<number, string> }) {
    const name = (number: number) => <span className="text-secondary">{drivers.get(number) ?? `Car ${number}`}</span>;
    switch (event.kind) {
        case 'powerplay':
            return <>{name(event.car)} fired a power play</>;
        case 'takedown':
            return (
                <>
                    {name(event.by ?? -1)} wrecked {name(event.car)}
                </>
            );
        case 'wreck':
            return <>{name(event.car)} was wrecked</>;
        default:
            return <>{name(event.car)} reset</>;
    }
}

/**
 * Plays a decoded replay: the 3D view when the track has a map, the timeline, grid and events.
 * With `live`, frames keep arriving: the playhead rides `LIVE_DELAY_MS` behind the newest
 * frame until the viewer scrubs back, and the scrubber's end grows with the race.
 */
// oxlint-disable-next-line max-lines-per-function -- Predates the limit: split when next changed.
export default function ReplayViewer({
    replay,
    roads = null,
    live = false,
}: {
    replay: Replay;
    roads?: RoadMap | null;
    live?: boolean;
}) {
    const track = trackById(replay.track);
    // The learned model only needs the race's first tile to pick where the road
    // starts. Keying the memo on that frame instead of the whole live array
    // keeps the track object stable as batches append, so the 3D view is not
    // rebuilt (and its camera reset) on every update.
    const firstFrame = replay.frames[0];
    const learned = useMemo(
        () => (track?.model || !roads ? null : modelFromRoads(roads, track?.name, firstFrame ? [firstFrame] : [])),
        [track, roads, firstFrame],
    );
    const trackModel = track?.model ?? learned?.model ?? null;
    const confidence = learned?.confidence ?? null;
    const segments = useMemo(() => segmentsOf(replay.frames), [replay.frames]);
    const frames = useMemo(() => segments.flatMap((segment) => segment.frames), [segments]);
    const segmentRanges = useMemo(
        () => segments.map((segment) => ({ start: segment.start, end: segment.end })),
        [segments],
    );
    const timelineStart = segments[0]?.start ?? 0;
    const timelineEnd = segments[segments.length - 1]?.end ?? 0;
    // A link can open the replay at a moment: #t=<milliseconds> (the viewer keeps
    // the hash current), or ?t= for older links.
    const requestedTime = useMemo(() => {
        const hash = new URLSearchParams(window.location.hash.replace(/^#/, ''));
        const raw = hash.get('t') ?? new URLSearchParams(window.location.search).get('t');
        const value = Number(raw);
        return Number.isFinite(value) && value > 0 ? value : null;
    }, []);
    const [time, setTime] = useState(timelineStart);
    const [playing, setPlaying] = useState(false);
    const [cameraMode, setCameraMode] = useState<CameraMode>('free');
    const [showTiles, setShowTiles] = useState(false);
    // Height ramp, off unless the link says otherwise; the viewer keeps it in the hash.
    const [heightMap, setHeightMap] = useState(
        () => new URLSearchParams(window.location.hash.replace(/^#/, '')).get('height') === '1',
    );
    const [resetToken, setResetToken] = useState(0);
    const [followKey, setFollowKey] = useState('');
    const [followLive, setFollowLive] = useState(live);

    useEffect(() => {
        // Live, the end of the timeline moves with every batch; restarting
        // from the beginning then would undo the ride behind the live edge.
        if (live) return;
        setPlaying(false);
        setTime(requestedTime === null ? timelineStart : Math.max(timelineStart, Math.min(timelineEnd, requestedTime)));
    }, [timelineStart, timelineEnd, requestedTime, live]);

    useEffect(() => {
        if (!playing && !(live && followLive)) return;
        const timer = window.setInterval(() => {
            setTime((current) => {
                if (live && followLive) {
                    return Math.max(timelineStart, timelineEnd - LIVE_DELAY_MS);
                }
                const next = current + 50;
                if (next >= timelineEnd) {
                    setPlaying(false);
                    return timelineEnd;
                }
                return next;
            });
        }, 50);
        return () => window.clearInterval(timer);
    }, [playing, timelineEnd, timelineStart, live, followLive]);

    // Colours are keyed by the game's car object, so a car keeps its colour
    // across the race.
    const carNumbers = useMemo(() => {
        const map = new Map<number, number>();
        for (const car of replay.cars ?? []) map.set(car.object, car.number);
        return map;
    }, [replay.cars]);

    // Who drove each car number. Only `driver` says so: each game sends its
    // player's car and its AI cars alike, so the sender is not the driver. An
    // AI car has its driver's name when the race kept what the games picked
    // them from.
    const drivers = useMemo(() => {
        const names = new Map(replay.players.map((player) => [player.pid, player.name]));
        const map = new Map<number, string>();
        for (const car of replay.cars ?? []) {
            const name = car.driver === undefined ? undefined : names.get(car.driver);
            if (name) map.set(car.number, name);
            else if (car.ai) map.set(car.number, car.name ?? `AI ${car.number}`);
        }
        return map;
    }, [replay.cars, replay.players]);

    const cars = useMemo(() => {
        const grouped = new Map<number, Frame[]>();
        for (const frame of frames) {
            const list = grouped.get(frame.car);
            if (list) list.push(frame);
            else grouped.set(frame.car, [frame]);
        }
        return [...grouped.entries()]
            .map(([car, groupFrames]) => {
                const filled = fillGaps(groupFrames, timelineStart, timelineEnd);
                const number = carNumbers.get(car) ?? car;
                return {
                    key: `car:${car}`,
                    car,
                    number,
                    frames: filled,
                    color: colorForCar(car),
                    name: drivers.get(number) ?? `Car ${number}`,
                };
            })
            .sort((a, b) => a.number - b.number);
    }, [frames, carNumbers, drivers, timelineStart, timelineEnd]);

    const vehicles = useMemo(
        () =>
            cars.map((car) => ({
                key: car.key,
                name: car.name,
                car: car.car,
                number: car.number,
                total: car.frames.length,
                color: car.color,
            })),
        [cars],
    );

    const events = useMemo(
        () =>
            [...(replay.events ?? [])]
                .filter((event) => event.t >= timelineStart && event.t <= timelineEnd)
                .sort((a, b) => a.t - b.t),
        [replay.events, timelineStart, timelineEnd],
    );

    // A wreck holds the car at the crash until its reset teleports it back to
    // the road. Keep that interval so the 3D marker can fade while it waits.
    const wrecks = useMemo(() => {
        const list: { car: number; start: number; end: number }[] = [];
        const open = new Map<number, number>();
        for (const event of events) {
            if (event.kind === 'wreck') {
                open.set(event.car, event.t);
            } else if (event.kind === 'reset' && open.has(event.car)) {
                list.push({
                    car: event.car,
                    start: open.get(event.car) as number,
                    end: event.t,
                });
                open.delete(event.car);
            }
        }
        for (const [car, start] of open) list.push({ car, start, end: timelineEnd });
        return list;
    }, [events, timelineEnd]);

    /**
     * The grid the game put each car on, straight from the telemetry: the first
     * race frame, its tile, its position inside that tile, and how long the car
     * then stood still. Slots are about 8 m apart, so this is the number the
     * mapped start has to match. It needs no track model, which makes it the
     * one start view that works for every track.
     */
    const grid = useMemo(() => {
        if (!segments.length) return [];
        const start = segments[0].start;
        const until = Math.min(segments[0].end, start + 15_000);
        const grouped = new Map<number, Frame[]>();
        for (const frame of replay.frames) {
            if (frame.t < start || frame.t > until) continue;
            if (frame.place === 255 && frame.x === 0 && frame.z === 0) continue;
            if (frame.y <= -20 || frame.y >= 20) continue;
            const list = grouped.get(frame.car);
            if (list) list.push(frame);
            else grouped.set(frame.car, [frame]);
        }
        return [...grouped.entries()]
            .map(([car, groupFrames]) => {
                const sorted = groupFrames.sort((a, b) => a.t - b.t);
                const first = sorted[0];
                const moved = sorted.find((frame) => Math.hypot(frame.x - first.x, frame.z - first.z) > 3);
                return {
                    car,
                    number: carNumbers.get(car) ?? car,
                    color: colorForCar(car),
                    t: first.t,
                    place: first.place,
                    extra: first.extra,
                    x: first.x,
                    y: first.y,
                    z: first.z,
                    held: moved ? moved.t - first.t : null,
                };
            })
            .sort((a, b) => a.t - b.t || a.number - b.number);
    }, [replay.frames, segments, carNumbers]);

    useEffect(() => {
        if (!vehicles.length) {
            if (followKey) setFollowKey('');
            return;
        }
        if (!vehicles.some((vehicle) => vehicle.key === followKey)) {
            setFollowKey(vehicles[0]?.key ?? '');
        }
    }, [vehicles, followKey]);

    const maxTime = Math.max(timelineEnd, timelineStart + 1);
    const shownTime = Math.min(Math.max(time, timelineStart), maxTime);

    return (
        <>
            <p className="text-secondary">
                {trackModel
                    ? `${confidence === null ? 'Reconstructed' : 'Learned'} 3D view of ${trackModel.name}. Each car is drawn as a continuous line along the timeline; the positions are decoded from the race tunnel, and no packets or player addresses are shown.${confidence === null ? '' : ` The layout is built from the ${roads?.matches ?? 0} recorded ${roads?.matches === 1 ? 'match' : 'matches'} on this track and sharpens with every one; confidence ${Math.round(confidence * 100)}%.`}`
                    : `Race telemetry from ${track ? track.name : 'an unknown track'}. There is no reconstructed map for this track yet, so the cars cannot be placed in 3D; the timeline, the raw grid and the race events are below.`}
            </p>
            {replay.players.length > 0 && (
                <div className="d-flex flex-wrap align-items-center gap-3 mb-3 small">
                    <span className="text-secondary">Players:</span>
                    {replay.players.map((player) => (
                        <span key={player.pid} className="d-inline-flex align-items-center gap-1 text-nowrap">
                            <strong>{player.name}</strong>
                            <span className="text-secondary">·</span>
                            <span className="text-secondary">
                                <CarName id={player.car} size={18} />
                            </span>
                        </span>
                    ))}
                </div>
            )}
            {trackModel ? (
                <Card className="mb-3">
                    <CardBody>
                        <Replay3D
                            track={trackModel}
                            cars={cars}
                            time={shownTime}
                            mode={cameraMode}
                            followKey={followKey}
                            segments={segmentRanges}
                            wrecks={wrecks}
                            showTiles={showTiles}
                            heightMap={heightMap}
                            resetToken={resetToken}
                        />
                        <div className="d-flex align-items-center gap-2 mt-3">
                            <Button
                                color="primary"
                                size="sm"
                                aria-label={playing || (live && followLive) ? 'Pause' : 'Play'}
                                title={playing || (live && followLive) ? 'Pause' : 'Play'}
                                onClick={() => {
                                    if (live) {
                                        setFollowLive((value) => !value);
                                        return;
                                    }
                                    if (shownTime >= timelineEnd) setTime(timelineStart);
                                    setPlaying((value) => !value);
                                }}
                            >
                                {playing || (live && followLive) ? <Pause size={14} /> : <Play size={14} />}
                            </Button>
                            <Button
                                color="secondary"
                                size="sm"
                                outline
                                aria-label="Restart"
                                title="Restart"
                                onClick={() => {
                                    setPlaying(false);
                                    setFollowLive(false);
                                    setTime(timelineStart);
                                }}
                            >
                                <RotateCcw size={14} />
                            </Button>
                            <input
                                type="range"
                                className="form-range flex-grow-1"
                                min={0}
                                max={Math.max(0, maxTime - timelineStart)}
                                step={50}
                                value={shownTime - timelineStart}
                                onChange={(event) => {
                                    setPlaying(false);
                                    setFollowLive(false);
                                    setTime(Number(event.target.value) + timelineStart);
                                }}
                            />
                            <span
                                className="text-nowrap small text-secondary"
                                style={{ fontVariantNumeric: 'tabular-nums' }}
                            >
                                {seconds(shownTime - timelineStart)} / {seconds(timelineEnd - timelineStart)}
                            </span>
                            {live && !followLive && (
                                <Button color="danger" size="sm" onClick={() => setFollowLive(true)}>
                                    Go to live
                                </Button>
                            )}
                        </div>
                        <div className="d-flex flex-wrap align-items-end gap-2 mt-3">
                            <div>
                                <Label for="camera-mode" className="small text-secondary mb-1">
                                    Camera
                                </Label>
                                <Input
                                    id="camera-mode"
                                    type="select"
                                    value={cameraMode}
                                    onChange={(event) => setCameraMode(event.target.value as CameraMode)}
                                >
                                    <option value="free">Free camera</option>
                                    <option value="follow">Follow car</option>
                                </Input>
                            </div>
                            <div className="form-check ms-2">
                                <Input
                                    id="show-tiles"
                                    type="checkbox"
                                    className="form-check-input"
                                    checked={showTiles}
                                    onChange={(event) => setShowTiles(event.target.checked)}
                                />
                                <Label for="show-tiles" className="form-check-label small text-secondary">
                                    Tile boundaries
                                </Label>
                            </div>
                            <div className="form-check ms-2">
                                <Input
                                    id="height-map"
                                    type="checkbox"
                                    className="form-check-input"
                                    checked={heightMap}
                                    onChange={(event) => setHeightMap(event.target.checked)}
                                />
                                <Label for="height-map" className="form-check-label small text-secondary">
                                    Height colours
                                </Label>
                            </div>
                            <div>
                                <Label className="small text-secondary mb-1 d-block">&nbsp;</Label>
                                <Button
                                    color="secondary"
                                    size="sm"
                                    outline
                                    type="button"
                                    onClick={() => setResetToken((value) => value + 1)}
                                >
                                    Reset view
                                </Button>
                            </div>
                            {cameraMode === 'follow' && (
                                <div>
                                    <Label for="follow-player" className="small text-secondary mb-1">
                                        Follow car
                                    </Label>
                                    <Input
                                        id="follow-player"
                                        type="select"
                                        value={followKey}
                                        onChange={(event) => setFollowKey(event.target.value)}
                                        style={{ minWidth: 220 }}
                                    >
                                        {vehicles.map((vehicle) => (
                                            <option key={vehicle.key} value={vehicle.key}>
                                                {vehicle.name}
                                            </option>
                                        ))}
                                    </Input>
                                </div>
                            )}
                        </div>
                    </CardBody>
                </Card>
            ) : (
                <Card className="mb-3">
                    <CardBody>
                        <h6 className="mb-2">
                            {track ? `No map for ${track.name} yet` : 'No track recorded for this match'}
                        </h6>
                        <p className="text-secondary small mb-0">
                            {track
                                ? 'The server builds a map from the cars’ positions, as soon as it has seen enough of this track, and refines it with every race. Until it has one the cars cannot be placed, but the start grid and the race events below still come straight from the telemetry.'
                                : 'The replay does not carry a track byte, so the viewer cannot choose a map. The server sends it from now on; matches stored before that, or races where the host never sent the lobby setup, have none.'}
                        </p>
                    </CardBody>
                </Card>
            )}
            {trackModel && showTiles && (
                <Card className="mb-3">
                    <CardBody>
                        <h6 className="mb-2">Tile map</h6>
                        <TileMap track={trackModel} />
                        <p className="text-secondary small mb-0 mt-2">
                            The centreline as the road, and every tile of the table as its index. Hover a number for its
                            tile key. The index is the one the mapping walks, so a jump here is a jump there.
                        </p>
                    </CardBody>
                </Card>
            )}
            {grid.length > 0 && (
                <Card className="mb-3">
                    <CardBody>
                        <h6 className="mb-2">Start grid</h6>
                        <div className="table-responsive">
                            <table className="table table-sm table-borderless align-middle mb-0 small">
                                <thead>
                                    <tr className="text-secondary">
                                        <th>Car</th>
                                        <th>Tile</th>
                                        <th>x</th>
                                        <th>y</th>
                                        <th>z</th>
                                        <th>Held</th>
                                    </tr>
                                </thead>
                                <tbody>
                                    {grid.map((row) => (
                                        <tr key={`grid-${row.car}`}>
                                            <td className="text-nowrap">
                                                <span
                                                    style={{
                                                        display: 'inline-block',
                                                        width: 10,
                                                        height: 10,
                                                        borderRadius: 999,
                                                        marginRight: 6,
                                                        background: row.color,
                                                    }}
                                                />
                                                Car {row.number}
                                            </td>
                                            <td className="text-nowrap">
                                                {row.place}:{row.extra}
                                            </td>
                                            <td className="text-nowrap">{row.x.toFixed(1)}</td>
                                            <td className="text-nowrap">{row.y.toFixed(1)}</td>
                                            <td className="text-nowrap">{row.z.toFixed(1)}</td>
                                            <td className="text-nowrap">
                                                {row.held === null ? 'still' : `${(row.held / 1000).toFixed(1)} s`}
                                            </td>
                                        </tr>
                                    ))}
                                </tbody>
                            </table>
                        </div>
                        <p className="text-secondary small mb-0">
                            The first frame of the race as the game sent it: the tile the car is in and its position
                            inside that tile, before any mapping. Slots are about 8 m apart, so the 3D start has to
                            reproduce these numbers. Held is how long the car then stood still.
                        </p>
                    </CardBody>
                </Card>
            )}
            {events.length > 0 && (
                <Card className="mb-3">
                    <CardBody>
                        <h6 className="mb-2">Race events</h6>
                        <div className="table-responsive">
                            <table className="table table-sm table-borderless align-middle mb-0 small">
                                <tbody>
                                    {events.map((event, index) => (
                                        <tr key={`${event.t}-${index}`}>
                                            <td className="text-nowrap" style={{ width: 96 }}>
                                                <button
                                                    type="button"
                                                    className="btn btn-link btn-sm p-0 text-decoration-none"
                                                    title="Jump to this moment"
                                                    onClick={() => {
                                                        setPlaying(false);
                                                        setTime(event.t);
                                                    }}
                                                >
                                                    {seconds(event.t - timelineStart)}
                                                </button>
                                            </td>
                                            <td>
                                                <EventText event={event} drivers={drivers} />
                                            </td>
                                        </tr>
                                    ))}
                                </tbody>
                            </table>
                        </div>
                        <p className="text-secondary small mb-0">
                            {events.length} events. The replay names cars by the game&apos;s car number; it does not
                            record which car a player drove, and rival names are chosen locally by the host.
                        </p>
                    </CardBody>
                </Card>
            )}
            <div className="d-flex flex-wrap gap-3">
                {vehicles.map((vehicle) => (
                    <div key={vehicle.key} className="d-flex align-items-center gap-2 small">
                        <span
                            style={{
                                width: 10,
                                height: 10,
                                borderRadius: 999,
                                background: vehicle.color,
                            }}
                        />
                        <span>{vehicle.name}</span>
                        <span className="text-secondary">{vehicle.total} frames</span>
                    </div>
                ))}
            </div>
        </>
    );
}
