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
 *  5. Refused attributes, on any element: a name that starts with `on`, `srcdoc`, `attributionsrc`, `ping`, `imagesrcset`; a `referrerpolicy` that is not one of `no-referrer`, `same-origin`, `strict-origin`, `strict-origin-when-cross-origin` (ASCII case folded); a `crossorigin` that has a value other than empty or `anonymous`.
 *  6. URL attributes (`href src srcset action formaction poster data cite background longdesc ping manifest codebase usemap icon
 *     dynsrc lowsrc xlink:href attributionsrc imagesrcset profile archive classid`): the value is decoded (numeric references; `&amp; &lt; &gt; &quot; &apos;`; any other `&` followed by a
 *     letter is refused), every character up to U+0020 and U+007F is removed, the rest folded to lower case; it is refused when it
 *     starts with `javascript:` or `vbscript:`, or with `data:` that is not followed by `image/`. For `srcset` every part between
 *     commas and white space is checked.
 *  7. `<script>` is allowed only as the exact form `<script src="A" defer></script>`: the tag has no `/`, only the attributes `src`
 *     (once; its value is exactly one of the allowed addresses) and `defer` (once, required; no value, or an empty one), and the next nine
 *     characters are `</script>` (any ASCII case), nothing between. The scan continues after them.
 *
 * The result does not depend on the order of `allowed`.
 */
import { isSiteScriptSrc, siteScriptAttributeProblem } from './site-scripts';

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
const URL_ATTRIBUTES = new Set(['href', 'src', 'srcset', 'action', 'formaction', 'poster', 'data', 'cite', 'background', 'longdesc', 'ping', 'manifest', 'codebase', 'usemap', 'icon', 'dynsrc', 'lowsrc', 'xlink:href', 'attributionsrc', 'imagesrcset', 'profile', 'archive', 'classid']);
/** Attributes that make the browser send a request on their own, to any address: never in a built page. */
const REQUEST_ATTRIBUTES = new Set(['attributionsrc', 'ping', 'imagesrcset']);
const REFERRER_POLICIES = new Set(['no-referrer', 'same-origin', 'strict-origin', 'strict-origin-when-cross-origin']);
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

