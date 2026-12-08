import { Form, Link, router, usePage } from '@inertiajs/react';
import { Fingerprint, LogIn } from 'lucide-react';
import { useState } from 'react';
import { Alert, Button, FormGroup, Input, Label } from 'reactstrap';

import ExternalSignIn from '../../components/ExternalSignIn';
import Layout, { Field, SubmitButton } from '../../components/Layout';
import { get, passkeysSupported } from '../../lib/passkeys';

export default function Login() {
    const { errors: failed } = usePage<{ errors: { login?: string } }>().props;
    const [problem, setProblem] = useState<string>();

    const withPasskey = async () => {
        setProblem(undefined);
        try {
            router.post('/login/passkey', { credential: await get() });
        } catch (error) {
            setProblem(error instanceof Error ? error.message : 'No passkey was used.');
        }
    };

    return (
        <Layout title="Sign in">
            <Form action="/login" method="post">
                {({ errors, processing }) => (
                    <>
                        <Field
                            label="Username or email"
                            name="login"
                            autoComplete="username"
                            autoCapitalize="none"
                            required
                            error={errors.login}
                        />
                        <Field
                            label="Website password"
                            name="password"
                            type="password"
                            autoComplete="current-password"
                            required
                            error={errors.password}
                        />
                        <FormGroup check className="mb-3">
                            <Input id="remember" type="checkbox" name="remember" value="1" />
                            <Label check for="remember">
                                Remember me
                            </Label>
                        </FormGroup>
                        <SubmitButton disabled={processing}>
                            <LogIn size={16} aria-hidden />
                            Sign in
                        </SubmitButton>
                    </>
                )}
            </Form>
            <ExternalSignIn verb="Sign in" className="mt-3" />
            {passkeysSupported() && (
                <>
                    {(problem ?? failed.login) && (
                        <Alert color="danger" fade={false} className="mt-3">
                            {problem ?? failed.login}
                        </Alert>
                    )}
                    <Button
                        type="button"
                        outline
                        color="light"
                        className="d-inline-flex align-items-center gap-2 mt-3"
                        onClick={() => void withPasskey()}
                    >
                        <Fingerprint size={16} aria-hidden />
                        Sign in with a passkey
                    </Button>
                </>
            )}
            <div className="d-flex gap-3 mt-3">
                <Link href="/register">Create an account</Link>
                <Link href="/forgot-password">Forgot your password?</Link>
            </div>
        </Layout>
    );
}
