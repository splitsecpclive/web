import { Form } from '@inertiajs/react';
import { Plus } from 'lucide-react';

import { Field, Section, SubmitButton } from '../Layout';

export default function CreateGameAccount() {
    return (
        <Section title="Create a game account" icon={<Plus size={20} aria-hidden />}>
            <Form action="/game-accounts" method="post" resetOnSuccess>
                {({ errors, processing }) => (
                    <>
                        <Field
                            label="Name in the game"
                            name="username"
                            maxLength={16}
                            required
                            error={errors.username}
                        />
                        <SubmitButton disabled={processing}>
                            <Plus size={16} aria-hidden />
                            Create
                        </SubmitButton>
                    </>
                )}
            </Form>
        </Section>
    );
}
