import { isValidUrl } from './links';

const ESC: Record<string, string> = { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' };

/** Escapes text for HTML content and attribute values. */
export function esc(value: unknown): string {
    return String(value ?? '').replace(/[&<>"']/g, (c) => ESC[c]);
}

/** Plain text with blank lines as paragraphs and single line breaks as `<br>`. */
export function textHtml(value: string): string {
    return value
        .replace(/\r\n?/g, '\n')
        .split(/\n{2,}/)
        .map((p) => p.trim())
        .filter((p) => p !== '')
        .map((p) => `<p>${esc(p).replace(/\n/g, '<br>')}</p>`)
        .join('');
}

/** A URL that may be put in `src` or `href`: absolute http(s), or root-relative (not `//`). */
export function safeAssetUrl(url: unknown): string | null {
    if (typeof url !== 'string' || url === '') {
        return null;
    }
    if (!isValidUrl(url) || url.includes('\\') || /^(mailto:|tel:|#)/i.test(url)) {
        return null;
    }
    return url;
}

const CSS_URL_SAFE = /^[A-Za-z0-9\-._~/?#[\]@!$&*+,;=:%]$/;

/**
 * An address as it is written inside a CSS `url("...")`: every character outside `A-Za-z0-9-._~/?#[]@!$&*+,;=:%` is
 * percent-encoded (as UTF-8 bytes), so a quote, a parenthesis, a backslash, a `<`, a `>`, white space or a control
 * character can never appear and the address cannot leave the string, the rule or the `<style>` element.
 */
export function cssUrl(url: string): string {
    let out = '';
    for (const ch of url) {
        if (CSS_URL_SAFE.test(ch)) {
            out += ch;
            continue;
        }
        const code = ch.codePointAt(0)!;
        if (code >= 0xd800 && code <= 0xdfff) {
            out += '%EF%BF%BD';
            continue;
        }
        const bytes = code < 0x80 ? [code] : code < 0x800 ? [0xc0 | (code >> 6), 0x80 | (code & 63)] : code < 0x10000 ? [0xe0 | (code >> 12), 0x80 | ((code >> 6) & 63), 0x80 | (code & 63)] : [0xf0 | (code >> 18), 0x80 | ((code >> 12) & 63), 0x80 | ((code >> 6) & 63), 0x80 | (code & 63)];
        for (const b of bytes) {
            out += '%' + b.toString(16).toUpperCase().padStart(2, '0');
        }
    }
    return out;
}

export function cls(...names: Array<string | false | null | undefined>): string {
    return names.filter((n): n is string => !!n).join(' ');
}
