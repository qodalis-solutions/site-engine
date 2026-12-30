import type { Reader } from './context';
import { esc } from './html';
import { isValidAnchor } from './links';
import { parserProblem, TABLE_CONTEXT } from './script-forms';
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

export type TplHelper = 'text' | 'md' | 'link' | 'media' | 'alt' | 'button';

export type TplNode =
    | { t: 'text'; text: string; line: number; markers?: Array<{ at: number; field: string }> }
    | { t: 'var'; name: string; helper: TplHelper; ftype: FieldType; line: number }
    | { t: 'asset'; path: string; line: number }
    | { t: 'children'; line: number }
    | { t: 'index'; line: number }
    /** `eq`: the literal of `{{#if (eq field "value")}}` (a string or a number); absent for a plain `{{#if field}}`. */
    | { t: 'if'; name: string; ftype: FieldType; eq?: string | number; then: TplNode[]; else: TplNode[]; line: number }
    | { t: 'each'; name: string; body: TplNode[]; line: number }
    /** Made by the compiler around an address built from template tags (its quoted value): the result is normalised when rendered. */
    | { t: 'url'; body: TplNode[]; absolute: boolean; line: number };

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
const CTRL = '\uE101';
const BAD_CHARS = /[\u0000-\u0008\u000b\u000e-\u001f\u007f\uE000\uE001\uE100\uE101]/;
const RE_IF = new RegExp(`^#if\\s+(${NAME})$`);
// {{#if (eq field "text")}} or {{#if (eq field 12)}}: a literal on the right only; the text has no quote, backslash, < > & or control character
const RE_IF_EQ = new RegExp(`^#if\\s+\\(\\s*eq\\s+(${NAME})\\s+(?:"([^"\\\\<>&\\u0000-\\u001f\\u007f\\uE000-\\uE1FF{}]{0,64})"|(-?\\d{1,9}(?:\\.\\d{1,6})?))\\s*\\)$`);
const RE_EACH = new RegExp(`^#each\\s+(${NAME})$`);
const RE_HELPER = new RegExp(`^(md|link|media|button)\\s+(${NAME})$`);
const RE_ALT = new RegExp(`^media\\s+(${NAME})\\s+"alt"$`);
const RE_NAME = new RegExp(`^${NAME}$`);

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
            line += countNewlines(source, start, pos);
            continue;
        }
        const end = source.indexOf('}}', start + 2);
        if (end === -1) {
            err('template_syntax', 'A {{ is never closed.', start);
            break;
        }
        const inner = source.slice(start + 2, end);
        const tagLine = line;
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
        } else if ((m = RE_IF.exec(body))) {
            const node: TplNode = { t: 'if', name: m[1], ftype: 'string', then: [], else: [], line: tagLine };
            push(node);
            if (stack.length > MAX_NESTING) {
                err('template_too_deep', `Blocks nest at most ${MAX_NESTING} levels.`, start);
                continue;
            }
            stack.push({ kind: 'if', list: node.then, node, inElse: false, open: tagLine });
        } else if ((m = RE_IF_EQ.exec(body))) {
            const node: TplNode = { t: 'if', name: m[1], ftype: 'string', eq: m[2] !== undefined ? m[2] : Number(m[3]), then: [], else: [], line: tagLine };
            push(node);
            if (stack.length > MAX_NESTING) {
                err('template_too_deep', `Blocks nest at most ${MAX_NESTING} levels.`, start);
                continue;
            }
            stack.push({ kind: 'if', list: node.then, node, inElse: false, open: tagLine });
        } else if ((m = RE_EACH.exec(body))) {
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
        } else if ((m = RE_HELPER.exec(body))) {
            push({ t: 'var', name: m[2], helper: m[1] as TplHelper, ftype: 'string', line: tagLine });
        } else if ((m = RE_ALT.exec(body))) {
            push({ t: 'var', name: m[1], helper: 'alt', ftype: 'media', line: tagLine });
        } else if ((m = /^asset\s+"([^"]*)"$/.exec(body))) {
            if (!ASSET_PATH.test(m[1]) || m[1].includes('..') || m[1].includes('//')) {
                err('template_asset_path', `{{asset}} takes a path in assets/ of the package, like "assets/logo.svg" (a-z, 0-9, . _ / -).`, start);
            } else {
                push({ t: 'asset', path: m[1], line: tagLine });
            }
        } else if (RE_NAME.test(body)) {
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

const PLAIN_TYPES: FieldType[] = ['string', 'text', 'markdown', 'number', 'select', 'anchor', 'anchorRef'];
const MD_TYPES: FieldType[] = ['markdown', 'text', 'string'];

function checkFields(nodes: TplNode[], fields: Field[], inEach: boolean, o: CompileOptions, out: { errors: TplIssue[]; assets: Set<string>; children: number }): void {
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
                const allowed = node.helper === 'text' ? PLAIN_TYPES : node.helper === 'md' ? MD_TYPES : node.helper === 'link' || node.helper === 'button' ? ['link'] : ['media'];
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
            case 'url':
                break;
            case 'children':
                if (++out.children > 1) {
                    out.errors.push({ code: 'children_repeated', message: '{{children}} can be used once in a template: write it where the child blocks go.', line: node.line });
                }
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
                    if (node.eq !== undefined) {
                        const textual = f.type === 'select' || f.type === 'string' || f.type === 'text';
                        if (!(textual || f.type === 'number')) {
                            out.errors.push({ code: 'wrong_field_type', message: `(eq ${node.name} ...) compares a field of type select, string, text or number, but ${node.name} is ${f.type}.`, line: node.line });
                        } else if (typeof node.eq === 'number' && !(f.type === 'number' || f.type === 'select')) {
                            out.errors.push({ code: 'wrong_field_type', message: `(eq ${node.name} ${node.eq}) compares a number with a ${f.type} field: write the value in quotes.`, line: node.line });
                        } else if (typeof node.eq === 'string' && f.type === 'number') {
                            out.errors.push({ code: 'wrong_field_type', message: `(eq ${node.name} "${node.eq}") compares text with a number field: write the number without quotes.`, line: node.line });
                        }
                    }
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
    // foreign content (any case, any prefix): its parsing rules are not the ones of the checks below. Draw with an <img> and {{asset}}.
    'svg',
]);
const VOID_ELEMENTS = new Set(['area', 'base', 'br', 'col', 'embed', 'hr', 'img', 'input', 'link', 'meta', 'param', 'source', 'track', 'wbr']);
const OPTIONAL_END = new Set(['p', 'li', 'dt', 'dd', 'tr', 'td', 'th', 'thead', 'tbody', 'tfoot', 'option', 'optgroup', 'colgroup', 'caption', 'rt', 'rp']);
/** The elements whose content is text up to their end tag (the others, `script`, `style`, `xmp`, ..., are refused). */
const RCDATA = new Set(['textarea', 'title']);
const URL_ATTRIBUTES = new Set(['href', 'src', 'srcset', 'action', 'formaction', 'poster', 'data', 'cite', 'background', 'longdesc', 'ping', 'manifest', 'codebase', 'usemap', 'icon', 'dynsrc', 'lowsrc', 'xlink:href', 'attributionsrc', 'imagesrcset', 'profile', 'archive', 'classid']);
/** The attributes every element may carry (`aria-*` and `data-*` are allowed as well; `itemtype`/`itemid` are addresses that are never fetched). */
const GLOBAL_ATTRIBUTES = new Set(['class', 'id', 'title', 'lang', 'dir', 'role', 'tabindex', 'hidden', 'translate', 'inert', 'itemscope', 'itemprop', 'itemtype', 'itemid', 'itemref']);
/** The attributes of an element beyond the global ones. An element that is not listed has the global ones only. */
const ELEMENT_ATTRIBUTES: Record<string, ReadonlySet<string>> = {
    a: new Set(['href', 'target', 'rel', 'hreflang', 'download', 'type', 'referrerpolicy']),
    area: new Set(['href', 'alt', 'shape', 'coords', 'target', 'rel', 'download', 'referrerpolicy']),
    map: new Set(['name']),
    img: new Set(['src', 'srcset', 'sizes', 'alt', 'width', 'height', 'loading', 'decoding', 'fetchpriority', 'crossorigin', 'referrerpolicy', 'usemap', 'ismap']),
    source: new Set(['src', 'srcset', 'sizes', 'media', 'type', 'width', 'height']),
    video: new Set(['src', 'poster', 'controls', 'autoplay', 'loop', 'muted', 'playsinline', 'preload', 'width', 'height', 'crossorigin']),
    audio: new Set(['src', 'controls', 'autoplay', 'loop', 'muted', 'preload', 'crossorigin']),
    track: new Set(['src', 'kind', 'srclang', 'label', 'default']),
    canvas: new Set(['width', 'height']),
    col: new Set(['span']),
    colgroup: new Set(['span']),
    td: new Set(['colspan', 'rowspan', 'headers']),
    th: new Set(['colspan', 'rowspan', 'headers', 'scope', 'abbr']),
    ol: new Set(['start', 'reversed', 'type']),
    li: new Set(['value']),
    blockquote: new Set(['cite']),
    q: new Set(['cite']),
    del: new Set(['cite', 'datetime']),
    ins: new Set(['cite', 'datetime']),
    time: new Set(['datetime']),
    data: new Set(['value']),
    details: new Set(['open', 'name']),
    dialog: new Set(['open']),
    button: new Set(['type', 'disabled', 'name', 'value']),
    input: new Set(['type', 'name', 'value', 'placeholder', 'required', 'disabled', 'checked', 'min', 'max', 'step', 'maxlength', 'minlength', 'pattern', 'readonly', 'autocomplete', 'size', 'multiple', 'accept', 'list']),
    label: new Set(['for']),
    select: new Set(['name', 'multiple', 'disabled', 'required', 'size']),
    option: new Set(['value', 'selected', 'disabled', 'label']),
    optgroup: new Set(['label', 'disabled']),
    textarea: new Set(['name', 'rows', 'cols', 'placeholder', 'required', 'disabled', 'readonly', 'maxlength', 'minlength', 'wrap']),
    fieldset: new Set(['disabled', 'name']),
    output: new Set(['for', 'name']),
    meter: new Set(['value', 'min', 'max', 'low', 'high', 'optimum']),
    progress: new Set(['value', 'max']),
};
/**
 * Names that scripts read from `document` and `window` (an element with this `id` or `name` can take their place: DOM clobbering). The
 * engine writes no script itself; the list holds what theme and pack scripts, the editor's frame and the Console's scripts read. Compared in lower case.
 */
