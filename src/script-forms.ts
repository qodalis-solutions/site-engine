/**
 * What a built page may hold that runs or loads code, for the servers that do not render (Python, .NET) and for Node: one
 * left-to-right pass over the characters of the page. It is the same algorithm in every language; the README (section "Checking a
 * built page") is its specification and `vectors/site-theme/script-forms.json` its test.
 *
 * Case folding is ASCII only (`A-Z` become `a-z`, nothing else changes). White space is tab, line feed, form feed, carriage
 * return and space. Nothing is skipped on purpose: comments, raw text (`<style>`, `<textarea>`, `<title>`), CDATA and the content
 * of `<svg>` are scanned like any other text, so a tag cannot hide where this pass and a browser disagree about the state.
 *
 *  1. Look for `<`. A tag starts at a `<` followed by an ASCII letter; an end tag at `</` followed by an ASCII letter. Any other
 *     `<` is not special. (`<!--`, `<![CDATA[`, `<?` are not special either: what follows them is scanned.)
 *  2. An end tag: its name is read up to white space, `/` or `>`. `</script` is refused. Nothing else is looked at, and the scan
 *     continues right after `</`.
 *  3. A start tag is read the way a browser reads it: the name up to white space, `/` or `>`; then attributes: white space is
 *     skipped, a `/` that is not followed by `>` is skipped, `/>` or `>` ends the tag; an attribute name is `[A-Za-z_:][A-Za-z0-9_:.-]*`
 *     (anything else is refused), then optional white space and `=` and optional white space and a value: in `"` or `'` up to the
 *     same quote, or unquoted up to white space or `>`. A value holds no `<`, and an unquoted value no quote, `=`, backquote and
 *     is not empty. A tag that is not closed before the end is refused. The scan continues after the `>`.
 *  4. Refused elements: `base`, `frame`, `frameset`, `object`, `embed`, `applet`, `portal`, `fencedframe`, `xmp`,
 *     `noembed`, `noframes`, `noscript`, `plaintext`, `handler`, and the SVG animation elements `set`, `animate`, `animatemotion`,
 *     `animatetransform`, `discard`; `iframe` unless its `src` is exactly `https://www.youtube-nocookie.com/embed/<11 characters of A-Za-z0-9_->` or `https://player.vimeo.com/video/<1 to 12 digits>` (what the video block writes); `meta` with an `http-equiv` attribute; `link` whose `rel` (split on white space) holds
 *     `import` or `modulepreload`, or holds `preload` while `as` is `script`.
 *  5. Refused attributes, on any element: a name that starts with `on`, and `srcdoc`.
 *  6. URL attributes (`href src srcset action formaction poster data cite background longdesc ping manifest codebase usemap icon
 *     dynsrc lowsrc xlink:href`): the value is decoded (numeric references; `&amp; &lt; &gt; &quot; &apos;`; any other `&` followed by a
 *     letter is refused), every character up to U+0020 and U+007F is removed, the rest folded to lower case; it is refused when it
 *     starts with `javascript:` or `vbscript:`, or with `data:` that is not followed by `image/`. For `srcset` every part between
 *     commas and white space is checked.
 *  7. `<script>` is allowed only as the exact form `<script src="A" defer></script>`: the tag has no `/`, only the attributes `src`
 *     (once; its value is exactly one of the allowed addresses) and `defer` (once, required; no value, or an empty one), and the next nine
 *     characters are `</script>` (any ASCII case), nothing between. The scan continues after them.
 *
 * The result does not depend on the order of `allowed`.
 */
const ADDRESS = /^(?:\/[a-z0-9][a-z0-9-]{0,62}){0,3}\/assets\/(?:theme|pack\.[a-z][a-z0-9-]{1,39})\.[0-9a-f]{16,64}\.js$/;

export interface ScriptCheck {
    ok: boolean;
    /** `script_not_allowed`, `markup_not_allowed` or `invalid_script_address`. */
    code?: string;
    message?: string;
    /** The allowed scripts the page links, in the order of the page. */
    scripts: string[];
}

