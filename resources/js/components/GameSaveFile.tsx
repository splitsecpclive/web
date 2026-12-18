import { Download, Upload } from 'lucide-react';
import { useEffect, useState } from 'react';
import { Alert, Button, FormGroup, Input, Label } from 'reactstrap';

import {
    MAX_SAVE_BYTES,
    SAVE_FOLDERS,
    SaveFileError,
    buildSave,
    downloadBytes,
    fetchTemplate,
    replaceCredentials,
    uploadNotice,
    type Edition,
    type SaveResult,
} from '../lib/saveFile';

interface Props {
    account: string;
    password: string;
}

/**
 * A save with the new game account and password in it, as the other way to sign in besides typing
 * the password. Made in the browser: the password is on this page only once, and goes nowhere.
 */
export default function GameSaveFile({ account, password }: Props) {
    const [template, setTemplate] = useState<Uint8Array | null | undefined>(undefined);
    const [edition, setEdition] = useState<Edition>('retail');
    const [unlockAll, setUnlockAll] = useState(true);
    const [made, setMade] = useState<(SaveResult & { notice?: string | null }) | null>(null);
    const [problem, setProblem] = useState<string>();

    useEffect(() => {
        void fetchTemplate().then(setTemplate);
    }, []);

    const credentials = { login: account, password };

    const finish = (result: SaveResult, notice?: string | null) => {
        downloadBytes(result.bytes, result.filename);
        setMade({ ...result, notice });
        setProblem(undefined);
    };

    const fail = (error: unknown) => {
        setMade(null);
        setProblem(error instanceof SaveFileError ? error.message : 'The save could not be made.');
    };

    const download = () => {
        try {
            if (!template) throw new SaveFileError('The base save is not available.');
            finish(buildSave(template, credentials, { edition, unlockAll }));
        } catch (error) {
            fail(error);
        }
    };

    const upload = async (file: File | undefined) => {
        if (!file) return;
        try {
            if (file.size > MAX_SAVE_BYTES)
                throw new SaveFileError('That file is too large to be a Split/Second save.');
            const result = replaceCredentials(new Uint8Array(await file.arrayBuffer()), credentials);
            finish(result, uploadNotice(result));
        } catch (error) {
            fail(error);
        }
    };

    return (
        <div className="mt-3 pt-3 border-top">
            <p className="mb-2">
                <strong>Or skip typing it:</strong> get a save file for <strong>{account}</strong> with the password
                already in it.
            </p>

            {template && (
                <div className="mb-3">
                    <div className="d-flex flex-wrap align-items-center gap-3 mb-2">
                        <FormGroup noMargin>
                            <Label for="save-edition" className="small mb-0 me-2">
                                Game
                            </Label>
                            <Input
                                id="save-edition"
                                type="select"
                                bsSize="sm"
                                className="d-inline-block w-auto"
                                value={edition}
                                onChange={(event) => setEdition(event.target.value as Edition)}
                            >
                                <option value="retail">Steam (retail)</option>
                                <option value="revised">Revised</option>
                            </Input>
                        </FormGroup>
                        <FormGroup check className="mb-0">
                            <Input
                                id="save-unlock"
                                type="checkbox"
                                checked={unlockAll}
                                onChange={(event) => setUnlockAll(event.target.checked)}
                            />
                            <Label for="save-unlock" check className="small">
                                Singleplayer fully unlocked
                            </Label>
                        </FormGroup>
                    </div>
                    <Button
                        color="primary"
                        size="sm"
                        className="d-inline-flex align-items-center gap-2"
                        onClick={download}
                    >
                        <Download size={14} aria-hidden />
                        Download save file
                    </Button>
                </div>
            )}

            <FormGroup noMargin className="mb-2">
                <Label for="save-upload" className="small mb-1">
                    <Upload size={14} aria-hidden className="me-1" />
                    Already have a save? Choose it and only its online account and password are replaced.
                </Label>
                <Input
                    id="save-upload"
                    type="file"
                    bsSize="sm"
                    accept=".sav"
                    onChange={(event) => {
                        void upload(event.target.files?.[0]);
                        event.target.value = '';
                    }}
                />
            </FormGroup>
            <p className="small text-secondary mb-0">
                Made in your browser: your password and your save are never sent to the website. Back up your own save
                first.
            </p>

            {problem && (
                <Alert color="danger" fade={false} className="mt-2 mb-0 py-2 small">
                    {problem}
                </Alert>
            )}
            {made && (
                <Alert color="success" fade={false} className="mt-2 mb-0 py-2 small">
                    Saved as <code className="user-select-all">{made.filename}</code>. Put it in{' '}
                    <code>{SAVE_FOLDERS[made.edition]}</code>, replacing a save of that name, and choose that profile in
                    the game.
                    {made.notice && <> {made.notice}</>}
                </Alert>
            )}
        </div>
    );
}
