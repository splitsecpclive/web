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

describe('comparison marks', () => {
    it('draws the emoji as the site icons, named for screen readers', () => {
        const html = markdownToHtml(
            '| A |\n|---|\n| ✅ Yes it does. |\n| ❌ None. |\n| ❓ Unknown. |\n| ⚠️ Not tested. |\n',
        );
        expect(html).toContain('class="lucide compare-mark compare-untested"');
        expect(html).toContain('<span class="visually-hidden">Caution: </span>Not tested.');
        expect(html).not.toContain('⚠');
        expect(html).not.toMatch(/[✅❌❓]/u);
        expect(html).toContain('class="lucide compare-mark compare-yes"');
        expect(html).toContain('class="lucide compare-mark compare-no"');
        expect(html).toContain('class="lucide compare-mark compare-unknown"');
        expect(html).toContain('<span class="visually-hidden">Yes: </span>Yes it does.');
        expect(html).not.toContain('key=');
    });

    it('renders bullet lists inside table cells', () => {
        const html = markdownToHtml(
            '| A | B |\n|---|---|\n| ✅ Yes | ✅ <ul><li>One</li><li>Two with [a link](/link)</li></ul> |\n',
        );
        expect(html).toContain(
            '<span class="visually-hidden">Yes: </span><ul><li>One</li><li>Two with <a href="/link">a link</a></li></ul></td>',
        );
        expect(html).not.toContain('?');
    });
});
