import { readFileSync } from 'node:fs';

import { describe, expect, it } from 'vitest';

import { markdownToHtml, slug } from '../../vite.config';

describe('markdown headings', () => {
    it('gets the anchors GitHub gives', () => {
        expect(slug('Terms & Conditions')).toBe('terms--conditions');
        expect(slug('Advanced: your own DNS')).toBe('advanced-your-own-dns');
        expect(slug('Information Collection And Use')).toBe('information-collection-and-use');
    });

    it('numbers a repeated heading', () => {
        expect(markdownToHtml('## Notes\n\n## Notes\n')).toBe(
            '<h2 id="notes">Notes</h2>\n<h2 id="notes-1">Notes</h2>\n',
        );
    });

    it('gives the legal page linkable sections', () => {
        const html = markdownToHtml(readFileSync('resources/content/legal.md', 'utf8'));
        for (const id of ['terms--conditions', 'privacy-policy', 'cookies', 'contact-us']) {
            expect(html).toContain(`id="${id}"`);
        }
    });
});
