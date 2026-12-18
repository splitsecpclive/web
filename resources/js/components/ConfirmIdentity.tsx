import { Fingerprint } from 'lucide-react';
import { useRef, useState } from 'react';
import { Button, FormFeedback } from 'reactstrap';

import { get, passkeysSupported } from '../lib/passkeys';
import { Field } from './Layout';

/** Which proofs an account can confirm a sensitive change with (`account::confirm_identity`). */
export interface ConfirmWith {
    password: boolean;
    code: boolean;
    passkey: boolean;
}

export type Confirmation = Partial<Record<keyof ConfirmWith, string>>;
export type ConfirmErrors = Partial<Record<keyof ConfirmWith, string>>;

/** False for an account with no proof to give: its session is the proof. */
export const needsConfirmation = ({ password, code, passkey }: ConfirmWith) => password || code || passkey;

/**
 * The fields inside a form that confirm it is really the account's owner: the website password,
 * a two-factor or recovery code, or a passkey. Any one is enough, so none is required on its own;
 * the passkey button fills in its answer and sends the form. An account with none of them shows
 * nothing, and its session is the proof.
 */
export default function ConfirmIdentity({
    confirmWith,
    errors,
    disabled,
}: {
    confirmWith: ConfirmWith;
    errors: ConfirmErrors;
    disabled?: boolean;
}) {
    const answer = useRef<HTMLInputElement>(null);
    const [problem, setProblem] = useState<string | null>(null);
    const alternatives = [confirmWith.password, confirmWith.code, confirmWith.passkey].filter(Boolean).length;

    const withPasskey = async () => {
        setProblem(null);
        try {
            const input = answer.current;
            if (!input) return;
            input.value = await get('/confirm/passkey/options');
            input.form?.requestSubmit();
            input.value = '';
        } catch (error) {
            setProblem(error instanceof Error ? error.message : 'No passkey was used.');
        }
    };

    if (alternatives === 0) return null;
    return (
        <fieldset className="mb-3">
            <legend className="fs-6 text-secondary">
                {alternatives > 1 ? 'Confirm it is you, with any one of these' : 'Confirm it is you'}
            </legend>
            {confirmWith.password && (
                <Field
                    label="Website password"
                    name="password"
                    type="password"
                    autoComplete="current-password"
                    required={alternatives === 1}
                    error={errors.password}
                />
            )}
            {confirmWith.code && (
                <Field
                    label="Two-factor or recovery code"
                    name="code"
                    autoComplete="one-time-code"
                    inputMode="text"
                    required={alternatives === 1}
                    error={errors.code}
                />
            )}
            <input ref={answer} type="hidden" name="passkey" />
            {confirmWith.passkey && passkeysSupported() && (
                <div>
                    <Button
                        type="button"
                        color="secondary"
                        outline
                        disabled={disabled}
                        className="d-inline-flex align-items-center gap-2"
                        onClick={() => void withPasskey()}
                    >
                        <Fingerprint size={16} aria-hidden />
                        Confirm with a passkey
                    </Button>
                    {(problem ?? errors.passkey) && (
                        <FormFeedback className="d-block">{problem ?? errors.passkey}</FormFeedback>
                    )}
                </div>
            )}
        </fieldset>
    );
}
