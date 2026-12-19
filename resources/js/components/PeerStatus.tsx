import { Card, CardBody, Col, Row } from 'reactstrap';

import type { Peer } from '../lobby';

const NAMES: Record<string, string> = {
    revised: 'Split/Second: Revised',
    boa: 'Back on Air',
};

export function peerLabel(label: string): string {
    return NAMES[label.toLowerCase()] ?? label;
}

/** Other community servers' live numbers, shown only when the game server peers. */
export default function PeerStatus({ peers }: { peers?: Peer[] }) {
    if (!peers || peers.length === 0) {
        return null;
    }

    return (
        <div className="peer-status mt-4" aria-live="polite">
            <div className="small text-secondary mb-2">Other community servers</div>
            <Row className="g-2 justify-content-center text-center">
                {peers.map((peer) => (
                    <Col xs="12" sm="6" key={peer.label}>
                        <Card className="h-100">
                            <CardBody className="py-2 px-3">
                                <div className="fw-semibold mb-1">{peerLabel(peer.label)}</div>
                                {peer.online ? (
                                    <div className="small text-secondary">
                                        {peer.players} {peer.players === 1 ? 'player' : 'players'} online ·{' '}
                                        {peer.lobbies} {peer.lobbies === 1 ? 'public lobby' : 'public lobbies'}
                                    </div>
                                ) : (
                                    <div className="small text-secondary">Not responding</div>
                                )}
                            </CardBody>
                        </Card>
                    </Col>
                ))}
            </Row>
        </div>
    );
}
