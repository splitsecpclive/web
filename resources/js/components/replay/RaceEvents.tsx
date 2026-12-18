import { Card, CardBody } from 'reactstrap';

import { seconds } from '../../lib/replayData';
import type { ReplayEvent } from '../../lib/replayFile';

/** One event line: each car by its driver's name when the replay says who drove it, else by the game's car number. */
function EventText({ event, drivers }: { event: ReplayEvent; drivers: Map<number, string> }) {
    const name = (number: number) => <span className="text-secondary">{drivers.get(number) ?? `Car ${number}`}</span>;
    switch (event.kind) {
        case 'powerplay':
            return <>{name(event.car)} fired a power play</>;
        case 'takedown':
            return (
                <>
                    {name(event.by ?? -1)} wrecked {name(event.car)}
                </>
            );
        case 'wreck':
            return <>{name(event.car)} was wrecked</>;
        default:
            return <>{name(event.car)} reset</>;
    }
}

export default function RaceEvents({
    events,
    drivers,
    start,
    onJump,
}: {
    events: ReplayEvent[];
    drivers: Map<number, string>;
    start: number;
    onJump: (time: number) => void;
}) {
    return (
        <Card className="mb-3">
            <CardBody>
                <h6 className="mb-2">Race events</h6>
                <div className="table-responsive">
                    <table className="table table-sm table-borderless align-middle mb-0 small">
                        <tbody>
                            {events.map((event, index) => (
                                <tr key={`${event.t}-${index}`}>
                                    <td className="text-nowrap" style={{ width: 96 }}>
                                        <button
                                            type="button"
                                            className="btn btn-link btn-sm p-0 text-decoration-none"
                                            title="Jump to this moment"
                                            onClick={() => onJump(event.t)}
                                        >
                                            {seconds(event.t - start)}
                                        </button>
                                    </td>
                                    <td>
                                        <EventText event={event} drivers={drivers} />
                                    </td>
                                </tr>
                            ))}
                        </tbody>
                    </table>
                </div>
                <p className="text-secondary small mb-0">
                    {events.length} events. The replay names cars by the game&apos;s car number; it does not record
                    which car a player drove, and rival names are chosen locally by the host.
                </p>
            </CardBody>
        </Card>
    );
}
