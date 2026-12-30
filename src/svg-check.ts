import { utf8Length } from './util';

/**
 * The SVG files of a theme or a block pack. They are served from the site's own address, so opened on their own they must not be
 * able to run script or to load anything: this is an allow-list, not a search for bad things.
 *
 * One left-to-right pass over the characters of the file, no backtracking and no regular expression that runs over the file:
 *
 *   - at most `SVG_MAX_BYTES` (512 KB), at most `SVG_MAX_DEPTH` (64) elements deep;
 *   - an optional XML declaration `<?xml ... ?>` at the very start; no other `<?`, no `<!DOCTYPE`, no `<![CDATA[`; comments are skipped;
 *   - references in text and values: the five predefined (`&amp; &lt; &gt; &quot; &apos;`) and numeric ones; the numeric ones are
 *     decoded before every check, and a number that is not a character of XML (0, a surrogate, above 10FFFF, a control
 *     character other than tab, line feed and carriage return) is refused; any other `&` is refused;
 *   - element names `[A-Za-z][A-Za-z0-9_-]*` (no colon: no prefix, whatever it is bound to), compared case-sensitively with
 *     `SVG_ELEMENTS`; an end tag closes the element on top of the stack, nothing else; one root, `svg`, with `xmlns` set to
 *     the SVG namespace; nothing but white space and comments after the root;
 *   - attribute names `[A-Za-z_][A-Za-z0-9_-]*`, or exactly `xlink:href`, `xml:space`, `xmlns:xlink`; compared case-sensitively
 *     with `SVG_ATTRIBUTES` (and `data-*`, `aria-*`); a name that starts with `on` in any case is refused as an event handler;
 *     values in quotes (a `<` inside is refused, and so is a backslash); no attribute twice; `style` is not in the list;
 *   - `xmlns` only with the value `http://www.w3.org/2000/svg`, `xmlns:xlink` only with `http://www.w3.org/1999/xlink`;
 *   - `href` and `xlink:href`: the decoded value is exactly `#` and an id (`[A-Za-z_][A-Za-z0-9_.:-]{0,127}`), nothing else;
 *   - every value whose ASCII-lower-case form holds `url(` is exactly `url(#id)`;
 *   - a value that holds `(` uses only the functions `url(#id)`, `rgb`, `rgba`, `hsl`, `hsla`, `matrix`, `translate`, `scale`,
 *     `rotate`, `skewX` and `skewY` (compared in ASCII lower case) and holds no quote (so no `image-set(`, `src(`, `var(`, `calc(`);
 *   - the XML declaration names no encoding but UTF-8 (any case), or none;
 *   - at most `SVG_MAX_USE` (64) `<use>` elements, and no `<use>` inside an element that another `<use>` points to (so `<use>` cannot
 *     be chained to draw 10^9 copies from a small file).
 *
 * Case folding is ASCII only (a-z), so every port (JavaScript, Python, .NET) folds the same way.
 */
export const SVG_MAX_BYTES = 512 * 1024;
export const SVG_MAX_DEPTH = 64;
export const SVG_MAX_USE = 64;
/** The functions a value may call (besides `url(#id)`), in ASCII lower case. */
const VALUE_FUNCTIONS: ReadonlySet<string> = new Set(['rgb', 'rgba', 'hsl', 'hsla', 'matrix', 'translate', 'scale', 'rotate', 'skewx', 'skewy']);
export const SVG_NS = 'http://www.w3.org/2000/svg';
export const XLINK_NS = 'http://www.w3.org/1999/xlink';

/** Static shapes, structure, gradients, patterns, clip and mask, text, `title` and `desc`. Nothing that loads, runs or animates. */
export const SVG_ELEMENTS: ReadonlySet<string> = new Set([
    'svg', 'g', 'defs', 'symbol', 'use', 'title', 'desc', 'marker',
    'path', 'rect', 'circle', 'ellipse', 'line', 'polyline', 'polygon',
    'text', 'tspan', 'textPath',
    'linearGradient', 'radialGradient', 'stop', 'pattern',
    'clipPath', 'mask',
]);