/** The action of a form: a path of the server that serves the site (the site's own routes), never another site. */
const FORM_ACTION_TEXT = /^\/(?![\/\\])[^\s\u0000-\u001f\u007f\\]*$/;
const FORM_ACTION = { test: (v: string): boolean => !/&(?!(?:amp|lt|gt|quot|apos|#39);)/.test(v) && FORM_ACTION_TEXT.test(decodeBasic(v)) };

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
        if (REQUEST_ATTRIBUTES.has(a.name)) {
            throw new Refusal('markup_not_allowed', `The attribute ${a.name} makes the browser send a request to any address and is not allowed.`);
        }
        if (a.name === 'referrerpolicy' && !REFERRER_POLICIES.has(lower(a.value ?? ''))) {
            throw new Refusal('markup_not_allowed', 'referrerpolicy may only narrow what the browser sends (no-referrer, same-origin, strict-origin, strict-origin-when-cross-origin).');
        }
        if (a.name === 'crossorigin' && a.value !== null && a.value !== '' && lower(a.value) !== 'anonymous') {
            throw new Refusal('markup_not_allowed', 'crossorigin may only be empty or anonymous.');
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
    if (tag.name === 'form') {
        const action = get('action');
        if (typeof action !== 'string' || !FORM_ACTION.test(action) || lower(get('method') ?? '') !== 'post') {
            throw new Refusal('markup_not_allowed', 'A <form> must have method="post" and an action that is a path of this server (one leading /, no backslash, no white space).');
        }
    }
    if (tag.attributes.some((a) => a.name === 'formaction') && !FORM_ACTION.test(get('formaction') ?? '')) {
        throw new Refusal('markup_not_allowed', 'formaction must be a path of this server.');
    }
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

/** The relative address of a script the site's own list wrote (`code` and the inline parts of presets, the consent file). */
const SITE_ADDRESS = /^(?:\/[a-z0-9][a-z0-9-]{0,62}){0,3}\/assets\/site\.[0-9a-f]{20}\.js$/;
/** The texts of the consent banner, on the tag of the engine's consent file. */
const CONSENT_TEXT_ATTRS = new Set(['data-qs-text', 'data-qs-accept', 'data-qs-reject']);
const CONSENT_CATEGORIES = new Set(['analytics', 'marketing', 'preferences']);

/** A value as the engine wrote it: the five basic references decoded. */
function decodeBasic(v: string): string {
    return v.replace(/&(amp|lt|gt|quot|apos|#39);/g, (_m, n: string) => ({ amp: '&', lt: '<', gt: '>', quot: '"', apos: "'", '#39': "'" })[n] as string);
}

/**
 * The two forms of a script of the site's own list (rule 8): `<script src="S" [attributes]></script>` where S is one of the site's
 * addresses, and `<script type="text/plain" data-qs-consent="analytics|marketing|preferences" data-src="S" [attributes]></script>`
 * (which a browser does not run). The attributes are `async`, `defer` (no value), `type="module"` (first form), `crossorigin`,
 * `integrity` and `data-*` but not `data-qs-*`; none twice; `</script>` right after the tag. Returns S, or null.
 */
function siteScriptForm(tag: StartTag, html: string, site: Set<string>): string | null {
    if (tag.slash || lower(html.slice(tag.end, tag.end + 9)) !== '</script>') {
        return null;
    }
    const names = new Set<string>();
    let src: string | null = null;
    let consent = false;
    let plain = false;
    let target: string | null = null;
    for (const a of tag.attributes) {
        if (names.has(a.name)) {
            return null;
        }
        names.add(a.name);
        const v = a.value === null ? '' : decodeBasic(a.value);
        if (a.name === 'src') {
            src = v;
        } else if (a.name === 'data-src') {
            target = v;
        } else if (a.name === 'data-qs-consent') {
            if (!CONSENT_CATEGORIES.has(v)) {
                return null;
            }
            consent = true;
        } else if (a.name === 'type' && v === 'text/plain') {
            plain = true;
        } else if (CONSENT_TEXT_ATTRS.has(a.name)) {
            if (v.length > 500 || /[\u0000-\u001f\u007f]/.test(v)) {
                return null;
            }
        } else if (siteScriptAttributeProblem(a.name, a.name === 'async' || a.name === 'defer' ? (a.value === null ? true : v) : v) !== null) {
            return null;
        }
    }
    if (consent) {
        return plain && src === null && target !== null && site.has(target) ? target : null;
    }
    return !plain && target === null && src !== null && site.has(src) ? src : null;
}

/** `allowed`: the addresses of the scripts of the version (`/site/assets/theme.0123456789abcdef0123.js`). */
export function checkBuiltScripts(html: string, allowed: Iterable<string>, siteScripts: Iterable<string> = []): ScriptCheck {
    return scanBuilt(html, allowed, true, siteScripts);
}

/** The same scan; `strictAddresses` false lets the allowed addresses be any (a preview's, given by its host). */
export function scanBuilt(html: string, allowed: Iterable<string>, strictAddresses: boolean, siteScripts: Iterable<string> = []): ScriptCheck {
    const addresses = new Set(allowed);
    for (const a of addresses) {
        if (strictAddresses && !ADDRESS.test(a)) {
            return { ok: false, code: 'invalid_script_address', message: `${a} is not the address of a theme or pack script.`, scripts: [] };
        }
    }
    const site = new Set(siteScripts);
    for (const a of site) {
        if (!SITE_ADDRESS.test(a) && !isSiteScriptSrc(a)) {
            return { ok: false, code: 'invalid_script_address', message: `${a} is not the address of a site script.`, scripts: [] };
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
                if (tag.name === 'script' && site.size > 0 && siteScriptForm(tag, html, site) !== null) {
                    scripts.push(siteScriptForm(tag, html, site) as string);
                    i = html.indexOf('<', tag.end + 9);
                } else if (tag.name === 'script') {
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

/*
 * The model of the HTML parser, as far as it changes a tree that is written with every end tag (the engine's blocks write every end
 * tag but the ones of `OPTIONAL_END`). Any rule below that would make the parser close, move, ignore or insert an element is a refusal:
 * the block must come out of the parser exactly as it is written.
 */
const FORMATTING = new Set(['a', 'b', 'big', 'code', 'em', 'font', 'i', 'nobr', 's', 'small', 'strike', 'strong', 'tt', 'u']);
/** Start tags that close an open `p` (standards mode). */
const CLOSES_P = new Set([
    'address', 'article', 'aside', 'blockquote', 'center', 'details', 'dialog', 'dir', 'div', 'dl', 'fieldset', 'figcaption', 'figure', 'footer', 'header', 'hgroup', 'main', 'menu', 'nav', 'ol',
    'p', 'search', 'section', 'summary', 'ul', 'h1', 'h2', 'h3', 'h4', 'h5', 'h6', 'pre', 'listing', 'form', 'plaintext', 'table', 'xmp', 'hr', 'li', 'dd', 'dt',
]);
const SCOPE_BOUNDARY = new Set(['applet', 'caption', 'html', 'table', 'td', 'th', 'marquee', 'object', 'template', 'button']);
/** The "special" elements: the walk of `li`, `dd` and `dt` stops at them (except address, div and p). */
const SPECIAL = new Set([
    'address', 'applet', 'area', 'article', 'aside', 'base', 'basefont', 'bgsound', 'blockquote', 'body', 'br', 'button', 'caption', 'center', 'col', 'colgroup', 'dd', 'details', 'dir', 'div', 'dl', 'dt',
    'embed', 'fieldset', 'figcaption', 'figure', 'footer', 'form', 'frame', 'frameset', 'h1', 'h2', 'h3', 'h4', 'h5', 'h6', 'head', 'header', 'hgroup', 'hr', 'html', 'iframe', 'img', 'input', 'keygen',
    'li', 'link', 'listing', 'main', 'marquee', 'menu', 'meta', 'nav', 'noembed', 'noframes', 'noscript', 'object', 'ol', 'p', 'param', 'plaintext', 'pre', 'script', 'search', 'section', 'select',
    'source', 'style', 'summary', 'table', 'tbody', 'td', 'template', 'textarea', 'tfoot', 'th', 'thead', 'title', 'tr', 'track', 'ul', 'wbr', 'xmp',
]);
const TABLE_CONTEXT: Record<string, ReadonlySet<string>> = {
    table: new Set(['caption', 'colgroup', 'thead', 'tbody', 'tfoot']),
    thead: new Set(['tr']),
    tbody: new Set(['tr']),
    tfoot: new Set(['tr']),
    tr: new Set(['td', 'th']),
    colgroup: new Set(['col']),
};
/** Elements that need exactly this parent on top of the stack. */
const NEEDS_PARENT: Record<string, ReadonlySet<string>> = {
    caption: new Set(['table']),
    colgroup: new Set(['table']),
    thead: new Set(['table']),
    tbody: new Set(['table']),
    tfoot: new Set(['table']),
    tr: new Set(['thead', 'tbody', 'tfoot']),
    td: new Set(['tr']),
    th: new Set(['tr']),
    col: new Set(['colgroup']),
    optgroup: new Set(['select']),
    option: new Set(['select', 'optgroup', 'datalist']),
};
/** Elements the parser renames, drops or switches modes for. */
const PARSER_SPECIAL = new Set(['html', 'head', 'body', 'frame', 'frameset', 'image', 'isindex', 'keygen', 'math', 'noscript', 'template', 'plaintext', 'xmp', 'noembed', 'noframes', 'style', 'rb', 'rtc']);
/** Start tags that leave foreign (SVG) content. */
const BREAKOUT = new Set([
    'b', 'big', 'blockquote', 'body', 'br', 'center', 'code', 'dd', 'div', 'dl', 'dt', 'em', 'embed', 'h1', 'h2', 'h3', 'h4', 'h5', 'h6', 'head', 'hr', 'i', 'img', 'li', 'listing', 'menu', 'meta', 'nobr',
    'ol', 'p', 'pre', 'ruby', 's', 'small', 'span', 'strong', 'strike', 'sub', 'sup', 'table', 'tt', 'u', 'ul', 'var', 'font',
]);
const INTEGRATION_POINTS = new Set(['foreignobject', 'desc', 'title']);

/** The problem with a start tag at this place of the stack (the HTML parser would close, move, ignore or rename something), or null. */
function parserProblem(name: string, stack: string[], svgOpen: number): string | null {
    if (svgOpen > 0) {
        if (BREAKOUT.has(name) || INTEGRATION_POINTS.has(name)) {
            return `<${name}> inside <svg> leaves the svg for a browser`;
        }
        return null;
    }
    const top = stack[stack.length - 1] ?? '';
    if (PARSER_SPECIAL.has(name)) {
        return `<${name}> is rewritten or dropped by the HTML parser`;
    }
    const allowed = TABLE_CONTEXT[top];
    if (allowed && !allowed.has(name)) {
        return `<${name}> inside <${top}> is moved out of the table by the HTML parser`;
    }
    const needs = NEEDS_PARENT[name];
    if (needs && !needs.has(top)) {
        return `<${name}> needs ${[...needs].map((x) => `<${x}>`).join(' or ')} as its parent, not <${top || 'div'}>: the HTML parser would drop or move it`;
    }
    if (top === 'select' || top === 'optgroup') {
        if (name !== 'option' && !(name === 'optgroup' && top === 'select')) {
            return `<${name}> inside <${top}> is dropped by the HTML parser`;
        }
    } else if (top === 'option' && name !== 'option') {
        return `<${name}> inside <option> is dropped by the HTML parser`;
    }
    if (CLOSES_P.has(name)) {
        for (let s = stack.length - 1; s >= 0; s--) {
            if (stack[s] === 'p') {
                return `<${name}> closes the <p> it is in (the HTML parser ends a paragraph there)`;
            }
            if (SCOPE_BOUNDARY.has(stack[s])) {
                break;
            }
        }
    }
    if (name === 'li' || name === 'dd' || name === 'dt') {
        for (let s = stack.length - 1; s >= 0; s--) {
            const e = stack[s];
            if (name === 'li' ? e === 'li' : e === 'dd' || e === 'dt') {
                return `<${name}> closes the open <${e}> the HTML parser finds above it, through any <div>`;
            }
            if (SPECIAL.has(e) && e !== 'address' && e !== 'div' && e !== 'p') {
                break;
            }
        }
    }
    if ((name === 'button' || name === 'a' || name === 'form' || name === 'nobr') && stack.includes(name)) {
        return `<${name}> inside <${name}>: the HTML parser closes the first one`;
    }
    if (/^h[1-6]$/.test(name) && /^h[1-6]$/.test(top)) {
        return `<${name}> inside <${top}>: the HTML parser closes the first heading`;
    }
    return null;
}

/**
 * The output of one own block, `<div ...>...</div>`, re-read with the tokenizer of `checkBuiltScripts` and the tree rules of the HTML
 * parser (implied end tags, foster parenting, nesting of `a`/`button`/`form`/headings, the table and select modes, foreign content of
 * `<svg>`): it must be one balanced element (the wrapper the engine wrote, closed once, at the very end) that a browser builds as it
 * is written, with no comment but the engine's `<!--qs:...-->` markers. One linear pass. Returns the problem, or null.
 */
export function checkBlockMarkup(html: string): string | null {
    const stack: string[] = [];
    let svgOpen = 0;
    let i = html.indexOf('<');
    let first = true;
    let pos = 0;
    const pop = (at: number): string[] => {
        const removed = stack.splice(at);
        svgOpen -= removed.filter((x) => x === 'svg').length;
        return removed;
    };
    try {
        while (i !== -1) {
            if (TABLE_CONTEXT[stack[stack.length - 1] ?? ''] && /[^ \t\n\f\r]/.test(html.slice(pos, i))) {
                return `text inside <${stack[stack.length - 1]}> is moved out of the table by the HTML parser`;
            }
            const c = html[i + 1] ?? '';
            if (first && !(c === 'd' && html.startsWith('<div', i) && /[\s>/]/.test(html[i + 4] ?? ''))) {
                return 'the output does not start with the wrapper <div>';
            }
            if (isLetter(c)) {
                const tag = readStartTag(html, i);
                const problem = parserProblem(tag.name, stack, svgOpen);
                if (problem !== null) {
                    return problem;
                }
                pos = tag.end;
                if (!VOID.has(tag.name) || svgOpen > 0) {
                    if (tag.slash) {
                        if (svgOpen === 0 && tag.name !== 'svg') {
                            return `<${tag.name}/> is not a self-closing element`;
                        }
                    } else {
                        stack.push(tag.name);
                        if (tag.name === 'svg') {
                            svgOpen++;
                        }
                    }
                    first = false;
                    if (TEXT_ELEMENTS.has(tag.name) && svgOpen === 0 && !tag.slash) {
                        const close = new RegExp(`</${tag.name}(?=[\\s/>])`, 'i').exec(html.slice(tag.end));
                        if (!close) {
                            return `<${tag.name}> is never closed`;
                        }
                        i = html.indexOf('<', tag.end + close.index);
                        pos = i === -1 ? html.length : i;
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
                if (FORMATTING.has(name) && at !== stack.length - 1 && svgOpen === 0) {
                    return `</${name}> closes <${stack[stack.length - 1]}> first: the HTML parser rebuilds mis-nested formatting elements`;
                }
                for (const skipped of pop(at).slice(1)) {
                    if (!OPTIONAL_END.has(skipped)) {
                        return `<${skipped}> is not closed before </${name}>`;
                    }
                }
                if (stack.length === 0 && html.slice(j + 1) !== '') {
                    return 'the wrapper <div> is closed before the end of the output';
                }
                pos = j + 1;
                i = html.indexOf('<', j + 1);
            } else if (c === '!') {
                const m = MARKER.exec(html.slice(i, i + 12));
                const close = m ? html.indexOf('-->', i + 4) : -1;
                if (close === -1) {
                    return 'a comment that is not an engine marker (or is never closed)';
                }
                pos = close + 3;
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
