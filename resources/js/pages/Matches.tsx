import { Link } from '@inertiajs/react';
import { Clock, Download, FolderOpen, MapPin, Trophy, Users } from 'lucide-react';
import { useEffect, useState } from 'react';
import { Badge, Card, CardBody, Table } from 'reactstrap';

import Layout from '../components/Layout';
import { trackName } from '../lib/tracks';

interface Player {
    pid: number;
    name: string;
    car: string | null;
}

interface Match {
    id: number;
    lobby: number;
    host: string;
    mode: number | null;
    visibility: number | null;
    track: number | null;
    startedAt: string;
    hasReplay: boolean;
    players: Player[];
}

const MODES: Record<number, string> = {
    0: 'Race',
    3: 'Elimination',
    7: 'Survival',
};

function modeName(mode: number | null) {
    return mode === null ? 'Unknown' : (MODES[mode] ?? `Mode ${mode}`);
}

/**
 * When the match started, in the viewer's own time zone. The API sends UTC, so
 * the server-rendered HTML shows UTC; the browser swaps to its own zone after
 * mounting, which keeps the two passes identical and labels the zone either way.
 */
function When({ iso }: { iso: string }) {
    const [text, setText] = useState(`${iso.slice(0, 10)} ${iso.slice(11, 16)} UTC`);
    useEffect(() => {
        const date = new Date(iso);
        if (!Number.isNaN(date.getTime())) {
            setText(date.toLocaleString(undefined, { timeZoneName: 'short' }));
        }
    }, [iso]);
    return <span title={iso}>{text}</span>;
}

function carName(car: string | null) {
    return car ? car.replaceAll('_', ' ') : '—';
}

export default function Matches({ matches }: { matches: Match[] }) {
    return (
        <Layout title="Match history" wide>
            <p className="text-secondary">
                Recent races started on this server. Map, mode and cars are read from the race traffic the server
                relays; no player addresses are ever shown.
            </p>
            <p>
                <Link href="/replays/player" className="d-inline-flex align-items-center gap-1">
                    <FolderOpen size={16} aria-hidden />
                    Play a downloaded replay file
                </Link>
            </p>
            <Card>
                <CardBody className="p-0">
                    <Table responsive hover className="mb-0 align-middle">
                        <thead>
                            <tr>
                                <th>
                                    <Clock size={14} className="me-1" aria-hidden />
                                    Started
                                </th>
                                <th>
                                    <Trophy size={14} className="me-1" aria-hidden />
                                    Mode
                                </th>
                                <th>
                                    <MapPin size={14} className="me-1" aria-hidden />
                                    Map
                                </th>
                                <th>
                                    <Users size={14} className="me-1" aria-hidden />
                                    Players
                                </th>
                                <th>Host</th>
                                <th>Replay</th>
                            </tr>
                        </thead>
                        <tbody>
                            {matches.length === 0 && (
                                <tr>
                                    <td colSpan={6} className="text-center text-secondary py-4">
                                        No races have been started yet.
                                    </td>
                                </tr>
                            )}
                            {matches.map((match) => (
                                <tr key={match.id}>
                                    <td className="text-nowrap">
                                        <When iso={match.startedAt} />
                                    </td>
                                    <td>
                                        <Badge color="info" pill>
                                            {modeName(match.mode)}
                                        </Badge>
                                        <div className="small text-secondary mt-1">
                                            {match.visibility === 1
                                                ? 'Public'
                                                : match.visibility === 2
                                                  ? 'Private'
                                                  : 'Unknown'}
                                        </div>
                                    </td>
                                    <td>{trackName(match.track)}</td>
                                    <td>
                                        <div className="d-flex flex-wrap gap-2">
                                            {match.players.map((player) => (
                                                <span key={player.pid} className="text-nowrap">
                                                    <strong>{player.name}</strong>
                                                    <span className="text-secondary small">
                                                        {' '}
                                                        · {carName(player.car)}
                                                    </span>
                                                </span>
                                            ))}
                                        </div>
                                    </td>
                                    <td className="text-nowrap">{match.host}</td>
                                    <td className="text-nowrap">
                                        {match.hasReplay ? (
                                            <span className="d-inline-flex align-items-center gap-3">
                                                <Link href={`/matches/${match.id}`}>Watch</Link>
                                                <a
                                                    href={`/matches/${match.id}/replay.json`}
                                                    download
                                                    className="d-inline-flex align-items-center gap-1"
                                                    aria-label={`Download the replay of match ${match.id}`}
                                                >
                                                    <Download size={14} aria-hidden />
                                                    Download
                                                </a>
                                            </span>
                                        ) : (
                                            <span className="text-secondary small">No replay</span>
                                        )}
                                    </td>
                                </tr>
                            ))}
                        </tbody>
                    </Table>
                </CardBody>
            </Card>
            <p className="small text-secondary mt-3 mb-0">
                The latest {matches.length} matches. Replays are stored privately; the viewer and the downloads only
                hold decoded car frames and race events, never the raw race traffic.
            </p>
        </Layout>
    );
}
