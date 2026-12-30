export function isObject(v: unknown): v is Record<string, unknown> {
    return typeof v === 'object' && v !== null && !Array.isArray(v);
}

/** Length in Unicode code points (not UTF-16 code units). */
/** Orders two strings by code point (not by UTF-16 unit: an astral character sorts after U+FFFF). */
export function compareCodePoints(a: string, b: string): number {
    const x = Array.from(a);
    const y = Array.from(b);
    const n = Math.min(x.length, y.length);
    for (let i = 0; i < n; i++) {
        const p = x[i].codePointAt(0)!;
        const q = y[i].codePointAt(0)!;
        if (p !== q) {
            return p < q ? -1 : 1;
        }
    }
    return x.length - y.length;
}

/** The own keys of an object sorted by code point: errors and warnings that follow keys must not depend on the order a language keeps them in. */
export function sortedKeys(o: object): string[] {
    return Object.keys(o).sort(compareCodePoints);
}

export function codePointLength(s: string): number {
    let n = 0;
    for (let i = 0; i < s.length; i++) {
        const c = s.charCodeAt(i);
        if (c >= 0xd800 && c <= 0xdbff && i + 1 < s.length) {
            const d = s.charCodeAt(i + 1);
            if (d >= 0xdc00 && d <= 0xdfff) {
                i++;
            }
        }
        n++;
    }
    return n;
}

export function removeNul(s: string): string {
    return s.indexOf('\u0000') === -1 ? s : s.split('\u0000').join('');
}

/** UTF-8 bytes of a string (lone surrogates become U+FFFD, like TextEncoder). */
/** The length of a string in UTF-8 bytes (a lone surrogate is 3, as U+FFFD). */
export function utf8Length(s: string): number {
    let n = 0;
    for (let i = 0; i < s.length; i++) {
        const c = s.charCodeAt(i);
        if (c < 0x80) {
            n += 1;
        } else if (c < 0x800) {
            n += 2;
        } else if (c >= 0xd800 && c <= 0xdbff && i + 1 < s.length && s.charCodeAt(i + 1) >= 0xdc00 && s.charCodeAt(i + 1) <= 0xdfff) {
            n += 4;
            i++;
        } else {
            n += 3;
        }
    }
    return n;
}

export function utf8Bytes(s: string): number[] {
    const out: number[] = [];
    for (let i = 0; i < s.length; i++) {
        let c = s.charCodeAt(i);
        if (c >= 0xd800 && c <= 0xdbff) {
            const d = i + 1 < s.length ? s.charCodeAt(i + 1) : 0;
            if (d >= 0xdc00 && d <= 0xdfff) {
                c = 0x10000 + ((c - 0xd800) << 10) + (d - 0xdc00);
                i++;
            } else {
                c = 0xfffd;
            }
        } else if (c >= 0xdc00 && c <= 0xdfff) {
            c = 0xfffd;
        }
        if (c < 0x80) {
            out.push(c);
        } else if (c < 0x800) {
            out.push(0xc0 | (c >> 6), 0x80 | (c & 63));
        } else if (c < 0x10000) {
            out.push(0xe0 | (c >> 12), 0x80 | ((c >> 6) & 63), 0x80 | (c & 63));
        } else {
            out.push(
                0xf0 | (c >> 18),
                0x80 | ((c >> 12) & 63),
                0x80 | ((c >> 6) & 63),
                0x80 | (c & 63),
            );
        }
    }
    return out;
}

export function toSet(values: Iterable<string> | undefined): Set<string> {
    return new Set(values ?? []);
}

/** A UTF-16 surrogate that is not half of a pair: it has no UTF-8 form, so ports (Python `str.encode`, .NET) read or refuse it differently. */
export const LONE_SURROGATE = /[\uD800-\uDBFF](?![\uDC00-\uDFFF])|(?<![\uD800-\uDBFF])[\uDC00-\uDFFF]/;
export const hasLoneSurrogate = (s: string): boolean => LONE_SURROGATE.test(s);
