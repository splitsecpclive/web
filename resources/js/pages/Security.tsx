import { Form, Link } from '@inertiajs/react';
import {
    AtSign,
    Download,
    FileText,
    KeyRound,
    Mail,
    ShieldCheck,
    ShieldOff,
    Smartphone,
    Trash2,
    UserPen,
} from 'lucide-react';
import { Alert } from 'reactstrap';

import Layout, { Field, Section, SectionGrid, SubmitButton } from '../components/Layout';
import ConfirmIdentity from '../components/ConfirmIdentity';
import type { ConfirmWith } from '../components/ConfirmIdentity';
import Passkeys from '../components/Passkeys';
import type { Passkey } from '../components/Passkeys';

interface Props {
    enabled: boolean;
    setup: { secret: string; qr: string } | null;
    codesLeft: number;
    recoveryCodes: string | null;
    passkeys: Passkey[];
    /** False for an account made through Discord or Steam, until its owner sets one. */
    hasPassword: boolean;
    username: string;
    email: string | null;
    confirmWith: ConfirmWith;
}

/** A change confirmed with the website password, or by the session alone for an account without one. */
function PasswordForm({
    action,
    label,
    off,
    hasPassword,
}: {
    action: string;
    label: string;
    off?: boolean;
    hasPassword: boolean;
}) {
    return (
        <Form action={action} method="post" resetOnSuccess>
            {({ errors, processing }) => (
                <>
                    {hasPassword && (
                        <Field
                            label="Website password"
                            name="password"
                            type="password"
                            autoComplete="current-password"
                            required
                            error={errors.password}
                        />
                    )}
                    <SubmitButton disabled={processing} color={off ? 'danger' : 'primary'}>
                        {off ? <ShieldOff size={16} aria-hidden /> : <ShieldCheck size={16} aria-hidden />}
                        {label}
                    </SubmitButton>
                </>
            )}
        </Form>
    );
}

