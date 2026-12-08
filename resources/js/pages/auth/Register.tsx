import { Form, Link } from '@inertiajs/react';
import { UserPlus } from 'lucide-react';

import ExternalSignIn from '../../components/ExternalSignIn';
import Layout, { Field, SubmitButton } from '../../components/Layout';

export default function Register() {
    return (
        <Layout title="Create a website account">
            <p className="small text-secondary">
                By creating an account, you accept the <Link href="/legal">Terms &amp; Privacy Policy</Link>.
            </p>
            <ExternalSignIn verb="Sign up" />
            <p className="text-secondary small my-3">Or pick a username and password:</p>
            <Form action="/register" method="post">
                {({ errors, processing }) => (
                    <>
                        <Field
                            label="Username"
                            name="name"
                            autoComplete="username"
                            autoCapitalize="none"
                            required
                            minLength={2}
                            maxLength={32}
                            pattern="[A-Za-z0-9 _\-]{2,32}"
                            title="2 to 32 letters, digits, spaces, dashes or underscores"
                            error={errors.name}
                        />
                        <p className="form-text mt-n2 mb-3">
                            You sign in with it. 2 to 32 letters, digits, spaces, dashes or underscores. This is your
                            website account; game accounts are made on its page afterwards.
                        </p>
                        <Field
                            label="Email (optional)"
                            name="email"
                            type="email"
                            autoComplete="email"
                            error={errors.email}
                        />
                        <p className="form-text mt-n2 mb-3">
                            Only used to send you a link if you forget your password. Without one, a forgotten password
                            cannot be reset.
                        </p>
                        <Field
                            label="Website password"
                            name="password"
                            type="password"
                            autoComplete="new-password"
                            required
                            error={errors.password}
                        />
                        <SubmitButton disabled={processing}>
                            <UserPlus size={16} aria-hidden />
                            Create account
                        </SubmitButton>
                    </>
                )}
            </Form>
            <Link href="/login" className="d-inline-block mt-3">
                I already have an account
            </Link>
        </Layout>
    );
}
