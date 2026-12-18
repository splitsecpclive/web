import { Link, router } from '@inertiajs/react';
import { FolderOpen } from 'lucide-react';
import { useEffect } from 'react';

import Layout from '../components/Layout';
import LiveNow from '../components/matches/LiveNow';
import MatchTable from '../components/matches/MatchTable';
import Pages from '../components/matches/Pages';
import type { Match } from '../components/matches/types';
import { combineLive, type LiveLobby, type LiveMatch } from '../lib/liveEntries';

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
    const liveEntries = combineLive(liveMatches, liveLobbies);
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
            {liveEntries.length > 0 && <LiveNow entries={liveEntries} />}
            <MatchTable matches={matches} page={page} />
            {pages !== null && <Pages page={page} pages={pages} />}
            <p className="small text-secondary mt-3 mb-0">
                {total !== null ? `${total} matches in all. ` : ''}Replays are stored privately; the viewer and the
                downloads only hold decoded car frames and race events, never the raw race traffic.
            </p>
        </Layout>
    );
}
