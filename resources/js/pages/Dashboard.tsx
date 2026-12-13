import { Form, Link, usePage } from '@inertiajs/react';
import { Ban, Check, Copy, Gamepad2, KeyRound, Link2, Plus, RefreshCw, Trash2, Unlink, Users } from 'lucide-react';
import { useEffect, useState } from 'react';
import { Alert, Button, ListGroup, ListGroupItem } from 'reactstrap';

import { siDiscord, siSteam } from 'simple-icons';

import BrandIcon from '../components/BrandIcon';
import ClaimByKeyFile from '../components/ClaimByKeyFile';
import ConfirmIdentity from '../components/ConfirmIdentity';
import GameSaveFile from '../components/GameSaveFile';
import { refreshBrokenAvatar } from '../lib/profileRefresh';
import type { ConfirmWith } from '../components/ConfirmIdentity';
import Layout, { Field, Section, SectionGrid, SubmitButton } from '../components/Layout';

interface Account {
    pid: number;
    username: string;
}

interface Block {
    pid: number;
    blocked_pid: number;
    account: string;
    blocked: string;
}

interface Props {
    accounts: Account[];
    blocks: Block[];
    steamId: string | null;
    steamName: string | null;
    steamAvatar: string | null;
    discordId: string | null;
    discordName: string | null;
    discordAvatar: string | null;
    backOnAir: boolean;
    confirmWith: ConfirmWith;
}

const row = 'd-flex flex-wrap align-items-center justify-content-between gap-2';
const iconButton = 'd-inline-flex align-items-center gap-2';

