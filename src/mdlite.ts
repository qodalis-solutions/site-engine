// Reference implementation of `renderMarkdownLite`: the small Markdown dialect for values of collections. Pure, no
// dependency. It emits only its own tags and escapes everything else. Vectors: vectors/markdown-lite.json.

// `{` is escaped too, so a value can never hold a token even if the output were filled again.
const ESC: Record<string, string> = { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;', '{': '&#123;' };
const esc = (s: string): string => s.replace(/[&<>"'{]/g, (c) => ESC[c]);

/** http(s) and root-relative addresses (not `//`, not `/\`), and mailto when `mail`; no space, control character or backslash. */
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
    const m = /^(https?:\/\/|mailto:)/i.exec(u);
    return m !== null && u.length > m[0].length && (mail || m[0].toLowerCase() !== 'mailto:');
}

const ESCAPABLE = '\\`*[]()!#_>~';
const IMAGE = /!\[([^\]\n]*)\]\(([^)\u0000-\u0020\u007f]*)\)/y;
const LINK = /\[([^\]\n]*)\]\(([^)\u0000-\u0020\u007f]*)\)/y;

function inline(s: string, depth: number, links: boolean): string {
    let out = '';
    let i = 0;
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
            IMAGE.lastIndex = i;
            const m = IMAGE.exec(s);
            if (m && isLiteUrl(m[2], false)) {
                out += `<img src="${esc(m[2])}" alt="${esc(m[1])}" loading="lazy" decoding="async">`;
                i += m[0].length;
            } else if (m) {
                out += esc(m[0]);
                i += m[0].length;
            } else {
                out += '!';
                i++;
            }
        } else if (c === '[' && links) {
            LINK.lastIndex = i;
            const m = LINK.exec(s);
            if (m && m[1] !== '' && isLiteUrl(m[2], true)) {
                const external = /^https?:/i.test(m[2]);
                out += `<a href="${esc(m[2])}"${external ? ' rel="noopener"' : ''}>${inline(m[1], depth + 1, false)}</a>`;
                i += m[0].length;
            } else if (m) {
                out += esc(m[0]);
                i += m[0].length;
            } else {
                out += '[';
                i++;
            }
        } else {
            out += esc(c);
            i++;
        }
    }
    return out;
}

const trimLine = (s: string): string => s.replace(/^[ \t]+|[ \t]+$/g, '');
const FENCE = /^```/;
const HEADING = /^(#{1,6}) +(\S.*)$/;
const RULE = /^(?:-{3,}|\*{3,}|_{3,})[ \t]*$/;
const BULLET = /^[-*+] (.*)$/;
const ORDERED = /^\d{1,9}\. (.*)$/;
const blank = (l: string): boolean => /^[ \t]*$/.test(l);
const startsBlock = (l: string): boolean =>
    FENCE.test(l) || HEADING.test(l) || RULE.test(l) || l.charAt(0) === '>' || BULLET.test(l) || ORDERED.test(l);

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
    const lines = (typeof text === 'string' ? text : '').replace(/\r\n?/g, '\n').split('\n');
    let out = '';
    let i = 0;
    while (i < lines.length) {
        const line = lines[i];
        if (blank(line)) {
            i++;
        } else if (FENCE.test(line)) {
            const body: string[] = [];
            i++;
            while (i < lines.length && !/^```[ \t]*$/.test(lines[i])) {
                body.push(lines[i++]);
            }
            i++;
            out += `<pre><code>${esc(body.join('\n'))}</code></pre>`;
        } else if (HEADING.test(line)) {
            const m = HEADING.exec(line) as RegExpExecArray;
            const level = Math.min(m[1].length + 1, 6);
            out += `<h${level}>${inline(trimLine(m[2]), 0, true)}</h${level}>`;
            i++;
        } else if (RULE.test(line)) {
            out += '<hr>';
            i++;
        } else if (line.charAt(0) === '>') {
            const paras: string[][] = [[]];
            while (i < lines.length && lines[i].charAt(0) === '>') {
                const inner = lines[i].slice(lines[i].charAt(1) === ' ' ? 2 : 1);
                if (blank(inner)) {
                    paras.push([]);
                } else {
                    paras[paras.length - 1].push(trimLine(inner));
                }
                i++;
            }
            out += `<blockquote>${paras.filter((p) => p.length > 0).map((p) => `<p>${inline(p.join('\n'), 0, true)}</p>`).join('')}</blockquote>`;
        } else if (BULLET.test(line) || ORDERED.test(line)) {
            const re = BULLET.test(line) ? BULLET : ORDERED;
            const tag = re === BULLET ? 'ul' : 'ol';
            let items = '';
            while (i < lines.length && re.test(lines[i])) {
                items += `<li>${inline(trimLine((re.exec(lines[i]) as RegExpExecArray)[1]), 0, true)}</li>`;
                i++;
            }
            out += `<${tag}>${items}</${tag}>`;
        } else {
            const para: string[] = [];
            while (i < lines.length && !blank(lines[i]) && (para.length === 0 || !startsBlock(lines[i]))) {
                para.push(trimLine(lines[i++]));
            }
            out += `<p>${inline(para.join('\n'), 0, true)}</p>`;
        }
    }
    return out;
}
