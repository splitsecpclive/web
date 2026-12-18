import { usePage } from '@inertiajs/react';
import { KeyRound } from 'lucide-react';

import ClaimByKeyFile from '../components/ClaimByKeyFile';
import type { ConfirmWith } from '../components/ConfirmIdentity';
import BlockedPlayers from '../components/dashboard/BlockedPlayers';
import type { Block } from '../components/dashboard/BlockedPlayers';
import ClaimGameAccount from '../components/dashboard/ClaimGameAccount';
import CreateGameAccount from '../components/dashboard/CreateGameAccount';
import GameAccounts from '../components/dashboard/GameAccounts';
import type { Account } from '../components/dashboard/GameAccounts';
import NewPasswordAlert from '../components/dashboard/NewPasswordAlert';
import SocialAccounts from '../components/dashboard/SocialAccounts';
import Layout, { Section, SectionGrid } from '../components/Layout';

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
    const { gamePassword } = usePage<{ gamePassword?: { account: string; password: string } | null }>().props;

    return (
        <Layout title="Your account" container>
            {gamePassword && <NewPasswordAlert account={gamePassword.account} password={gamePassword.password} />}

            <SectionGrid>
                <GameAccounts accounts={accounts} confirmWith={confirmWith} />
                <CreateGameAccount />
                <ClaimGameAccount />

                <SocialAccounts
                    steamId={steamId}
                    steamName={steamName}
                    steamAvatar={steamAvatar}
                    discordId={discordId}
                    discordName={discordName}
                    discordAvatar={discordAvatar}
                />

                <Section title="Link a Back on Air account" icon={<KeyRound size={20} aria-hidden />}>
                    <ClaimByKeyFile
                        key={steamId}
                        steamId={steamId ?? ''}
                        steamName={steamName ?? ''}
                        backOnAir={backOnAir}
                    />
                </Section>

                <BlockedPlayers blocks={blocks} />
            </SectionGrid>
        </Layout>
    );
}
