import { DoorOpen, UserRound, Users } from 'lucide-react';
import { useEffect, useState } from 'react';
import type { ReactNode } from 'react';
import { Card, CardBody, Col, Row } from 'reactstrap';

import { EMPTY, MODES } from '../lobby';
import type { Now } from '../lobby';

/** The homepage's lobby numbers: the initial page data, then live updates over SSE. */
export default function LobbyStatus({ initial }: { initial: Now | null }) {
    const [live, setLive] = useState<Now | null>(initial);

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

    const now = live ?? EMPTY;
    const capacity = now.capacity > 0 ? now.capacity : null;

    return (
        <div className="lobby-status mt-4" aria-live="polite">
            <div className="d-flex align-items-center justify-content-center gap-2 mb-2">
                <span className="badge text-bg-success">Live</span>
                <span className="small text-secondary">Lobby status</span>
            </div>
            <Row className="g-2 text-center">
                <Tile icon={<UserRound size={14} aria-hidden />} label="Players online">
                    {capacity ? `${now.players} / ${capacity}` : now.players}
                </Tile>
                <Tile icon={<DoorOpen size={14} aria-hidden />} label="Open lobbies">
                    {now.lobbies}
                </Tile>
                <Tile icon={<Users size={14} aria-hidden />} label="In lobbies">
                    {now.lobbyPlayers}
                </Tile>
            </Row>
            <Row className="g-2 mt-1 text-center">
                {MODES.map((mode) => {
                    const counts = now.modes[mode.key];
                    return (
                        <Col xs="12" sm="4" key={mode.key}>
                            <Card className="h-100" style={{ borderTop: `3px solid ${mode.color}` }}>
                                <CardBody className="py-2 px-3">
                                    <div className="d-flex align-items-center justify-content-center gap-2 mb-1">
                                        <img src={mode.icon} alt="" height={28} />
                                        <span className="fw-semibold" style={{ color: mode.color }}>
                                            {mode.label}
                                        </span>
                                    </div>
                                    <div className="small text-secondary">
                                        {counts.public} public · {counts.private} private
                                    </div>
                                </CardBody>
                            </Card>
                        </Col>
                    );
                })}
            </Row>
        </div>
    );
}

/** A count as one of the statistics page's cards, sized for the narrow homepage column. */
function Tile({ icon, label, children }: { icon: ReactNode; label: string; children: ReactNode }) {
    return (
        <Col xs="4">
            <Card className="h-100">
                <CardBody className="py-2 px-3">
                    <div className="small text-secondary d-flex align-items-center justify-content-center gap-1">
                        {icon}
                        <span>{label}</span>
                    </div>
                    <div className="fs-4 fw-semibold">{children}</div>
                </CardBody>
            </Card>
        </Col>
    );
}
