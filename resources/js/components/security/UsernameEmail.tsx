import { AtSign, UserPen } from 'lucide-react';

import type { ConfirmWith } from '../ConfirmIdentity';
import ConfirmedForm from '../ConfirmedForm';
import { Field, Section, SubmitButton } from '../Layout';

export default function UsernameEmail({
    username,
    email,
    confirmWith,
}: {
    username: string;
    email: string | null;
    confirmWith: ConfirmWith;
}) {
    return (
        <Section title="Username and email" icon={<AtSign size={20} aria-hidden />}>
            <ConfirmedForm
                action="/account/details"
                errorBag="details"
                confirmWith={confirmWith}
                title="Save changes"
                confirmLabel="Save changes"
            >
                {({ errors, processing }) => (
                    <>
                        <Field
                            label="Username"
                            name="name"
                            defaultValue={username}
                            autoComplete="username"
                            required
                            error={errors.name}
                            help="You sign in to the website with it. Your game accounts keep their own names."
                        />
                        <Field
                            label="Email (optional)"
                            name="email"
                            type="email"
                            defaultValue={email ?? ''}
                            autoComplete="email"
                            error={errors.email}
                            help="Only for password resets and notices about your account. Stored encrypted. Leave it blank to remove it; the old address is told about any change."
                        />
                        <SubmitButton disabled={processing}>
                            <UserPen size={16} aria-hidden />
                            Save changes
                        </SubmitButton>
                    </>
                )}
            </ConfirmedForm>
        </Section>
    );
}
