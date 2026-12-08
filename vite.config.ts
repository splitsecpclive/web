import inertia from '@inertiajs/vite';
import react from '@vitejs/plugin-react';
import laravel from 'laravel-vite-plugin';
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
    return marked.parse(source, { async: false });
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
