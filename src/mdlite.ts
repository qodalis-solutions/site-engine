import { scrub } from './scrub';

// Reference implementation of `renderMarkdownLite`: the small Markdown dialect for values of collections. Pure, no
// dependency. It emits only its own tags and escapes everything else. Vectors: vectors/markdown-lite.json.

// `{` is escaped too, so a value can never hold a token even if the output were filled again.
const ESC: Record<string, string> = { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;', '{': '&#123;' };
const esc = (s: string): string => s.replace(/[&<>"'{]/g, (c) => ESC[c]);

/** True when `u` starts with `prefix`, comparing ASCII letters without case (only A-Z fold to a-z; no other character equals a letter). */
function startsAscii(u: string, prefix: string): boolean {
    if (u.length < prefix.length) {
        return false;
    }
    for (let i = 0; i < prefix.length; i++) {
        let c = u.charCodeAt(i);
        if (c >= 0x41 && c <= 0x5a) {
            c += 32;
        }
        if (c !== prefix.charCodeAt(i)) {
            return false;
        }
    }
    return true;
}

/** http(s) and root-relative addresses (not `//`, not `/\`), and mailto when `mail`; no space, control character or backslash. The schemes are matched without case, ASCII letters only. */
export function isLiteUrl(u: string, mail: boolean): boolean {
    for (let i = 0; i < u.length; i++) {
        const c = u.charCodeAt(i);
        if (c <= 0x20 || c === 0x7f || c === 0x5c) {
            return false;
        }
    }
    if (u.charAt(0) === '/') {
        return u.charAt(1) !== '/';
    }
    for (const prefix of mail ? ['http://', 'https://', 'mailto:'] : ['http://', 'https://']) {
        if (startsAscii(u, prefix)) {
            return u.length > prefix.length;
        }
    }
    return false;
}

const ESCAPABLE = '\\`*[]()!#_>~';

/** The index of the first stop character at or after `p` (or the length), remembering the last answer: asking for growing positions scans the text once in all. */
function stopper(s: string, isStop: (c: number) => boolean): (p: number) => number {
    let from = -1;
    let stop = -1;
    return (p) => {
        if (from !== -1 && p >= from && p <= stop) {
            return stop;
        }
        let i = p;
        while (i < s.length && !isStop(s.charCodeAt(i))) {
            i++;
        }
        from = p;
        stop = i;
        return i;
    };
}

/** `[label](url)` at `at` (the `[`): where the label ends (the `]`) and the address ends (the `)`), or null. Label: no `]` and no line feed; address: no `)`, no character at or below U+0020, no U+007F. */
type Span = { labelEnd: number; urlEnd: number };

function inline(s: string, depth: number, links: boolean): string {
    let out = '';
    let i = 0;
    const labelStop = stopper(s, (c) => c === 0x5d || c === 0x0a);
    const urlStop = stopper(s, (c) => c === 0x29 || c <= 0x20 || c === 0x7f);
    const span = (open: number): Span | null => {
        const le = labelStop(open + 1);
        if (s.charAt(le) !== ']' || s.charAt(le + 1) !== '(') {
            return null;
        }
        const ue = urlStop(le + 2);
        return s.charAt(ue) === ')' ? { labelEnd: le, urlEnd: ue } : null;
    };
    while (i < s.length) {
        const c = s.charAt(i);
        if (c === '\\' && i + 1 < s.length && ESCAPABLE.includes(s.charAt(i + 1))) {
            out += esc(s.charAt(i + 1));
            i += 2;
        } else if (c === '`') {
            const j = s.indexOf('`', i + 1);
            if (j > i + 1) {
                out += `<code>${esc(s.slice(i + 1, j))}</code>`;
                i = j + 1;
            } else {
                out += '`';
                i++;
            }
        } else if (c === '*' && s.charAt(i + 1) === '*') {
            const j = s.indexOf('**', i + 2);
            if (depth < 3 && j > i + 2 && s.charAt(i + 2) !== ' ' && s.charAt(j - 1) !== ' ') {
                out += `<strong>${inline(s.slice(i + 2, j), depth + 1, links)}</strong>`;
                i = j + 2;
            } else {
                out += '**';
                i += 2;
            }
        } else if (c === '*') {
            const j = s.indexOf('*', i + 1);
            if (depth < 3 && j > i + 1 && s.charAt(i + 1) !== ' ' && s.charAt(j - 1) !== ' ') {
                out += `<em>${inline(s.slice(i + 1, j), depth + 1, links)}</em>`;
                i = j + 1;
            } else {
                out += '*';
                i++;
            }
        } else if (c === '!' && s.charAt(i + 1) === '[') {
            const m = span(i + 1);
            if (m && isLiteUrl(s.slice(m.labelEnd + 2, m.urlEnd), false)) {
                out += `<img src="${esc(s.slice(m.labelEnd + 2, m.urlEnd))}" alt="${esc(s.slice(i + 2, m.labelEnd))}" loading="lazy" decoding="async">`;
                i = m.urlEnd + 1;
            } else if (m) {
                out += esc(s.slice(i, m.urlEnd + 1));
                i = m.urlEnd + 1;
            } else {
                out += '!';
                i++;
            }
        } else if (c === '[' && links) {
            const m = span(i);
            const url = m ? s.slice(m.labelEnd + 2, m.urlEnd) : '';
            if (m && m.labelEnd > i + 1 && isLiteUrl(url, true)) {
                const external = startsAscii(url, 'http:') || startsAscii(url, 'https:');
                out += `<a href="${esc(url)}"${external ? ' rel="noopener"' : ''}>${inline(s.slice(i + 1, m.labelEnd), depth + 1, false)}</a>`;
                i = m.urlEnd + 1;
            } else if (m) {
                out += esc(s.slice(i, m.urlEnd + 1));
                i = m.urlEnd + 1;
            } else {
                out += '[';
                i++;
            }
        } else {
            // A run of characters that start nothing, escaped at once.
            let j = i + 1;
            while (j < s.length && !'\\`*!['.includes(s.charAt(j))) {
                j++;
            }
            out += esc(s.slice(i, j));
            i = j;
        }
    }
    return out;
}

const isBlank = (c: string): boolean => c === ' ' || c === '\t';
/** Cuts spaces and tabs (U+0020, U+0009 only) from both ends: two plain loops. */
function trimLine(s: string): string {
    let a = 0;
    let b = s.length;
    while (a < b && isBlank(s.charAt(a))) {
        a++;
    }
    while (b > a && isBlank(s.charAt(b - 1))) {
        b--;
    }
    return s.slice(a, b);
}
const allBlank = (l: string): boolean => {
    for (let i = 0; i < l.length; i++) {
        if (!isBlank(l.charAt(i))) {
            return false;
        }
    }
    return true;
};
const isFence = (l: string): boolean => l.startsWith('```');
const isFenceEnd = (l: string): boolean => isFence(l) && allBlank(l.slice(3));

/** `#`..`######`, one or more spaces, then a character that is not a space, a tab or a line feed: the level (1-6) and the rest of the line. */
function headingOf(l: string): { level: number; text: string } | null {
    let n = 0;
    while (l.charAt(n) === '#') {
        n++;
    }
    let k = n;
    while (l.charAt(k) === ' ') {
        k++;
    }
    if (n < 1 || n > 6 || k === n || k >= l.length || isBlank(l.charAt(k))) {
        return null;
    }
    return { level: n, text: l.slice(k) };
}

/** Three or more of `-`, `*` or `_` (one kind) and nothing else but spaces and tabs. */
function isRule(l: string): boolean {
    const c = l.charAt(0);
    if (c !== '-' && c !== '*' && c !== '_') {
        return false;
    }
    let n = 0;
    while (l.charAt(n) === c) {
        n++;
    }
    return n >= 3 && allBlank(l.slice(n));
}

/** `- `, `* ` or `+ `: the rest of the line. */
const bulletOf = (l: string): string | null => ((l.charAt(0) === '-' || l.charAt(0) === '*' || l.charAt(0) === '+') && l.charAt(1) === ' ' ? l.slice(2) : null);

/** One to nine ASCII digits, `.`, a space: the rest of the line. */
function orderedOf(l: string): string | null {
    let n = 0;
    while (n < l.length && l.charCodeAt(n) >= 0x30 && l.charCodeAt(n) <= 0x39) {
        n++;
    }
    return n >= 1 && n <= 9 && l.charAt(n) === '.' && l.charAt(n + 1) === ' ' ? l.slice(n + 2) : null;
}

const startsBlock = (l: string): boolean =>
    isFence(l) || headingOf(l) !== null || isRule(l) || l.charAt(0) === '>' || bulletOf(l) !== null || orderedOf(l) !== null;

/**
 * Markdown-lite to HTML. Blocks (no separator between them): paragraphs (a line break inside stays a line break
 * in the text), headings `#`..`######` (as h2..h6: the page has the h1), `---` `***` `___` rules, `>` quotes
 * (paragraphs only), bullet lists (`- `, `* `, `+ `) and numbered lists (`1. `) with one-line items and no
 * nesting, fenced code (``` ... ```, unterminated: to the end). Inline: `code`, `**strong**`, `*em*`,
 * `[label](url)` (http, https, mailto, root-relative; a label cannot hold another link), `![alt](url)`
 * (http, https, root-relative) and `\` before one of ``\`*[]()!#_>~`` for the literal character. Anything else, raw
 * HTML included, is escaped text; a link or image with a refused address stays as escaped text.
 */
export function renderMarkdownLite(text: string): string {
    const lines = scrub(typeof text === 'string' ? text : '').replace(/\r\n?/g, '\n').split('\n');
    let out = '';
    let i = 0;
    while (i < lines.length) {
        const line = lines[i];
        const head = headingOf(line);
        if (allBlank(line)) {
            i++;
        } else if (isFence(line)) {
            const body: string[] = [];
            i++;
            while (i < lines.length && !isFenceEnd(lines[i])) {
                body.push(lines[i++]);
            }
            i++;
            out += `<pre><code>${esc(body.join('\n'))}</code></pre>`;
        } else if (head) {
            const level = Math.min(head.level + 1, 6);
            out += `<h${level}>${inline(trimLine(head.text), 0, true)}</h${level}>`;
            i++;
        } else if (isRule(line)) {
            out += '<hr>';
            i++;
        } else if (line.charAt(0) === '>') {
            const paras: string[][] = [[]];
            while (i < lines.length && lines[i].charAt(0) === '>') {
                const inner = lines[i].slice(lines[i].charAt(1) === ' ' ? 2 : 1);
                if (allBlank(inner)) {
                    paras.push([]);
                } else {
                    paras[paras.length - 1].push(trimLine(inner));
                }
                i++;
            }
            out += `<blockquote>${paras.filter((p) => p.length > 0).map((p) => `<p>${inline(p.join('\n'), 0, true)}</p>`).join('')}</blockquote>`;
        } else if (bulletOf(line) !== null || orderedOf(line) !== null) {
            const of = bulletOf(line) !== null ? bulletOf : orderedOf;
            const tag = of === bulletOf ? 'ul' : 'ol';
            let items = '';
            for (let item = of(lines[i]); i < lines.length && item !== null; item = i < lines.length ? of(lines[i]) : null) {
                items += `<li>${inline(trimLine(item), 0, true)}</li>`;
                i++;
            }
            out += `<${tag}>${items}</${tag}>`;
        } else {
            const para: string[] = [];
            while (i < lines.length && !allBlank(lines[i]) && (para.length === 0 || !startsBlock(lines[i]))) {
                para.push(trimLine(lines[i++]));
            }
            out += `<p>${inline(para.join('\n'), 0, true)}</p>`;
        }
    }
    return out;
}
