import type { ConfirmWith } from '../components/ConfirmIdentity';
import Layout, { SectionGrid } from '../components/Layout';
import Passkeys from '../components/Passkeys';
import type { Passkey } from '../components/Passkeys';
import DeleteAccount from '../components/security/DeleteAccount';
import RecoveryCodes from '../components/security/RecoveryCodes';
import TwoFactor from '../components/security/TwoFactor';
import UsernameEmail from '../components/security/UsernameEmail';
import WebsitePassword from '../components/security/WebsitePassword';
import YourData from '../components/security/YourData';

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
            {recoveryCodes && <RecoveryCodes codes={recoveryCodes} />}

            <SectionGrid>
                <UsernameEmail username={username} email={email} confirmWith={confirmWith} />
                <Passkeys passkeys={passkeys} confirmWith={confirmWith} />
                <TwoFactor enabled={enabled} setup={setup} codesLeft={codesLeft} confirmWith={confirmWith} />
                <WebsitePassword hasPassword={hasPassword} />
                <YourData />
                <DeleteAccount username={username} confirmWith={confirmWith} />
            </SectionGrid>
        </Layout>
    );
}
