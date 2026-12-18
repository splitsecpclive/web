export interface Player {
    pid: number;
    name: string;
    car: string | null;
}

export interface Match {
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
