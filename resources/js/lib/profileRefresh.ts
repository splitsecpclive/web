/**
 * A linked Discord or Steam picture that no longer loads (its owner changed it, so the stored URL went
 * stale) asks the server to read that profile again in the background. Once per provider per page
 * load, never prompting; the fresh picture shows on the next visit.
 */

export type ProfileProvider = 'discord' | 'steam';

const asked = new Set<ProfileProvider>();

/** Test hook: forget what was already asked. */
export const resetProfileRefreshes = (): void => asked.clear();

export function refreshBrokenAvatar(provider: ProfileProvider): Promise<void> {
    if (asked.has(provider)) return Promise.resolve();
    asked.add(provider);
    const token = document.cookie.match(/(?:^|; )XSRF-TOKEN=([^;]*)/)?.[1] ?? '';
    return fetch(`/profiles/${provider}/refresh`, {
        method: 'POST',
        headers: { Accept: 'application/json', 'X-XSRF-TOKEN': decodeURIComponent(token) },
    }).then(
        () => undefined,
        // Offline or refused: the picture just stays broken.
        () => undefined,
    );
}
