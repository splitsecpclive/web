import { Link } from '@inertiajs/react';
import { Download, FolderOpen } from 'lucide-react';

import Layout from '../components/Layout';
import ReplayViewer from '../components/ReplayViewer';
import type { Replay as ReplayData } from '../lib/replayFile';
import type { RoadMap } from '../lib/tracks/fromRoads';

export default function Replay({ replay, roads }: { replay: ReplayData; roads?: RoadMap | null }) {
    return (
        <Layout title={`Replay #${replay.id.slice(0, 8)}`} wide>
            <div className="d-flex flex-wrap gap-2 mb-3">
                <a
                    href={`/matches/${replay.id}/replay.json`}
                    download
                    className="btn btn-outline-secondary btn-sm d-inline-flex align-items-center gap-1"
                >
                    <Download size={14} aria-hidden />
                    Download replay
                </a>
                <Link
                    href="/replays/player"
                    className="btn btn-outline-secondary btn-sm d-inline-flex align-items-center gap-1"
                >
                    <FolderOpen size={14} aria-hidden />
                    Open a replay file
                </Link>
            </div>
            <ReplayViewer replay={replay} roads={roads ?? null} />
        </Layout>
    );
}
