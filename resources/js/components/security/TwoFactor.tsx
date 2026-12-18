import { Form } from '@inertiajs/react';
import { KeyRound, ShieldCheck, ShieldOff, Smartphone } from 'lucide-react';
import { useState } from 'react';
import { FormGroup, Input, Label } from 'reactstrap';

import type { ConfirmWith } from '../ConfirmIdentity';
import ConfirmedForm from '../ConfirmedForm';
import { Field, Section, SubmitButton } from '../Layout';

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

function StartSetup({ confirmWith }: { confirmWith: ConfirmWith }) {
    return (
        <>
            <p>
                Ask for a code from an authenticator app when signing in to the website. Optional, but recommended: it
                keeps your account safe even if your password leaks. The game itself still only asks for its game
                password.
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
    );
}

/** The key to add to an authenticator app, and the code that proves it was. */
function FinishSetup({ setup }: { setup: { secret: string; qr: string } }) {
    return (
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
    );
}

export default function TwoFactor({
    enabled,
    setup,
    codesLeft,
    confirmWith,
}: {
    enabled: boolean;
    setup: { secret: string; qr: string } | null;
    codesLeft: number;
    confirmWith: ConfirmWith;
}) {
    return (
        <Section title="Two-factor sign-in" icon={<Smartphone size={20} aria-hidden />} on={enabled}>
            {enabled && (
                <>
                    <p>
                        Signing in to the website asks for a code from your authenticator app. Recovery codes left:{' '}
                        {codesLeft}.
                    </p>
                    <ManageTwoFactor confirmWith={confirmWith} />
                </>
            )}
            {!enabled && !setup && <StartSetup confirmWith={confirmWith} />}
            {setup && <FinishSetup setup={setup} />}
        </Section>
    );
}
