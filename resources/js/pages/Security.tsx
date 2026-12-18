import { Form, Link } from '@inertiajs/react';
import {
    AtSign,
    Download,
    FileText,
    KeyRound,
    ShieldCheck,
    ShieldOff,
    Smartphone,
    Trash2,
    UserPen,
} from 'lucide-react';
import { useState } from 'react';
import { Alert, FormGroup, Input, Label } from 'reactstrap';

import Layout, { Field, Section, SectionGrid, SubmitButton } from '../components/Layout';
import ConfirmedForm from '../components/ConfirmedForm';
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
const TWO_FACTOR_ACTIONS = {
    codes: { action: '/security/two-factor/recovery-codes', label: 'Make new recovery codes' },
    off: { action: '/security/two-factor/disable', label: 'Turn off two-factor sign-in' },
} as const;

/** New recovery codes or turning it off: one confirmation, for whichever is picked. */
function ManageTwoFactor({ confirmWith }: { confirmWith: ConfirmWith }) {
    const [choice, setChoice] = useState<keyof typeof TWO_FACTOR_ACTIONS>('codes');
    const { action, label } = TWO_FACTOR_ACTIONS[choice];
    return (
        <ConfirmedForm
            action={action}
            confirmWith={confirmWith}
            title={label}
            confirmLabel={label}
            color={choice === 'off' ? 'danger' : 'primary'}
        >
            {({ processing }) => (
                <>
                    <fieldset className="mb-3">
                        <legend className="fs-6 text-secondary">What to do</legend>
                        <FormGroup check>
                            <Input
                                id="two-factor-codes"
                                type="radio"
                                checked={choice === 'codes'}
                                onChange={() => setChoice('codes')}
                            />
                            <Label check for="two-factor-codes">
                                Make new recovery codes (the old ones stop working)
                            </Label>
                        </FormGroup>
                        <FormGroup check>
                            <Input
                                id="two-factor-off"
                                type="radio"
                                checked={choice === 'off'}
                                onChange={() => setChoice('off')}
                            />
                            <Label check for="two-factor-off">
                                Turn off two-factor sign-in
                            </Label>
                        </FormGroup>
                    </fieldset>
                    <SubmitButton disabled={processing} color={choice === 'off' ? 'danger' : 'primary'}>
                        {choice === 'off' ? <ShieldOff size={16} aria-hidden /> : <KeyRound size={16} aria-hidden />}
                        {label}
                    </SubmitButton>
                </>
            )}
        </ConfirmedForm>
    );
}

// oxlint-disable-next-line max-lines-per-function -- Predates the limit: split when next changed.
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

                <Passkeys passkeys={passkeys} confirmWith={confirmWith} />

                <Section title="Two-factor sign-in" icon={<Smartphone size={20} aria-hidden />} on={enabled}>
                    {enabled && (
                        <>
                            <p>
                                Signing in to the website asks for a code from your authenticator app. Recovery codes
                                left: {codesLeft}.
                            </p>
                            <ManageTwoFactor confirmWith={confirmWith} />
                        </>
                    )}
                    {!enabled && !setup && (
                        <>
                            <p>
                                Ask for a code from an authenticator app when signing in to the website. Optional, but
                                recommended: it keeps your account safe even if your password leaks. The game itself
                                still only asks for its game password.
                            </p>
                            <ConfirmedForm
                                action="/security/two-factor"
                                confirmWith={confirmWith}
                                title="Set up two-factor sign-in"
                                confirmLabel="Set up"
                            >
                                {({ processing }) => (
                                    <SubmitButton disabled={processing}>
                                        <ShieldCheck size={16} aria-hidden />
                                        Set up
                                    </SubmitButton>
                                )}
                            </ConfirmedForm>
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
            </SectionGrid>
        </Layout>
    );
}
