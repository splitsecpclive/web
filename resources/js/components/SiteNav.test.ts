import { describe, expect, it } from 'vitest';

import { current } from './SiteNav';

describe('the active navigation item', () => {
    it('matches the page and the pages below it', () => {
        expect(current('/matches', '/matches')).toBe(true);
        expect(current('/matches/12', '/matches')).toBe(true);
        expect(current('/statistics?days=30', '/statistics')).toBe(true);
    });

    it('does not match a page that only starts the same', () => {
        expect(current('/matchesx', '/matches')).toBe(false);
        expect(current('/', '/matches')).toBe(false);
        expect(current('/security', '/dashboard')).toBe(false);
    });
});
