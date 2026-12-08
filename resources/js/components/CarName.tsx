import { car } from '../lib/cars';

/**
 * A car as the game names it, with its maker's badge. An ID the list does not know shows as sent, so
 * nothing is hidden; no car at all shows a dash.
 */
export default function CarName({ id, size = 20 }: { id: string | null; size?: number }) {
    if (!id) return <span className="text-secondary">—</span>;
    const { name, brand } = car(id);
    if (!name || !brand) return <span title="A car this site does not know yet">{id}</span>;
    return (
        <span className="d-inline-flex align-items-center gap-1 text-nowrap" title={id}>
            {/* The name starts with the maker, so the badge is decoration. */}
            <img src={`/images/brands/${brand}.svg`} alt="" width={size} height={size} />
            <span>{name}</span>
        </span>
    );
}
