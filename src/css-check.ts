import { cssUrl } from './html';

/**
 * The stylesheet of a theme or a block pack: checked and rewritten in one pass over a real tokenizer (comments, strings,
 * escapes and `url(...)` are understood, so nothing is found or missed by pattern matching on the raw text).
 *
 * Refused: `@import`, a `url()` that is not a file of the package, a `data:` image or a `#fragment`; `expression()`,
 * `behavior`, `-moz-binding`, `progid`; the functions that load an address without `url()` (`image-set`, `src`, `image`,
 * `cross-fade`); `attr()` used as an address; a `<` outside a string. The output is written token by token from what the
 * tokenizer read (idents decoded and written again, comments as `/**\/`, strings and addresses quoted again), so the
 * browser reads exactly what was checked, and it never holds `<`, so it can sit in a `<style>` element.
 */
export interface CssIssue {
    code: string;
    message: string;
    line: number;
}

export interface CssOptions {
    /** The package folder the stylesheet lives in (`css`): `url()` paths are relative to it. */
    baseDir?: string;
    /** The built address of a package file (`assets/x.svg`), or null when the package has no such file. */
    resolve: (packagePath: string) => string | null;
}

const MAX_ERRORS = 50;
const FORBIDDEN_FUNCTIONS = new Set(['expression', 'image-set', 'src', 'image', 'cross-fade']);
const FORBIDDEN_PROPERTIES = new Set(['behavior', '-ms-behavior', '-moz-binding', 'progid']);
const DATA_IMAGE = /^data:image\/(?:png|jpe?g|gif|webp|avif|svg\+xml)[;,]/i;
const SCHEME = /^[A-Za-z][A-Za-z0-9+.-]*:/;
const WS = ' \t\r\n\f';

const isWs = (c: string): boolean => c !== '' && WS.includes(c);
const isDigit = (c: string): boolean => c >= '0' && c <= '9';
const isHex = (c: string): boolean => (c >= '0' && c <= '9') || (c >= 'a' && c <= 'f') || (c >= 'A' && c <= 'F');
const isNameStart = (c: string): boolean => (c >= 'a' && c <= 'z') || (c >= 'A' && c <= 'Z') || c === '_' || (c !== '' && c.charCodeAt(0) >= 0x80);
const isNameChar = (c: string): boolean => isNameStart(c) || isDigit(c) || c === '-';
const isNewline = (c: string): boolean => c === '\n' || c === '\r' || c === '\f';

/** The vendor prefix (`-webkit-`) taken off a function or property name. */
function unprefix(name: string): string {
    return name.replace(/^-(?:webkit|moz|ms|o|khtml)-/, '');
}

function escapeIdent(value: string, hash = false): string {
    let out = '';
    const chars = Array.from(value);
    chars.forEach((ch, i) => {
        const code = ch.codePointAt(0)!;
        if (isNameStart(ch) || (i > 0 && isNameChar(ch)) || (hash && isNameChar(ch))) {
            out += ch;
        } else if (!hash && ch === '-' && i === 0 && chars.length > 1 && !isDigit(chars[1])) {
            out += ch;
        } else if (isDigit(ch) || ch === '-') {
            out += '\\' + code.toString(16) + ' ';
        } else {
            out += '\\' + code.toString(16) + ' ';
        }
    });
    return out;
}

/** A CSS string literal for `value` (no `<`, so it can sit in a `<style>` element). */
export function cssQuote(value: string): string {
    let out = '"';
    for (const ch of value) {
        const code = ch.codePointAt(0)!;
        if (ch === '"' || ch === '\\') {
            out += '\\' + ch;
        } else if (ch === '<' || code < 0x20 || code === 0x7f) {
            out += '\\' + code.toString(16) + ' ';
        } else {
            out += ch;
        }
    }
    return out + '"';
}