const REFUSED_ELEMENTS = new Set([
    'base', 'frame', 'frameset', 'object', 'embed', 'applet', 'portal', 'fencedframe', 'xmp', 'noembed', 'noframes', 'noscript', 'plaintext', 'handler',
    'set', 'animate', 'animatemotion', 'animatetransform', 'discard',
]);
const URL_ATTRIBUTES = new Set(['href', 'src', 'srcset', 'action', 'formaction', 'poster', 'data', 'cite', 'background', 'longdesc', 'ping', 'manifest', 'codebase', 'usemap', 'icon', 'dynsrc', 'lowsrc', 'xlink:href']);
const NAMED: Record<string, string> = { amp: '&', lt: '<', gt: '>', quot: '"', apos: "'" };

const isLetter = (c: string): boolean => (c >= 'a' && c <= 'z') || (c >= 'A' && c <= 'Z');
const isDigit = (c: string): boolean => c >= '0' && c <= '9';
const isWs = (c: string): boolean => c === ' ' || c === '\t' || c === '\n' || c === '\f' || c === '\r';

function lower(s: string): string {
    let out = '';
    for (let i = 0; i < s.length; i++) {
        const c = s.charCodeAt(i);
        out += c >= 65 && c <= 90 ? String.fromCharCode(c + 32) : s[i];
    }
    return out;
}

class Refusal extends Error {
    constructor(
        readonly code: 'script_not_allowed' | 'markup_not_allowed',
        message: string,
    ) {
        super(message);
    }
}

interface Attribute {
    name: string;
    /** null: written without a value. */
    value: string | null;
}
interface StartTag {
    name: string;
    attributes: Attribute[];
    slash: boolean;
    end: number;
}

/** Reads the start tag at `i` (a `<` and a letter). Throws a Refusal for what cannot be read. */
function readStartTag(html: string, i: number): StartTag {
    const n = html.length;
    let j = i + 1;
    while (j < n && !isWs(html[j]) && html[j] !== '/' && html[j] !== '>') {
        j++;
    }
    const name = lower(html.slice(i + 1, j));
    const attributes: Attribute[] = [];
    let slash = false;
    for (;;) {
        while (j < n && isWs(html[j])) {
            j++;
        }
        if (j >= n) {
            throw new Refusal('markup_not_allowed', `The tag <${name.slice(0, 30)} is never closed.`);
        }
        const c = html[j];
        if (c === '>') {
            return { name, attributes, slash, end: j + 1 };
        }
        if (c === '/') {
            slash = true;
            j++;
            continue;
        }
        const start = j;
        if (!(isLetter(c) || c === '_' || c === ':')) {
            throw new Refusal('markup_not_allowed', `An attribute of <${name.slice(0, 30)}> has a name that is not plain.`);
        }
        j++;
        while (j < n && (isLetter(html[j]) || isDigit(html[j]) || html[j] === '_' || html[j] === ':' || html[j] === '.' || html[j] === '-')) {
            j++;
        }
        if (j < n && !isWs(html[j]) && html[j] !== '/' && html[j] !== '>' && html[j] !== '=') {
            throw new Refusal('markup_not_allowed', `An attribute of <${name.slice(0, 30)}> has a name that is not plain.`);
        }
        const attr = lower(html.slice(start, j));
        let k = j;
        while (k < n && isWs(html[k])) {
            k++;
        }
        if (html[k] !== '=') {
            attributes.push({ name: attr, value: null });
            continue;
        }
        k++;
        while (k < n && isWs(html[k])) {
            k++;
        }
        const q = html[k];
        let value: string;
        if (q === '"' || q === "'") {
            const close = html.indexOf(q, k + 1);
            if (close === -1) {
                throw new Refusal('markup_not_allowed', `The tag <${name.slice(0, 30)} is never closed.`);
            }
            value = html.slice(k + 1, close);
            j = close + 1;
        } else {
            let m = k;
            while (m < n && !isWs(html[m]) && html[m] !== '>') {
                if (html[m] === '"' || html[m] === "'" || html[m] === '=' || html[m] === '`') {
                    throw new Refusal('markup_not_allowed', `An attribute value of <${name.slice(0, 30)} has a quote or = in it and is not quoted.`);
                }
                m++;
            }
            if (m === k) {
                throw new Refusal('markup_not_allowed', `An attribute of <${name.slice(0, 30)} has no value after the =.`);
            }
            value = html.slice(k, m);
            j = m;
        }
        if (value.includes('<')) {
            throw new Refusal('markup_not_allowed', `An attribute value of <${name.slice(0, 30)} holds a < (the engine writes &lt;).`);
        }
        attributes.push({ name: attr, value });
    }
}

