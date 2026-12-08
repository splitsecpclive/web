import { siDiscord, siSteam } from 'simple-icons';

import BrandIcon from './BrandIcon';

/**
 * Signing in with Discord or Steam: a linked website account, or a new one with no password and no email. Full page
 * loads, since both leave for the provider.
 */
export default function ExternalSignIn({ verb, className = '' }: { verb: string; className?: string }) {
    return (
        <div className={`d-flex flex-wrap gap-2 ${className}`}>
            <a href="/auth/discord/redirect" className="btn btn-outline-light d-inline-flex align-items-center gap-2">
                <BrandIcon icon={siDiscord} />
                {verb} with Discord
            </a>
            <a href="/steam/redirect" className="btn btn-outline-light d-inline-flex align-items-center gap-2">
                <BrandIcon icon={siSteam} />
                {verb} with Steam
            </a>
        </div>
    );
}
