import { Link } from '@inertiajs/react';
import { Trash2 } from 'lucide-react';

import type { ConfirmWith } from '../ConfirmIdentity';
import ConfirmedForm from '../ConfirmedForm';
import { Field, Section, SubmitButton } from '../Layout';

export default function DeleteAccount({ username, confirmWith }: { username: string; confirmWith: ConfirmWith }) {
    return (
        <Section title="Delete account" icon={<Trash2 size={20} aria-hidden />}>
            <p className="text-secondary">
                Your account is deleted 14 days after you ask, and you are signed out everywhere. Until then you can
                keep it: sign in again, or use the link we email you if your account has an email.
            </p>
            <p className="text-secondary">
                Then your website account, email, linked profiles, passkeys and sessions are erased. Your game accounts
                are renamed to <em>Deleted #</em> and a number, so nobody can sign in with them again, and their blocks
                are removed. Matches you played stay in the public history under that name.{' '}
                <Link href="/legal#your-rights">Your rights</Link>
            </p>
            <ConfirmedForm
                action="/account/delete"
                errorBag="delete-account"
                confirmWith={confirmWith}
                title="Delete my account"
                confirmLabel="Delete my account"
                color="danger"
            >
                {({ errors, processing }) => (
                    <>
                        <Field
                            label={`Type your username, ${username}, to confirm`}
                            name="confirm_name"
                            autoComplete="off"
                            required
                            error={errors.confirm_name}
                        />
                        <SubmitButton disabled={processing} color="danger">
                            <Trash2 size={16} aria-hidden />
                            Delete my account
                        </SubmitButton>
                    </>
                )}
            </ConfirmedForm>
        </Section>
    );
}