/** The value of a URL attribute as a browser sees the address: references decoded, characters up to U+0020 and U+007F removed, lower case. */
function addressOf(value: string): string {
    let out = '';
    let i = 0;
    const n = value.length;
    while (i < n) {
        const c = value[i];
        if (c !== '&') {
            out += c;
            i++;
            continue;
        }
        const next = value[i + 1] ?? '';
        if (next === '#') {
            const hex = value[i + 2] === 'x' || value[i + 2] === 'X';
            let j = i + (hex ? 3 : 2);
            const from = j;
            while (j < n && (isDigit(value[j]) || (hex && /[a-fA-F]/.test(value[j])))) {
                j++;
            }
            if (j === from) {
                out += '&';
                i++;
                continue;
            }
            const cp = parseInt(value.slice(from, j), hex ? 16 : 10);
            out += cp === 0 || cp > 0x10ffff || (cp >= 0xd800 && cp <= 0xdfff) ? '\uFFFD' : String.fromCodePoint(cp);
            i = value[j] === ';' ? j + 1 : j;
        } else if (isLetter(next)) {
            let j = i + 1;
            while (j < n && (isLetter(value[j]) || isDigit(value[j]))) {
                j++;
            }
            const name = value.slice(i + 1, j);
            if (value[j] === ';' && Object.prototype.hasOwnProperty.call(NAMED, name)) {
                out += NAMED[name];
                i = j + 1;
            } else {
                throw new Refusal('script_not_allowed', `An address holds the character reference &${name.slice(0, 20)}, which the check cannot read: write it plainly.`);
            }
        } else {
            out += '&';
            i++;
        }
    }
    let plain = '';
    for (let k = 0; k < out.length; k++) {
        const code = out.charCodeAt(k);
        if (code > 0x20 && code !== 0x7f) {
            plain += out[k];
        }
    }
    return lower(plain);
}

/** `data:image/...` is a picture only where a picture is loaded: the `src` and `srcset` of `img` and `source`. */
function checkAddress(value: string, tag: string, attr: string): void {
    const a = addressOf(value);
    const picture = (tag === 'img' || tag === 'source') && (attr === 'src' || attr === 'srcset');
    if (a.startsWith('javascript:') || a.startsWith('vbscript:') || (a.startsWith('data:') && !(picture && a.startsWith('data:image/')))) {
        throw new Refusal('script_not_allowed', 'An address runs script or is a page of its own (javascript:, vbscript:, data:).');
    }
}

/** The only frames the engine writes (the `video` block): the privacy-friendly embed of YouTube or the player of Vimeo, by id. */
const EMBED = /^https:\/\/(?:www\.youtube-nocookie\.com\/embed\/[A-Za-z0-9_-]{11}|player\.vimeo\.com\/video\/[0-9]{1,12})$/;