/** Checks a stylesheet and rewrites it; `css` is only usable when `errors` is empty. */
export function processCss(input: string, options: CssOptions): { css: string; errors: CssIssue[] } {
    const errors: CssIssue[] = [];
    const out: string[] = [];
    const s = input.replace(/^\uFEFF/, '');
    const n = s.length;
    const lineStarts = [0];
    for (let k = 0; k < n; k++) {
        if (s[k] === '\n') {
            lineStarts.push(k + 1);
        }
    }
    const lineOf = (pos: number): number => {
        let lo = 0;
        let hi = lineStarts.length - 1;
        while (lo < hi) {
            const mid = (lo + hi + 1) >> 1;
            if (lineStarts[mid] <= pos) {
                lo = mid;
            } else {
                hi = mid - 1;
            }
        }
        return lo + 1;
    };
    const fail = (pos: number, code: string, message: string): void => {
        if (errors.length < MAX_ERRORS) {
            errors.push({ code, message, line: lineOf(pos) });
        }
    };
    const baseDir = (options.baseDir ?? 'css').replace(/^\/+|\/+$/g, '');

    for (let k = 0; k < n; k++) {
        const c = s.charCodeAt(k);
        if ((c < 0x20 && c !== 9 && c !== 10 && c !== 12 && c !== 13) || c === 0x7f) {
            fail(k, 'css_invalid_character', 'The stylesheet holds a control character.');
            return { css: '', errors };
        }
    }

    let i = 0;

    /** At a `\`: the escape's character and the index after it, or null when it is not an escape (a backslash and a line break). */
    const escapeAt = (p: number): { ch: string; next: number } | null => {
        if (s[p] !== '\\' || p + 1 >= n || isNewline(s[p + 1])) {
            return null;
        }
        if (isHex(s[p + 1])) {
            let q = p + 1;
            let hex = '';
            while (q < n && hex.length < 6 && isHex(s[q])) {
                hex += s[q++];
            }
            if (q < n && isWs(s[q])) {
                q += s[q] === '\r' && s[q + 1] === '\n' ? 2 : 1;
            }
            const cp = parseInt(hex, 16);
            return { ch: cp === 0 || cp > 0x10ffff || (cp >= 0xd800 && cp <= 0xdfff) ? '\uFFFD' : String.fromCodePoint(cp), next: q };
        }
        const cp = s.codePointAt(p + 1)!;
        return { ch: String.fromCodePoint(cp), next: p + 1 + (cp > 0xffff ? 2 : 1) };
    };
    const startsIdent = (p: number): boolean => {
        const c = s[p] ?? '';
        if (isNameStart(c)) {
            return true;
        }
        if (c === '\\') {
            return escapeAt(p) !== null;
        }
        if (c === '-') {
            const d = s[p + 1] ?? '';
            return isNameStart(d) || d === '-' || (d === '\\' && escapeAt(p + 1) !== null);
        }
        return false;
    };
    /** Reads name characters (with escapes) from `p`. */
    const readName = (p: number): { value: string; next: number } => {
        let value = '';
        while (p < n) {
            const ch = s[p];
            if (isNameChar(ch) || (ch !== undefined && ch.charCodeAt(0) >= 0xd800 && ch.charCodeAt(0) <= 0xdbff)) {
                value += ch;
                p++;
            } else if (ch === '\\') {
                const e = escapeAt(p);
                if (!e) {
                    break;
                }
                value += e.ch;
                p = e.next;
            } else {
                break;
            }
        }
        return { value, next: p };
    };
    /** Skips white space and comments from `p` (comments are not written). */
    const skipTrivia = (p: number): number => {
        while (p < n) {
            if (isWs(s[p])) {
                p++;
            } else if (s[p] === '/' && s[p + 1] === '*') {
                const end = s.indexOf('*/', p + 2);
                if (end === -1) {
                    return n;
                }
                p = end + 2;
            } else {
                break;
            }
        }
        return p;
    };
    /** A string starting at the quote at `p`. */
    const readString = (p: number): { value: string; next: number; ok: boolean } => {
        const quote = s[p];
        let q = p + 1;
        let value = '';
        while (q < n) {
            const ch = s[q];
            if (ch === quote) {
                return { value, next: q + 1, ok: true };
            }
            if (isNewline(ch)) {
                return { value, next: q, ok: false };
            }
            if (ch === '\\') {
                if (q + 1 >= n) {
                    return { value, next: n, ok: false };
                }
                if (isNewline(s[q + 1])) {
                    q += s[q + 1] === '\r' && s[q + 2] === '\n' ? 3 : 2;
                    continue;
                }
                const e = escapeAt(q)!;
                value += e.ch;
                q = e.next;
                continue;
            }
            value += ch;
            q++;
        }
        return { value, next: n, ok: false };
    };

    /** The address a `url()` holds: what is written in its place, or null after an error. */
    const checkUrl = (raw: string, at: number): string | null => {
        // what a URL parser does first: take off leading and trailing control characters and spaces, drop tabs and line breaks
        const value = raw.replace(/^[\u0000-\u0020]+|[\u0000-\u0020]+$/g, '').replace(/[\t\n\r]/g, '');
        if (value.startsWith('#') && /^#[A-Za-z][A-Za-z0-9_-]*$/.test(value)) {
            return value;
        }
        if (/^data:/i.test(value)) {
            if (DATA_IMAGE.test(value)) {
                return value;
            }
            fail(at, 'css_url_external', 'A data: address in a stylesheet must be a png, jpeg, gif, webp, avif or svg image.');
            return null;
        }
        if (value === '' || SCHEME.test(value) || value.startsWith('/') || value.startsWith('\\') || value.startsWith('?') || value.startsWith('#')) {
            fail(at, 'css_url_external', 'A url() may only name a file of the package (like ../assets/x.svg), a data: image or a #fragment.');
            return null;
        }
        const cut = value.search(/[?#]/);
        if (cut !== -1 && value[cut] === '?') {
            fail(at, 'css_url_external', 'A package address has no query string.');
            return null;
        }
        const pathPart = cut === -1 ? value : value.slice(0, cut);
        const fragment = cut === -1 ? '' : value.slice(cut);
        if (fragment !== '' && !/^#[A-Za-z0-9_-]{1,64}$/.test(fragment)) {
            fail(at, 'css_url_external', 'A package address may end in a #fragment only.');
            return null;
        }
        const parts = baseDir === '' ? [] : baseDir.split('/');
        for (const seg of pathPart.split('/')) {
            if (seg === '' || seg === '.') {
                continue;
            }
            if (seg === '..') {
                if (parts.length === 0) {
                    fail(at, 'css_url_external', 'A url() cannot leave the package.');
                    return null;
                }
                parts.pop();
            } else {
                parts.push(seg);
            }
        }
        const full = parts.join('/');
        if (!/^(?:assets\/[a-z0-9._/-]+|fonts\/[a-z0-9._-]+)$/.test(full) || full.includes('//')) {
            fail(at, 'css_url_external', `The address "${pathPart}" is not a file in assets/ or fonts/ of the package.`);
            return null;
        }
        const built = options.resolve(full);
        if (built === null) {
            fail(at, 'css_url_missing', `The package has no file ${full}.`);
            return null;
        }
        return built + fragment;
    };
    const writeUrl = (address: string): void => {
        out.push(`url(${cssQuote(cssUrl(address))})`);
    };

    // the open brackets: `(` (true for an `attr(` function), `[` and `{`; a stylesheet must close all it opens, and nothing else
    const open: Array<{ c: '(' | '[' | '{'; attr: boolean; at: number }> = [];
    let attrDepth = 0;
    // where the top level is: `start` (between rules), `at` (inside an at-rule that a `;` ends) or `rule` (inside a prelude, which a `;` does not end)
    let stmt: 'start' | 'at' | 'rule' = 'start';
    const OPENER: Record<string, string> = { ')': '(', ']': '[', '}': '{' };
    // the brackets are judged last, and only when nothing else is wrong: one mistake (a malformed url(...)) does not report twice
    let imbalance: { at: number; message: string } | null = null;
    const closeBracket = (c: string, at: number): void => {
        const top = open[open.length - 1];
        if (!top || top.c !== OPENER[c]) {
            imbalance ??= { at, message: `A ${c} closes nothing that this stylesheet opened: every {, [ and ( is closed in the same file.` };
            return;
        }
        open.pop();
        if (top.attr) {
            attrDepth--;
        }
    };

    while (i < n && errors.length < MAX_ERRORS) {
        const ch = s[i];
        if (stmt === 'start' && open.length === 0 && !isWs(ch) && !(ch === '/' && s[i + 1] === '*')) {
            stmt = ch === '@' ? 'at' : 'rule';
        }
        if (isWs(ch)) {
            let j = i;
            while (j < n && isWs(s[j])) {
                j++;
            }
            out.push(s.slice(i, j));
            i = j;
        } else if (ch === '/' && s[i + 1] === '*') {
            const end = s.indexOf('*/', i + 2);
            if (end === -1) {
                fail(i, 'css_unterminated_comment', 'A comment is never closed.');
                break;
            }
            out.push('/**/');
            i = end + 2;
        } else if (ch === '"' || ch === "'") {
            const str = readString(i);
            if (!str.ok) {
                fail(i, 'css_unterminated_string', 'A string is never closed.');
                i = str.next;
                continue;
            }
            out.push(cssQuote(str.value));
            i = str.next;
        } else if (ch === '@') {
            if (startsIdent(i + 1)) {
                const name = readName(i + 1);
                if (unprefix(name.value.toLowerCase()) === 'import') {
                    fail(i, 'css_import', '@import is not allowed: put everything in the package\'s own stylesheets.');
                }
                out.push('@' + escapeIdent(name.value));
                i = name.next;
            } else {
                out.push('@');
                i++;
            }
        } else if (ch === '#') {
            const name = readName(i + 1);
            out.push('#' + (name.value === '' ? '' : escapeIdent(name.value, true)));
            i = name.value === '' ? i + 1 : name.next;
        } else if (startsIdent(i)) {
            const name = readName(i);
            const lower = name.value.toLowerCase();
            const bare = unprefix(lower);
            if (s[name.next] === '(') {
                if (bare === 'url') {
                    // url( "..." ) or url(...): both end at the closing parenthesis
                    let p = name.next + 1;
                    const q = p;
                    while (p < n && isWs(s[p])) {
                        p++;
                    }
                    if (s[p] === '"' || s[p] === "'") {
                        const str = readString(p);
                        let r = skipTrivia(str.next);
                        if (!str.ok) {
                            fail(i, 'css_unterminated_string', 'A string is never closed.');
                            i = str.next;
                            continue;
                        }
                        if (s[r] !== ')') {
                            fail(i, 'css_bad_url', 'A url() holds one string and nothing else.');
                            const close = s.indexOf(')', r);
                            i = close === -1 ? n : close + 1;
                            continue;
                        }
                        const built = checkUrl(str.value, i);
                        if (built !== null) {
                            writeUrl(built);
                        }
                        r++;
                        i = r;
                    } else {
                        let value = '';
                        let bad = false;
                        let r = q;
                        let closed = false;
                        while (r < n) {
                            const d = s[r];
                            if (d === ')') {
                                closed = true;
                                r++;
                                break;
                            }
                            if (isWs(d)) {
                                const after = skipWs(s, r, n);
                                if (s[after] === ')') {
                                    r = after;
                                    continue;
                                }
                                bad = true;
                                r = after;
                                continue;
                            }
                            if (d === '"' || d === "'" || d === '(') {
                                bad = true;
                                r++;
                                continue;
                            }
                            if (d === '\\') {
                                const e = escapeAt(r);
                                if (!e) {
                                    bad = true;
                                    r++;
                                    continue;
                                }
                                value += e.ch;
                                r = e.next;
                                continue;
                            }
                            value += d;
                            r++;
                        }
                        if (!closed || bad) {
                            fail(i, 'css_bad_url', 'A url() is malformed: write the address in quotes, with nothing else inside the parentheses.');
                        } else {
                            const built = checkUrl(value, i);
                            if (built !== null) {
                                writeUrl(built);
                            }
                        }
                        i = r;
                    }
                    continue;
                }
                if (FORBIDDEN_FUNCTIONS.has(bare)) {
                    fail(i, bare === 'expression' ? 'css_expression' : 'css_forbidden_function', `${bare}() is not allowed.`);
                }
                open.push({ c: '(', attr: bare === 'attr', at: i });
                if (bare === 'attr') {
                    attrDepth++;
                }
                out.push(escapeIdent(name.value) + '(');
                i = name.next + 1;
            } else {
                if (attrDepth > 0 && bare === 'url') {
                    fail(i, 'css_forbidden_function', 'attr() cannot be used as an address.');
                }
                if ((FORBIDDEN_PROPERTIES.has(lower) || FORBIDDEN_PROPERTIES.has(bare)) && s[skipTrivia(name.next)] === ':') {
                    fail(i, 'css_behavior', `${lower} is not allowed.`);
                } else if (bare === 'progid' || bare === 'expression') {
                    fail(i, bare === 'expression' ? 'css_expression' : 'css_behavior', `${bare} is not allowed.`);
                }
                out.push(escapeIdent(name.value));
                i = name.next;
            }
        } else if (ch === '(' || ch === '[' || ch === '{') {
            open.push({ c: ch, attr: false, at: i });
            out.push(ch);
            i++;
        } else if (ch === ')' || ch === ']' || ch === '}') {
            closeBracket(ch, i);
            if (ch === '}' && open.length === 0) {
                stmt = 'start';
            }
            out.push(ch);
            i++;
        } else if (ch === ';') {
            if (open.length === 0 && stmt === 'at') {
                stmt = 'start';
            }
            out.push(ch);
            i++;
        } else if (isDigit(ch)) {
            let j = i;
            while (j < n && (isDigit(s[j]) || s[j] === '.')) {
                j++;
            }
            out.push(s.slice(i, j));
            i = j;
        } else if (ch === '<') {
            fail(i, 'css_invalid_character', 'A < can only be written inside a string.');
            i++;
        } else if (ch === '\\') {
            fail(i, 'css_invalid_character', 'A backslash that escapes nothing.');
            i++;
        } else {
            out.push(ch);
            i++;
        }
    }
    if (errors.length === 0 && imbalance) {
        fail((imbalance as { at: number }).at, 'css_unbalanced', (imbalance as { message: string }).message);
    } else if (errors.length === 0 && open.length > 0) {
        const top = open[open.length - 1];
        fail(top.at, 'css_unbalanced', `A ${top.c} is never closed: every {, [ and ( is closed in the same file, so one stylesheet cannot change the next one.`);
    }
    if (errors.length === 0) {
        // the top level must be between rules: a prelude left open (an at-rule without its block or `;`, a selector, a lone `;`) would
        // swallow the first rule of the next stylesheet when the two are put in one <style> (the preview)
        if (stmt !== 'start') {
            fail(Math.max(0, n - 1), 'css_unfinished', 'A stylesheet ends after a rule ({...}) or an at-rule statement (@layer a;): this one ends inside a selector, an at-rule or a lone ;, which would swallow the first rule of the next stylesheet.');
        }
    }
    return { css: errors.length === 0 ? out.join('') : '', errors };
}

function skipWs(s: string, p: number, n: number): number {
    while (p < n && isWs(s[p])) {
        p++;
    }
    return p;
}
