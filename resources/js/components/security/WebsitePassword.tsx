import { Form } from '@inertiajs/react';
import { KeyRound } from 'lucide-react';

import { Field, Section, SubmitButton } from '../Layout';

export default function WebsitePassword({ hasPassword }: { hasPassword: boolean }) {
    return (
        <Section
            title={hasPassword ? 'Website password' : 'Set a website password'}
            icon={<KeyRound size={20} aria-hidden />}
        >
            {!hasPassword && (
                <p>
                    This account was made through Discord or Steam and has no password. Set one to also sign in with
                    your username.
                </p>
            )}
            <Form action="/security/password" method="post" resetOnSuccess>
                {({ errors, processing }) => (
                    <>
                        {hasPassword && (
                            <Field
                                label="Current password"
                                name="current_password"
                                type="password"
                                autoComplete="current-password"
                                required
                                error={errors.current_password}
                            />
                        )}
                        <Field
                            label="New password"
                            name="password"
                            type="password"
                            autoComplete="new-password"
                            required
                            error={errors.password}
                        />
                        <SubmitButton disabled={processing}>
                            <KeyRound size={16} aria-hidden />
                            {hasPassword ? 'Change password' : 'Set password'}
                        </SubmitButton>
                    </>
                )}
            </Form>
        </Section>
    );
}