/** Presentation, geometry and structure attributes (and `data-*` and `aria-*`). */
export const SVG_ATTRIBUTES: ReadonlySet<string> = new Set([
    'id', 'class', 'lang', 'role', 'xml:space', 'xmlns', 'xmlns:xlink', 'href', 'xlink:href', 'version', 'viewBox', 'preserveAspectRatio',
    'x', 'y', 'width', 'height', 'cx', 'cy', 'r', 'rx', 'ry', 'x1', 'y1', 'x2', 'y2', 'fx', 'fy', 'fr', 'points', 'd', 'pathLength', 'transform',
    'dx', 'dy', 'rotate', 'textLength', 'lengthAdjust', 'startOffset', 'method', 'spacing',
    'fill', 'fill-opacity', 'fill-rule', 'stroke', 'stroke-width', 'stroke-linecap', 'stroke-linejoin', 'stroke-miterlimit', 'stroke-dasharray', 'stroke-dashoffset', 'stroke-opacity',
    'opacity', 'color', 'display', 'visibility', 'overflow', 'clip-path', 'clip-rule', 'mask', 'marker-start', 'marker-mid', 'marker-end',
    'font-family', 'font-size', 'font-style', 'font-weight', 'font-variant', 'font-stretch', 'text-anchor', 'text-decoration', 'letter-spacing', 'word-spacing',
    'dominant-baseline', 'alignment-baseline', 'baseline-shift', 'writing-mode', 'direction',
    'stop-color', 'stop-opacity', 'offset', 'gradientUnits', 'gradientTransform', 'spreadMethod',
    'patternUnits', 'patternContentUnits', 'patternTransform', 'clipPathUnits', 'maskUnits', 'maskContentUnits',
    'markerWidth', 'markerHeight', 'markerUnits', 'refX', 'refY', 'orient',
    'shape-rendering', 'text-rendering', 'vector-effect', 'mix-blend-mode', 'paint-order', 'isolation', 'focusable',
]);

const ID = /^[A-Za-z_][A-Za-z0-9_.:-]{0,127}$/;

const isAsciiLetter = (c: string): boolean => (c >= 'a' && c <= 'z') || (c >= 'A' && c <= 'Z');
const isNameChar = (c: string): boolean => isAsciiLetter(c) || (c >= '0' && c <= '9') || c === '_' || c === '-';
const isXmlSpace = (c: string): boolean => c === ' ' || c === '\t' || c === '\n' || c === '\r';

/** ASCII-only lower case: `A-Z` become `a-z`, everything else stays. */
export function asciiLower(s: string): string {
    let out = '';
    for (let i = 0; i < s.length; i++) {
        const c = s.charCodeAt(i);
        out += c >= 65 && c <= 90 ? String.fromCharCode(c + 32) : s[i];
    }
    return out;
}

const PREDEFINED: Record<string, string> = { amp: '&', lt: '<', gt: '>', quot: '"', apos: "'" };

/** Decodes the references of a text or a value; null (with a reason) when one is not allowed. */
function decodeReferences(raw: string): { value: string } | { error: string } {
    let out = '';
    let i = 0;
    while (i < raw.length) {
        const amp = raw.indexOf('&', i);
        if (amp === -1) {
            out += raw.slice(i);
            break;
        }
        out += raw.slice(i, amp);
        const semi = raw.indexOf(';', amp + 1);
        if (semi === -1 || semi - amp > 12) {
            return { error: 'a & that starts no reference (write &amp;)' };
        }
        const body = raw.slice(amp + 1, semi);
        if (body[0] === '#') {
            const hex = body[1] === 'x';
            const digits = body.slice(hex ? 2 : 1);
            let ok = digits.length > 0;
            for (let k = 0; k < digits.length && ok; k++) {
                const c = digits[k];
                ok = (c >= '0' && c <= '9') || (hex && ((c >= 'a' && c <= 'f') || (c >= 'A' && c <= 'F')));
            }
            const cp = ok ? parseInt(digits, hex ? 16 : 10) : NaN;
            const control = cp < 0x20 && cp !== 9 && cp !== 10 && cp !== 13;
            if (!ok || Number.isNaN(cp) || cp === 0 || control || cp > 0x10ffff || (cp >= 0xd800 && cp <= 0xdfff) || cp === 0xfffe || cp === 0xffff) {
                return { error: `the reference &${body.slice(0, 10)}; is not a character an SVG can hold` };
            }
            out += String.fromCodePoint(cp);
        } else if (Object.prototype.hasOwnProperty.call(PREDEFINED, body)) {
            out += PREDEFINED[body];
        } else {
            return { error: `the entity &${body.slice(0, 10)}; is not one of the five predefined (an SVG declares no entities)` };
        }
        i = semi + 1;
    }
    return { value: out };
}

