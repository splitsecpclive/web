import { Pause, Play, RotateCcw } from 'lucide-react';
import { useEffect, useMemo, useState } from 'react';
import { Badge, Button, Card, CardBody, Input, Label } from 'reactstrap';

import Layout from '../components/Layout';
import Replay3D from '../components/Replay3D';
import type { CameraMode } from '../components/Replay3D';
import { downtownCentral } from '../lib/tracks/downtown';

interface Player {
    pid: number;
    name: string;
    car: string | null;
}

interface Frame {
    t: number;
    sender: number;
    car: number;
    x: number;
    y: number;
    z: number;
    steering: number;
    place: number;
    extra: number;
}

interface ReplayEvent {
    t: number;
    kind: 'powerplay' | 'wreck' | 'reset' | 'takedown';
    car: number;
    by?: number;
}

interface ReplayCar {
    number: number;
    object: number;
    sender: number;
}

interface Replay {
    id: number;
    cell: number;
    players: Player[];
    frames: Frame[];
    events?: ReplayEvent[];
    cars?: ReplayCar[];
}

interface Segment {
    start: number;
    end: number;
    frames: Frame[];
}

const COLORS = ['#0dcaf0', '#ffc107', '#198754', '#dc3545', '#6f42c1', '#fd7e14', '#20c997', '#e83e8c'];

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
            segments.push({ start: current[0].t, end: current[current.length - 1].t, frames: current });
            current = [];
        }
        current.push(frame);
    }

    if (current.length) {
        segments.push({ start: current[0].t, end: current[current.length - 1].t, frames: current });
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

/** One event line, with the players' colours and the AI's car numbers. */
function EventText({ event, entries }: { event: ReplayEvent; entries: Map<number, { name: string; color: string }> }) {
    const name = (number: number) => {
        const entry = entries.get(number);
        return entry ? (
            <span style={{ color: entry.color }}>{entry.name}</span>
        ) : (
            <span className="text-secondary">car {number}</span>
        );
    };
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

export default function Replay({ replay }: { replay: Replay }) {
    const segments = useMemo(() => segmentsOf(replay.frames), [replay.frames]);
    const frames = useMemo(() => segments.flatMap((segment) => segment.frames), [segments]);
    const segmentRanges = useMemo(
        () => segments.map((segment) => ({ start: segment.start, end: segment.end })),
        [segments],
    );
    const timelineStart = segments[0]?.start ?? 0;
    const timelineEnd = segments[segments.length - 1]?.end ?? 0;
    const [time, setTime] = useState(timelineStart);
    const [playing, setPlaying] = useState(false);
    const [cameraMode, setCameraMode] = useState<CameraMode>('free');
    const [followKey, setFollowKey] = useState('');

    useEffect(() => {
        setPlaying(false);
        setTime(timelineStart);
    }, [timelineStart]);

    useEffect(() => {
        if (!playing) return;
        const timer = window.setInterval(() => {
            setTime((current) => {
                const next = current + 50;
                if (next >= timelineEnd) {
                    setPlaying(false);
                    return timelineEnd;
                }
                return next;
            });
        }, 50);
        return () => window.clearInterval(timer);
    }, [playing, timelineEnd]);

    // Colours are keyed by player PID, so the same player keeps the same colour
    // when the segment changes or the player changes car.
    const playerColor = useMemo(() => {
        const pids = new Set<number>();
        for (const player of replay.players) pids.add(player.pid);
        for (const frame of frames) pids.add(frame.sender);
        const ordered = [...pids].sort((a, b) => a - b);
        const map = new Map<number, string>();
        ordered.forEach((pid, index) => map.set(pid, COLORS[index % COLORS.length]));
        return map;
    }, [replay.players, frames]);

    // A car is a player's car when it is the object that sender reports most
    // often in a race: a client sends its own state every update and the three
    // it relays for the other side only when the host's packet arrives. The
    // first object was often an AI rival, so the "player" followed the wrong car.
    const playerCars = useMemo(() => {
        const cars = new Set<number>();
        for (const segment of segments) {
            const counts = new Map<number, Map<number, number>>();
            for (const frame of segment.frames) {
                const byCar = counts.get(frame.sender) ?? new Map<number, number>();
                byCar.set(frame.car, (byCar.get(frame.car) ?? 0) + 1);
                counts.set(frame.sender, byCar);
            }
            for (const byCar of counts.values()) {
                let best = -1;
                let bestCount = -1;
                for (const [car, count] of byCar) {
                    if (count > bestCount) {
                        bestCount = count;
                        best = car;
                    }
                }
                if (best >= 0) cars.add(best);
            }
        }
        return cars;
    }, [segments]);

    const carNumbers = useMemo(() => {
        const map = new Map<number, number>();
        for (const car of replay.cars ?? []) map.set(car.object, car.number);
        return map;
    }, [replay.cars]);

    const cars = useMemo(() => {
        const grouped = new Map<string, Frame[]>();
        for (const frame of frames) {
            const key = playerCars.has(frame.car) ? `player:${frame.sender}` : `car:${frame.car}`;
            const list = grouped.get(key);
            if (list) list.push(frame);
            else grouped.set(key, [frame]);
        }
        return [...grouped.entries()]
            .map(([key, groupFrames]) => {
                const filled = fillGaps(groupFrames, timelineStart, timelineEnd);
                const sender = filled[0]?.sender ?? groupFrames[0]?.sender ?? 0;
                const isPlayer = key.startsWith('player:');
                const car = filled[filled.length - 1]?.car ?? groupFrames[0]?.car ?? 0;
                const player = replay.players.find((entry) => entry.pid === sender);
                return {
                    key,
                    sender,
                    car,
                    number: carNumbers.get(car) ?? -1,
                    frames: filled,
                    color: isPlayer ? (playerColor.get(sender) ?? COLORS[0]) : colorForCar(car),
                    name: isPlayer ? (player?.name ?? `Player ${sender}`) : `AI ${carNumbers.get(car) ?? car}`,
                };
            })
            .sort((a, b) => {
                const playerOrder = Number(!a.key.startsWith('player:')) - Number(!b.key.startsWith('player:'));
                return playerOrder || a.car - b.car;
            });
    }, [frames, replay.players, playerColor, playerCars, carNumbers, timelineStart, timelineEnd]);

    const players = useMemo(
        () =>
            cars.map((car) => ({
                sender: car.sender,
                name: car.name,
                key: car.key,
                car: car.car,
                number: carNumbers.get(car.car),
                total: car.frames.length,
                color: car.color,
            })),
        [cars, carNumbers],
    );

    // The game's car numbers identify the cars in the event packets; the people
    // are named, the AI rivals only by number (their names never leave the
    // host's game).
    const entries = useMemo(() => {
        const map = new Map<number, { name: string; color: string }>();
        for (const player of players) {
            if (player.number !== undefined) map.set(player.number, { name: player.name, color: player.color });
        }
        return map;
    }, [players]);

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
                list.push({ car: event.car, start: open.get(event.car) as number, end: event.t });
                open.delete(event.car);
            }
        }
        for (const [car, start] of open) list.push({ car, start, end: timelineEnd });
        return list;
    }, [events, timelineEnd]);

    useEffect(() => {
        if (!players.length) {
            if (followKey) setFollowKey('');
            return;
        }
        if (!players.some((player) => player.key === followKey)) {
            setFollowKey(players[0]?.key ?? '');
        }
    }, [players, followKey]);

    const maxTime = Math.max(timelineEnd, timelineStart + 1);
    const shownTime = Math.min(Math.max(time, timelineStart), maxTime);

    return (
        <Layout title={`Replay #${replay.id}`} wide>
            <p className="text-secondary">
                Reconstructed 3D view of Downtown Central. Each car is drawn as a continuous line along the timeline;
                the positions are decoded from the race tunnel, and no packets or player addresses are shown.
            </p>
            <Card className="mb-3">
                <CardBody>
                    <Replay3D
                        track={downtownCentral}
                        cars={cars}
                        time={shownTime}
                        mode={cameraMode}
                        followKey={followKey}
                        segments={segmentRanges}
                        wrecks={wrecks}
                    />
                    <div className="d-flex align-items-center gap-2 mt-3">
                        <Button
                            color="primary"
                            size="sm"
                            aria-label={playing ? 'Pause' : 'Play'}
                            title={playing ? 'Pause' : 'Play'}
                            onClick={() => {
                                if (shownTime >= timelineEnd) setTime(timelineStart);
                                setPlaying((value) => !value);
                            }}
                        >
                            {playing ? <Pause size={14} /> : <Play size={14} />}
                        </Button>
                        <Button
                            color="secondary"
                            size="sm"
                            outline
                            aria-label="Restart"
                            title="Restart"
                            onClick={() => {
                                setPlaying(false);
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
                                setTime(Number(event.target.value) + timelineStart);
                            }}
                        />
                        <span className="text-nowrap small text-secondary">
                            {seconds(shownTime - timelineStart)} / {seconds(timelineEnd - timelineStart)}
                        </span>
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
                                <option value="follow">Follow player</option>
                            </Input>
                        </div>
                        {cameraMode === 'follow' && (
                            <div>
                                <Label for="follow-player" className="small text-secondary mb-1">
                                    Follow player
                                </Label>
                                <Input
                                    id="follow-player"
                                    type="select"
                                    value={followKey}
                                    onChange={(event) => setFollowKey(event.target.value)}
                                    style={{ minWidth: 220 }}
                                >
                                    {players.map((player) => (
                                        <option key={player.key} value={player.key}>
                                            {player.name}
                                            {player.number !== undefined ? ` · #${player.number}` : ''}
                                        </option>
                                    ))}
                                </Input>
                            </div>
                        )}
                    </div>
                </CardBody>
            </Card>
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
                                                <EventText event={event} entries={entries} />
                                            </td>
                                        </tr>
                                    ))}
                                </tbody>
                            </table>
                        </div>
                        <p className="text-secondary small mb-0">
                            {events.length} events. AI rivals are named by the host&apos;s game and those names are not
                            sent over the network, so they keep their car number.
                        </p>
                    </CardBody>
                </Card>
            )}
            <div className="d-flex flex-wrap gap-3">
                {players.map((player) => (
                    <div key={player.key} className="d-flex align-items-center gap-2 small">
                        <span
                            style={{
                                width: 10,
                                height: 10,
                                borderRadius: 999,
                                background: player.color,
                            }}
                        />
                        <span>{player.name}</span>
                        <Badge color="secondary" pill>
                            {player.number !== undefined ? `#${player.number}` : `car ${player.car}`}
                        </Badge>
                        <span className="text-secondary">{player.total} frames</span>
                    </div>
                ))}
            </div>
        </Layout>
    );
}