function checkTag(tag: StartTag): void {
    if (tag.name === 'iframe') {
        const src = tag.attributes.find((a) => a.name === 'src')?.value;
        if (typeof src !== 'string' || !EMBED.test(src)) {
            throw new Refusal('markup_not_allowed', 'An <iframe> is only allowed for the embed of a YouTube or Vimeo video (the video block).');
        }
    }
    if (REFUSED_ELEMENTS.has(tag.name)) {
        throw new Refusal('markup_not_allowed', `The element <${tag.name}> is not allowed in a built page.`);
    }
    for (const a of tag.attributes) {
        if (a.name.startsWith('on')) {
            throw new Refusal('script_not_allowed', `The attribute ${a.name} is an event handler.`);
        }
        if (a.name === 'srcdoc') {
            throw new Refusal('markup_not_allowed', 'The attribute srcdoc is not allowed.');
        }
        if (URL_ATTRIBUTES.has(a.name) && a.value !== null) {
            if (a.name === 'srcset') {
                let part = '';
                for (const ch of `${a.value},`) {
                    if (ch === ',' || isWs(ch)) {
                        if (part !== '') {
                            checkAddress(part, tag.name, a.name);
                            part = '';
                        }
                    } else {
                        part += ch;
                    }
                }
            } else {
                checkAddress(a.value, tag.name, a.name);
            }
        }
    }
    const get = (name: string): string | null | undefined => tag.attributes.find((a) => a.name === name)?.value;
    if (tag.name === 'meta' && tag.attributes.some((a) => a.name === 'http-equiv')) {
        throw new Refusal('markup_not_allowed', '<meta http-equiv> is not allowed in a built page.');
    }
    if (tag.name === 'link') {
        const rel = lower(get('rel') ?? '').split(/[ \t\n\f\r]+/);
        if (rel.includes('import') || rel.includes('modulepreload') || (rel.includes('preload') && lower(get('as') ?? '') === 'script')) {
            throw new Refusal('markup_not_allowed', 'A <link> that loads a script or an import is not allowed in a built page.');
        }
    }
}

/** `allowed`: the addresses of the scripts of the version (`/site/assets/theme.0123456789abcdef0123.js`). */
export function checkBuiltScripts(html: string, allowed: Iterable<string>): ScriptCheck {
    return scanBuilt(html, allowed, true);
}

/** The same scan; `strictAddresses` false lets the allowed addresses be any (a preview's, given by its host). */
export function scanBuilt(html: string, allowed: Iterable<string>, strictAddresses: boolean): ScriptCheck {
    const addresses = new Set(allowed);
    for (const a of addresses) {
        if (strictAddresses && !ADDRESS.test(a)) {
            return { ok: false, code: 'invalid_script_address', message: `${a} is not the address of a theme or pack script.`, scripts: [] };
        }
    }
    const scripts: string[] = [];
    try {
        let i = html.indexOf('<');
        while (i !== -1) {
            const c = html[i + 1] ?? '';
            if (isLetter(c)) {
                const tag = readStartTag(html, i);
                checkTag(tag);
                if (tag.name === 'script') {
                    const src = tag.attributes.filter((a) => a.name === 'src');
                    const defer = tag.attributes.filter((a) => a.name === 'defer');
                    const ok =
                        !tag.slash &&
                        src.length === 1 &&
                        src[0].value !== null &&
                        addresses.has(src[0].value) &&
                        defer.length === 1 &&
                        (defer[0].value === null || defer[0].value === '') &&
                        tag.attributes.length === src.length + defer.length &&
                        lower(html.slice(tag.end, tag.end + 9)) === '</script>';
                    if (!ok) {
                        throw new Refusal('script_not_allowed', 'The page holds a script that is not a linked script of its theme or plugins.');
                    }
                    scripts.push(src[0].value as string);
                    i = html.indexOf('<', tag.end + 9);
                } else {
                    i = html.indexOf('<', tag.end);
                }
            } else if (c === '/' && isLetter(html[i + 2] ?? '')) {
                let j = i + 2;
                while (j < html.length && !isWs(html[j]) && html[j] !== '/' && html[j] !== '>') {
                    j++;
                }
                if (lower(html.slice(i + 2, j)) === 'script') {
                    throw new Refusal('script_not_allowed', 'The page holds a script that is not a linked script of its theme or plugins.');
                }
                i = html.indexOf('<', i + 2);
            } else {
                i = html.indexOf('<', i + 1);
            }
        }
    } catch (e) {
        if (e instanceof Refusal) {
            return { ok: false, code: e.code, message: e.message, scripts };
        }
        throw e;
    }
    return { ok: true, scripts };
}

