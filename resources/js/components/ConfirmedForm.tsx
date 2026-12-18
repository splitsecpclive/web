import { router } from '@inertiajs/react';
import { useRef, useState } from 'react';
import type { FormEvent, ReactNode } from 'react';

import { needsConfirmation } from './ConfirmIdentity';
import type { ConfirmErrors, ConfirmWith, Confirmation } from './ConfirmIdentity';
import ConfirmModal from './ConfirmModal';

type Errors = Record<string, string>;
type Data = Record<string, FormDataEntryValue>;

/**
 * A form whose submission is confirmed in a `ConfirmModal`. It is sent straight away only if there
 * is neither anything to prove nor a `description` to agree to. Errors about the proof stay in the
 * modal; any other one closes it and shows in the form.
 */
export default function ConfirmedForm({
    action,
    confirmWith,
    errorBag,
    title,
    description,
    confirmLabel,
    color,
    resetOnSuccess = false,
    children,
}: {
    action: string;
    confirmWith: ConfirmWith;
    errorBag?: string;
    title: string;
    description?: ReactNode;
    confirmLabel: ReactNode;
    color?: 'primary' | 'danger';
    resetOnSuccess?: boolean;
    children: (state: { errors: Errors; processing: boolean }) => ReactNode;
}) {
    const form = useRef<HTMLFormElement>(null);
    // What the form held when it was submitted, while the modal is open.
    const [pending, setPending] = useState<Data | null>(null);
    const [errors, setErrors] = useState<Errors>({});
    const [processing, setProcessing] = useState(false);

    const send = (data: Data) => {
        let failed: Errors = {};
        setProcessing(true);
        router.post(action, data, {
            errorBag,
            preserveScroll: 'errors',
            onError: (received) => {
                failed = received;
            },
            onSuccess: () => {
                if (resetOnSuccess) form.current?.reset();
            },
            onFinish: () => {
                setProcessing(false);
                setErrors(failed);
                if (!failed.password && !failed.code && !failed.passkey) setPending(null);
            },
        });
    };

    const submit = (event: FormEvent<HTMLFormElement>) => {
        event.preventDefault();
        const data = Object.fromEntries(new FormData(event.currentTarget));
        setErrors({});
        if (description || needsConfirmation(confirmWith)) setPending(data);
        else send(data);
    };

    return (
        <>
            <form ref={form} onSubmit={submit}>
                {children({ errors, processing })}
            </form>
            {/* Beside the form, not in it: React would pass the modal's submit on to it. */}
            <ConfirmModal
                isOpen={pending !== null}
                title={title}
                confirmWith={confirmWith}
                errors={errors as ConfirmErrors}
                processing={processing}
                confirmLabel={confirmLabel}
                color={color}
                onConfirm={(confirmation: Confirmation) => send({ ...pending, ...confirmation })}
                onClose={() => {
                    setPending(null);
                    setErrors({});
                }}
            >
                {description}
            </ConfirmModal>
        </>
    );
}
