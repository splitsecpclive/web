import { useEffect, useState } from 'react';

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
        <div className="lobby-status border-top border-secondary-subtle pt-3 mt-3" aria-live="polite">
            <div className="d-flex align-items-center justify-content-center gap-2 mb-2">
                <span className="badge text-bg-success">Live</span>
                <span className="small text-secondary">Lobby status</span>
            </div>
            <div className="row g-2 text-center">
                <div className="col-4">
                    <div className="small text-secondary">Players online</div>
                    <div className="fs-4 fw-semibold">{capacity ? `${now.players} / ${capacity}` : now.players}</div>
                </div>
                <div className="col-4">
                    <div className="small text-secondary">Open lobbies</div>
                    <div className="fs-4 fw-semibold">{now.lobbies}</div>
                </div>
                <div className="col-4">
                    <div className="small text-secondary">In lobbies</div>
                    <div className="fs-4 fw-semibold">{now.lobbyPlayers}</div>
                </div>
            </div>
            <div className="row g-2 mt-1 text-center">
                {MODES.map((mode) => {
                    const counts = now.modes[mode.key];
                    return (
                        <div className="col-4" key={mode.key}>
                            <div className="d-flex align-items-center justify-content-center gap-1">
                                <img src={mode.icon} alt="" height={22} />
                                <span className="small fw-semibold" style={{ color: mode.color }}>
                                    {mode.label}
                                </span>
                            </div>
                            <div className="small text-secondary">
                                {counts.public} public · {counts.private} private
                            </div>
                        </div>
                    );
                })}
            </div>
        </div>
    );
}
