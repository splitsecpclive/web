import { DoorOpen, UserRound, Users } from 'lucide-react';
import { useEffect, useState } from 'react';
import type { ReactNode } from 'react';
import { Card, CardBody, Col, Row, Table } from 'reactstrap';

import Layout from '../components/Layout';

interface ModeCounts {
    public: number;
    private: number;
}

interface Modes {
    race: ModeCounts;
    elimination: ModeCounts;
    survival: ModeCounts;
}

interface Now {
    players: number;
    lobbies: number;
    lobbyPlayers: number;
    modes: Modes;
    capacity: number;
}

interface Day {
    day: string;
    players: number;
    peakPlayers: number;
    signIns: number;
    lobbies: number;
    newAccounts: number;
}

const EMPTY: Now = {
    players: 0,
    lobbies: 0,
    lobbyPlayers: 0,
    capacity: 0,
    modes: {
        race: { public: 0, private: 0 },
        elimination: { public: 0, private: 0 },
        survival: { public: 0, private: 0 },
    },
};

const MODES = [
    { key: 'race', label: 'Race', color: '#f97316', icon: '/images/modes/race.png' },
    { key: 'elimination', label: 'Elimination', color: '#22c55e', icon: '/images/modes/elimination.png' },
    { key: 'survival', label: 'Survival', color: '#a855f7', icon: '/images/modes/survival.png' },
] as const;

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

    return (
        <Layout title="Statistics">
            <Row className="g-2 mb-4">
                <Tile
                    label={capacity ? 'Players online (current / capacity)' : 'Players online'}
                    value={capacity ? `${current.players} / ${capacity}` : current.players}
                    icon={<UserRound size={16} aria-hidden />}
                />
                <Tile label="Open lobbies" value={current.lobbies} icon={<DoorOpen size={16} aria-hidden />} />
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
            <h2 className="h5">Last 30 days</h2>
            <Table size="sm" responsive className="text-end">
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
            <p className="small text-secondary">
                Totals only, without names. Days follow the server&apos;s clock; counting began when this page was
                added.
            </p>
        </Layout>
    );
}
