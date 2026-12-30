import type { Reader } from './context';
import { esc } from './html';
import type { Field, FieldType, LinkValue } from './types';

/**
 * The template language of the own blocks of a theme or a block pack: logic-free, parsed to a small tree, checked against the
 * block's fields and against a HTML rule set (no DOM: a tolerant tokenizer), and rendered by this one implementation.
 *
 *   {{field}}  {{md field}}  {{link field}}  {{media field}}  {{media field "alt"}}  {{asset "assets/x.svg"}}
 *   {{children}}  {{#if field}}..{{else}}..{{/if}}  {{#each list}}..{{/each}}  {{@index}}
 */
export interface TplIssue {
    code: string;
    message: string;
    line: number;
}

export type TplHelper = 'text' | 'md' | 'link' | 'media' | 'alt';

export type TplNode =
    | { t: 'text'; text: string; line: number; markers?: Array<{ at: number; field: string }> }
    | { t: 'var'; name: string; helper: TplHelper; ftype: FieldType; line: number }
    | { t: 'asset'; path: string; line: number }
    | { t: 'children'; line: number }
    | { t: 'index'; line: number }
    | { t: 'if'; name: string; ftype: FieldType; then: TplNode[]; else: TplNode[]; line: number }
    | { t: 'each'; name: string; body: TplNode[]; line: number };

export interface CompiledTemplate {
    nodes: TplNode[];
    usesChildren: boolean;
    /** The package paths the template asks `{{asset}}` for. */
    assets: string[];
}

export interface CompileOptions {
    fields: Field[];
    container: boolean;
    /** Whether the package has the file (`assets/x.svg`); absent: not checked. */
    hasFile?: (path: string) => boolean;
}

export const MAX_TEMPLATE_BYTES = 64 * 1024;
const MAX_NODES = 2000;
const MAX_NESTING = 6;
const MAX_EACH_NESTING = 3;
/** Rows rendered by all the `each` of one block, and the size of its output. */
const MAX_ITERATIONS = 2000;
const MAX_OUTPUT = 256 * 1024;

const NAME = '[A-Za-z][A-Za-z0-9_]{0,63}';
const ASSET_PATH = /^assets\/[a-z0-9._/-]{1,150}$/;
const PH = '\uE100';
const BAD_CHARS = /[\u0000-\u0008\u000b\u000e-\u001f\u007f\uE000\uE001\uE100]/;

// ---------------------------------------------------------------- parser

interface Frame {
    kind: 'root' | 'if' | 'each';
    list: TplNode[];
    node?: Extract<TplNode, { t: 'if' } | { t: 'each' }>;
    inElse: boolean;
    open: number;
}

