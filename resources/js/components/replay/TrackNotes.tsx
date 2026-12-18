import { Card, CardBody } from 'reactstrap';

import type { Track, TrackModel } from '../../lib/tracks';
import TileMap from '../TileMap';

/** Said in place of the 3D view when there is no map to place the cars on. */
export function NoMap({ track }: { track: Track | null }) {
    return (
        <Card className="mb-3">
            <CardBody>
                <h6 className="mb-2">{track ? `No map for ${track.name} yet` : 'No track recorded for this match'}</h6>
                <p className="text-secondary small mb-0">
                    {track
                        ? 'The server builds a map from the cars’ positions, as soon as it has seen enough of this track, and refines it with every race. Until it has one the cars cannot be placed, but the start grid and the race events below still come straight from the telemetry.'
                        : 'The replay does not carry a track byte, so the viewer cannot choose a map. The server sends it from now on; matches stored before that, or races where the host never sent the lobby setup, have none.'}
                </p>
            </CardBody>
        </Card>
    );
}

export function TileMapCard({ track: trackModel }: { track: TrackModel }) {
    return (
        <Card className="mb-3">
            <CardBody>
                <h6 className="mb-2">Tile map</h6>
                <TileMap track={trackModel} />
                <p className="text-secondary small mb-0 mt-2">
                    The centreline as the road, and every tile of the table as its index. Hover a number for its tile
                    key. The index is the one the mapping walks, so a jump here is a jump there.
                </p>
            </CardBody>
        </Card>
    );
}