export const RESERVED_DOM_NAMES: ReadonlySet<string> = new Set(
    [
        // document
        'getElementById', 'getElementsByClassName', 'getElementsByName', 'getElementsByTagName', 'querySelector', 'querySelectorAll', 'createElement', 'createTextNode', 'createEvent', 'cookie', 'body', 'head',
        'forms', 'images', 'links', 'scripts', 'all', 'anchors', 'embeds', 'plugins', 'applets', 'documentElement', 'defaultView', 'currentScript', 'readyState', 'title', 'URL', 'domain', 'referrer', 'implementation',
        'activeElement', 'styleSheets', 'fonts', 'write', 'writeln', 'open', 'close', 'addEventListener', 'removeEventListener', 'dispatchEvent', 'designMode', 'compatMode', 'characterSet',
        // window
        'window', 'self', 'top', 'parent', 'frames', 'opener', 'location', 'name', 'document', 'history', 'navigator', 'fetch', 'localStorage', 'sessionStorage', 'postMessage', 'setTimeout', 'setInterval',
        'clearTimeout', 'clearInterval', 'XMLHttpRequest', 'dataLayer', 'matchMedia', 'getComputedStyle', 'requestAnimationFrame', 'IntersectionObserver', 'MutationObserver', 'customElements', 'crypto', 'performance',
        'origin', 'length', 'status', 'event', 'console', 'screen', 'alert', 'confirm', 'prompt',
        // the engine's and the Console's own namespaces
        'qs', 'qd', 'qodalis', '__qs', '__qd',
    ].map((x) => x.toLowerCase()),
);
const RESERVED_DOM_PREFIX = /^(?:(?:qs|qd)[-_]|__)/;
/** What a `referrerpolicy` may say: the policies that send no more than the default does. */
const REFERRER_POLICIES = new Set(['no-referrer', 'same-origin', 'strict-origin', 'strict-origin-when-cross-origin']);
const FORBIDDEN_ATTRIBUTES = new Set(['style', 'srcdoc', 'formaction', 'form', 'formtarget', 'formmethod', 'formenctype', 'formnovalidate', 'enctype', 'ping']);
const DENIED_SCHEMES = new Set(['javascript', 'vbscript', 'livescript', 'mocha', 'data', 'blob', 'file', 'filesystem']);
/** The schemes an address may carry, and only in the `href` of an `<a>`. */
const LINK_SCHEMES = new Set(['http', 'https', 'mailto', 'tel']);
const MAX_ELEMENT_DEPTH = 64;
/** Where `{{children}}` may stand: the direct parent must be flow content that accepts any block (the child's own wrapper is a `div`). */
const CHILDREN_PARENTS = new Set(['div', 'section', 'article', 'li', 'td', 'figure', 'main', 'aside', 'header', 'footer', 'nav', 'form', 'fieldset', 'details', 'blockquote']);
/** Where `{{md}}` (paragraphs, lists, headings, tables) would be moved, closed or foster-parented by the HTML parser. */
/** Where `{{button f}}` (a form with a button) cannot stand besides the parents of markdown: inside a link, a label or another form. */
/** `{{button}}` writes a form: it may not stand inside an element of these at any depth (a link, a control, a label or another form). */
const BUTTON_BAD_ANCESTORS = new Set(['a', 'button', 'label', 'form']);
const BUTTON_BAD_PARENTS = new Set(['a', 'label', 'form', 'dt', 'figcaption', 'legend', 'address']);
const MARKDOWN_BAD_PARENTS = new Set(['p', 'h1', 'h2', 'h3', 'h4', 'h5', 'h6', 'ul', 'ol', 'menu', 'dl', 'table', 'thead', 'tbody', 'tfoot', 'tr', 'colgroup', 'select', 'optgroup', 'datalist', 'option', 'button', 'summary', 'caption']);
/** Elements that are not allowed as a root of a template: they need a parent of their own (a list, a table, a select), and in a `div` the parser would move or drop them. */
const ROOT_NEEDS_PARENT = new Set(['li', 'dt', 'dd', 'tr', 'td', 'th', 'thead', 'tbody', 'tfoot', 'colgroup', 'col', 'caption', 'option', 'optgroup', 'rt', 'rp']);
const REL_BLANK = ' rel="noopener noreferrer"';
/** The named character references the checker reads (the names are case sensitive, as in HTML); any other name is "unknown". */
const ENTITIES: Record<string, string> = {
    amp: '&', AMP: '&', lt: '<', LT: '<', gt: '>', GT: '>', quot: '"', QUOT: '"', apos: "'", colon: ':', Tab: '\t', NewLine: '\n', nbsp: '\u00a0', lpar: '(', rpar: ')', sol: '/', bsol: '\\', num: '#',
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

/** An address built from template tags: where its quoted value is (offsets of the characters inside the quotes). */
interface UrlSpan {
    start: number;
    end: number;
    absolute: boolean;
}

/** One pass, linear in the input. */
const REFERENCE = /&#[xX]([0-9a-fA-F]+);?|&#([0-9]+);?|&([A-Za-z][A-Za-z0-9]*);?/g;

/**
 * The characters of an attribute value as a browser reads it, step one: character references decoded, named (`&comma;`, `&Tab;`) and
 * numeric (`&#44;`, `&#x2c;`), with or without the `;`. `unknown` is set when a named reference is not in the table (it could
 * stand for anything), `unknownBeforePath` when that happens before the first `/`, `?` or `#`.
 */
export function decodeReferences(raw: string): { value: string; unknown: boolean; unknownBeforePath: boolean } {
    let unknown = false;
    let unknownBeforePath = false;
    let pathSeen = false;
    let scanned = 0;
    const value = raw.replace(REFERENCE, (m: string, hex?: string, dec?: string, named?: string, offset?: number) => {
        const at = offset as number;
        if (!pathSeen) {
            // only the text since the last reference is new: the whole is looked at once
            pathSeen = /[/?#]/.test(raw.slice(scanned, at));
            scanned = at;
        }
        if (hex !== undefined || dec !== undefined) {
            const cp = hex !== undefined ? parseInt(hex, 16) : parseInt(dec as string, 10);
            return cp === 0 || cp > 0x10ffff || (cp >= 0xd800 && cp <= 0xdfff) ? '\uFFFD' : String.fromCodePoint(cp);
        }
        const v = Object.prototype.hasOwnProperty.call(ENTITIES, named as string) ? ENTITIES[named as string] : undefined;
        if (v !== undefined) {
            return v;
        }
        unknown = true;
        if (!pathSeen) {
            unknownBeforePath = true;
        }
        return m;
    });
    return { value, unknown, unknownBeforePath };
}

/** The characters of an attribute value as a browser reads it: references decoded, tabs and line breaks gone, leading control characters and spaces trimmed. */
export function normalizeUrl(raw: string): { value: string; unknownEntityBeforePath: boolean } {
    const d = decodeReferences(raw);
    return { value: stripUrl(d.value), unknownEntityBeforePath: d.unknownBeforePath };
}

const stripUrl = (decoded: string): string => decoded.replace(/[\t\n\r]/g, '').replace(/^[\u0000-\u0020]+/, '');

/**
 * The addresses of a `srcset` value, read the way the HTML algorithm reads it (white space and commas separate; a candidate is its
 * address and its descriptors, which end at a comma outside parentheses). The value must be decoded already.
 */
export function srcsetUrls(value: string): string[] {
    const isWs = (c: string): boolean => c === ' ' || c === '\t' || c === '\n' || c === '\f' || c === '\r';
    const urls: string[] = [];
    const n = value.length;
    let i = 0;
    while (i < n) {
        while (i < n && (isWs(value[i]) || value[i] === ',')) {
            i++;
        }
        if (i >= n) {
            break;
        }
        const start = i;
        while (i < n && !isWs(value[i])) {
            i++;
        }
        const url = value.slice(start, i);
        if (url.endsWith(',')) {
            urls.push(url.replace(/,+$/, ''));
            continue;
        }
        urls.push(url);
        let depth = 0;
        while (i < n) {
            const c = value[i++];
            if (c === '(') {
                depth++;
            } else if (c === ')' && depth > 0) {
                depth--;
            } else if (c === ',' && depth === 0) {
                break;
            }
        }
    }
    return urls;
}

/** An address with no `{{ }}` in it: refuse the schemes that run script or read local files, and everything that loads from elsewhere. */
function checkStaticUrl(tag: string, attr: string, raw: string): string | null {
    const { value, unknownEntityBeforePath } = normalizeUrl(raw);
    return checkDecodedUrl(tag, attr, value, unknownEntityBeforePath);
}

/** The same check for a value that has been through `decodeReferences` once already (a part of a `srcset`). */
function checkDecodedUrl(tag: string, attr: string, value: string, unknownEntityBeforePath: boolean): string | null {
    if (unknownEntityBeforePath) {
        return 'The address uses a character reference the checker cannot read before its path: write the address plainly.';
    }
    if (/^[/\\]{2}/.test(value)) {
        return 'An address that starts with // goes to another site: use a path of this site, or https://host/... in the href of a link.';
    }
    const scheme = /^([A-Za-z][A-Za-z0-9+.-]*):/.exec(value);
    if (!scheme) {
        return null;
    }
    const name = scheme[1].toLowerCase();
    if (name === 'data') {
        if (tag === 'img' && attr === 'src' && /^data:image\/[a-z0-9.+-]+[;,]/i.test(value)) {
            return null;
        }
        return 'A data: address is only allowed for an image (<img src>).';
    }
    if (DENIED_SCHEMES.has(name)) {
        return `The ${name}: address scheme is not allowed.`;
    }
    if (!LINK_SCHEMES.has(name)) {
        return `The ${name}: address scheme is not allowed.`;
    }
    if (tag !== 'a' || attr !== 'href') {
        return `An address with ${name}: goes to another site and is only allowed in the href of a link (<a href>); images, scripts and media are files of the package.`;
    }
    return null;
}

const SAFE_START = /^(?:https?:|mailto:|tel:)/i;
const HAS_DELIMITER_FIRST = /^[^:]*?[/?#]/;

interface HtmlResult {
    errors: TplIssue[];
    tokens: HtmlToken[];
    spans: UrlSpan[];
    /** The offsets (in the checked text) where an engine `rel` goes: right after the name of an element with `target="_blank"`. */
    blanks: number[];
}

/**
 * Checks the HTML of one run of a template: the text of a template (or of one branch, or of the body of one `{{#each}}`), with
 * `PH` where a value tag stood and `CTRL` where a `{{#if}}`/`{{#each}}` block stood. Every run starts and ends in element
 * content, and its elements must close inside it.
 */
/** The ids a template defines and the references to ids it holds (of all its runs), checked together at the end. */
interface IdSink {
    defs: Set<string>;
    refs: Array<{ key: string; attr: string; line: number }>;
}

/** The attributes whose value names the id of another element (space separated for most): they may only point at ids the same template defines. */
const ID_REFERENCES = new Set(['for', 'list', 'headers', 'itemref', 'usemap', 'aria-labelledby', 'aria-describedby', 'aria-controls', 'aria-owns', 'aria-activedescendant', 'aria-details', 'aria-errormessage', 'aria-flowto']);

function checkHtml(text: string, phs: Ph[], lineOf: (offset: number) => number, ids: IdSink): HtmlResult {
    const errors: TplIssue[] = [];
    const tokens: HtmlToken[] = [];
    const spans: UrlSpan[] = [];
    const blanks: number[] = [];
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
    const controlOutside = (at: number): void => err('control_tag_outside_content', '{{#if}}, {{#each}}, {{else}} and their ends can only stand in the content of an element, never inside a tag, an attribute, a comment or the text of <textarea> or <title>.', at);
    const valueTagOutside = (name: string, at: number): void => err('html_tag_outside_content', `{{${name}}} writes HTML and can only stand in the content of an element, never inside a tag, an attribute or the text of <textarea> or <title>.`, at);
    /** Whether a value tag may stand in an attribute value or in raw text (it writes escaped text only). */
    const escapedOnly = (k: number): { ok: boolean; name: string } => {
        const node = phs[k]?.node;
        if (!node) {
            return { ok: true, name: '' };
        }
        if (node.t === 'children') {
            return { ok: false, name: 'children' };
        }
        if (node.t === 'var' && (node.helper === 'md' || node.helper === 'button')) {
            return { ok: false, name: `${node.helper} ${node.name}` };
        }
        return { ok: true, name: '' };
    };

    const checkAttribute = (tag: string, local: string, name: string, parts: Part[], at: number): { span: boolean; blank: boolean } => {
        const none = { span: false, blank: false };
        const lname = name.toLowerCase();
        if (!/^[A-Za-z_:][A-Za-z0-9_:.-]*$/.test(name)) {
            err('invalid_attribute', `"${name.slice(0, 30)}" is not a valid attribute name.`, at);
            return none;
        }
        if (lname.startsWith('on')) {
            err('event_handler_attribute', `The attribute ${name} is an event handler: attach behaviour with data-* attributes and a script of the theme.`, at);
            return none;
        }
        if (FORBIDDEN_ATTRIBUTES.has(lname)) {
            err(lname === 'style' ? 'style_attribute' : 'forbidden_attribute', `The attribute ${name} is not allowed${lname === 'style' ? ': use classes and the theme\'s stylesheet' : ''}.`, at);
            return none;
        }
        if (lname === 'data-block-id' || lname.startsWith('data-qs-')) {
            err('reserved_attribute', `${name} is written by the engine for the editor.`, at);
            return none;
        }
        if (!FORBIDDEN_ELEMENTS.has(local) && !(GLOBAL_ATTRIBUTES.has(lname) || /^(?:data|aria)-[a-z0-9_.:-]+$/.test(lname) || (ELEMENT_ATTRIBUTES[local]?.has(lname) ?? false))) {
            err('unknown_attribute', `The attribute ${name.slice(0, 30)} is not one the engine allows on <${local}>: a template may use the global attributes (class, id, title, lang, dir, role, tabindex, hidden, aria-*, data-*) and the usual ones of the element.`, at);
            return none;
        }
        if (parts.some((p) => 's' in p && p.s.includes('<'))) {
            err('less_than_in_attribute', `The value of ${name.slice(0, 30)} holds a "<": write &lt; (the build refuses a raw < in an attribute, and percent-encode it, %3C, in a data: address).`, at);
            return none;
        }
        if (lname === 'referrerpolicy' || lname === 'crossorigin') {
            const value = parts.map((p) => ('s' in p ? p.s : '\uE100')).join('').toLowerCase();
            if (lname === 'referrerpolicy' ? !REFERRER_POLICIES.has(value) : value !== '' && value !== 'anonymous') {
                err('unsafe_attribute_value', lname === 'referrerpolicy' ? 'referrerpolicy may be no-referrer, same-origin, strict-origin or strict-origin-when-cross-origin, written out: the others send more than the default does.' : 'crossorigin may be empty or "anonymous", written out: "use-credentials" sends cookies to another site.', at);
            }
            return none;
        }
        const tags = parts.filter((p): p is { ph: number } => 'ph' in p);
        for (const t of tags) {
            const v = escapedOnly(t.ph);
            if (!v.ok) {
                valueTagOutside(v.name, at);
                return none;
            }
        }
        if (lname === 'id' || lname === 'name') {
            if (tags.length > 0) {
                const first = parts[0];
                if (!first || !('s' in first) || !/^[A-Za-z][A-Za-z0-9]*[-_]/.test(first.s) || RESERVED_DOM_PREFIX.test(first.s.toLowerCase())) {
                    err('dom_name_needs_prefix', `An ${lname} built from a field starts with a fixed prefix of letters and digits that ends in - or _ (${lname}="item-{{x}}"): a value an editor types could be the name of something a script reads (DOM clobbering). Not qs-, qd- or __.`, at);
                }
            } else {
                const fixed = parts.map((p) => ('s' in p ? p.s : '')).join('').toLowerCase();
                if (RESERVED_DOM_NAMES.has(fixed) || RESERVED_DOM_PREFIX.test(fixed) && fixed !== '') {
                    err('reserved_dom_name', `The ${lname} "${fixed.slice(0, 30)}" is the name of something that scripts read from the document or the window (or starts with qs-, qd-, __, which are the engine's): choose another one.`, at);
                }
            }
        }
        {
            const key = (list: Part[]): string => list.map((p) => ('s' in p ? p.s : `\uE100${(phs[p.ph]?.node as { helper?: string; name?: string } | undefined)?.helper ?? ''}:${(phs[p.ph]?.node as { name?: string } | undefined)?.name ?? ''}\uE100`)).join('');
            if (lname === 'id' || (lname === 'name' && local === 'map')) {
                ids.defs.add(key(parts));
            } else if (ID_REFERENCES.has(lname) || (lname === 'name' && local === 'details')) {
                const k = key(parts);
                const names = tags.length === 0 ? k.split(/[ \t\n\f\r]+/).filter((x) => x !== '') : [k];
                for (const nm of names) {
                    ids.refs.push({ key: lname === 'usemap' ? nm.replace(/^#/, '') : nm, attr: lname, line: lineOf(at) });
                }
            }
        }
        if (lname === 'target') {
            const value = parts.map((p) => ('s' in p ? p.s : '\uE100')).join('');
            if (value !== '_blank' && value !== '_self') {
                err('invalid_target', 'target is "_blank" or "_self", written out: a link opens in this window or in a new one (the engine adds rel="noopener noreferrer").', at);
                return none;
            }
            return { span: false, blank: value === '_blank' };
        }
        if (!URL_ATTRIBUTES.has(lname) && !URL_ATTRIBUTES.has(lname.replace(/^[a-z]+:/, ''))) {
            return none;
        }
        const isSrcset = lname === 'srcset';
        if (tags.length === 0) {
            const value = parts.map((p) => ('s' in p ? p.s : '')).join('');
            if (isSrcset) {
                // decode the whole value first (a reference may be a comma or a space), then split it as the browser does
                const decoded = decodeReferences(value);
                if (decoded.unknown) {
                    err('unsafe_url', 'A srcset uses a character reference the checker cannot read: write the value plainly.', at);
                    return none;
                }
                for (const url of srcsetUrls(decoded.value)) {
                    const bad = checkDecodedUrl(local, lname, stripUrl(url), false);
                    if (bad) {
                        err('unsafe_url', bad, at);
                        return none;
                    }
                }
                return none;
            }
            const bad = checkStaticUrl(local, lname, value);
            if (bad) {
                err('unsafe_url', bad, at);
            }
            return none;
        }
        if (isSrcset) {
            err('unsafe_url_template', 'A srcset cannot hold template tags.', at);
            return none;
        }
        const absolute = local === 'a' && lname === 'href';
        const onlyTag = parts.length === 1 && 'ph' in parts[0] ? phs[parts[0].ph].node : null;
        if (onlyTag && ((onlyTag.t === 'var' && (onlyTag.helper === 'link' || onlyTag.helper === 'media' || (onlyTag.helper === 'text' && onlyTag.ftype === 'anchorRef'))) || onlyTag.t === 'asset')) {
            return { span: true, blank: false };
        }
        if (tags.some((t) => { const n = phs[t.ph]?.node; return n?.t === 'var' && n.helper === 'text' && n.ftype === 'anchorRef'; })) {
            err('anchor_ref_prefix', 'A field of type anchorRef writes #name itself: use it alone as the whole address, href="{{target}}".', at);
            return none;
        }
        const first = parts[0];
        if (!first || !('s' in first)) {
            err('unsafe_url_template', 'An address that starts with a value of a field could say javascript:. Start it with a fixed part (/path/, #, https://host/) or use {{link field}}.', at);
            return none;
        }
        const { value, unknownEntityBeforePath } = normalizeUrl(first.s);
        if (unknownEntityBeforePath || !(SAFE_START.test(value) || HAS_DELIMITER_FIRST.test(value))) {
            err('unsafe_url_template', 'An address that mixes fixed text and a field needs a fixed start that settles where it goes (/path/, #, ?, https://host/) or use {{link field}}.', at);
            return none;
        }
        const bad = checkStaticUrl(local, lname, first.s);
        if (bad) {
            err('unsafe_url', bad, at);
            return none;
        }
        void absolute;
        return { span: true, blank: false };
    };

    /** Reads a start tag from the `<` at `i`; returns the index after it. */
    const readStartTag = (i: number): number => {
        let j = i + 1;
        while (j < n && !isWs(text[j]) && text[j] !== '/' && text[j] !== '>') {
            if (text[j] === CTRL) {
                controlOutside(j);
                return n;
            }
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
        const nameEnd = j;
        const lower = name.toLowerCase();
        const local = lower.slice(lower.lastIndexOf(':') + 1);
        if (FORBIDDEN_ELEMENTS.has(lower) || FORBIDDEN_ELEMENTS.has(local)) {
            err('forbidden_element', local === 'svg' || local === 'math' ? `The element <${lower}> is not allowed in a template: draw with an <img> and {{asset "assets/x.svg"}}.` : `The element <${lower}> is not allowed in a template.`, i);
        }
        let blank = false;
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
                    j++;
                    break;
                }
                j++;
                continue;
            }
            if (c === CTRL) {
                controlOutside(j);
                return n;
            }
            if (c === PH) {
                err('template_tag_in_markup', 'A template tag can only be used in text and inside a quoted attribute value.', j);
                return n;
            }
            const nameStart = j;
            j++;
            while (j < n && !isWs(text[j]) && text[j] !== '/' && text[j] !== '>' && text[j] !== '=') {
                if (text[j] === CTRL) {
                    controlOutside(j);
                    return n;
                }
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
            let valueStart = -1;
            let valueEnd = -1;
            if (text[k] === '=') {
                k++;
                while (k < n && isWs(text[k])) {
                    k++;
                }
                const q = text[k];
                if (q === '"' || q === "'") {
                    let m = k + 1;
                    valueStart = m;
                    let buf = '';
                    while (m < n && text[m] !== q) {
                        if (text[m] === CTRL) {
                            controlOutside(m);
                            return n;
                        }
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
                    valueEnd = m;
                    if (buf !== '') {
                        parts.push({ s: buf });
                    }
                    j = m + 1;
                } else {
                    let m = k;
                    let buf = '';
                    while (m < n && !isWs(text[m]) && text[m] !== '>') {
                        if (text[m] === CTRL) {
                            controlOutside(m);
                            return n;
                        }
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
            const res = checkAttribute(lower, local, attrName, parts, i);
            if (res.blank) {
                blank = true;
            }
            if (res.span && valueStart !== -1) {
                spans.push({ start: valueStart, end: valueEnd, absolute: local === 'a' && attrName.toLowerCase() === 'href' });
            }
        }
        if (blank) {
            blanks.push(nameEnd);
        }
        tokens.push({ kind: 'open', name: lower, start: i, end: j + 1, gt: j, selfClosing: false });
        let next = j + 1;
        if (RCDATA.has(lower)) {
            const re = new RegExp(`</${lower}(?=[\\s/>])`, 'ig');
            re.lastIndex = next;
            const close = re.exec(text);
            if (!close) {
                err('unclosed_element', `<${lower}> is never closed: everything after it would become its text.`, i);
                return n;
            }
            let markup = false;
            for (let p = next; p < close.index; p++) {
                const ch = text[p];
                if (ch === '<' && !markup) {
                    markup = true;
                    err('rcdata_markup', `The text of <${lower}> holds no "<": write &lt; (an element would be read as text there, and the checks cannot see it).`, p);
                } else if (ch === CTRL) {
                    controlOutside(p);
                } else if (ch === PH) {
                    const v = escapedOnly(phIndex.get(p) ?? -1);
                    if (!v.ok) {
                        valueTagOutside(v.name, p);
                    }
                }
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
                if (text[j] === PH || text[j] === CTRL) {
                    if (text[j] === CTRL) {
                        controlOutside(j);
                    } else {
                        err('template_tag_in_markup', 'A template tag cannot be part of an element name.', j);
                    }
                    return { errors, tokens, spans, blanks };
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
        } else if (c === PH || c === CTRL) {
            if (c === CTRL) {
                controlOutside(i + 1);
            } else {
                err('template_tag_in_markup', 'A template tag cannot directly follow a < : it could make an element out of a value.', i);
            }
            i += 1;
        } else {
            err('bare_less_than', 'A < in text must start a complete tag or end tag inside the same part of the template: write &lt; for a literal less-than sign (a part is the whole template, one {{#if}} branch or one {{#each}} body, so a < at the end of one would join the text after it).', i);
            i++;
        }
    }
    // a part may not end inside an entity: the text next to it (a value, the other branch) would complete it
    {
        const split = /&#?[A-Za-z0-9]*(?=[\uE100\uE101]|$)/.exec(text);
        if (split) {
            err('entity_split', 'A character reference (&amp; &lt; &#60; ...) must be complete, with its ; , inside the same part of the template: write &amp; for a literal ampersand next to a {{ }} tag or at the end of a branch.', split.index);
        }
    }

    // the elements must close in order, inside this run: every element opened here is closed here, and nothing opened outside is closed
    const stack: HtmlToken[] = [];
    for (const t of tokens) {
        if (t.kind === 'open') {
            if (VOID_ELEMENTS.has(t.name)) {
                continue;
            }
            if (stack.length >= MAX_ELEMENT_DEPTH) {
                err('template_too_deep', `Elements nest at most ${MAX_ELEMENT_DEPTH} levels.`, t.start);
                break;
            }
            stack.push(t);
        } else if (VOID_ELEMENTS.has(t.name)) {
            err('unbalanced_element', `</${t.name}> closes nothing: <${t.name}> has no end tag.`, t.start);
        } else {
            let at = -1;
            for (let s = stack.length - 1; s >= 0; s--) {
                if (stack[s].name === t.name) {
                    at = s;
                    break;
                }
            }
            if (at === -1) {
                err('unbalanced_element', `</${t.name}> closes nothing that was opened in the same part of the template (the whole template, or one {{#if}} branch, or one {{#each}} body).`, t.start);
            } else {
                for (const skipped of stack.splice(at).slice(1)) {
                    if (!OPTIONAL_END.has(skipped.name)) {
                        err('unbalanced_element', `<${skipped.name}> is not closed before </${t.name}>.`, skipped.start);
                    }
                }
            }
        }
    }
    for (const left of stack) {
        if (!OPTIONAL_END.has(left.name)) {
            err('unbalanced_element', `<${left.name}> is never closed in the same part of the template (the whole template, or one {{#if}} branch, or one {{#each}} body).`, left.start);
        }
    }
    return { errors, tokens, spans, blanks };
}

// ---------------------------------------------------------------- compile

interface Seg {
    start: number;
    idx: number;
    node: Extract<TplNode, { t: 'text' }> | null;
    line: number;
}

type Op = { at: number } & ({ k: 'marker'; field: string; gt: number } | { k: 'rel' } | { k: 'url'; span: UrlSpan });

/** Where a run of a template stands: the elements around it (outermost first) and whether the only one is the wrapper the engine writes. */
interface RunPlace {
    stack: string[];
    atRoot: boolean;
}

type TextNode = Extract<TplNode, { t: 'text' }>;

/** Splits a text node at `p`; markers go with their characters (a marker at `p` goes to the right half). */
function cut(node: TextNode, p: number): [TextNode, TextNode] {
    const left: TextNode = { t: 'text', text: node.text.slice(0, p), line: node.line };
    const right: TextNode = { t: 'text', text: node.text.slice(p), line: node.line };
    for (const m of node.markers ?? []) {
        if (m.at < p) {
            (left.markers ??= []).push(m);
        } else {
            (right.markers ??= []).push({ at: m.at - p, field: m.field });
        }
    }
    return [left, right];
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
    const out = { errors, assets: new Set<string>(), children: 0 };
    checkFields(parsed.nodes, o.fields, false, o, out);

    const fieldOf = (name: string): Field | undefined => o.fields.find((f) => f.name === name);
    const later: Array<() => void> = [];
    const ids: IdSink = { defs: new Set(), refs: [] };
    const checkRun = (nodes: TplNode[], inEach: boolean, where: RunPlace): void => {
        // the elements the run stands in (outermost first): for the first run, the wrapper <div> the engine writes around a block
        const base = where.stack;
        const offsets = new Map<TplNode, number>();
        // flatten: text as it is, every value tag as one private character, every block as another; the blocks are checked as runs of their own
        let text = '';
        const phs: Ph[] = [];
        const segs: Seg[] = [];
        nodes.forEach((node, idx) => {
            offsets.set(node, text.length);
            if (node.t === 'text') {
                segs.push({ start: text.length, idx, node, line: node.line });
                text += node.text;
            } else {
                segs.push({ start: text.length, idx, node: null, line: node.line });
                if (node.t === 'if' || node.t === 'each') {
                    text += CTRL;
                } else {
                    phs.push({ node, inEach });
                    text += PH;
                }
            }
        });
        const segAt = (offset: number): Seg => {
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
            return segs[lo];
        };
        const lineOf = (offset: number): number => {
            const seg = segs.length > 0 ? segAt(offset) : null;
            if (!seg) {
                return 1;
            }
            return seg.node ? seg.line + countNewlines(text, seg.start, Math.min(offset, seg.start + seg.node.text.length)) : seg.line;
        };
        const html = checkHtml(text, phs, lineOf, ids);
        errors.push(...html.errors);
        const parentOf = new Map<TplNode, RunPlace>();
        if (html.errors.length === 0) {
            // the content model: the element a slot stands in, and the elements this run starts with
            const probes = nodes.filter((nd) => nd.t === 'children' || nd.t === 'if' || nd.t === 'each' || (nd.t === 'var' && (nd.helper === 'md' || nd.helper === 'button')));
            const stack: string[] = [...base];
            const root = base.length;
            let ti = 0;
            let prevEnd = 0;
            const svgOpen = (): number => stack.filter((x) => x === 'svg').length;
            const top = (): string => stack[stack.length - 1] ?? '';
            const sweep = (upTo: number): void => {
                while (ti < html.tokens.length && html.tokens[ti].start < upTo) {
                    const t = html.tokens[ti++];
                    const between = text.slice(prevEnd, t.start);
                    prevEnd = t.end;
                    if (TABLE_CONTEXT[top()] && svgOpen() === 0 && /[^ \t\n\f\r\u0001]/.test(between.replace(CTRL, ''))) {
                        errors.push({ code: 'html_content_model', message: `Text or a value inside <${top()}> is moved out of the table by the HTML parser: only rows and cells stand there.`, line: lineOf(t.start) });
                    }
                    if (t.kind === 'open') {
                        const rootNeedsParent = stack.length === root && where.atRoot && ROOT_NEEDS_PARENT.has(t.name);
                        if (rootNeedsParent) {
                            errors.push({ code: 'root_needs_parent', message: `<${t.name}> cannot be the outermost element of a block: it needs a parent of its own (a list, a table, a select). Wrap it in a <ul>, <table> or <div>.`, line: lineOf(t.start) });
                        } else {
                            const problem = parserProblem(t.name, stack, svgOpen());
                            if (problem !== null) {
                                errors.push({ code: 'html_content_model', message: `${problem}. Write the markup the way the HTML parser keeps it.`, line: lineOf(t.start) });
                            }
                        }
                        if (!VOID_ELEMENTS.has(t.name)) {
                            stack.push(t.name);
                        }
                    } else {
                        const at = stack.lastIndexOf(t.name);
                        if (at >= root) {
                            stack.length = at;
                        }
                    }
                }
            };
            for (const nd of probes) {
                sweep(offsets.get(nd) ?? 0);
                const atRoot = where.atRoot && stack.length === root;
                const parent = atRoot ? null : top();
                parentOf.set(nd, { stack: [...stack], atRoot });
                const isButton = nd.t === 'var' && nd.helper === 'button';
                const isMd = nd.t === 'var' && nd.helper === 'md';
                if (nd.t === 'children' && parent !== null && !CHILDREN_PARENTS.has(parent)) {
                    errors.push({ code: 'children_in_restricted_element', message: `{{children}} cannot stand directly inside <${parent}>: the HTML parser would move the child blocks out of it. Put it in a <div>, <section>, <article>, <li>, <td>, <figure>, <main>, <aside>, <header>, <footer>, <nav>, <fieldset>, <details> or <blockquote>.`, line: nd.line });
                } else if (nd.t === 'var' && isButton && parent !== null && (MARKDOWN_BAD_PARENTS.has(parent) || BUTTON_BAD_PARENTS.has(parent))) {
                    errors.push({ code: 'button_in_restricted_element', message: `{{button ${nd.name}}} writes a small form, which cannot stand inside <${parent}>: put it in a <div>, <li>, <td> or <section>.`, line: nd.line });
                } else if (nd.t === 'var' && isButton && stack.some((e) => BUTTON_BAD_ANCESTORS.has(e))) {
                    errors.push({ code: 'button_in_restricted_element', message: `{{button ${nd.name}}} writes a small form, which cannot stand inside <${stack.filter((e) => BUTTON_BAD_ANCESTORS.has(e))[0]}>, at any depth: put it where a form may stand.`, line: nd.line });
                } else if (nd.t === 'var' && isMd && parent !== null && MARKDOWN_BAD_PARENTS.has(parent)) {
                    errors.push({ code: 'markdown_in_restricted_element', message: `{{md ${nd.name}}} writes paragraphs, lists and headings, which cannot stand directly inside <${parent}>: put it in a <div> or <section>.`, line: nd.line });
                } else if (nd.t === 'children' || isButton || isMd) {
                    // the slot as the element it writes: {{button}} a <form>, {{md}} a <p> (paragraphs, lists, headings), {{children}} a <div>
                    const problem = parserProblem(isButton ? 'form' : isMd ? 'p' : 'div', stack, svgOpen());
                    if (problem !== null) {
                        errors.push({ code: 'html_content_model', message: `${nd.t === 'children' ? '{{children}}' : `{{${isButton ? 'button' : 'md'} ${nd.t === 'var' ? nd.name : ''}}}`} stands where ${problem}. Put it where its output may stand.`, line: nd.line });
                    }
                }
            }
            sweep(Infinity);
        }
        if (html.errors.length === 0) {
            const ops: Op[] = [];
            const phAt = new Map<number, number>();
            {
                let k = 0;
                for (let p = text.indexOf(PH); p !== -1; p = text.indexOf(PH, p + 1)) {
                    phAt.set(p, k++);
                }
            }
            // the editor's marker on an element whose only content is one {{field}} of a string or text field
            if (!inEach) {
                html.tokens.forEach((t, idx) => {
                    const next = html.tokens[idx + 1];
                    if (t.kind !== 'open' || VOID_ELEMENTS.has(t.name) || text[t.end] !== PH || !next || next.kind !== 'close' || next.name !== t.name || next.start !== t.end + 1) {
                        return;
                    }
                    const ph = phs[phAt.get(t.end) ?? -1];
                    const node = ph?.node;
                    if (!node || node.t !== 'var' || node.helper !== 'text' || !['string', 'text'].includes(fieldOf(node.name)?.type ?? '')) {
                        return;
                    }
                    ops.push({ at: t.gt, k: 'marker', field: node.name, gt: t.gt });
                });
            }
            for (const at of html.blanks) {
                ops.push({ at, k: 'rel' });
            }
            for (const span of html.spans) {
                ops.push({ at: span.end, k: 'url', span });
            }
            if (ops.length > 0) {
                later.push(() => {
                    ops.sort((a, b) => b.at - a.at);
                    for (const op of ops) {
                        if (op.k === 'marker') {
                            let s = segAt(op.gt);
                            while (!s.node && s.idx > 0) {
                                s = segs[segs.indexOf(s) - 1];
                            }
                            const node = nodes[s.idx];
                            if (node.t === 'text') {
                                (node.markers ??= []).push({ at: op.gt - s.start, field: op.field });
                            }
                        } else if (op.k === 'rel') {
                            const s = segAt(op.at);
                            const node = nodes[s.idx] as TextNode;
                            const p = op.at - s.start;
                            node.text = node.text.slice(0, p) + REL_BLANK + node.text.slice(p);
                            for (const m of node.markers ?? []) {
                                if (m.at >= p) {
                                    m.at += REL_BLANK.length;
                                }
                            }
                        } else {
                            const a = segAt(op.span.start - 1);
                            const b = segAt(op.span.end);
                            const A = nodes[a.idx] as TextNode;
                            const B = nodes[b.idx] as TextNode;
                            const [b1, b2] = cut(B, op.span.end - b.start);
                            const [a1, a2] = cut(A, op.span.start - a.start);
                            const body: TplNode[] = [a2, ...nodes.slice(a.idx + 1, b.idx), b1].filter((x) => x.t !== 'text' || x.text !== '');
                            const wrapped: TplNode = { t: 'url', body, absolute: op.span.absolute, line: A.line };
                            nodes.splice(a.idx, b.idx - a.idx + 1, ...[a1, wrapped, b2].filter((x) => x.t !== 'text' || x.text !== ''));
                        }
                    }
                });
            }
        }
        for (const node of nodes) {
            if (node.t === 'if') {
                checkRun(node.then, inEach, parentOf.get(node) ?? where);
                checkRun(node.else, inEach, parentOf.get(node) ?? where);
            } else if (node.t === 'each') {
                checkRun(node.body, true, parentOf.get(node) ?? where);
            }
        }
    };
    if (errors.every((e) => e.code !== 'template_syntax' && e.code !== 'template_unbalanced' && e.code !== 'template_raw_output')) {
        checkRun(parsed.nodes, false, { stack: ['div'], atRoot: true });
        for (const ref of ids.refs) {
            if (!ids.defs.has(ref.key) && errors.length < 100) {
                errors.push({ code: 'id_reference_undefined', message: `${ref.attr} points at "${ref.key.replace(/\uE100/g, '').slice(0, 30)}", which no id of this template defines: a block may only refer to its own elements (a theme could aim a label at a control of the site's own forms).`, line: ref.line });
            }
        }
    }
    if (o.container && out.children === 0 && errors.length === 0) {
        warnings.push({ code: 'children_unused', message: 'The block is a container but the template has no {{children}}: its child blocks are never shown.', line: 1 });
    }
    errors.sort((a, b) => a.line - b.line);
    if (errors.length > 0) {
        return { template: null, errors: errors.slice(0, 50), warnings };
    }
    later.forEach((f) => f());
    return { template: { nodes: parsed.nodes, usesChildren: out.children > 0, assets: [...out.assets].sort() }, errors, warnings };
}

// ---------------------------------------------------------------- renderer

export interface TemplateEnv {
    /** The address of a link value, or null when it cannot be resolved. An action has none: see `button`. */
    link(value: LinkValue | null): string | null;
    /** The HTML of a link value that is an action (a small form with a button), or '' for any other link (and for an action that is left out). */
    button?(value: LinkValue | null): string;
    media(id: string): { url: string; alt: string } | null;
    markdown(text: string): string;
    /** The built address of a package file, or null when it has none. */
    asset(path: string): string | null;
    children(): string;
    /** Called when an address built from a template was replaced by `#`. */
    warn?(message: string): void;
}

/**
 * The work the templates may do: nodes visited and bytes written. `nodes` and `bytes` are the budget of ONE page (the build starts
 * a new one for each page, so a big site is not a runaway template); `totalNodes` and `totalBytes` count the whole build against a
 * ceiling that only stops a runaway loop.
 */
export interface RenderBudget {
    nodes: number;
    bytes: number;
    totalNodes?: number;
    totalBytes?: number;
}
/** What the templates of one page may do (own blocks, header and footer included). */
export const MAX_PAGE_NODES = 200_000;
export const MAX_PAGE_BYTES = 32 * 1024 * 1024;
/**
 * The ceiling for a whole build: above any real site (a 20,000-page site with its own header and footer of 150 parts and 3 KB each
 * uses about half of it), and low enough that a hostile theme cannot keep the (synchronous) build busy for more than a few seconds.
 */
export const MAX_SITE_NODES = 50_000_000;
export const MAX_SITE_BYTES = 1024 * 1024 * 1024;
export const newRenderBudget = (): RenderBudget => ({ nodes: 0, bytes: 0, totalNodes: 0, totalBytes: 0 });
/** Starts the budget of the next page: the page counters go back to zero, the totals stay. */
export function startPageBudget(b: RenderBudget): void {
    b.nodes = 0;
    b.bytes = 0;
}

/** A template went over a limit of the render: the caller names the block and fails the build. */
export class TemplateLimitError extends Error {
    constructor(
        readonly code: 'template_output_limit' | 'template_iteration_limit' | 'site_render_limit',
        message: string,
    ) {
        super(message);
        this.name = 'TemplateLimitError';
    }
}

interface RenderState {
    iterations: number;
    /** Bytes the template wrote itself (the output of `{{children}}` is the children's, not counted here). */
    size: number;
    budget: RenderBudget;
}

/**
 * Renders a compiled template with the settings of a block. Everything written from a setting is escaped. Throws a
 * `TemplateLimitError` when a limit is passed (a template's own output 256 KB, 2000 rows of `{{#each}}`, or the `budget` of
 * the site): the output is never cut and never silently empty.
 */
export function renderTemplate(t: CompiledTemplate, reader: Reader, env: TemplateEnv, budget: RenderBudget = newRenderBudget()): string {
    const st: RenderState = { iterations: 0, size: 0, budget };
    return renderNodes(t.nodes, reader, env, st, null, true);
}

const ADDRESS_SCHEME = /^([A-Za-z][A-Za-z0-9+.-]*):/;

/** An address built from template tags, after substitution: it may not go to another site unless it is the href of a link. */
function safeAddress(value: string, absolute: boolean, env: TemplateEnv): string {
    const v = normalizeUrl(value).value;
    const scheme = ADDRESS_SCHEME.exec(v);
    if (/^[/\\]{2}/.test(v) || (scheme && !(absolute && LINK_SCHEMES.has(scheme[1].toLowerCase())))) {
        env.warn?.(`url_replaced: an address built from a field ("${v.slice(0, 40)}") would go to another site and was replaced by #`);
        return '#';
    }
    if (!scheme && climbs(v)) {
        env.warn?.(`url_replaced: an address built from a field ("${v.slice(0, 40)}") has a .. segment that could leave the part of the site the template points at and was replaced by #`);
        return '#';
    }
    return value;
}

/** Whether the path of a relative address has a `..` segment (also written `%2e%2e`, `.%2e`, with `\`). */
function climbs(address: string): boolean {
    const end = address.search(/[?#]/);
    const path = (end === -1 ? address : address.slice(0, end)).replace(/%2e/gi, '.');
    return path.split(/[/\\]/).includes('..');
}

function equals(r: Reader, name: string, ftype: FieldType, literal: string | number): boolean {
    const v = r.value(name);
    if (ftype === 'number') {
        return typeof v === 'number' && v === literal;
    }
    const text = ftype === 'select' ? r.sel(name) : typeof v === 'string' ? v : '';
    return text === String(literal);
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
    const own = (piece: string): void => {
        out += piece;
        st.size += piece.length;
        st.budget.bytes += piece.length;
        st.budget.totalBytes = (st.budget.totalBytes ?? 0) + piece.length;
        if (st.size > MAX_OUTPUT) {
            throw new TemplateLimitError('template_output_limit', `the template writes more than ${MAX_OUTPUT / 1024} KB itself`);
        }
        if (st.budget.bytes > MAX_PAGE_BYTES) {
            throw new TemplateLimitError('site_render_limit', `the templates of one page wrote more than ${MAX_PAGE_BYTES / (1024 * 1024)} MB`);
        }
        if (st.budget.totalBytes > MAX_SITE_BYTES) {
            throw new TemplateLimitError('site_render_limit', `the templates of the site wrote more than ${MAX_SITE_BYTES / (1024 * 1024 * 1024)} GB`);
        }
    };
    for (const node of nodes) {
        st.budget.totalNodes = (st.budget.totalNodes ?? 0) + 1;
        if (++st.budget.nodes > MAX_PAGE_NODES) {
            throw new TemplateLimitError('site_render_limit', `the templates of one page visited more than ${MAX_PAGE_NODES} parts`);
        }
        if (st.budget.totalNodes > MAX_SITE_NODES) {
            throw new TemplateLimitError('site_render_limit', `the templates of the site visited more than ${MAX_SITE_NODES} parts`);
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
                own(text);
                break;
            }
            case 'var':
                own(renderVar(node, r, env));
                break;
            case 'asset': {
                const address = env.asset(node.path);
                own(address === null ? '' : esc(address));
                break;
            }
            case 'children':
                out += env.children();
                break;
            case 'index':
                own(String(index ?? 0));
                break;
            case 'url': {
                const inner = renderNodes(node.body, r, env, st, index, top);
                const safe = safeAddress(inner, node.absolute, env);
                // the pieces were counted when they were written
                out += safe;
                break;
            }
            case 'if':
                out += renderNodes((node.eq !== undefined ? equals(r, node.name, node.ftype, node.eq) : truthy(r, node.name, node.ftype, env)) ? node.then : node.else, r, env, st, index, top);
                break;
            case 'each': {
                const rows = r.list(node.name);
                for (let i = 0; i < rows.length; i++) {
                    if (++st.iterations > MAX_ITERATIONS) {
                        throw new TemplateLimitError('template_iteration_limit', `the template renders more than ${MAX_ITERATIONS} rows of its lists`);
                    }
                    out += renderNodes(node.body, rows[i], env, st, i, false);
                }
                break;
            }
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
            if (node.ftype === 'anchorRef') {
                const v = r.str(node.name);
                return v !== '' && isValidAnchor(v) ? `#${v}` : '#';
            }
            return esc(node.ftype === 'select' ? r.sel(node.name) : r.str(node.name));
        case 'md':
            return r.has(node.name) ? env.markdown(r.str(node.name)) : '';
        case 'button':
            return env.button ? env.button(r.link(node.name)) : '';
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
