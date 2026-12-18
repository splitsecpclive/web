import { useEffect, useMemo, useState } from 'react';

/** How far behind the newest frame a live view rides, so every car has a next frame to interpolate through. */
const LIVE_DELAY_MS = 1500;

/**
 * A link can open the replay at a moment: #t=<milliseconds> (the viewer keeps
 * the hash current), or ?t= for older links.
 */
function requestedTimeFromLink(): number | null {
    const hash = new URLSearchParams(window.location.hash.replace(/^#/, ''));
    const raw = hash.get('t') ?? new URLSearchParams(window.location.search).get('t');
    const value = Number(raw);
    return Number.isFinite(value) && value > 0 ? value : null;
}

/** The playhead: playing, scrubbing and, for a race under way, riding behind its newest frame. */
export function useTimeline(start: number, end: number, live: boolean) {
    const requestedTime = useMemo(requestedTimeFromLink, []);
    const [time, setTime] = useState(start);
    const [playing, setPlaying] = useState(false);
    const [followLive, setFollowLive] = useState(live);

    useEffect(() => {
        // Live, the end of the timeline moves with every batch; restarting
        // from the beginning then would undo the ride behind the live edge.
        if (live) return;
        setPlaying(false);
        setTime(requestedTime === null ? start : Math.max(start, Math.min(end, requestedTime)));
    }, [start, end, requestedTime, live]);

    useEffect(() => {
        if (!playing && !(live && followLive)) return;
        const timer = window.setInterval(() => {
            setTime((current) => {
                if (live && followLive) {
                    return Math.max(start, end - LIVE_DELAY_MS);
                }
                const next = current + 50;
                if (next >= end) {
                    setPlaying(false);
                    return end;
                }
                return next;
            });
        }, 50);
        return () => window.clearInterval(timer);
    }, [playing, end, start, live, followLive]);

    const maxTime = Math.max(end, start + 1);
    const shownTime = Math.min(Math.max(time, start), maxTime);

    return {
        start,
        end,
        live,
        maxTime,
        shownTime,
        followLive,
        running: playing || (live && followLive),
        toggle: () => {
            if (live) {
                setFollowLive((value) => !value);
                return;
            }
            if (shownTime >= end) setTime(start);
            setPlaying((value) => !value);
        },
        restart: () => {
            setPlaying(false);
            setFollowLive(false);
            setTime(start);
        },
        scrub: (to: number) => {
            setPlaying(false);
            setFollowLive(false);
            setTime(to);
        },
        jump: (to: number) => {
            setPlaying(false);
            setTime(to);
        },
        goLive: () => setFollowLive(true),
    };
}

export type Timeline = ReturnType<typeof useTimeline>;
