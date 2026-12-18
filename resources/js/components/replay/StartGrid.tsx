import { Card, CardBody } from 'reactstrap';

import type { gridOf } from '../../lib/replayData';

/** Where each car started, as the game sent it. */
export default function StartGrid({ grid }: { grid: ReturnType<typeof gridOf> }) {
    return (
        <Card className="mb-3">
            <CardBody>
                <h6 className="mb-2">Start grid</h6>
                <div className="table-responsive">
                    <table className="table table-sm table-borderless align-middle mb-0 small">
                        <thead>
                            <tr className="text-secondary">
                                <th>Car</th>
                                <th>Tile</th>
                                <th>x</th>
                                <th>y</th>
                                <th>z</th>
                                <th>Held</th>
                            </tr>
                        </thead>
                        <tbody>
                            {grid.map((row) => (
                                <tr key={`grid-${row.car}`}>
                                    <td className="text-nowrap">
                                        <span
                                            style={{
                                                display: 'inline-block',
                                                width: 10,
                                                height: 10,
                                                borderRadius: 999,
                                                marginRight: 6,
                                                background: row.color,
                                            }}
                                        />
                                        Car {row.number}
                                    </td>
                                    <td className="text-nowrap">
                                        {row.place}:{row.extra}
                                    </td>
                                    <td className="text-nowrap">{row.x.toFixed(1)}</td>
                                    <td className="text-nowrap">{row.y.toFixed(1)}</td>
                                    <td className="text-nowrap">{row.z.toFixed(1)}</td>
                                    <td className="text-nowrap">
                                        {row.held === null ? 'still' : `${(row.held / 1000).toFixed(1)} s`}
                                    </td>
                                </tr>
                            ))}
                        </tbody>
                    </table>
                </div>
                <p className="text-secondary small mb-0">
                    The first frame of the race as the game sent it: the tile the car is in and its position inside that
                    tile, before any mapping. Slots are about 8 m apart, so the 3D start has to reproduce these numbers.
                    Held is how long the car then stood still.
                </p>
            </CardBody>
        </Card>
    );
}
