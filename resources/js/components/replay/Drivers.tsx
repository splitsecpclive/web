import type { Player } from '../../lib/replayFile';
import CarName from '../CarName';
import type { Vehicle } from './useReplayData';

/** Who played, and in which car. */
export function PlayerList({ players }: { players: Player[] }) {
    return (
        <div className="d-flex flex-wrap align-items-center gap-3 mb-3 small">
            <span className="text-secondary">Players:</span>
            {players.map((player) => (
                <span key={player.pid} className="d-inline-flex align-items-center gap-1 text-nowrap">
                    <strong>{player.name}</strong>
                    <span className="text-secondary">·</span>
                    <span className="text-secondary">
                        <CarName id={player.car} size={18} />
                    </span>
                </span>
            ))}
        </div>
    );
}

/** Which colour is which car in the 3D view. */
export function VehicleLegend({ vehicles }: { vehicles: Vehicle[] }) {
    return (
        <div className="d-flex flex-wrap gap-3">
            {vehicles.map((vehicle) => (
                <div key={vehicle.key} className="d-flex align-items-center gap-2 small">
                    <span
                        style={{
                            width: 10,
                            height: 10,
                            borderRadius: 999,
                            background: vehicle.color,
                        }}
                    />
                    <span>{vehicle.name}</span>
                    <span className="text-secondary">{vehicle.total} frames</span>
                </div>
            ))}
        </div>
    );
}
