import { Volume2, VolumeX } from 'lucide-react';
import type { Ref } from 'react';
import { useEffect, useImperativeHandle, useRef, useState } from 'react';

import still1 from '../../video/race-still-1.webp';
import still2 from '../../video/race-still-2.webp';
import still3 from '../../video/race-still-3.webp';
import still4 from '../../video/race-still-4.webp';
import audioMp4 from '../../video/race-audio.mp4';
import audioWebm from '../../video/race-audio.webm';
import mp4 from '../../video/race.mp4';
import webm from '../../video/race.webm';

/** What a page can do with the moving backdrop: its sound is switched from the page's own button. */
export type BackdropHandle = { toggleMute: () => Promise<void> };

/**
 * The page backdrop. The homepage plays the video and fades through the stills;
 * every other page uses a single static still so it stays quiet.
 */
export default function Backdrop({
    motion = true,
    handle,
    onAudioChange,
}: {
    motion?: boolean;
    handle?: Ref<BackdropHandle>;
    onAudioChange?: (playing: boolean) => void;
}) {
    if (!motion) {
        return (
            <div className="welcome-backdrop welcome-backdrop-static" aria-hidden>
                <img src={still2} alt="" />
            </div>
        );
    }
    return <AnimatedBackdrop handle={handle} onAudioChange={onAudioChange} />;
}

/** The sound switch for the moving backdrop, for the navigation bar. Hidden for people who ask for less motion. */
export function MuteButton({ playing, onClick }: { playing: boolean; onClick: () => void }) {
    const label = playing ? 'Mute background video' : 'Unmute background video';

    return (
        <button
            type="button"
            className="backdrop-mute"
            onClick={onClick}
            aria-pressed={playing}
            aria-label={label}
            title={label}
        >
            {playing ? <Volume2 size={18} aria-hidden /> : <VolumeX size={18} aria-hidden />}
        </button>
    );
}

/** A silent loop of a race, still for people who ask for less motion. */
// Eight seconds each; `still-fade` in app.css counts on there being four.
const stills = [still1, still2, still3, still4];

function AnimatedBackdrop({
    handle,
    onAudioChange,
}: {
    handle?: Ref<BackdropHandle>;
    onAudioChange?: (playing: boolean) => void;
}) {
    const video = useRef<HTMLVideoElement>(null);
    const audioVideo = useRef<HTMLVideoElement>(null);
    const [audioActive, setAudioActive] = useState(false);

    const toggleMute = async () => {
        const mutedVideo = video.current;
        const audio = audioVideo.current;
        if (!audio) {
            return;
        }
        if (audioActive) {
            if (mutedVideo) {
                mutedVideo.currentTime = audio.currentTime;
                audio.pause();
                audio.muted = true;
                mutedVideo.play().catch(() => undefined);
            }
            setAudioActive(false);
            return;
        }
        if (mutedVideo) {
            audio.currentTime = mutedVideo.currentTime;
        }
        audio.muted = false;
        try {
            await audio.play();
            mutedVideo?.pause();
            setAudioActive(true);
        } catch {
            audio.muted = true;
        }
    };

    useImperativeHandle(handle, () => ({ toggleMute }));

    useEffect(() => {
        onAudioChange?.(audioActive);
    }, [audioActive, onAudioChange]);

    useEffect(() => {
        const reduced = window.matchMedia('(prefers-reduced-motion: reduce)');
        // Follows the setting while the page is open.
        const follow = () => {
            const target = audioActive ? audioVideo.current : video.current;
            if (reduced.matches) {
                // app.css hides it, so that the stills show.
                target?.pause();
            } else {
                // A refused autoplay leaves the stills, which is fine.
                target?.play().catch(() => undefined);
            }
        };
        follow();
        reduced.addEventListener('change', follow);

        return () => reduced.removeEventListener('change', follow);
    }, [audioActive]);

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
                <video
                    ref={audioVideo}
                    className="welcome-video"
                    loop
                    playsInline
                    preload="none"
                    style={{ opacity: audioActive ? 1 : 0 }}
                >
                    <source src={audioWebm} type="video/webm" />
                    <source src={audioMp4} type="video/mp4" />
                </video>
            </div>
        </>
    );
}
