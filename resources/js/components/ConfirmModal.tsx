import { useRef } from 'react';
import type { FormEvent, ReactNode } from 'react';
import { Alert, Button, Modal, ModalBody, ModalFooter, ModalHeader } from 'reactstrap';

import { passkeysSupported } from '../lib/passkeys';
import ConfirmIdentity from './ConfirmIdentity';
import type { ConfirmErrors, ConfirmWith, Confirmation } from './ConfirmIdentity';
import { SubmitButton } from './Layout';

/** Asks for proof of identity (and says what is about to happen) before a sensitive change is sent. */
export default function ConfirmModal({
    isOpen,
    title,
    children,
    confirmWith,
    errors,
    problem,
    processing,
    confirmLabel,
    color = 'primary',
    onConfirm,
    onClose,
}: {
    isOpen: boolean;
    title: string;
    /** What is about to happen, above the fields. */
    children?: ReactNode;
    confirmWith: ConfirmWith;
    errors: ConfirmErrors;
    problem?: string;
    processing: boolean;
    confirmLabel: ReactNode;
    color?: 'primary' | 'danger';
    onConfirm: (confirmation: Confirmation) => void;
    onClose: () => void;
}) {
    // With a passkey as the only proof, its own button is the one that confirms.
    const passkeyOnly = confirmWith.passkey && !confirmWith.password && !confirmWith.code && passkeysSupported();
    const fields = useRef<HTMLFormElement>(null);
    const close = () => {
        if (!processing) onClose();
    };

    const submit = (event: FormEvent<HTMLFormElement>) => {
        event.preventDefault();
        // Read at once: the passkey button clears its answer right after sending.
        const form = new FormData(event.currentTarget);
        const confirmation: Confirmation = {};
        for (const key of ['password', 'code', 'passkey'] as const) {
            const value = form.get(key);
            if (typeof value === 'string' && value !== '') confirmation[key] = value;
        }
        onConfirm(confirmation);
    };

    return (
        <Modal
            isOpen={isOpen}
            toggle={close}
            fade={false}
            autoFocus={false}
            centered
            // `autoFocus` on a field would run before the modal is in the page.
            onOpened={() => fields.current?.querySelector<HTMLInputElement>('input:not([type=hidden])')?.focus()}
        >
            <ModalHeader tag="h5" toggle={close}>
                {title}
            </ModalHeader>
            <form ref={fields} onSubmit={submit}>
                <ModalBody>
                    {children}
                    <ConfirmIdentity confirmWith={confirmWith} errors={errors} disabled={processing} />
                    {problem && (
                        <Alert color="danger" fade={false} className="mb-0">
                            {problem}
                        </Alert>
                    )}
                </ModalBody>
                <ModalFooter>
                    <Button type="button" color="secondary" outline disabled={processing} onClick={onClose}>
                        Cancel
                    </Button>
                    {!passkeyOnly && (
                        <SubmitButton color={color} disabled={processing}>
                            {confirmLabel}
                        </SubmitButton>
                    )}
                </ModalFooter>
            </form>
        </Modal>
    );
}
