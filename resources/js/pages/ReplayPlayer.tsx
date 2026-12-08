import { FolderOpen } from 'lucide-react';
import { useState } from 'react';
import type { DragEvent } from 'react';
import { Alert, Card, CardBody, Input, Label } from 'reactstrap';

import Layout from '../components/Layout';
import ReplayViewer from '../components/ReplayViewer';
import { MAX_REPLAY_BYTES, ReplayFileError, parseReplayFile } from '../lib/replayFile';
import type { Replay } from '../lib/replayFile';

interface Opened {
    name: string;
    replay: Replay;
    /** Remounts the viewer for every file, so its timeline starts over. */
    key: number;
}

/** Plays a replay file from the visitor's own computer. The file is read in the browser and never uploaded. */
export default function ReplayPlayer() {
    const [opened, setOpened] = useState<Opened | null>(null);
    const [error, setError] = useState<string | null>(null);
    const [dragging, setDragging] = useState(false);

    async function open(file: File | undefined) {
        if (!file) return;
        setError(null);
        if (file.size > MAX_REPLAY_BYTES) {
            setError('That file is too large to be a replay.');
            return;
        }
        try {
            const replay = parseReplayFile(await file.text());
            setOpened((previous) => ({ name: file.name, replay, key: (previous?.key ?? 0) + 1 }));
        } catch (cause) {
            setError(cause instanceof ReplayFileError ? cause.message : 'That file could not be read.');
        }
    }

    function drop(event: DragEvent) {
        event.preventDefault();
        setDragging(false);
        void open(event.dataTransfer.files[0]);
    }

    return (
        <Layout title="Replay player" wide>
            <p className="text-secondary">
                Play a replay downloaded from the match history. The file is opened in your browser and is not uploaded
                anywhere.
            </p>
            <Card
                className={`mb-3 replay-drop ${dragging ? 'border-primary' : ''}`}
                onDragOver={(event) => {
                    event.preventDefault();
                    setDragging(true);
                }}
                onDragLeave={() => setDragging(false)}
                onDrop={drop}
            >
                <CardBody className="d-flex flex-wrap align-items-center gap-3">
                    <FolderOpen size={20} className="text-secondary" aria-hidden />
                    <div className="flex-grow-1">
                        <Label for="replay-file" className="mb-1">
                            Choose a replay file, or drop one here
                        </Label>
                        <Input
                            id="replay-file"
                            type="file"
                            accept=".json,application/json"
                            onChange={(event) => {
                                void open(event.target.files?.[0]);
                                event.target.value = '';
                            }}
                        />
                    </div>
                    {opened && <span className="small text-secondary text-break">Playing {opened.name}</span>}
                </CardBody>
            </Card>
            {error && (
                <Alert color="danger" fade={false}>
                    {error}
                </Alert>
            )}
            {opened && <ReplayViewer key={opened.key} replay={opened.replay} />}
        </Layout>
    );
}
