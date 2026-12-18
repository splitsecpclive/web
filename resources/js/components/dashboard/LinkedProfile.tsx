import { Link } from '@inertiajs/react';
import { Link2, Unlink } from 'lucide-react';
import type { ReactNode } from 'react';
import type { SimpleIcon } from 'simple-icons';

import { refreshBrokenAvatar } from '../../lib/profileRefresh';
import BrandIcon from '../BrandIcon';
import { iconButton, row } from './styles';

/** A Discord or Steam account to sign in with: the linked one, or the button to link one. */
export default function LinkedProfile({
    provider,
    title,
    icon,
    id,
    name,
    avatar,
    profileUrl,
    linkHref,
    children,
}: {
    provider: 'discord' | 'steam';
    title: string;
    icon: SimpleIcon;
    id: string | null;
    name: string | null;
    avatar: string | null;
    /** The public profile, if the provider has one to link to. */
    profileUrl?: string;
    linkHref: string;
    /** What linking is for. */
    children: ReactNode;
}) {
    const profile = (
        <>
            {avatar && (
                <img
                    src={avatar}
                    alt=""
                    width={40}
                    height={40}
                    className="rounded"
                    onError={() => void refreshBrokenAvatar(provider)}
                />
            )}
            {name ?? `${title} ID ${id}`}
        </>
    );

    return (
        <div>
            <h3 className="h6 d-flex align-items-center gap-2">
                <BrandIcon icon={icon} size={18} />
                {title}
            </h3>
            <p className="small text-secondary">{children}</p>
            {id ? (
                <div className={row}>
                    {profileUrl ? (
                        <a href={profileUrl} className={iconButton}>
                            {profile}
                        </a>
                    ) : (
                        <span className={iconButton}>{profile}</span>
                    )}
                    <Link
                        href={`/${provider}/unlink`}
                        method="post"
                        as="button"
                        className={`btn btn-sm btn-outline-secondary ${iconButton}`}
                    >
                        <Unlink size={14} aria-hidden />
                        Unlink
                    </Link>
                </div>
            ) : (
                // A full page load: it leaves for the provider.
                <a href={linkHref} className={`btn btn-outline-light ${iconButton}`}>
                    <Link2 size={16} aria-hidden />
                    Link your {title} account
                </a>
            )}
        </div>
    );
}
