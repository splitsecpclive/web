import { Flag, UserRound, Users } from 'lucide-react';
import { useEffect, useState } from 'react';
import type { ReactNode } from 'react';
import { Area, AreaChart, CartesianGrid, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts';
import { Card, CardBody, Col, Row, Table } from 'reactstrap';

import Layout from '../components/Layout';
import PeerStatus from '../components/PeerStatus';
import { EMPTY, MODES } from '../lobby';
import type { Now } from '../lobby';

interface Day {
    day: string;
    players: number;
    peakPlayers: number;
    signIns: number;
    lobbies: number;
    newAccounts: number;
}

const CHARTS = [
    { key: 'players', label: 'Players', color: '#0dcaf0' },
    { key: 'peakPlayers', label: 'Most at once', color: '#ffc107' },
    { key: 'signIns', label: 'Sign-ins', color: '#198754' },
    { key: 'lobbies', label: 'Lobbies opened', color: '#6f42c1' },
    { key: 'newAccounts', label: 'New accounts', color: '#fd7e14' },
] as const;

type ChartKey = (typeof CHARTS)[number]['key'];

function Tile({ label, value, icon }: { label: string; value: ReactNode; icon: ReactNode }) {
    return (
        <Col xs="12" sm="4">
            <Card className="h-100">
                <CardBody>
                    <div className="d-flex align-items-center gap-2 small text-secondary">
                        {icon}
                        {label}
                    </div>
                    <div className="display-6">{value}</div>
                </CardBody>
            </Card>
        </Col>
    );
}

function DayChart({
    label,
    color,
    dataKey,
    data,
}: {
    label: string;
    color: string;
    dataKey: ChartKey;
    data: (Day & { label: string })[];
}) {
    const latest = data.at(-1)?.[dataKey] ?? 0;

    return (
        <Col xs="12" md="6">
            <Card className="h-100">
                <CardBody>
                    <div className="d-flex align-items-baseline justify-content-between mb-2">
                        <span className="small text-secondary">{label}</span>
                        <span className="fw-semibold">{latest}</span>
                    </div>
                    <div style={{ height: 150 }}>
                        <ResponsiveContainer width="100%" height="100%">
                            <AreaChart data={data} margin={{ top: 4, right: 4, bottom: 0, left: -16 }}>
                                <defs>
                                    <linearGradient id={`fill-${dataKey}`} x1="0" y1="0" x2="0" y2="1">
                                        <stop offset="5%" stopColor={color} stopOpacity={0.45} />
                                        <stop offset="95%" stopColor={color} stopOpacity={0.02} />
                                    </linearGradient>
                                </defs>
                                <CartesianGrid strokeDasharray="3 3" stroke="rgba(255,255,255,0.08)" vertical={false} />
                                <XAxis
                                    dataKey="label"
                                    tick={{ fontSize: 10, fill: '#adb5bd' }}
                                    tickLine={false}
                                    axisLine={false}
                                    interval={6}
                                />
                                <YAxis
                                    tick={{ fontSize: 10, fill: '#adb5bd' }}
                                    tickLine={false}
                                    axisLine={false}
                                    width={30}
                                    allowDecimals={false}
                                />
                                <Tooltip
                                    contentStyle={{
                                        background: '#212529',
                                        border: '1px solid rgba(255,255,255,0.15)',
                                        borderRadius: 6,
                                        fontSize: 12,
                                    }}
                                    labelStyle={{ color: '#fff' }}
                                    itemStyle={{ color }}
                                />
                                <Area
                                    type="monotone"
                                    dataKey={dataKey}
                                    stroke={color}
                                    strokeWidth={2}
                                    fill={`url(#fill-${dataKey})`}
                                    dot={false}
                                    activeDot={{ r: 3 }}
                                />
                            </AreaChart>
                        </ResponsiveContainer>
                    </div>
                </CardBody>
            </Card>
        </Col>
    );
}

export default function Statistics({ now, days }: { now: Now | null; days: Day[] }) {
    const [live, setLive] = useState<Now | null>(now);

    useEffect(() => {
        const source = new EventSource('/statistics/events');
        const update = (event: Event) => {
            try {
                setLive(JSON.parse((event as MessageEvent).data) as Now);
            } catch {
                // Keep the last numbers if an event is malformed.
            }
        };
        source.addEventListener('now', update);
        return () => {
            source.removeEventListener('now', update);
            source.close();
        };
    }, []);

    const current = live ?? EMPTY;
    const capacity = current.capacity > 0 ? current.capacity : null;
    const chartData = [...days].reverse().map((day) => ({ ...day, label: day.day.slice(5) }));

    return (
        <Layout title="Statistics" wide>
            <Row className="g-2 mb-4">
                <Tile
                    label="Players online"
                    value={capacity ? `${current.players} / ${capacity}` : current.players}
                    icon={<UserRound size={16} aria-hidden />}
                />
                <Tile label="Active lobbies" value={current.lobbies} icon={<Flag size={16} aria-hidden />} />
                <Tile label="Players in lobbies" value={current.lobbyPlayers} icon={<Users size={16} aria-hidden />} />
            </Row>
            <Row className="g-2 mb-4">
                {MODES.map((mode) => {
                    const counts = current.modes[mode.key];
                    return (
                        <Col xs="12" sm="4" key={mode.key}>
                            <Card className="h-100" style={{ borderTop: `3px solid ${mode.color}` }}>
                                <CardBody>
                                    <div className="d-flex align-items-center gap-2 mb-2">
                                        <img src={mode.icon} alt="" height={48} />
                                        <span className="fw-semibold" style={{ color: mode.color }}>
                                            {mode.label}
                                        </span>
                                    </div>
                                    <div className="d-flex justify-content-between small">
                                        <span className="text-secondary">Public players</span>
                                        <span className="fw-semibold">{counts.public}</span>
                                    </div>
                                    <div className="d-flex justify-content-between small">
                                        <span className="text-secondary">Private players</span>
                                        <span className="fw-semibold">{counts.private}</span>
                                    </div>
                                </CardBody>
                            </Card>
                        </Col>
                    );
                })}
            </Row>
            <p className="small text-secondary">
                These numbers update live. Each lobby is counted with the players in it.
            </p>
            <PeerStatus peers={current.peers} />
            <h2 className="h5">Last 30 days</h2>
            <Row className="g-2">
                {CHARTS.map((chart) => (
                    <DayChart
                        key={chart.key}
                        label={chart.label}
                        color={chart.color}
                        dataKey={chart.key}
                        data={chartData}
                    />
                ))}
            </Row>
            <Card className="mt-3">
                <CardBody>
                    <details>
                        <summary className="small text-secondary">Show the numbers</summary>
                        <Table size="sm" responsive className="text-end mt-2 mb-0">
                            <thead>
                                <tr>
                                    <th scope="col" className="text-start">
                                        Day
                                    </th>
                                    <th scope="col">Players</th>
                                    <th scope="col">Most at once</th>
                                    <th scope="col">Sign-ins</th>
                                    <th scope="col">Lobbies opened</th>
                                    <th scope="col">New accounts</th>
                                </tr>
                            </thead>
                            <tbody>
                                {days.map((day) => (
                                    <tr key={day.day}>
                                        <th scope="row" className="text-start fw-normal text-nowrap">
                                            {day.day}
                                        </th>
                                        <td>{day.players}</td>
                                        <td>{day.peakPlayers}</td>
                                        <td>{day.signIns}</td>
                                        <td>{day.lobbies}</td>
                                        <td>{day.newAccounts}</td>
                                    </tr>
                                ))}
                            </tbody>
                        </Table>
                    </details>
                </CardBody>
            </Card>
            <p className="small text-secondary mt-3">
                Totals only, without names. Days follow the server&apos;s clock; counting began when this page was
                added.
            </p>
        </Layout>
    );
}
