import { Link } from '@inertiajs/react';
import { Clock, Crown, Download, MapPin, Play, Trophy, Users } from 'lucide-react';
import { Card, CardBody, Table } from 'reactstrap';

import { trackName } from '../../lib/tracks';
import CarName from '../CarName';
import Mode from './Mode';
import type { Match } from './types';
import When from './When';

function Row({ match }: { match: Match }) {
    return (
        <tr>
            <td className="text-nowrap">
                <When iso={match.startedAt} />
            </td>
            <td className="text-nowrap">
                <Mode mode={match.mode} />
                <div className="small text-secondary">
                    {match.visibility === 1 ? 'Public' : match.visibility === 2 ? 'Private' : 'Unknown'}
                </div>
            </td>
            <td className="text-nowrap">
                {match.track === null ? <span className="text-secondary">Unknown</span> : trackName(match.track)}
            </td>
            <td>
                <div className="d-flex flex-wrap gap-2">
                    {match.players.map((player) => (
                        <span key={player.pid} className="d-inline-flex align-items-center gap-1 text-nowrap">
                            {player.name === match.host && (
                                <span title="Host" className="d-inline-flex text-warning">
                                    <Crown size={14} aria-label="Host" />
                                </span>
                            )}
                            <strong>{player.name}</strong>
                            <span className="text-secondary small">·</span>
                            <span className="text-secondary small">
                                <CarName id={player.car} size={18} />
                            </span>
                        </span>
                    ))}
                </div>
            </td>
            <td className="text-nowrap">
                {match.hasReplay ? (
                    <span className="d-flex flex-column gap-1">
                        <Link href={`/matches/${match.id}`} className="d-inline-flex align-items-center gap-1">
                            <Play size={14} aria-hidden />
                            Watch
                        </Link>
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
    );
}

/** The races started on the server, one page of them. */
export default function MatchTable({ matches, page }: { matches: Match[]; page: number }) {
    return (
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
                            <th>Replay</th>
                        </tr>
                    </thead>
                    <tbody>
                        {matches.length === 0 && (
                            <tr>
                                <td colSpan={5} className="text-center text-secondary py-4">
                                    {page > 1
                                        ? 'There are no matches on this page.'
                                        : 'No races have been started yet.'}
                                </td>
                            </tr>
                        )}
                        {matches.map((match) => (
                            <Row key={match.id} match={match} />
                        ))}
                    </tbody>
                </Table>
            </CardBody>
        </Card>
    );
}
