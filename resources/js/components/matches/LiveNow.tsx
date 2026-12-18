import { Link } from '@inertiajs/react';
import { Play } from 'lucide-react';
import { Card, CardBody } from 'reactstrap';

import type { LiveEntry } from '../../lib/liveEntries';
import { trackName } from '../../lib/tracks';
import Mode, { modeNumber } from './Mode';

/** A lobby waiting, or the race it started. */
function Entry({ lobby, match }: Omit<LiveEntry, 'key'>) {
    const mode = match ? match.mode : lobby ? modeNumber(lobby.mode) : null;
    const players = match
        ? match.players.map((player) => player.name)
        : (lobby?.players.map((player) => player.name) ?? []);
    return (
        <div className="d-flex flex-wrap align-items-center gap-3 mb-2">
            <span
                className={`d-inline-block rounded-circle ${match ? 'bg-danger' : 'bg-success'}`}
                style={{ width: 10, height: 10 }}
                aria-hidden
            />
            <Mode mode={mode} />
            <span className="text-nowrap">
                {match ? (
                    match.track === null ? (
                        <span className="text-secondary">Unknown map</span>
                    ) : (
                        trackName(match.track)
                    )
                ) : (
                    <span className="text-secondary">—</span>
                )}
            </span>
            <span className="small text-secondary">{players.join(', ')}</span>
            {lobby && (
                <span className="small text-secondary text-nowrap">
                    {lobby.players.length}/{lobby.max}
                </span>
            )}
            {match ? (
                <Link href={`/matches/${match.id}`} className="d-inline-flex align-items-center gap-1 ms-auto">
                    <Play size={14} aria-hidden />
                    Watch live
                </Link>
            ) : (
                <span className="small text-secondary ms-auto">In the lobby</span>
            )}
        </div>
    );
}

export default function LiveNow({ entries }: { entries: LiveEntry[] }) {
    return (
        <Card className="mb-3">
            <CardBody>
                <h6 className="mb-2">Live now</h6>
                {entries.map(({ key, lobby, match }) => (
                    <Entry key={key} lobby={lobby} match={match} />
                ))}
            </CardBody>
        </Card>
    );
}
