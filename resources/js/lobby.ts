export interface ModeCounts {
    public: number;
    private: number;
}

export interface Modes {
    race: ModeCounts;
    elimination: ModeCounts;
    survival: ModeCounts;
}

export interface Peer {
    label: string;
    online: boolean;
    players: number;
    lobbies: number;
}

export interface Now {
    players: number;
    lobbies: number;
    lobbyPlayers: number;
    modes: Modes;
    capacity: number;
    peers?: Peer[];
}

export const EMPTY: Now = {
    players: 0,
    lobbies: 0,
    lobbyPlayers: 0,
    capacity: 0,
    modes: {
        race: { public: 0, private: 0 },
        elimination: { public: 0, private: 0 },
        survival: { public: 0, private: 0 },
    },
};

/** The lobby modes, in the order the game shows them. Colors are the icons' main colors. */
export const MODES = [
    { key: 'race', label: 'Race', color: '#f97601', icon: '/images/modes/race.png' },
    { key: 'elimination', label: 'Elimination', color: '#8ffc03', icon: '/images/modes/elimination.png' },
    { key: 'survival', label: 'Survival', color: '#6c70aa', icon: '/images/modes/survival.png' },
] as const;
