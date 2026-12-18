import { Form } from '@inertiajs/react';
import { Gamepad2, Link2 } from 'lucide-react';

import { Field, Section, SubmitButton } from '../Layout';

/** Links an account made from inside the game, proven by its game password. */
export default function ClaimGameAccount() {
    return (
        <Section title="Link an account you made in the game" icon={<Gamepad2 size={20} aria-hidden />}>
            <Form action="/game-accounts/claim" method="post" errorBag="claim" resetOnSuccess>
                {({ errors, processing }) => (
                    <>
                        <Field label="Name in the game" name="username" required error={errors.username} />
                        <Field
                            label="Game password"
                            name="game_password"
                            type="password"
                            maxLength={16}
                            required
                            error={errors.game_password}
                        />
                        <SubmitButton disabled={processing}>
                            <Link2 size={16} aria-hidden />
                            Link
                        </SubmitButton>
                    </>
                )}
            </Form>
        </Section>
    );
}
