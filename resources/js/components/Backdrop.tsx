import { Volume2, VolumeX } from 'lucide-react';
import { useEffect, useRef, useState } from 'react';

import still1 from '../../video/race-still-1.webp';
import still2 from '../../video/race-still-2.webp';
import still3 from '../../video/race-still-3.webp';
import still4 from '../../video/race-still-4.webp';
import mp4 from '../../video/race.mp4';
import webm from '../../video/race.webm';

/**
 * The page backdrop. The homepage plays the video and fades through the stills;
 * every other page uses a single static still so it stays quiet.
 */
export default function Backdrop({ motion = true }: { motion?: boolean }) {
    if (!motion) {
        return (
            <div className="welcome-backdrop welcome-backdrop-static" aria-hidden>
                <img src={still2} alt="" />
            </div>
        );
    }
    return <AnimatedBackdrop />;
}

/** A silent loop of a race, still for people who ask for less motion. */
// Eight seconds each; `still-fade` in app.css counts on there being four.
const stills = [still1, still2, still3, still4];

function AnimatedBackdrop() {
    const video = useRef<HTMLVideoElement>(null);
    const [muted, setMuted] = useState(true);

    const toggleMute = () => {
        const next = !muted;
        setMuted(next);
        if (video.current) {
            video.current.muted = next;
        }
    };

    useEffect(() => {
        const reduced = window.matchMedia('(prefers-reduced-motion: reduce)');
        // Follows the setting while the page is open.
        const follow = () => {
            if (reduced.matches) {
                // app.css hides it, so that the stills show.
                video.current?.pause();
            } else {
                // A refused autoplay leaves the stills, which is fine.
                video.current?.play().catch(() => undefined);
            }
        };
        follow();
        reduced.addEventListener('change', follow);

        return () => reduced.removeEventListener('change', follow);
    }, []);

    return (
        <>
            <div className="welcome-backdrop" aria-hidden>
                {/* Show through until the video has a frame, and instead of it. */}
                {stills.map((still, i) => (
                    // Begins two seconds in, with the first one fully shown.
                    <img key={still} src={still} alt="" style={{ animationDelay: `${i * 8 - 2}s` }} />
                ))}
                <video ref={video} className="welcome-video" muted loop playsInline preload="none">
                    <source src={webm} type="video/webm" />
                    <source src={mp4} type="video/mp4" />
                </video>
            </div>
            <button
                type="button"
                className="backdrop-mute"
                onClick={toggleMute}
                aria-pressed={!muted}
                aria-label={muted ? 'Unmute background video' : 'Mute background video'}
                title={muted ? 'Unmute background video' : 'Mute background video'}
            >
                {muted ? <VolumeX size={20} aria-hidden /> : <Volume2 size={20} aria-hidden />}
            </button>
        </>
    );
}
