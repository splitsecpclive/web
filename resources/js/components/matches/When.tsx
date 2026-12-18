import { useEffect, useState } from 'react';

/**
 * When the match started, in the viewer's own time zone. The API sends UTC, so
 * the server-rendered HTML shows UTC; the browser swaps to its own zone after
 * mounting, which keeps the two passes identical and labels the zone either way.
 */
export default function When({ iso }: { iso: string }) {
    const [text, setText] = useState({ date: iso.slice(0, 10), time: `${iso.slice(11, 16)} UTC` });
    useEffect(() => {
        const date = new Date(iso);
        if (!Number.isNaN(date.getTime())) {
            setText({
                date: date.toLocaleDateString(),
                time: date.toLocaleTimeString(undefined, { hour: '2-digit', minute: '2-digit', timeZoneName: 'short' }),
            });
        }
    }, [iso]);
    return (
        <time dateTime={iso} title={iso} className="d-block">
            {text.date}
            <span className="d-block small text-secondary">{text.time}</span>
        </time>
    );
}
