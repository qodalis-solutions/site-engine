import { expect } from 'vitest';

const ALLOWED_TAGS = new Set([
    'html', 'head', 'meta', 'title', 'link', 'style', 'body', 'a', 'header', 'nav', 'main', 'footer', 'section', 'div', 'span',
    'p', 'h1', 'h2', 'h3', 'h4', 'h5', 'h6', 'ul', 'ol', 'li', 'img', 'figure', 'figcaption', 'blockquote', 'details',
    'summary', 'iframe', 'form', 'input', 'textarea', 'select', 'option', 'label', 'button', 'strong', 'em', 'code', 'pre',
    'hr', 'br', 'dl', 'dt', 'dd', 'table', 'thead', 'tbody', 'tr', 'th', 'td', 's', 'svg', 'path',
]);

const URL_ATTRS = ['href', 'src', 'action', 'formaction', 'xlink:href', 'srcset', 'content'];

/** Asserts a rendered page has no script, no event handler, no style attribute, no dangerous URL, no unknown tag. */
export function assertSafeHtml(html: string, opts: { allowStyleElement?: boolean } = {}): void {
    expect(html).not.toMatch(/<script/i);
    expect(html).not.toMatch(/<\/script/i);
    const tagRe = /<\/?([a-zA-Z][a-zA-Z0-9-]*)((?:\s+[^\s"'<>/=]+(?:\s*=\s*(?:"[^"]*"|'[^']*'|[^\s"'>]+))?)*)\s*\/?>/g;
    let m: RegExpExecArray | null;
    let tags = 0;
    // The style element holds CSS (which may contain '>'): look at the markup around it only.
    // The region markers of dynamic pages are the only comments a page may hold.
    const withoutMarkers = html.replace(/<!--\/?qs:(?:list|each|empty|pager|if|item)[^<>]*-->/g, '');
    expect(withoutMarkers).not.toContain('<!--');
    const markup = (opts.allowStyleElement ? withoutMarkers.replace(/<style>[\s\S]*?<\/style>/, '<style></style>') : withoutMarkers).replace(/^<!doctype html>/i, '');
    if (!opts.allowStyleElement) {
        expect(markup).not.toMatch(/<style/i);
    }
    while ((m = tagRe.exec(markup))) {
        tags++;
        const name = m[1].toLowerCase();
        expect(ALLOWED_TAGS.has(name), `tag <${name}> is not allowed`).toBe(true);
        const attrRe = /\s+([^\s"'<>/=]+)(?:\s*=\s*(?:"([^"]*)"|'([^']*)'|([^\s"'>]+)))?/g;
        let a: RegExpExecArray | null;
        while ((a = attrRe.exec(m[2]))) {
            const attr = a[1].toLowerCase();
            const value = a[2] ?? a[3] ?? a[4] ?? '';
            expect(attr.startsWith('on'), `attribute ${attr} on <${name}>`).toBe(false);
            expect(attr, `style attribute on <${name}>`).not.toBe('style');
            if (URL_ATTRS.includes(attr)) {
                expect(value.trim(), `${attr} on <${name}>`).not.toMatch(/^(javascript|vbscript|data):/i);
            }
        }
    }
    expect(tags).toBeGreaterThan(0);
    // No tag-like text may remain between tags that the allowlist did not see.
    const stripped = markup.replace(tagRe, '');
    expect(stripped).not.toMatch(/<[a-zA-Z/!]/);
}
