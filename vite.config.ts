import inertia from '@inertiajs/vite';
import react from '@vitejs/plugin-react';
import laravel from 'laravel-vite-plugin';
import * as circleCheck from 'lucide-react/icons/circle-check';
import * as circleQuestionMark from 'lucide-react/icons/circle-question-mark';
import * as circleX from 'lucide-react/icons/circle-x';
import * as triangleAlert from 'lucide-react/icons/triangle-exclamation-point';
import { Marked } from 'marked';
import type { Tokens } from 'marked';
import { defineConfig, lazyPlugins } from 'vite-plus';

/** GitHub's heading anchor: lower case, punctuation dropped, spaces to hyphens ("Terms & Conditions" is `terms--conditions`). */
export const slug = (text: string) =>
    text
        .toLowerCase()
        .replace(/<[^>]*>/g, '')
        .replace(/[^\p{L}\p{N}\s_-]/gu, '')
        .trim()
        .replace(/\s/g, '-');

type IconNode = [string, Record<string, string>][];

/** An icon's shapes, which lucide-react's per-icon modules export beside the component. */
const shapes = (module: unknown) => (module as { __iconData: { node: IconNode } }).__iconData.node;

/** lucide's own SVG markup for an icon, as `<Icon />` draws it. */
function iconSvg(node: IconNode, className: string): string {
    const children = node
        .map(([tag, attributes]) => {
            const attrs = Object.entries(attributes)
                .filter(([name]) => name !== 'key')
                .map(([name, value]) => ` ${name}="${value}"`)
                .join('');
            return `<${tag}${attrs}/>`;
        })
        .join('');
    return (
        '<svg xmlns="http://www.w3.org/2000/svg" width="16" height="16" viewBox="0 0 24 24" fill="none" ' +
        'stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" ' +
        `class="lucide ${className}" aria-hidden="true">${children}</svg>`
    );
}

/**
 * The marks the Markdown uses, readable on GitHub as emoji, drawn on the site with the site's icons
 * and named for screen readers.
 */
const MARKS: [string, string, string][] = [
    ['✅', iconSvg(shapes(circleCheck), 'compare-mark compare-yes'), 'Yes'],
    ['❌', iconSvg(shapes(circleX), 'compare-mark compare-no'), 'No'],
    ['❓', iconSvg(shapes(circleQuestionMark), 'compare-mark compare-unknown'), 'Unknown'],
    // With and without the emoji variation selector.
    ['⚠️', iconSvg(shapes(triangleAlert), 'compare-mark compare-untested'), 'Caution'],
    ['⚠', iconSvg(shapes(triangleAlert), 'compare-mark compare-untested'), 'Caution'],
];

export function withIcons(html: string): string {
    return MARKS.reduce(
        (out, [emoji, svg, label]) =>
            out.replaceAll(`${emoji} `, `${svg}<span class="visually-hidden">${label}: </span>`).replaceAll(emoji, svg),
        html,
    );
}

/** Markdown to HTML, every heading with an id to link to, numbered like GitHub's when one repeats. */
export function markdownToHtml(source: string): string {
    const seen = new Map<string, number>();
    const marked = new Marked({
        renderer: {
            heading({ tokens, depth, text }: Tokens.Heading) {
                const base = slug(text);
                const count = seen.get(base) ?? 0;
                seen.set(base, count + 1);
                const id = count === 0 ? base : `${base}-${count}`;
                return `<h${depth} id="${id}">${this.parser.parseInline(tokens)}</h${depth}>\n`;
            },
        },
    });
    return withIcons(marked.parse(source, { async: false }));
}

/** Imports a Markdown file of ours as HTML, so that its text is written once. */
const markdown = () => ({
    name: 'markdown',
    transform(source: string, id: string) {
        if (!id.endsWith('.md')) return null;
        return { code: `export default ${JSON.stringify(markdownToHtml(source))};`, map: null };
    },
});

export default defineConfig({
    lint: {
        ignorePatterns: ['public/**', 'bootstrap/ssr/**', 'storage/**', 'target/**'],
        options: { denyWarnings: true, typeAware: true, typeCheck: true },
        overrides: [
            {
                // A component past this is due to be split up.
                files: ['**/*.tsx'],
                rules: { 'max-lines-per-function': ['error', { max: 150, skipBlankLines: true, skipComments: true }] },
            },
        ],
    },
    fmt: {
        printWidth: 120,
        tabWidth: 4,
        singleQuote: true,
        ignorePatterns: ['**/*.md', 'resources/views/**'],
    },
    plugins: lazyPlugins(() => [
        laravel({
            input: 'resources/js/app.tsx',
            refresh: ['resources/views/**'],
            // The Rust server uses HTTP by default.
            detectTls: false,
        }),
        inertia(),
        react(),
        markdown(),
    ]),
    server: {
        host: 'localhost',
        // The app writes to storage/ and Cargo to target/: neither is a change to the frontend.
        watch: { ignored: ['**/storage/**', '**/target/**'] },
    },
});
