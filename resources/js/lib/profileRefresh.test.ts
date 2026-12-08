import { afterEach, describe, expect, it, vi } from 'vitest';

import { refreshBrokenAvatar, resetProfileRefreshes } from './profileRefresh';

describe('refreshBrokenAvatar', () => {
    afterEach(() => {
        resetProfileRefreshes();
        vi.unstubAllGlobals();
    });

    it('asks once per provider per page load', async () => {
        const fetch = vi.fn().mockResolvedValue(new Response(null, { status: 204 }));
        vi.stubGlobal('fetch', fetch);
        vi.stubGlobal('document', { cookie: 'XSRF-TOKEN=abc%3D' });

        await refreshBrokenAvatar('discord');
        await refreshBrokenAvatar('discord');
        await refreshBrokenAvatar('steam');

        expect(fetch).toHaveBeenCalledTimes(2);
        expect(fetch).toHaveBeenCalledWith('/profiles/discord/refresh', expect.objectContaining({ method: 'POST' }));
        expect(fetch.mock.calls[0][1].headers['X-XSRF-TOKEN']).toBe('abc=');
    });

    it('stays quiet when the request fails', async () => {
        vi.stubGlobal('fetch', vi.fn().mockRejectedValue(new Error('offline')));
        vi.stubGlobal('document', { cookie: '' });
        await expect(refreshBrokenAvatar('steam')).resolves.toBeUndefined();
    });
});
