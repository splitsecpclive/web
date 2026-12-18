import { Pause, Play, RotateCcw } from 'lucide-react';
import { Button } from 'reactstrap';

import { seconds } from '../../lib/replayData';
import type { Timeline } from './useTimeline';

/** Play, restart and the scrubber. */
export default function Transport({ timeline }: { timeline: Timeline }) {
    const { start, end, maxTime, shownTime, running, live, followLive } = timeline;
    const label = running ? 'Pause' : 'Play';
    return (
        <div className="d-flex align-items-center gap-2 mt-3">
            <Button color="primary" size="sm" aria-label={label} title={label} onClick={timeline.toggle}>
                {running ? <Pause size={14} /> : <Play size={14} />}
            </Button>
            <Button color="secondary" size="sm" outline aria-label="Restart" title="Restart" onClick={timeline.restart}>
                <RotateCcw size={14} />
            </Button>
            <input
                type="range"
                className="form-range flex-grow-1"
                min={0}
                max={Math.max(0, maxTime - start)}
                step={50}
                value={shownTime - start}
                onChange={(event) => timeline.scrub(Number(event.target.value) + start)}
            />
            <span className="text-nowrap small text-secondary" style={{ fontVariantNumeric: 'tabular-nums' }}>
                {seconds(shownTime - start)} / {seconds(end - start)}
            </span>
            {live && !followLive && (
                <Button color="danger" size="sm" onClick={timeline.goLive}>
                    Go to live
                </Button>
            )}
        </div>
    );
}
