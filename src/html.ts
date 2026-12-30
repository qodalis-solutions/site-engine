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

export function cls(...names: Array<string | false | null | undefined>): string {
    return names.filter((n): n is string => !!n).join(' ');
}
