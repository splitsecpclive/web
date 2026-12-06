import { Pause, Play, RotateCcw } from 'lucide-react';
import { useEffect, useMemo, useState } from 'react';
import { Button, Card, CardBody, Input, Label } from 'reactstrap';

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

/** One event line, using the game's car numbers. */
function EventText({ event }: { event: ReplayEvent }) {
    const name = (number: number) => <span className="text-secondary">Car {number}</span>;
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

    // Colours are keyed by the game's car object, so a car keeps its colour
    // across the race.
    const carNumbers = useMemo(() => {
        const map = new Map<number, number>();
        for (const car of replay.cars ?? []) map.set(car.object, car.number);
        return map;
    }, [replay.cars]);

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
                    name: `Car ${number}`,
                };
            })
            .sort((a, b) => a.number - b.number);
    }, [frames, carNumbers, timelineStart, timelineEnd]);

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
                list.push({ car: event.car, start: open.get(event.car) as number, end: event.t });
                open.delete(event.car);
            }
        }
        for (const [car, start] of open) list.push({ car, start, end: timelineEnd });
        return list;
    }, [events, timelineEnd]);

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
        <Layout title={`Replay #${replay.id}`} wide>
            <p className="text-secondary">
                Reconstructed 3D view of Downtown Central. Each car is drawn as a continuous line along the timeline;
                the positions are decoded from the race tunnel, and no packets or player addresses are shown.
            </p>
            {replay.players.length > 0 && (
                <p className="text-secondary small">
                    Players in this replay: {replay.players.map((player) => player.name).join(', ')}. The replay does
                    not record which car each player drove, so cars are labelled by the game&apos;s car number.
                </p>
            )}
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
                                <option value="follow">Follow car</option>
                            </Input>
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
                                                <EventText event={event} />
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
        </Layout>
    );
}