/** Parses the template text to a tree. Field types are filled in by `check`. */
export function parseTemplate(source: string): { nodes: TplNode[]; errors: TplIssue[] } {
    const errors: TplIssue[] = [];
    const root: Frame = { kind: 'root', list: [], inElse: false, open: 0 };
    const stack: Frame[] = [root];
    let count = 0;
    let pos = 0;
    let line = 1;
    const err = (code: string, message: string, at: number): void => {
        errors.push({ code, message, line: lineAt(source, at) });
    };
    const top = (): Frame => stack[stack.length - 1];
    const push = (node: TplNode): void => {
        if (++count > MAX_NODES) {
            if (count === MAX_NODES + 1) {
                err('template_too_complex', `A template has at most ${MAX_NODES} parts.`, pos);
            }
            return;
        }
        top().list.push(node);
    };
    while (pos < source.length && errors.length < 30) {
        const start = source.indexOf('{{', pos);
        const textEnd = start === -1 ? source.length : start;
        if (textEnd > pos) {
            push({ t: 'text', text: source.slice(pos, textEnd), line });
            line += countNewlines(source, pos, textEnd);
        }
        if (start === -1) {
            break;
        }
        if (source[start + 2] === '{') {
            err('template_raw_output', 'Triple braces are not allowed: nothing is ever written without escaping.', start);
            const close = source.indexOf('}}', start + 3);
            pos = close === -1 ? source.length : close + 2;
            continue;
        }
        const end = source.indexOf('}}', start + 2);
        if (end === -1) {
            err('template_syntax', 'A {{ is never closed.', start);
            break;
        }
        const inner = source.slice(start + 2, end);
        const tagLine = lineAt(source, start);
        line = tagLine + countNewlines(source, start, end + 2);
        pos = end + 2;
        if (inner.includes('{{')) {
            err('template_syntax', 'A {{ is never closed.', start);
            continue;
        }
        const body = inner.trim();
        let m: RegExpExecArray | null;
        if (body === 'children') {
            push({ t: 'children', line: tagLine });
        } else if (body === '@index') {
            push({ t: 'index', line: tagLine });
        } else if ((m = new RegExp(`^#if\\s+(${NAME})$`).exec(body))) {
            const node: TplNode = { t: 'if', name: m[1], ftype: 'string', then: [], else: [], line: tagLine };
            push(node);
            if (stack.length > MAX_NESTING) {
                err('template_too_deep', `Blocks nest at most ${MAX_NESTING} levels.`, start);
                continue;
            }
            stack.push({ kind: 'if', list: node.then, node, inElse: false, open: tagLine });
        } else if ((m = new RegExp(`^#each\\s+(${NAME})$`).exec(body))) {
            const node: TplNode = { t: 'each', name: m[1], body: [], line: tagLine };
            push(node);
            if (stack.length > MAX_NESTING || stack.filter((f) => f.kind === 'each').length >= MAX_EACH_NESTING) {
                err('template_too_deep', `Blocks nest at most ${MAX_NESTING} levels and each at most ${MAX_EACH_NESTING}.`, start);
                continue;
            }
            stack.push({ kind: 'each', list: node.body, node, inElse: false, open: tagLine });
        } else if (body === 'else') {
            const f = top();
            if (f.kind !== 'if' || f.inElse) {
                err('template_unbalanced', '{{else}} belongs inside {{#if}} (once).', start);
            } else {
                f.inElse = true;
                f.list = (f.node as Extract<TplNode, { t: 'if' }>).else;
            }
        } else if (body === '/if' || body === '/each') {
            const f = top();
            if (f.kind !== body.slice(1)) {
                err('template_unbalanced', `{{${body}}} does not close the open block${f.kind === 'root' ? ' (there is none)' : ` ({{#${f.kind}}} from line ${f.open})`}.`, start);
            } else {
                stack.pop();
            }
        } else if ((m = new RegExp(`^(md|link|media)\\s+(${NAME})$`).exec(body))) {
            push({ t: 'var', name: m[2], helper: m[1] as TplHelper, ftype: 'string', line: tagLine });
        } else if ((m = new RegExp(`^media\\s+(${NAME})\\s+"alt"$`).exec(body))) {
            push({ t: 'var', name: m[1], helper: 'alt', ftype: 'media', line: tagLine });
        } else if ((m = /^asset\s+"([^"]*)"$/.exec(body))) {
            if (!ASSET_PATH.test(m[1]) || m[1].includes('..') || m[1].includes('//')) {
                err('template_asset_path', `{{asset}} takes a path in assets/ of the package, like "assets/logo.svg" (a-z, 0-9, . _ / -).`, start);
            } else {
                push({ t: 'asset', path: m[1], line: tagLine });
            }
        } else if (new RegExp(`^${NAME}$`).test(body)) {
            push({ t: 'var', name: body, helper: 'text', ftype: 'string', line: tagLine });
        } else {
            err('template_syntax', `"{{${body.slice(0, 40)}}}" is not part of the template language.`, start);
        }
    }
    if (stack.length > 1 && errors.length < 30) {
        const f = top();
        errors.push({ code: 'template_unbalanced', message: `{{#${f.kind}}} from line ${f.open} is never closed.`, line: f.open });
    }
    return { nodes: root.list, errors };
}

function countNewlines(s: string, from: number, to: number): number {
    let n = 0;
    for (let i = from; i < to; i++) {
        if (s.charCodeAt(i) === 10) {
            n++;
        }
    }
    return n;
}

function lineAt(s: string, pos: number): number {
    return 1 + countNewlines(s, 0, Math.min(pos, s.length));
}

// ---------------------------------------------------------------- checker (fields)

const PLAIN_TYPES: FieldType[] = ['string', 'text', 'markdown', 'number', 'select', 'anchor'];
const MD_TYPES: FieldType[] = ['markdown', 'text', 'string'];

function checkFields(nodes: TplNode[], fields: Field[], inEach: boolean, o: CompileOptions, out: { errors: TplIssue[]; assets: Set<string>; children: boolean }): void {
    const find = (name: string): Field | undefined => fields.find((f) => f.name === name);
    for (const node of nodes) {
        switch (node.t) {
            case 'text':
                break;
            case 'var': {
                const f = find(node.name);
                if (!f) {
                    out.errors.push({ code: 'unknown_field', message: `The block has no field "${node.name}"${inEach ? ' in the rows of this list' : ''}.`, line: node.line });
                    break;
                }
                node.ftype = f.type;
                const allowed = node.helper === 'text' ? PLAIN_TYPES : node.helper === 'md' ? MD_TYPES : node.helper === 'link' ? ['link'] : ['media'];
                if (!allowed.includes(f.type)) {
                    const helper = node.helper === 'text' ? '' : node.helper === 'alt' ? 'media … "alt" ' : node.helper + ' ';
                    out.errors.push({ code: 'wrong_field_type', message: `{{${helper}${node.name}}} needs a field of type ${allowed.join(', ')}, but ${node.name} is ${f.type}.`, line: node.line });
                }
                break;
            }
            case 'asset':
                out.assets.add(node.path);
                if (o.hasFile && !o.hasFile(node.path)) {
                    out.errors.push({ code: 'missing_file', message: `The package has no file ${node.path}.`, line: node.line });
                }
                break;
            case 'children':
                out.children = true;
                if (inEach) {
                    out.errors.push({ code: 'children_in_each', message: '{{children}} cannot be used inside {{#each}}.', line: node.line });
                } else if (!o.container) {
                    out.errors.push({ code: 'children_not_allowed', message: 'The block is not a container: set "container": true to use {{children}}.', line: node.line });
                }
                break;
            case 'index':
                if (!inEach) {
                    out.errors.push({ code: 'index_outside_each', message: '{{@index}} only exists inside {{#each}}.', line: node.line });
                }
                break;
            case 'if': {
                const f = find(node.name);
                if (!f) {
                    out.errors.push({ code: 'unknown_field', message: `The block has no field "${node.name}"${inEach ? ' in the rows of this list' : ''}.`, line: node.line });
                } else {
                    node.ftype = f.type;
                }
                checkFields(node.then, fields, inEach, o, out);
                checkFields(node.else, fields, inEach, o, out);
                break;
            }
            case 'each': {
                const f = find(node.name);
                if (!f) {
                    out.errors.push({ code: 'unknown_field', message: `The block has no field "${node.name}"${inEach ? ' in the rows of this list' : ''}.`, line: node.line });
                    checkFields(node.body, [], true, o, out);
                } else if (f.type !== 'list') {
                    out.errors.push({ code: 'wrong_field_type', message: `{{#each ${node.name}}} needs a field of type list, but ${node.name} is ${f.type}.`, line: node.line });
                } else {
                    checkFields(node.body, f.itemFields ?? [], true, o, out);
                }
                break;
            }
        }
    }
}

// ---------------------------------------------------------------- HTML rules

/** Elements a template may not use. */
const FORBIDDEN_ELEMENTS = new Set([
    'script', 'style', 'iframe', 'object', 'embed', 'base', 'meta', 'link', 'form',
    // not in the list of the spec, but they switch the parser to a mode where the rules below do not hold, or load code
    'frame', 'frameset', 'applet', 'param', 'noscript', 'noembed', 'noframes', 'xmp', 'plaintext', 'listing', 'template', 'portal', 'fencedframe',
    'math', 'animate', 'animatemotion', 'animatetransform', 'set', 'foreignobject', 'html', 'head', 'body',
]);
const VOID_ELEMENTS = new Set(['area', 'base', 'br', 'col', 'embed', 'hr', 'img', 'input', 'link', 'meta', 'param', 'source', 'track', 'wbr']);
const OPTIONAL_END = new Set(['p', 'li', 'dt', 'dd', 'tr', 'td', 'th', 'thead', 'tbody', 'tfoot', 'option', 'optgroup', 'colgroup', 'caption', 'rt', 'rp', 'body', 'html']);
const RCDATA = new Set(['textarea', 'title']);
const URL_ATTRIBUTES = new Set(['href', 'src', 'srcset', 'action', 'formaction', 'poster', 'data', 'cite', 'background', 'longdesc', 'ping', 'manifest', 'codebase', 'usemap', 'icon', 'dynsrc', 'lowsrc', 'xlink:href']);
const FORBIDDEN_ATTRIBUTES = new Set(['style', 'srcdoc', 'formaction']);
const DENIED_SCHEMES = new Set(['javascript', 'vbscript', 'livescript', 'mocha', 'data', 'blob', 'file', 'filesystem']);
const ENTITIES: Record<string, string> = {
    amp: '&', lt: '<', gt: '>', quot: '"', apos: "'", colon: ':', tab: '\t', newline: '\n', nbsp: '\u00a0', lpar: '(', rpar: ')', sol: '/', bsol: '\\', num: '#',
    semi: ';', comma: ',', period: '.', excl: '!', quest: '?', equals: '=', plus: '+', percnt: '%', lsqb: '[', rsqb: ']', lbrack: '[', rbrack: ']', lcub: '{', rcub: '}', lbrace: '{', rbrace: '}',
};

interface Ph {
    node: TplNode;
    inEach: boolean;
}
type Part = { s: string } | { ph: number };

interface HtmlToken {
    kind: 'open' | 'close';
    name: string;
    start: number;
    end: number;
    /** The index of the `>` that ends an open tag. */
    gt: number;
    selfClosing: boolean;
}

/** The characters of an attribute value as a browser reads it: entities decoded, tabs and line breaks gone, leading control characters and spaces trimmed. */
function normalizeUrl(raw: string): { value: string; unknownEntityBeforePath: boolean } {
    let unknown = false;
    const decoded = raw.replace(/&#[xX]([0-9a-fA-F]+);?|&#([0-9]+);?|&([A-Za-z][A-Za-z0-9]*);?/g, (m: string, hex?: string, dec?: string, named?: string, offset?: number) => {
        if (hex !== undefined || dec !== undefined) {
            const cp = hex !== undefined ? parseInt(hex, 16) : parseInt(dec as string, 10);
            return cp === 0 || cp > 0x10ffff || (cp >= 0xd800 && cp <= 0xdfff) ? '\uFFFD' : String.fromCodePoint(cp);
        }
        const v = ENTITIES[(named as string).toLowerCase()];
        if (v !== undefined && ENTITIES[named as string] !== undefined) {
            return v;
        }
        const before = raw.slice(0, offset);
        if (!/[\/?#]/.test(before)) {
            unknown = true;
        }
        return m;
    });
    return { value: decoded.replace(/[\t\n\r]/g, '').replace(/^[\u0000-\u0020]+/, ''), unknownEntityBeforePath: unknown };
}

/** An address with no `{{ }}` in it: refuse the schemes that run script or read local files. */
function checkStaticUrl(tag: string, attr: string, raw: string): string | null {
    const { value, unknownEntityBeforePath } = normalizeUrl(raw);
    if (unknownEntityBeforePath) {
        return 'The address uses a character reference the checker cannot read before its path: write the address plainly.';
    }
    const scheme = /^([A-Za-z][A-Za-z0-9+.-]*):/.exec(value);
    if (!scheme) {
        if (tag === 'use' && !value.startsWith('#') && value !== '') {
            return 'An SVG <use> may only point to an element of the same file (#id).';
        }
        return null;
    }
    const name = scheme[1].toLowerCase();
    if (name === 'data') {
        if ((tag === 'img' || tag === 'source' || tag === 'image') && /^data:image\/[a-z0-9.+-]+[;,]/i.test(value)) {
            return null;
        }
        return 'A data: address is only allowed for an image (<img src>).';
    }
    if (DENIED_SCHEMES.has(name)) {
        return `The ${name}: address scheme is not allowed.`;
    }
    if (tag === 'use') {
        return 'An SVG <use> may only point to an element of the same file (#id).';
    }
    void attr;
    return null;
}

const SAFE_START = /^(?:https?:|mailto:|tel:)/i;
const HAS_DELIMITER_FIRST = /^[^:]*?[/?#]/;

interface HtmlResult {
    errors: TplIssue[];
    warnings: TplIssue[];
    tokens: HtmlToken[];
}

/** Checks the HTML around the template tags. `text` holds `PH` where a tag of the template stood. */
function checkHtml(text: string, phs: Ph[], lineOf: (offset: number) => number): HtmlResult {
    const errors: TplIssue[] = [];
    const warnings: TplIssue[] = [];
    const tokens: HtmlToken[] = [];
    const n = text.length;
    const phIndex = new Map<number, number>();
    {
        let k = 0;
        for (let p = text.indexOf(PH); p !== -1; p = text.indexOf(PH, p + 1)) {
            phIndex.set(p, k++);
        }
    }
    const err = (code: string, message: string, at: number): void => {
        if (errors.length < 30) {
            errors.push({ code, message, line: lineOf(at) });
        }
    };
    const isLetter = (c: string): boolean => (c >= 'a' && c <= 'z') || (c >= 'A' && c <= 'Z');
    const isWs = (c: string): boolean => c === ' ' || c === '\t' || c === '\n' || c === '\r' || c === '\f';

    const checkAttribute = (tag: string, local: string, name: string, parts: Part[], at: number): void => {
        const lname = name.toLowerCase();
        if (!/^[A-Za-z_:][A-Za-z0-9_:.-]*$/.test(name)) {
            err('invalid_attribute', `"${name.slice(0, 30)}" is not a valid attribute name.`, at);
            return;
        }
        if (lname.startsWith('on')) {
            err('event_handler_attribute', `The attribute ${name} is an event handler: attach behaviour with data-* attributes and a script of the theme.`, at);
            return;
        }
        if (FORBIDDEN_ATTRIBUTES.has(lname)) {
            err(lname === 'style' ? 'style_attribute' : 'forbidden_attribute', `The attribute ${name} is not allowed${lname === 'style' ? ': use classes and the theme\'s stylesheet' : ''}.`, at);
            return;
        }
        if (lname === 'data-block-id' || lname.startsWith('data-qs-')) {
            err('reserved_attribute', `${name} is written by the engine for the editor.`, at);
            return;
        }
        if (!URL_ATTRIBUTES.has(lname) && !URL_ATTRIBUTES.has(lname.replace(/^[a-z]+:/, ''))) {
            return;
        }
        const tags = parts.filter((p): p is { ph: number } => 'ph' in p);
        const isSrcset = lname === 'srcset';
        if (tags.length === 0) {
            const value = parts.map((p) => ('s' in p ? p.s : '')).join('');
            const candidates = isSrcset ? value.split(',').map((c) => c.trim().split(/\s+/)[0] ?? '') : [value];
            for (const c of candidates) {
                const bad = checkStaticUrl(local, lname, c);
                if (bad) {
                    err('unsafe_url', bad, at);
                    return;
                }
            }
            return;
        }
        if (isSrcset) {
            err('unsafe_url_template', 'A srcset cannot hold template tags.', at);
            return;
        }
        for (const t of tags) {
            const node = phs[t.ph]?.node;
            if (!node || !(node.t === 'var' || node.t === 'asset' || node.t === 'index')) {
                err('url_control_tag', 'An address can hold {{field}}, {{link}}, {{media}}, {{asset}} and {{@index}} only: wrap the whole element in {{#if}} instead.', at);
                return;
            }
        }
        const onlyTag = parts.length === 1 && 'ph' in parts[0] ? phs[parts[0].ph].node : null;
        if (onlyTag && ((onlyTag.t === 'var' && (onlyTag.helper === 'link' || onlyTag.helper === 'media')) || onlyTag.t === 'asset')) {
            return;
        }
        const first = parts[0];
        if (!first || !('s' in first)) {
            err('unsafe_url_template', 'An address that starts with a value of a field could say javascript:. Start it with a fixed part (/path/, #, https://host/) or use {{link field}}.', at);
            return;
        }
        const { value, unknownEntityBeforePath } = normalizeUrl(first.s);
        if (unknownEntityBeforePath || !(SAFE_START.test(value) || HAS_DELIMITER_FIRST.test(value))) {
            err('unsafe_url_template', 'An address that mixes fixed text and a field needs a fixed start that settles where it goes (/path/, #, ?, https://host/) or use {{link field}}.', at);
            return;
        }
        const bad = checkStaticUrl(local, lname, first.s);
        if (bad) {
            err('unsafe_url', bad, at);
        }
    };

    /** Reads a start tag from the `<` at `i`; returns the index after it. */
    const readStartTag = (i: number): number => {
        let j = i + 1;
        while (j < n && !isWs(text[j]) && text[j] !== '/' && text[j] !== '>') {
            if (text[j] === PH) {
                err('template_tag_in_markup', 'A template tag cannot be part of an element name.', j);
                return n;
            }
            j++;
        }
        const name = text.slice(i + 1, j);
        if (!/^[A-Za-z][A-Za-z0-9:_-]*$/.test(name)) {
            err('invalid_element', `"${name.slice(0, 30)}" is not a valid element name.`, i);
            return n;
        }
        const lower = name.toLowerCase();
        const local = lower.slice(lower.lastIndexOf(':') + 1);
        if (FORBIDDEN_ELEMENTS.has(lower) || FORBIDDEN_ELEMENTS.has(local)) {
            err('forbidden_element', `The element <${lower}> is not allowed in a template.`, i);
        }
        let selfClosing = false;
        for (;;) {
            while (j < n && isWs(text[j])) {
                j++;
            }
            if (j >= n) {
                err('unterminated_tag', `The tag <${lower} is never closed.`, i);
                return n;
            }
            const c = text[j];
            if (c === '>') {
                break;
            }
            if (c === '/') {
                if (text[j + 1] === '>') {
                    selfClosing = true;
                    j++;
                    break;
                }
                j++;
                continue;
            }
            if (c === PH) {
                err('template_tag_in_markup', 'A template tag can only be used in text and inside a quoted attribute value.', j);
                return n;
            }
            const nameStart = j;
            j++;
            while (j < n && !isWs(text[j]) && text[j] !== '/' && text[j] !== '>' && text[j] !== '=') {
                if (text[j] === PH) {
                    err('template_tag_in_markup', 'A template tag cannot be part of an attribute name.', j);
                    return n;
                }
                j++;
            }
            const attrName = text.slice(nameStart, j);
            let k = j;
            while (k < n && isWs(text[k])) {
                k++;
            }
            const parts: Part[] = [];
            if (text[k] === '=') {
                k++;
                while (k < n && isWs(text[k])) {
                    k++;
                }
                const q = text[k];
                if (q === '"' || q === "'") {
                    let m = k + 1;
                    let buf = '';
                    while (m < n && text[m] !== q) {
                        if (text[m] === PH) {
                            if (buf !== '') {
                                parts.push({ s: buf });
                                buf = '';
                            }
                            parts.push({ ph: phIndex.get(m) ?? 0 });
                        } else {
                            buf += text[m];
                        }
                        m++;
                    }
                    if (m >= n) {
                        err('unterminated_tag', `The attribute ${attrName.slice(0, 30)} of <${lower}> is never closed.`, i);
                        return n;
                    }
                    if (buf !== '') {
                        parts.push({ s: buf });
                    }
                    j = m + 1;
                } else {
                    let m = k;
                    let buf = '';
                    while (m < n && !isWs(text[m]) && text[m] !== '>') {
                        if (text[m] === PH) {
                            err('template_tag_in_markup', 'A template tag in an attribute value needs quotes around the value.', m);
                            return n;
                        }
                        buf += text[m];
                        m++;
                    }
                    parts.push({ s: buf });
                    j = m;
                }
            } else {
                parts.push({ s: '' });
            }
            checkAttribute(lower, local, attrName, parts, i);
        }
        tokens.push({ kind: 'open', name: lower, start: i, end: j + 1, gt: j, selfClosing });
        let next = j + 1;
        if (RCDATA.has(lower) && !selfClosing) {
            const re = new RegExp(`</${lower}(?=[\\s/>])`, 'ig');
            re.lastIndex = next;
            const close = re.exec(text);
            if (!close) {
                err('unclosed_element', `<${lower}> is never closed: everything after it would become its text.`, i);
                return n;
            }
            for (let p = text.indexOf('<' + PH, next); p !== -1 && p < close.index; p = text.indexOf('<' + PH, p + 1)) {
                err('template_tag_in_markup', 'A template tag cannot directly follow a < .', p);
            }
            next = close.index;
        }
        return next;
    };

    let i = 0;
    while (i < n && errors.length < 30) {
        if (text[i] !== '<') {
            i++;
            continue;
        }
        const c = text[i + 1] ?? '';
        if (isLetter(c)) {
            i = readStartTag(i);
        } else if (c === '/') {
            const d = text[i + 2] ?? '';
            if (!isLetter(d)) {
                err('template_markup_declaration', 'A "</" must be followed by an element name.', i);
                i += 2;
                continue;
            }
            let j = i + 2;
            while (j < n && !isWs(text[j]) && text[j] !== '>' && text[j] !== '/') {
                if (text[j] === PH) {
                    err('template_tag_in_markup', 'A template tag cannot be part of an element name.', j);
                    return { errors, warnings, tokens };
                }
                j++;
            }
            const name = text.slice(i + 2, j).toLowerCase();
            let k = j;
            while (k < n && isWs(text[k])) {
                k++;
            }
            if (text[k] !== '>' || !/^[a-z][a-z0-9:_-]*$/.test(name)) {
                err('invalid_end_tag', `The end tag </${name.slice(0, 30)} is malformed.`, i);
                i = j;
                continue;
            }
            tokens.push({ kind: 'close', name, start: i, end: k + 1, gt: k, selfClosing: false });
            i = k + 1;
        } else if (c === '!' || c === '?') {
            err('template_markup_declaration', 'Comments, <!doctype>, <![CDATA[ and <? are not allowed in a template.', i);
            i += 2;
        } else if (c === PH) {
            err('template_tag_in_markup', 'A template tag cannot directly follow a < : it could make an element out of a value.', i);
            i += 1;
        } else {
            i++;
        }
    }

    // the elements must close in order; a `<textarea>` or `<title>` that is not closed was already refused
    const stack: HtmlToken[] = [];
    for (const t of tokens) {
        if (t.kind === 'open') {
            if (!VOID_ELEMENTS.has(t.name) && !t.selfClosing) {
                stack.push(t);
            }
        } else if (!VOID_ELEMENTS.has(t.name)) {
            const at = stack.map((s) => s.name).lastIndexOf(t.name);
            if (at === -1) {
                warnings.push({ code: 'unbalanced_element', message: `</${t.name}> closes nothing in this template.`, line: lineOf(t.start) });
            } else {
                for (const skipped of stack.splice(at).slice(1)) {
                    if (!OPTIONAL_END.has(skipped.name)) {
                        warnings.push({ code: 'unbalanced_element', message: `<${skipped.name}> is not closed before </${t.name}>.`, line: lineOf(skipped.start) });
                    }
                }
            }
        }
    }
    for (const left of stack) {
        if (!OPTIONAL_END.has(left.name)) {
            warnings.push({ code: 'unbalanced_element', message: `<${left.name}> is never closed.`, line: lineOf(left.start) });
        }
    }
    return { errors, warnings, tokens };
}

// ---------------------------------------------------------------- compile

interface Seg {
    start: number;
    node: Extract<TplNode, { t: 'text' }> | null;
    line: number;
}

/** Parses, checks (fields and HTML) and prepares a template. `template` is null when there are errors. */
export function compileTemplate(source: string, o: CompileOptions): { template: CompiledTemplate | null; errors: TplIssue[]; warnings: TplIssue[] } {
    if (typeof source !== 'string') {
        return { template: null, errors: [{ code: 'template_syntax', message: 'The template is not text.', line: 1 }], warnings: [] };
    }
    if (source.length > MAX_TEMPLATE_BYTES || new TextEncoder().encode(source).length > MAX_TEMPLATE_BYTES) {
        return { template: null, errors: [{ code: 'template_too_large', message: `A template has at most ${MAX_TEMPLATE_BYTES / 1024} KB.`, line: 1 }], warnings: [] };
    }
    const bad = BAD_CHARS.exec(source);
    if (bad) {
        return { template: null, errors: [{ code: 'invalid_character', message: 'The template holds a control character.', line: lineAt(source, bad.index) }], warnings: [] };
    }
    const parsed = parseTemplate(source);
    const errors = [...parsed.errors];
    const warnings: TplIssue[] = [];
    const out = { errors, assets: new Set<string>(), children: false };
    checkFields(parsed.nodes, o.fields, false, o, out);

    // flatten: text as it is, every template tag as one private character, then check the HTML around them
    let text = '';
    const phs: Ph[] = [];
    const segs: Seg[] = [];
    const fieldOf = (name: string): Field | undefined => o.fields.find((f) => f.name === name);
    const phLines: number[] = [];
    const walk = (nodes: TplNode[], inEach: boolean): void => {
        for (const node of nodes) {
            if (node.t === 'text') {
                segs.push({ start: text.length, node, line: node.line });
                text += node.text;
            } else {
                segs.push({ start: text.length, node: null, line: node.line });
                phs.push({ node, inEach });
                phLines.push(node.line);
                text += PH;
                if (node.t === 'if') {
                    walk(node.then, inEach);
                    if (node.else.length > 0) {
                        segs.push({ start: text.length, node: null, line: node.line });
                        phs.push({ node: { t: 'text', text: '', line: node.line }, inEach });
                        text += PH;
                        walk(node.else, inEach);
                    }
                    segs.push({ start: text.length, node: null, line: node.line });
                    phs.push({ node: { t: 'text', text: '', line: node.line }, inEach });
                    text += PH;
                } else if (node.t === 'each') {
                    walk(node.body, true);
                    segs.push({ start: text.length, node: null, line: node.line });
                    phs.push({ node: { t: 'text', text: '', line: node.line }, inEach: true });
                    text += PH;
                }
            }
        }
    };
    walk(parsed.nodes, false);
    const lineOf = (offset: number): number => {
        let lo = 0;
        let hi = segs.length - 1;
        while (lo < hi) {
            const mid = (lo + hi + 1) >> 1;
            if (segs[mid].start <= offset) {
                lo = mid;
            } else {
                hi = mid - 1;
            }
        }
        const seg = segs[lo];
        if (!seg) {
            return 1;
        }
        return seg.node ? seg.line + countNewlines(text, seg.start, Math.min(offset, seg.start + seg.node.text.length)) : seg.line;
    };
    if (errors.length === 0 || errors.every((e) => e.code !== 'template_syntax' && e.code !== 'template_unbalanced' && e.code !== 'template_raw_output')) {
        const html = checkHtml(text, phs, lineOf);
        errors.push(...html.errors);
        warnings.push(...html.warnings);
        // the editor's marker on an element whose only content is one {{field}} of a string or text field
        if (html.errors.length === 0) {
            const phAt = (p: number): number => {
                let k = 0;
                for (let q = text.indexOf(PH); q !== -1 && q < p; q = text.indexOf(PH, q + 1)) {
                    k++;
                }
                return k;
            };
            html.tokens.forEach((t, idx) => {
                const next = html.tokens[idx + 1];
                if (t.kind !== 'open' || t.selfClosing || VOID_ELEMENTS.has(t.name) || text[t.end] !== PH || !next || next.kind !== 'close' || next.name !== t.name || next.start !== t.end + 1) {
                    return;
                }
                const ph = phs[phAt(t.end)];
                const node = ph?.node;
                if (!node || node.t !== 'var' || node.helper !== 'text' || ph.inEach || !['string', 'text'].includes(fieldOf(node.name)?.type ?? '')) {
                    return;
                }
                const seg = [...segs].reverse().find((s) => s.node && s.start <= t.gt);
                if (seg?.node) {
                    (seg.node.markers ??= []).push({ at: t.gt - seg.start, field: node.name });
                }
            });
        }
    }
    if (o.container && !out.children && errors.length === 0) {
        warnings.push({ code: 'children_unused', message: 'The block is a container but the template has no {{children}}: its child blocks are never shown.', line: 1 });
    }
    errors.sort((a, b) => a.line - b.line);
    return errors.length > 0 ? { template: null, errors, warnings } : { template: { nodes: parsed.nodes, usesChildren: out.children, assets: [...out.assets].sort() }, errors, warnings };
}

// ---------------------------------------------------------------- renderer

export interface TemplateEnv {
    /** The address of a link value, or null when it cannot be resolved. */
    link(value: LinkValue | null): string | null;
    media(id: string): { url: string; alt: string } | null;
    markdown(text: string): string;
    /** The built address of a package file, or null when it has none. */
    asset(path: string): string | null;
    children(): string;
}

interface RenderState {
    iterations: number;
    size: number;
    full: boolean;
}

/** Renders a compiled template with the settings of a block. Everything written from a setting is escaped. */
export function renderTemplate(t: CompiledTemplate, reader: Reader, env: TemplateEnv): string {
    const st: RenderState = { iterations: 0, size: 0, full: false };
    const html = renderNodes(t.nodes, reader, env, st, null, true);
    return st.full ? '' : html;
}

function truthy(r: Reader, name: string, ftype: FieldType, env: TemplateEnv): boolean {
    const v = r.value(name);
    switch (ftype) {
        case 'boolean':
            return r.bool(name);
        case 'number':
            return typeof v === 'number' && Number.isFinite(v);
        case 'list':
            return r.list(name).length > 0;
        case 'link':
            return env.link(r.link(name)) !== null;
        case 'media':
            return typeof v === 'string' && v !== '' && env.media(v) !== null;
        case 'select':
            return r.sel(name) !== '';
        default:
            return typeof v === 'string' && v.trim() !== '';
    }
}

function renderNodes(nodes: TplNode[], r: Reader, env: TemplateEnv, st: RenderState, index: number | null, top: boolean): string {
    let out = '';
    for (const node of nodes) {
        if (st.full) {
            return '';
        }
        switch (node.t) {
            case 'text': {
                let text = node.text;
                if (node.markers && top) {
                    let shift = 0;
                    for (const m of node.markers) {
                        const attr = r.fa(m.field);
                        if (attr) {
                            text = text.slice(0, m.at + shift) + attr + text.slice(m.at + shift);
                            shift += attr.length;
                        }
                    }
                }
                out += text;
                break;
            }
            case 'var':
                out += renderVar(node, r, env);
                break;
            case 'asset': {
                const address = env.asset(node.path);
                out += address === null ? '' : esc(address);
                break;
            }
            case 'children':
                out += env.children();
                break;
            case 'index':
                out += String(index ?? 0);
                break;
            case 'if':
                out += renderNodes(truthy(r, node.name, node.ftype, env) ? node.then : node.else, r, env, st, index, top);
                break;
            case 'each': {
                const rows = r.list(node.name);
                for (let i = 0; i < rows.length; i++) {
                    if (++st.iterations > MAX_ITERATIONS) {
                        st.full = true;
                        return '';
                    }
                    out += renderNodes(node.body, rows[i], env, st, i, false);
                }
                break;
            }
        }
        st.size = Math.max(st.size, out.length);
        if (st.size > MAX_OUTPUT) {
            st.full = true;
            return '';
        }
    }
    return out;
}

function renderVar(node: Extract<TplNode, { t: 'var' }>, r: Reader, env: TemplateEnv): string {
    switch (node.helper) {
        case 'text':
            if (node.ftype === 'number') {
                const v = r.value(node.name);
                return typeof v === 'number' && Number.isFinite(v) ? esc(String(v)) : '';
            }
            return esc(node.ftype === 'select' ? r.sel(node.name) : r.str(node.name));
        case 'md':
            return r.has(node.name) ? env.markdown(r.str(node.name)) : '';
        case 'link': {
            const href = env.link(r.link(node.name));
            return href === null ? '' : esc(href);
        }
        case 'media': {
            const m = env.media(r.str(node.name));
            return m ? esc(m.url) : '';
        }
        case 'alt': {
            const m = env.media(r.str(node.name));
            return m ? esc(m.alt) : '';
        }
    }
}
