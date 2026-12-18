import { router, usePage } from '@inertiajs/react';
import { Fingerprint, Plus, Trash2 } from 'lucide-react';
import { useState } from 'react';
import type { FormEvent } from 'react';
import { Alert, ListGroup, ListGroupItem } from 'reactstrap';

import { create, passkeysSupported } from '../lib/passkeys';
import { needsConfirmation } from './ConfirmIdentity';
import type { ConfirmWith, Confirmation } from './ConfirmIdentity';
import ConfirmModal from './ConfirmModal';
import ConfirmedForm from './ConfirmedForm';
import { Field, Section, SubmitButton } from './Layout';

export interface Passkey {
    id: number;
    name: string;
    created: string;
}

/** Adding or removing one is confirmed in a `ConfirmModal`: never the password alone once there is a second factor. */
export default function Passkeys({ passkeys, confirmWith }: { passkeys: Passkey[]; confirmWith: ConfirmWith }) {
    const { errors } = usePage<{ errors: { name?: string; password?: string } }>().props;
    const [problem, setProblem] = useState<string>();
    // The form and name waiting for the modal's proof.
    const [pending, setPending] = useState<{ form: HTMLFormElement; name: string } | null>(null);
    const [processing, setProcessing] = useState(false);

    const make = async (form: HTMLFormElement, name: string, confirmation: Confirmation) => {
        setProblem(undefined);
        setProcessing(true);
        try {
            const credential = await create(confirmation);
            setPending(null);
            router.post('/passkeys', { name, credential }, { onSuccess: () => form.reset() });
        } catch (error) {
            setProblem(error instanceof Error ? error.message : 'No passkey was made.');
        } finally {
            setProcessing(false);
        }
    };

    const add = (event: FormEvent<HTMLFormElement>) => {
        event.preventDefault();
        const form = event.currentTarget;
        const name = new FormData(form).get('name');
        if (typeof name !== 'string') {
            return;
        }
        setProblem(undefined);
        if (needsConfirmation(confirmWith)) setPending({ form, name });
        else void make(form, name, {});
    };

    const failure = problem ?? errors.name;

    return (
        <Section title="Passkeys" icon={<Fingerprint size={20} aria-hidden />} on={passkeys.length > 0}>
            <p className="small text-secondary">
                Sign in to the website with your device, password manager or security key instead of a password.
                Optional, but recommended: a passkey cannot be phished or guessed.
            </p>
            <ListGroup flush className="mb-3">
                {passkeys.map((passkey) => (
                    <ListGroupItem key={passkey.id} className="px-0">
                        <div className="mb-2">
                            {passkey.name} <span className="text-secondary">added {passkey.created}</span>
                        </div>
                        <ConfirmedForm
                            action="/passkeys/remove"
                            errorBag={`passkey-${passkey.id}`}
                            confirmWith={confirmWith}
                            title="Remove passkey"
                            description={
                                <p>
                                    <strong>{passkey.name}</strong> will no longer sign you in.
                                </p>
                            }
                            confirmLabel="Remove"
                            color="danger"
                        >
                            {({ processing: removing }) => (
                                <>
                                    <input type="hidden" name="id" value={passkey.id} />
                                    <SubmitButton size="sm" outline color="danger" disabled={removing}>
                                        <Trash2 size={14} aria-hidden />
                                        Remove
                                    </SubmitButton>
                                </>
                            )}
                        </ConfirmedForm>
                    </ListGroupItem>
                ))}
            </ListGroup>
            {passkeysSupported() ? (
                <form onSubmit={add}>
                    <Field label="Name for the new passkey" name="name" maxLength={60} required />
                    {failure && !pending && (
                        <Alert color="danger" fade={false}>
                            {failure}
                        </Alert>
                    )}
                    <SubmitButton disabled={processing}>
                        <Plus size={16} aria-hidden />
                        Add a passkey
                    </SubmitButton>
                </form>
            ) : (
                <p className="text-secondary mb-0">This browser does not support passkeys.</p>
            )}
            <ConfirmModal
                isOpen={pending !== null}
                title="Add a passkey"
                confirmWith={confirmWith}
                errors={{}}
                problem={problem}
                processing={processing}
                confirmLabel="Add a passkey"
                onConfirm={(confirmation) => {
                    if (pending) void make(pending.form, pending.name, confirmation);
                }}
                onClose={() => {
                    setPending(null);
                    setProblem(undefined);
                }}
            />
        </Section>
    );
}
