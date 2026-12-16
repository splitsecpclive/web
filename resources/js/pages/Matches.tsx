import { Link, router } from '@inertiajs/react';
import { Clock, Crown, Download, FolderOpen, MapPin, Play, Trophy, Users } from 'lucide-react';
import { Fragment, useEffect, useState } from 'react';
import { Card, CardBody, Table } from 'reactstrap';

import CarName from '../components/CarName';
import Layout from '../components/Layout';
import { MODES as LOBBY_MODES } from '../lobby';
import { trackName } from '../lib/tracks';

interface Player {
    pid: number;
    name: string;
    car: string | null;
}

interface LiveMatch {
    id: string;
    track: number | null;
    mode: number | null;
    visibility: number | null;
    startedAt: string;
    players: Player[];
}

interface LiveLobby {
    id: number;
    mode: string | null;
    min: number;
    max: number;
    players: { name: string; standin: boolean }[];
    matchId: string | null;
}

interface Match {
    id: string;
    lobby: number;
    host: string;
    mode: number | null;
    visibility: number | null;
    track: number | null;
    startedAt: string;
    hasReplay: boolean;
    players: Player[];
}

/** The mode byte the game sends, to the site's mode (its name and icon). */
const MODE_KEYS: Record<number, (typeof LOBBY_MODES)[number]['key']> = { 0: 'race', 3: 'elimination', 7: 'survival' };

function Mode({ mode }: { mode: number | null }) {
    const known = mode === null ? undefined : LOBBY_MODES.find(({ key }) => key === MODE_KEYS[mode]);
    if (!known) {
        return <span className="text-secondary">{mode === null ? 'Unknown mode' : `Mode ${mode}`}</span>;
    }
    return (
        <span className="d-inline-flex align-items-center gap-2 text-nowrap">
            <img src={known.icon} alt="" width={24} height={24} />
            {known.label}
        </span>
    );
}

/**
 * When the match started, in the viewer's own time zone. The API sends UTC, so
 * the server-rendered HTML shows UTC; the browser swaps to its own zone after
 * mounting, which keeps the two passes identical and labels the zone either way.
 */
function When({ iso }: { iso: string }) {
    const [text, setText] = useState({ date: iso.slice(0, 10), time: `${iso.slice(11, 16)} UTC` });
    useEffect(() => {
        const date = new Date(iso);
        if (!Number.isNaN(date.getTime())) {
            setText({
                date: date.toLocaleDateString(),
                time: date.toLocaleTimeString(undefined, { hour: '2-digit', minute: '2-digit', timeZoneName: 'short' }),
            });
        }
    }, [iso]);
    return (
        <time dateTime={iso} title={iso} className="d-block">
            {text.date}
            <span className="d-block small text-secondary">{text.time}</span>
        </time>
    );
}

/** The page links: the first and last, and two either side of this one. */
function Pages({ page, pages }: { page: number; pages: number }) {
    if (pages <= 1) return null;
    const shown = [...new Set([1, page - 2, page - 1, page, page + 1, page + 2, pages])]
        .filter((number) => number >= 1 && number <= pages)
        .sort((a, b) => a - b);
    const href = (number: number) => (number === 1 ? '/matches' : `/matches?page=${number}`);
    return (
        <nav aria-label="Match history pages" className="mt-3">
            <ul className="pagination pagination-sm flex-wrap mb-0">
                <li className={`page-item ${page <= 1 ? 'disabled' : ''}`}>
                    {page <= 1 ? (
                        <span className="page-link">Newer</span>
                    ) : (
                        <Link className="page-link" href={href(page - 1)} rel="prev">
                            Newer
                        </Link>
                    )}
                </li>
                {shown.map((number, index) => (
                    <Fragment key={number}>
                        {index > 0 && number - shown[index - 1] > 1 && (
                            <li className="page-item disabled">
                                <span className="page-link">…</span>
                            </li>
                        )}
                        <li className={`page-item ${number === page ? 'active' : ''}`}>
                            <Link
                                className="page-link"
                                href={href(number)}
                                aria-current={number === page ? 'page' : undefined}
                            >
                                {number}
                            </Link>
                        </li>
                    </Fragment>
                ))}
                <li className={`page-item ${page >= pages ? 'disabled' : ''}`}>
                    {page >= pages ? (
                        <span className="page-link">Older</span>
                    ) : (
                        <Link className="page-link" href={href(page + 1)} rel="next">
                            Older
                        </Link>
                    )}
                </li>
            </ul>
        </nav>
    );
}

