import { codePointLength } from './util';

/**
 * A link URL is valid when it starts with `http://`, `https://`, `mailto:` or `tel:` (scheme in any case,
 * something after it), with `/` (but not `//` and not `/\`) or with `#`; and contains no whitespace or
 * control character.
 */
export function isValidUrl(url: string): boolean {
    for (let i = 0; i < url.length; i++) {
        const c = url.charCodeAt(i);
        if (c <= 0x20 || c === 0x7f) {
            return false;
        }
    }
    if (url.charAt(0) === '#') {
        return true;
    }
    if (url.charAt(0) === '/') {
        const n = url.charAt(1);
        return n !== '/' && n !== '\\';
    }
    const m = /^(https?:\/\/|mailto:|tel:)/i.exec(url);
    return m !== null && url.length > m[0].length;
}

export const MAX_URL_LENGTH = 2000;

export function urlTooLong(url: string): boolean {
    return codePointLength(url) > MAX_URL_LENGTH;
}

export function isExternalUrl(url: string): boolean {
    return /^https?:\/\//i.test(url);
}
