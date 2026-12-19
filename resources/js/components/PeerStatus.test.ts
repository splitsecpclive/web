import { describe, expect, it } from 'vitest';

import { peerLabel } from './PeerStatus';

describe('peer server labels', () => {
    it('names the known community servers and keeps other labels', () => {
        expect(peerLabel('revised')).toBe('Split/Second: Revised');
        expect(peerLabel('BOA')).toBe('Back on Air');
        expect(peerLabel('custom')).toBe('custom');
    });
});
