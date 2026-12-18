import { MODES as LOBBY_MODES } from '../../lobby';

/** The mode byte the game sends, to the site's mode (its name and icon). */
const MODE_KEYS: Record<number, (typeof LOBBY_MODES)[number]['key']> = { 0: 'race', 3: 'elimination', 7: 'survival' };

/** A lobby's mode name, to the game's mode byte. */
export function modeNumber(mode: string | null): number | null {
    switch (mode) {
        case 'race':
            return 0;
        case 'elimination':
            return 3;
        case 'survival':
            return 7;
        default:
            return null;
    }
}

export default function Mode({ mode }: { mode: number | null }) {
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