export default function Security({
    enabled,
    setup,
    codesLeft,
    recoveryCodes,
    passkeys,
    hasPassword,
    username,
    email,
    confirmWith,
}: Props) {
    return (
        <Layout title="Security" container>
            {recoveryCodes && (
                <Alert color="warning" fade={false}>
                    <p>
                        Keep these recovery codes somewhere safe. Each signs you in once if you lose your authenticator.
                        They are not shown again.
                    </p>
                    <ul className="list-unstyled font-monospace user-select-all mb-0">
                        {recoveryCodes.split(' ').map((code) => (
                            <li key={code}>{code}</li>
                        ))}
                    </ul>
                </Alert>
            )}

            <SectionGrid>
                <Section title="Username" icon={<AtSign size={20} aria-hidden />}>
                    <p className="text-secondary">
                        You sign in to the website with it. Your game accounts keep their own names.
                    </p>
                    <Form action="/account/username" method="post">
                        {({ errors, processing }) => (
                            <>
                                <Field
                                    label="Username"
                                    name="name"
                                    defaultValue={username}
                                    autoComplete="username"
                                    required
                                    error={errors.name}
                                />
                                <ConfirmIdentity confirmWith={confirmWith} errors={errors} disabled={processing} />
                                <SubmitButton disabled={processing}>
                                    <UserPen size={16} aria-hidden />
                                    Change username
                                </SubmitButton>
                            </>
                        )}
                    </Form>
                </Section>

                <Section title="Email" icon={<Mail size={20} aria-hidden />}>
                    <p className="text-secondary">
                        Optional: only for password resets and notices about your account, such as confirming an account
                        deletion you asked for. Stored encrypted. Leave it blank to remove it; the old address is told
                        about any change.
                    </p>
                    <Form action="/account/email" method="post">
                        {({ errors, processing }) => (
                            <>
                                <Field
                                    label="Email"
                                    name="email"
                                    type="email"
                                    defaultValue={email ?? ''}
                                    autoComplete="email"
                                    error={errors.email}
                                />
                                <ConfirmIdentity confirmWith={confirmWith} errors={errors} disabled={processing} />
                                <SubmitButton disabled={processing}>
                                    <Mail size={16} aria-hidden />
                                    {email ? 'Change email' : 'Set email'}
                                </SubmitButton>
                            </>
                        )}
                    </Form>
                </Section>

                <Section title="Two-factor sign-in" icon={<Smartphone size={20} aria-hidden />}>
                    {enabled && (
                        <>
                            <p>
                                On. Signing in to the website asks for a code from your authenticator app. Recovery
                                codes left: {codesLeft}.
                            </p>
                            <PasswordForm
                                action="/security/two-factor/disable"
                                label="Turn off"
                                off
                                hasPassword={hasPassword}
                            />
                        </>
                    )}
                    {!enabled && !setup && (
                        <>
                            <p>
                                Ask for a code from an authenticator app when signing in to the website. Optional, but
                                recommended: it keeps your account safe even if your password leaks. The game itself
                                still only asks for its game password.
                            </p>
                            <PasswordForm action="/security/two-factor" label="Set up" hasPassword={hasPassword} />
                        </>
                    )}
                    {setup && (
                        <>
                            <p>Scan this with your authenticator app, then enter the code it shows.</p>
                            <img
                                src={`data:image/png;base64,${setup.qr}`}
                                alt="QR code for your authenticator app"
                                className="bg-white p-2 rounded mb-2 mw-100"
                            />
                            <p className="small text-secondary">
                                Or type the key in: <code className="user-select-all">{setup.secret}</code>
                            </p>
                            <Form action="/security/two-factor/confirm" method="post">
                                {({ errors, processing }) => (
                                    <>
                                        <Field
                                            label="Code"
                                            name="code"
                                            inputMode="numeric"
                                            autoComplete="one-time-code"
                                            required
                                            error={errors.code}
                                        />
                                        <SubmitButton disabled={processing}>
                                            <ShieldCheck size={16} aria-hidden />
                                            Turn on
                                        </SubmitButton>
                                    </>
                                )}
                            </Form>
                        </>
                    )}
                </Section>

                <Passkeys passkeys={passkeys} hasPassword={hasPassword} />

                <Section
                    title={hasPassword ? 'Website password' : 'Set a website password'}
                    icon={<KeyRound size={20} aria-hidden />}
                >
                    {!hasPassword && (
                        <p>
                            This account was made through Discord or Steam and has no password. Set one to also sign in
                            with your username.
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

                <Section title="Your data" icon={<FileText size={20} aria-hidden />}>
                    <p className="text-secondary">
                        Download everything this site and the game server keep about you, as one JSON file: your
                        account, linked Discord and Steam profiles, passkey names, sessions, game accounts, blocks and
                        the matches you played. Passwords and other secrets are never included.
                    </p>
                    <a
                        href="/account/data"
                        download
                        className="btn btn-outline-secondary d-inline-flex align-items-center gap-2"
                    >
                        <Download size={16} aria-hidden />
                        Download my data
                    </a>
                </Section>

                <Section title="Delete account" icon={<Trash2 size={20} aria-hidden />}>
                    <p className="text-secondary">
                        Your account is deleted 14 days after you ask, and you are signed out everywhere. Until then you
                        can keep it: sign in again, or use the link we email you if your account has an email.
                    </p>
                    <p className="text-secondary">
                        Then your website account, email, linked profiles, passkeys and sessions are erased. Your game
                        accounts are renamed to <em>Deleted #</em> and a number, so nobody can sign in with them again,
                        and their blocks are removed. Matches you played stay in the public history under that name.{' '}
                        <Link href="/legal#your-rights">Your rights</Link>
                    </p>
                    <Form action="/account/delete" method="post">
                        {({ errors, processing }) => (
                            <>
                                <Field
                                    label={`Type your username, ${username}, to confirm`}
                                    name="confirm_name"
                                    autoComplete="off"
                                    required
                                    error={errors.confirm_name}
                                />
                                <ConfirmIdentity confirmWith={confirmWith} errors={errors} disabled={processing} />
                                <SubmitButton disabled={processing} color="danger">
                                    <Trash2 size={16} aria-hidden />
                                    Delete my account
                                </SubmitButton>
                            </>
                        )}
                    </Form>
                </Section>
            </SectionGrid>
        </Layout>
    );
}
