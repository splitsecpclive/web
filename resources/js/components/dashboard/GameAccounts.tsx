import { Form } from '@inertiajs/react';
import { RefreshCw, Trash2, Users } from 'lucide-react';
import { Button, ListGroup, ListGroupItem } from 'reactstrap';

import type { ConfirmWith } from '../ConfirmIdentity';
import ConfirmedForm from '../ConfirmedForm';
import { Section, SubmitButton } from '../Layout';
import { iconButton, row } from './styles';

export interface Account {
    pid: number;
    username: string;
}

/** The user's game accounts, each with a new password or deletion. */
export default function GameAccounts({ accounts, confirmWith }: { accounts: Account[]; confirmWith: ConfirmWith }) {
    return (
        <Section title="Game accounts" icon={<Users size={20} aria-hidden />}>
            {accounts.length === 0 && <p className="text-secondary mb-0">No game accounts yet.</p>}
            <ListGroup flush>
                {accounts.map((account) => (
                    <ListGroupItem key={account.pid} className={`${row} px-0`}>
                        <span>{account.username}</span>
                        <span className="d-flex flex-wrap gap-2">
                            <Form action="/game-accounts/password" method="post">
                                <input type="hidden" name="pid" value={account.pid} />
                                <SubmitButton size="sm" outline color="secondary">
                                    <RefreshCw size={14} aria-hidden />
                                    New game password
                                </SubmitButton>
                            </Form>
                            <ConfirmedForm
                                action="/game-accounts/delete"
                                errorBag={`delete-${account.pid}`}
                                confirmWith={confirmWith}
                                title={`Delete ${account.username}`}
                                description={
                                    <p>
                                        <strong>{account.username}</strong> is renamed to{' '}
                                        <em>Deleted #{account.pid}</em> and locked at once: nobody can sign in with it
                                        again, its blocks are removed, and its matches stay in the public history under
                                        the new name. This cannot be undone.
                                    </p>
                                }
                                confirmLabel={
                                    <>
                                        <Trash2 size={14} aria-hidden />
                                        Delete {account.username}
                                    </>
                                }
                                color="danger"
                            >
                                {({ processing }) => (
                                    <>
                                        <input type="hidden" name="pid" value={account.pid} />
                                        <Button
                                            type="submit"
                                            size="sm"
                                            outline
                                            color="danger"
                                            className={iconButton}
                                            disabled={processing}
                                        >
                                            <Trash2 size={14} aria-hidden />
                                            Delete
                                        </Button>
                                    </>
                                )}
                            </ConfirmedForm>
                        </span>
                    </ListGroupItem>
                ))}
            </ListGroup>
        </Section>
    );
}