export default function Matches({
    matches,
    total,
    page,
    pages,
    live_matches: liveMatches = [],
    live_lobbies: liveLobbies = [],
}: {
    matches: Match[];
    /** Public matches under way right now; private ones are watchable by link only. */
    live_matches?: LiveMatch[];
    /** Open public lobbies: shown before the race starts, linked once it is live. */
    live_lobbies?: LiveLobby[];
    /** Null from a game server older than paging: then only this page is known. */
    total: number | null;
    page: number;
    pages: number | null;
}) {
    // Lobbies and live races change while the page is open: refresh just
    // them, only while there is something live to follow.
    const following = liveMatches.length > 0 || liveLobbies.length > 0;
    useEffect(() => {
        if (!following) {
            return;
        }
        const timer = window.setInterval(() => {
            router.reload({ only: ['live_matches', 'live_lobbies'] });
        }, 5000);
        return () => window.clearInterval(timer);
    }, [following]);

    return (
        <Layout title="Match history" wide>
            <p className="text-secondary">
                Races started on this server, newest first. Map, mode and cars are read from the race traffic the server
                relays; no player addresses are ever shown.
            </p>
            <p>
                <Link href="/replays/player" className="d-inline-flex align-items-center gap-1">
                    <FolderOpen size={16} aria-hidden />
                    Play a downloaded replay file
                </Link>
            </p>
            {liveLobbies.length > 0 && (
                <Card className="mb-3">
                    <CardBody>
                        <h6 className="mb-2">Open lobbies</h6>
                        {liveLobbies.map((lobby) => {
                            const known = LOBBY_MODES.find(({ key }) => key === lobby.mode);
                            return (
                                <div key={lobby.id} className="d-flex flex-wrap align-items-center gap-3 mb-2">
                                    <span
                                        className={`d-inline-block rounded-circle ${lobby.matchId ? 'bg-danger' : 'bg-success'}`}
                                        style={{ width: 10, height: 10 }}
                                        aria-hidden
                                    />
                                    {known ? (
                                        <span className="d-inline-flex align-items-center gap-2 text-nowrap">
                                            <img src={known.icon} alt="" width={24} height={24} />
                                            {known.label}
                                        </span>
                                    ) : (
                                        <span className="text-secondary">Unknown mode</span>
                                    )}
                                    <span className="small text-secondary">
                                        {lobby.players.map((player) => player.name).join(', ')}
                                    </span>
                                    <span className="small text-secondary text-nowrap">
                                        {lobby.players.length}/{lobby.max}
                                    </span>
                                    {lobby.matchId ? (
                                        <Link
                                            href={`/matches/${lobby.matchId}`}
                                            className="d-inline-flex align-items-center gap-1 ms-auto"
                                        >
                                            <Play size={14} aria-hidden />
                                            Watch live
                                        </Link>
                                    ) : (
                                        <span className="small text-secondary ms-auto">In the lobby</span>
                                    )}
                                </div>
                            );
                        })}
                    </CardBody>
                </Card>
            )}
            {liveMatches.length > 0 && (
                <Card className="mb-3">
                    <CardBody>
                        <h6 className="mb-2">Live now</h6>
                        {liveMatches.map((live) => (
                            <div key={live.id} className="d-flex flex-wrap align-items-center gap-3 mb-2">
                                <span
                                    className="d-inline-block rounded-circle bg-danger"
                                    style={{ width: 10, height: 10 }}
                                    aria-hidden
                                />
                                <Mode mode={live.mode} />
                                <span className="text-nowrap">
                                    {live.track === null ? (
                                        <span className="text-secondary">Unknown map</span>
                                    ) : (
                                        trackName(live.track)
                                    )}
                                </span>
                                <span className="small text-secondary">
                                    {live.players.map((player) => player.name).join(', ')}
                                </span>
                                <Link
                                    href={`/matches/${live.id}`}
                                    className="d-inline-flex align-items-center gap-1 ms-auto"
                                >
                                    <Play size={14} aria-hidden />
                                    Watch live
                                </Link>
                            </div>
                        ))}
                    </CardBody>
                </Card>
            )}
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
                                <tr key={match.id}>
                                    <td className="text-nowrap">
                                        <When iso={match.startedAt} />
                                    </td>
                                    <td className="text-nowrap">
                                        <Mode mode={match.mode} />
                                        <div className="small text-secondary">
                                            {match.visibility === 1
                                                ? 'Public'
                                                : match.visibility === 2
                                                  ? 'Private'
                                                  : 'Unknown'}
                                        </div>
                                    </td>
                                    <td className="text-nowrap">
                                        {match.track === null ? (
                                            <span className="text-secondary">Unknown</span>
                                        ) : (
                                            trackName(match.track)
                                        )}
                                    </td>
                                    <td>
                                        <div className="d-flex flex-wrap gap-2">
                                            {match.players.map((player) => (
                                                <span
                                                    key={player.pid}
                                                    className="d-inline-flex align-items-center gap-1 text-nowrap"
                                                >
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
                                                <Link
                                                    href={`/matches/${match.id}`}
                                                    className="d-inline-flex align-items-center gap-1"
                                                >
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
                            ))}
                        </tbody>
                    </Table>
                </CardBody>
            </Card>
            {pages !== null && <Pages page={page} pages={pages} />}
            <p className="small text-secondary mt-3 mb-0">
                {total !== null ? `${total} matches in all. ` : ''}Replays are stored privately; the viewer and the
                downloads only hold decoded car frames and race events, never the raw race traffic.
            </p>
        </Layout>
    );
}