export default function Dashboard({
    accounts,
    blocks,
    steamId,
    steamName,
    steamAvatar,
    discordId,
    discordName,
    discordAvatar,
    backOnAir,
    confirmWith,
}: Props) {
    // The game account whose deletion is being confirmed.
    const [deleting, setDeleting] = useState<number | null>(null);
    const [copied, setCopied] = useState(false);
    const { gamePassword } = usePage<{ gamePassword?: { account: string; password: string } | null }>().props;
    // Strip any whitespace so the copied password is the bare
    // 16 characters; the readable gaps are margins between the
    // group spans below, never characters or text separators.
    const cleanPassword = gamePassword?.password.replace(/\s/g, '') ?? '';
    const passwordGroups = cleanPassword.match(/.{1,4}/g) ?? [cleanPassword];
    // "Copied" is transient: revert after a few seconds, and reset
    // whenever a freshly generated password replaces this one.
    useEffect(() => {
        setCopied(false);
    }, [cleanPassword]);
    useEffect(() => {
        if (!copied) return;
        const timer = setTimeout(() => setCopied(false), 2500);
        return () => clearTimeout(timer);
    }, [copied]);
    const copyPassword = async () => {
        try {
            await navigator.clipboard.writeText(cleanPassword);
        } catch {
            const area = document.createElement('textarea');
            area.value = cleanPassword;
            document.body.appendChild(area);
            area.select();
            document.execCommand('copy');
            area.remove();
        }
        setCopied(true);
    };

    return (
        <Layout title="Your account" container>
            {gamePassword && (
                <Alert color="warning" fade={false}>
                    <p className="mb-1">
                        Game password for <strong>{gamePassword.account}</strong>:
                    </p>
                    {/* Gaps are margins, not characters, so that a copy of the password has none. */}
                    <div className="d-flex flex-wrap align-items-center gap-3 mb-1">
                        <p className="fs-4 font-monospace user-select-all mb-0">
                            {passwordGroups.map((group, index) => (
                                <span
                                    key={index}
                                    style={index < passwordGroups.length - 1 ? { marginRight: '0.75em' } : undefined}
                                >
                                    {group}
                                </span>
                            ))}
                        </p>
                        <Button size="sm" color="primary" className={iconButton} onClick={copyPassword}>
                            {copied ? <Check size={14} aria-hidden /> : <Copy size={14} aria-hidden />}
                            {copied ? 'Copied' : 'Copy'}
                        </Button>
                    </div>
                    <p className="small mb-0">
                        Type it into the game now, <strong>without spaces</strong>: the gaps only make it easier to
                        read. Pasting it in works with the{' '}
                        <a href="https://github.com/splitsecpclive/overlay">overlay</a> installed; without the overlay,
                        it has to be typed manually. It is not shown again, but you can get a new one.
                    </p>
                    <GameSaveFile account={gamePassword.account} password={gamePassword.password} />
                </Alert>
            )}

            <SectionGrid>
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
                                    <Button
                                        size="sm"
                                        outline
                                        color="danger"
                                        className={iconButton}
                                        aria-expanded={deleting === account.pid}
                                        onClick={() => setDeleting(deleting === account.pid ? null : account.pid)}
                                    >
                                        <Trash2 size={14} aria-hidden />
                                        Delete
                                    </Button>
                                </span>
                                {deleting === account.pid && (
                                    <Form
                                        action="/game-accounts/delete"
                                        method="post"
                                        className="w-100 mt-2"
                                        onSuccess={() => setDeleting(null)}
                                    >
                                        {({ errors, processing }) => (
                                            <>
                                                <input type="hidden" name="pid" value={account.pid} />
                                                <p className="small text-secondary">
                                                    <strong>{account.username}</strong> is renamed to{' '}
                                                    <em>Deleted #{account.pid}</em> and locked at once: nobody can sign
                                                    in with it again, its blocks are removed, and its matches stay in
                                                    the public history under the new name. This cannot be undone.
                                                </p>
                                                <ConfirmIdentity
                                                    confirmWith={confirmWith}
                                                    errors={errors}
                                                    disabled={processing}
                                                />
                                                <SubmitButton size="sm" color="danger" disabled={processing}>
                                                    <Trash2 size={14} aria-hidden />
                                                    Delete {account.username}
                                                </SubmitButton>
                                            </>
                                        )}
                                    </Form>
                                )}
                            </ListGroupItem>
                        ))}
                    </ListGroup>
                </Section>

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

                <Section title="Discord" icon={<BrandIcon icon={siDiscord} size={20} />}>
                    <p className="small text-secondary">
                        Sign in to the website with your Discord account. Only its ID, username and picture are kept.
                    </p>
                    {discordId ? (
                        <div className={row}>
                            <span className="d-inline-flex align-items-center gap-2">
                                {discordAvatar && (
                                    <img
                                        src={discordAvatar}
                                        alt=""
                                        width={40}
                                        height={40}
                                        className="rounded"
                                        onError={() => void refreshBrokenAvatar('discord')}
                                    />
                                )}
                                {discordName ?? `Discord ID ${discordId}`}
                            </span>
                            <Link
                                href="/discord/unlink"
                                method="post"
                                as="button"
                                className={`btn btn-sm btn-outline-secondary ${iconButton}`}
                            >
                                <Unlink size={14} aria-hidden />
                                Unlink
                            </Link>
                        </div>
                    ) : (
                        // A full page load: it leaves for Discord.
                        <a href="/auth/discord/redirect" className={`btn btn-outline-light ${iconButton}`}>
                            <Link2 size={16} aria-hidden />
                            Link your Discord account
                        </a>
                    )}
                </Section>

                <Section title="Steam" icon={<BrandIcon icon={siSteam} size={20} />}>
                    <p className="small text-secondary">
                        Sign in to the website with your Steam account. Only its ID and your public profile&apos;s name
                        and picture are kept. Linking a Back on Air account needs it once; after that it is only for
                        signing in.
                    </p>
                    {steamId ? (
                        <div className={row}>
                            <a
                                href={`https://steamcommunity.com/profiles/${steamId}`}
                                className="d-inline-flex align-items-center gap-2"
                            >
                                {steamAvatar && (
                                    <img
                                        src={steamAvatar}
                                        alt=""
                                        width={40}
                                        height={40}
                                        className="rounded"
                                        onError={() => void refreshBrokenAvatar('steam')}
                                    />
                                )}
                                {steamName ?? `Steam ID ${steamId}`}
                            </a>
                            <Link
                                href="/steam/unlink"
                                method="post"
                                as="button"
                                className={`btn btn-sm btn-outline-secondary ${iconButton}`}
                            >
                                <Unlink size={14} aria-hidden />
                                Unlink
                            </Link>
                        </div>
                    ) : (
                        // A full page load: it leaves for Steam.
                        <a href="/steam/redirect" className={`btn btn-outline-light ${iconButton}`}>
                            <Link2 size={16} aria-hidden />
                            Link your Steam account
                        </a>
                    )}
                </Section>

                <Section title="Link a Back on Air account" icon={<KeyRound size={20} aria-hidden />}>
                    <ClaimByKeyFile
                        key={steamId}
                        steamId={steamId ?? ''}
                        steamName={steamName ?? ''}
                        backOnAir={backOnAir}
                    />
                </Section>

                <Section title="Blocked players" icon={<Ban size={20} aria-hidden />}>
                    <p className="small text-secondary">
                        Removing a friend in the game blocks them: no friends list or invitations between you.
                    </p>
                    {blocks.length === 0 && <p className="text-secondary mb-0">Nobody is blocked.</p>}
                    <ListGroup flush>
                        {blocks.map((block) => (
                            <ListGroupItem key={`${block.pid}-${block.blocked_pid}`} className={`${row} px-0`}>
                                <span>
                                    {block.blocked} <span className="text-secondary">blocked by {block.account}</span>
                                </span>
                                <Form action="/blocks/lift" method="post">
                                    <input type="hidden" name="pid" value={block.pid} />
                                    <input type="hidden" name="blocked_pid" value={block.blocked_pid} />
                                    <SubmitButton size="sm" outline color="secondary">
                                        Unblock
                                    </SubmitButton>
                                </Form>
                            </ListGroupItem>
                        ))}
                    </ListGroup>
                </Section>
            </SectionGrid>
        </Layout>
    );
}