/** Why an SVG file cannot be used, or null. */
export function svgProblem(text: string): string | null {
    if (text.length > SVG_MAX_BYTES || utf8Length(text) > SVG_MAX_BYTES) {
        return `an SVG is at most ${SVG_MAX_BYTES / 1024} KB`;
    }
    const s = text.charCodeAt(0) === 0xfeff ? text.slice(1) : text;
    const n = s.length;
    let i = 0;
    // the XML declaration, only at the very start
    if (s.startsWith('<?xml') && (isXmlSpace(s[5] ?? '') || s[5] === '?')) {
        const end = s.indexOf('?>', 5);
        if (end === -1 || s.slice(5, end).includes('<')) {
            return 'the XML declaration is not closed';
        }
        const declaration = asciiLower(s.slice(5, end));
        const at = declaration.indexOf('encoding');
        if (at !== -1) {
            const m = /^encoding\s*=\s*(["'])([^"']*)\1/.exec(declaration.slice(at));
            if (!m || m[2] !== 'utf-8') {
                return 'the XML declaration may only name the encoding UTF-8 (the checks read the file as UTF-8)';
            }
        }
        i = end + 2;
    }
    const stack: string[] = [];
    // the id of each open element (null: none), and the <use> elements with the ids of the elements around them
    const ids: Array<string | null> = [];
    const useRefs: Array<{ target: string | null; ancestors: string[] }> = [];
    let uses = 0;
    let root = false;
    let rootClosed = false;
    while (i < n) {
        const lt = s.indexOf('<', i);
        const textEnd = lt === -1 ? n : lt;
        if (textEnd > i) {
            const chunk = s.slice(i, textEnd);
            const d = decodeReferences(chunk);
            if ('error' in d) {
                return `text with ${d.error}`;
            }
            if (stack.length === 0 && /[^ \t\r\n]/.test(chunk)) {
                return 'text outside the <svg> element';
            }
        }
        if (lt === -1) {
            break;
        }
        i = lt;
        const next = s[i + 1] ?? '';
        if (next === '!') {
            if (s.startsWith('<!--', i)) {
                const end = s.indexOf('-->', i + 4);
                if (end === -1) {
                    return 'a comment is never closed';
                }
                i = end + 3;
                continue;
            }
            return s.startsWith('<![CDATA[', i) ? 'an SVG cannot hold CDATA' : 'an SVG cannot hold a doctype or any declaration (no entities)';
        }
        if (next === '?') {
            return 'an SVG cannot hold a processing instruction (only the XML declaration at the very start)';
        }
        if (next === '/') {
            let j = i + 2;
            while (j < n && isNameChar(s[j])) {
                j++;
            }
            const name = s.slice(i + 2, j);
            while (j < n && isXmlSpace(s[j])) {
                j++;
            }
            if (s[j] !== '>') {
                return 'an end tag is malformed';
            }
            if (stack.length === 0 || stack[stack.length - 1] !== name) {
                return `</${name.slice(0, 30)}> closes nothing`;
            }
            stack.pop();
            ids.pop();
            if (stack.length === 0) {
                rootClosed = true;
            }
            i = j + 1;
            continue;
        }
        // a start tag
        if (!isAsciiLetter(next)) {
            return 'a < that starts no element';
        }
        if (rootClosed) {
            return 'content after the <svg> element';
        }
        let j = i + 1;
        while (j < n && isNameChar(s[j])) {
            j++;
        }
        const name = s.slice(i + 1, j);
        if (s[j] === ':') {
            return `the element <${name.slice(0, 20)}:...> has a namespace prefix: an SVG file uses plain element names`;
        }
        if (!SVG_ELEMENTS.has(name)) {
            return `the element <${name.slice(0, 30)}> is not allowed in an SVG (shapes, gradients, patterns, clip and mask, text, title and desc only)`;
        }
        if (!root && name !== 'svg') {
            return 'the root element must be <svg>';
        }
        const isRoot = !root;
        root = true;
        const seen = new Set<string>();
        let ownId: string | null = null;
        let useTarget: string | null = null;
        let selfClosing = false;
        let rootNs = false;
        for (;;) {
            while (j < n && isXmlSpace(s[j])) {
                j++;
            }
            if (j >= n) {
                return 'a tag is never closed';
            }
            const c = s[j];
            if (c === '>') {
                j++;
                break;
            }
            if (c === '/') {
                if (s[j + 1] !== '>') {
                    return 'a / in a tag that does not end it';
                }
                selfClosing = true;
                j += 2;
                break;
            }
            // an attribute
            const nameStart = j;
            if (!(isAsciiLetter(c) || c === '_')) {
                return 'an attribute name is malformed';
            }
            while (j < n && (isNameChar(s[j]) || s[j] === ':')) {
                j++;
            }
            const attr = s.slice(nameStart, j);
            const lower = asciiLower(attr);
            if (lower.startsWith('on')) {
                return `the attribute ${attr.slice(0, 30)} is an event handler`;
            }
            if (lower === 'style') {
                return 'an SVG cannot hold style attributes: use presentation attributes (fill, stroke, ...)';
            }
            if (attr.includes(':') && attr !== 'xlink:href' && attr !== 'xml:space' && attr !== 'xmlns:xlink') {
                return `the attribute ${attr.slice(0, 30)} has a namespace prefix: only xlink:href and xml:space are allowed`;
            }
            const known = SVG_ATTRIBUTES.has(attr) || /^data-[a-z0-9-]{1,40}$/.test(attr) || /^aria-[a-z]{1,30}$/.test(attr);
            if (!known) {
                return `the attribute ${attr.slice(0, 30)} is not allowed in an SVG (presentation and geometry attributes only)`;
            }
            if (seen.has(attr)) {
                return `the attribute ${attr} is written twice`;
            }
            seen.add(attr);
            while (j < n && isXmlSpace(s[j])) {
                j++;
            }
            if (s[j] !== '=') {
                return `the attribute ${attr} has no value`;
            }
            j++;
            while (j < n && isXmlSpace(s[j])) {
                j++;
            }
            const q = s[j];
            if (q !== '"' && q !== "'") {
                return `the value of ${attr} is not in quotes`;
            }
            const close = s.indexOf(q, j + 1);
            if (close === -1) {
                return `the value of ${attr} is never closed`;
            }
            const rawValue = s.slice(j + 1, close);
            j = close + 1;
            if (rawValue.includes('<')) {
                return `the value of ${attr} holds a <`;
            }
            const d = decodeReferences(rawValue);
            if ('error' in d) {
                return `the value of ${attr} has ${d.error}`;
            }
            const value = d.value;
            if (value.includes('\\')) {
                return `the value of ${attr} holds a backslash`;
            }
            if (attr === 'xmlns') {
                if (value !== SVG_NS) {
                    return 'xmlns must be http://www.w3.org/2000/svg';
                }
                rootNs = true;
            } else if (attr === 'xmlns:xlink') {
                if (value !== XLINK_NS) {
                    return 'xmlns:xlink must be http://www.w3.org/1999/xlink';
                }
            } else if (attr === 'href' || attr === 'xlink:href') {
                if (value.length < 2 || value[0] !== '#' || !ID.test(value.slice(1))) {
                    return `${attr} may only point to an element of the same file (#id)`;
                }
            }
            if (asciiLower(value).includes('url(')) {
                if (!(value.startsWith('url(#') && value.endsWith(')') && ID.test(value.slice(5, -1)))) {
                    return `the value of ${attr} holds a url( that is not url(#id)`;
                }
            } else if (value.includes('(')) {
                const bad = functionProblem(value);
                if (bad !== null) {
                    return `the value of ${attr} ${bad}`;
                }
            }
            if (attr === 'id') {
                ownId = value;
            } else if ((attr === 'href' || attr === 'xlink:href') && name === 'use') {
                useTarget = value.slice(1);
            }
        }
        if (isRoot && !rootNs) {
            return 'the <svg> element needs xmlns="http://www.w3.org/2000/svg"';
        }
        if (name === 'use') {
            if (++uses > SVG_MAX_USE) {
                return `an SVG has at most ${SVG_MAX_USE} <use> elements`;
            }
            useRefs.push({ target: useTarget, ancestors: ids.filter((x): x is string => x !== null) });
        }
        if (!selfClosing) {
            if (stack.length >= SVG_MAX_DEPTH) {
                return `elements nest at most ${SVG_MAX_DEPTH} levels`;
            }
            stack.push(name);
            ids.push(ownId);
        } else if (stack.length === 0) {
            rootClosed = true;
        }
        i = j;
    }
    if (!root) {
        return 'the file is not an SVG image';
    }
    if (stack.length > 0) {
        return `<${stack[stack.length - 1]}> is never closed`;
    }
    // a <use> inside an element that another <use> draws would multiply: refused
    const targets = new Set(useRefs.map((u) => u.target).filter((t): t is string => t !== null));
    if (useRefs.some((u) => u.ancestors.some((a) => targets.has(a)))) {
        return 'a <use> sits inside an element that another <use> points to (<use> cannot be chained)';
    }
    return null;
}

/** Why the functions of a value are not allowed (it holds a `(`), or null. */
function functionProblem(value: string): string | null {
    if (value.includes('"') || value.includes("'")) {
        return 'holds a function and a quote';
    }
    for (let k = value.indexOf('('); k !== -1; k = value.indexOf('(', k + 1)) {
        let a = k;
        while (a > 0 && (isAsciiLetter(value[a - 1]) || (value[a - 1] >= '0' && value[a - 1] <= '9') || value[a - 1] === '-' || value[a - 1] === '_')) {
            a--;
        }
        const fn = asciiLower(value.slice(a, k));
        if (!VALUE_FUNCTIONS.has(fn)) {
            return `calls ${fn === '' ? 'a parenthesis' : fn + '('} (only url(#id), rgb, rgba, hsl, hsla, matrix, translate, scale, rotate, skewX and skewY are allowed)`;
        }
    }
    return null;
}
