import { AtSign } from 'lucide-react';
import { siDiscord, siSteam } from 'simple-icons';

import { Section } from '../Layout';
import LinkedProfile from './LinkedProfile';

interface Props {
    steamId: string | null;
    steamName: string | null;
    steamAvatar: string | null;
    discordId: string | null;
    discordName: string | null;
    discordAvatar: string | null;
}

/** The Discord and Steam accounts that can sign the user in. */
export default function SocialAccounts({
    steamId,
    steamName,
    steamAvatar,
    discordId,
    discordName,
    discordAvatar,
}: Props) {
    return (
        <Section title="Social accounts" icon={<AtSign size={20} aria-hidden />}>
            <LinkedProfile
                provider="discord"
                title="Discord"
                icon={siDiscord}
                id={discordId}
                name={discordName}
                avatar={discordAvatar}
                linkHref="/auth/discord/redirect"
            >
                Sign in to the website with your Discord account. Only its ID, username and picture are kept.
            </LinkedProfile>

            <hr />

            <LinkedProfile
                provider="steam"
                title="Steam"
                icon={siSteam}
                id={steamId}
                name={steamName}
                avatar={steamAvatar}
                profileUrl={`https://steamcommunity.com/profiles/${steamId}`}
                linkHref="/steam/redirect"
            >
                Sign in to the website with your Steam account. Only its ID and your public profile&apos;s name and
                picture are kept. Linking a Back on Air account needs it once; after that it is only for signing in.
            </LinkedProfile>
        </Section>
    );
}