const VOID = new Set(['area', 'base', 'br', 'col', 'embed', 'hr', 'img', 'input', 'link', 'meta', 'param', 'source', 'track', 'wbr']);
const OPTIONAL_END = new Set(['p', 'li', 'dt', 'dd', 'tr', 'td', 'th', 'thead', 'tbody', 'tfoot', 'option', 'optgroup', 'colgroup', 'caption', 'rt', 'rp']);
const TEXT_ELEMENTS = new Set(['textarea', 'title']);
const MARKER = /^<!--\/?qs:/;

/**
 * The output of one own block, `<div ...>...</div>`, re-read with the tokenizer of `checkBuiltScripts`: it must be one balanced
 * element (the wrapper the engine wrote, closed once, at the very end), with no comment but the engine's `<!--qs:...-->` markers.
 * One linear pass. Returns the problem, or null.
 */
export function checkBlockMarkup(html: string): string | null {
    const stack: string[] = [];
    let i = html.indexOf('<');
    let first = true;
    try {
        while (i !== -1) {
            const c = html[i + 1] ?? '';
            if (first && !(c === 'd' && html.startsWith('<div', i) && /[\s>/]/.test(html[i + 4] ?? ''))) {
                return 'the output does not start with the wrapper <div>';
            }
            if (isLetter(c)) {
                const tag = readStartTag(html, i);
                if (!VOID.has(tag.name)) {
                    if (tag.slash) {
                        return `<${tag.name}/> is not a self-closing element`;
                    }
                    stack.push(tag.name);
                    first = false;
                    if (TEXT_ELEMENTS.has(tag.name)) {
                        const close = new RegExp(`</${tag.name}(?=[\\s/>])`, 'i').exec(html.slice(tag.end));
                        if (!close) {
                            return `<${tag.name}> is never closed`;
                        }
                        i = html.indexOf('<', tag.end + close.index);
                        continue;
                    }
                }
                first = false;
                i = html.indexOf('<', tag.end);
            } else if (c === '/' && isLetter(html[i + 2] ?? '')) {
                let j = i + 2;
                while (j < html.length && !isWs(html[j]) && html[j] !== '/' && html[j] !== '>') {
                    j++;
                }
                const name = lower(html.slice(i + 2, j));
                while (j < html.length && isWs(html[j])) {
                    j++;
                }
                if (html[j] !== '>') {
                    return `the end tag </${name.slice(0, 30)} is malformed`;
                }
                let at = -1;
                for (let s = stack.length - 1; s >= 0; s--) {
                    if (stack[s] === name) {
                        at = s;
                        break;
                    }
                }
                if (at === -1) {
                    return `</${name.slice(0, 30)}> closes nothing the block opened`;
                }
                for (const skipped of stack.splice(at).slice(1)) {
                    if (!OPTIONAL_END.has(skipped)) {
                        return `<${skipped}> is not closed before </${name}>`;
                    }
                }
                if (stack.length === 0 && html.slice(j + 1) !== '') {
                    return 'the wrapper <div> is closed before the end of the output';
                }
                i = html.indexOf('<', j + 1);
            } else if (c === '!') {
                const m = MARKER.exec(html.slice(i, i + 12));
                const close = m ? html.indexOf('-->', i + 4) : -1;
                if (close === -1) {
                    return 'a comment that is not an engine marker (or is never closed)';
                }
                i = html.indexOf('<', close + 3);
            } else if (c === '?') {
                return 'a processing instruction';
            } else {
                i = html.indexOf('<', i + 1);
            }
        }
    } catch (e) {
        if (e instanceof Refusal) {
            return e.message;
        }
        throw e;
    }
    if (first) {
        return 'the output does not start with the wrapper <div>';
    }
    return stack.length === 0 ? null : `<${stack[0]}> is never closed`;
}
