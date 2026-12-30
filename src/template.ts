// Reference implementation of `fillTemplate`: fills the regions of a built file with rows. Pure, no dependency, no
// locale (month names come from the file). Vectors: vectors/template/*.json.
import { compareCodePoints, formatNumber, queryRows, rowValue, valueText } from './data';
import type { DataFilter, DataSort } from './data';
import { isLiteUrl, renderMarkdownLite } from './mdlite';
import type { DataRow } from './types';
import { scrub } from './scrub';
import { utf8Bytes } from './util';

export const ENGLISH_MONTHS = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'];

/** What a list region reads: its rows and the fields it may read, or null when the source is unavailable. */
export type RowSource = (collection: string) => { rows: DataRow[]; fields: string[] } | null;

export interface FillContext {
    /** Rows for the list regions of the file. Absent: every source is unavailable. */
    rows?: RowSource;
    /** The row of an item file (the file starts with `<!--qs:item {json}-->`). */
    row?: DataRow | null;
    /** The visitor's page number (`?p=`): an integer from 1; anything else is 1. */
    page?: number;
    /** The request's path and query (`/blog?tag=a&p=2`): the pager's addresses are made from it. Absent: '/'. */
    url?: string;
}

// `{` is escaped too, so a value can never hold a token even if the output were filled again.
const ESC: Record<string, string> = { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;', '{': '&#123;' };
const esc = (s: string): string => s.replace(/[&<>"'{]/g, (c) => ESC[c]);

const TOKEN = /\{\{([A-Za-z][A-Za-z0-9_]{0,63})(?:\|([a-z]+))?\}\}/g;
const IF_OPEN = /<!--qs:if ([A-Za-z][A-Za-z0-9_]{0,63})-->/y;
const IF_CLOSE = '<!--/qs:if-->';

type Value = ReturnType<typeof rowValue>;
type Scope = (name: string) => Value;

/** Paragraphs and line breaks of plain text, escaped: runs of two or more line feeds separate paragraphs, a single one is `<br>`; each paragraph loses spaces, tabs and line feeds at both ends and empty ones are dropped. */
export function plainTextHtml(s: string): string {
    const text = scrub(s).replace(/\r\n?/g, '\n');
    let out = '';
    let i = 0;
    while (i < text.length) {
        // One paragraph: up to the next run of two or more line feeds (or the end).
        let j = i;
        while (j < text.length && !(text.charAt(j) === '\n' && text.charAt(j + 1) === '\n')) {
            j++;
        }
        let a = i;
        let b = j;
        while (a < b && ' \t\n'.includes(text.charAt(a))) {
            a++;
        }
        while (b > a && ' \t\n'.includes(text.charAt(b - 1))) {
            b--;
        }
        if (b > a) {
            out += `<p>${esc(text.slice(a, b)).replace(/\n/g, '<br>')}</p>`;
        }
        while (text.charAt(j) === '\n') {
            j++;
        }
        i = j;
    }
    return out;
}

/** Percent-encodes the UTF-8 bytes of a string except the RFC 3986 unreserved characters `A-Z a-z 0-9 - . _ ~`; capital hex digits. */
export function encodeSegment(s: string): string {
    let out = '';
    for (const b of utf8Bytes(scrub(s))) {
        out += (b >= 0x30 && b <= 0x39) || (b >= 0x41 && b <= 0x5a) || (b >= 0x61 && b <= 0x7a) || b === 0x2d || b === 0x2e || b === 0x5f || b === 0x7e
            ? String.fromCharCode(b)
            : '%' + (b < 16 ? '0' : '') + b.toString(16).toUpperCase();
    }
    return out;
}

function daysFromCivil(y: number, m: number, d: number): number {
    const yy = m <= 2 ? y - 1 : y;
    const era = Math.floor(yy / 400);
    const yoe = yy - era * 400;
    const doy = Math.floor((153 * (m + (m > 2 ? -3 : 9)) + 2) / 5) + d - 1;
    const doe = yoe * 365 + Math.floor(yoe / 4) - Math.floor(yoe / 100) + doy;
    return era * 146097 + doe - 719468;
}

function civilFromDays(z0: number): [number, number, number] {
    const z = z0 + 719468;
    const era = Math.floor(z / 146097);
    const doe = z - era * 146097;
    const yoe = Math.floor((doe - Math.floor(doe / 1460) + Math.floor(doe / 36524) - Math.floor(doe / 146096)) / 365);
    const doy = doe - (365 * yoe + Math.floor(yoe / 4) - Math.floor(yoe / 100));
    const mp = Math.floor((5 * doy + 2) / 153);
    const d = doy - Math.floor((153 * mp + 2) / 5) + 1;
    const m = mp < 10 ? mp + 3 : mp - 9;
    return [yoe + era * 400 + (m <= 2 ? 1 : 0), m, d];
}

const DATE = /^([0-9]{4})-([0-9]{2})-([0-9]{2})(?:[T ]([0-9]{2}):([0-9]{2})(?::([0-9]{2})(?:\.[0-9]+)?)?(Z|[+-][0-9]{2}:?[0-9]{2})?)?$/;

const leap = (y: number): boolean => (y % 4 === 0 && y % 100 !== 0) || y % 400 === 0;
const monthDays = (y: number, m: number): number => (m === 2 ? (leap(y) ? 29 : 28) : [4, 6, 9, 11].includes(m) ? 30 : 31);

/**
 * `D Month YYYY` (UTC) of an ISO date or date and time, or null. Accepted: `YYYY-MM-DD`, and `YYYY-MM-DD` + `T` or one
 * space + `HH:MM`, optionally `:SS` and `.fraction` (one or more digits), optionally `Z` or an offset `+HH:MM`,
 * `-HH:MM`, `+HHMM`, `-HHMM` (a time without an offset is UTC; a date alone takes no offset). Months 1-12, days of the
 * month (leap years), hours 0-23, minutes and seconds 0-59, offset hours 0-23 and minutes 0-59, years 0001-9999 (also
 * after the offset is applied). The day is not padded, the year has four digits.
 */
export function formatDate(value: string, months: string[]): string | null {
    const m = DATE.exec(value);
    if (!m) {
        return null;
    }
    let y = +m[1];
    let mo = +m[2];
    let d = +m[3];
    if (y < 1 || mo < 1 || mo > 12 || d < 1 || d > monthDays(y, mo)) {
        return null;
    }
    if (m[4] !== undefined) {
        const h = +m[4];
        const mi = +m[5];
        const s = m[6] === undefined ? 0 : +m[6];
        if (h > 23 || mi > 59 || s > 59) {
            return null;
        }
        let offset = 0;
        if (m[7] !== undefined && m[7] !== 'Z') {
            const digits = m[7].replace(':', '');
            const oh = +digits.slice(1, 3);
            const om = +digits.slice(3, 5);
            if (oh > 23 || om > 59) {
                return null;
            }
            offset = (digits.charAt(0) === '-' ? -1 : 1) * (oh * 60 + om);
        }
        const minutes = h * 60 + mi - offset;
        const days = daysFromCivil(y, mo, d) + Math.floor(minutes / 1440);
        [y, mo, d] = civilFromDays(days);
        if (y < 1 || y > 9999) {
            return null;
        }
    }
    const names = Array.isArray(months) && months.length === 12 && months.every((x) => typeof x === 'string') ? months : ENGLISH_MONTHS;
    return `${d} ${esc(names[mo - 1])} ${String(y).padStart(4, '0')}`;
}

function safeUrl(s: string): boolean {
    return isLiteUrl(s, false);
}

function tokenValue(v: Value, mod: string | undefined, months: string[]): string {
    switch (mod) {
        case undefined:
            return v === null ? '' : typeof v === 'string' ? esc(v) : Array.isArray(v) ? v.map(esc).join(', ') : esc(valueText(v));
        case 'date':
            return typeof v === 'string' ? (formatDate(v, months) ?? '') : '';
        case 'url':
            return typeof v === 'string' && safeUrl(v) ? esc(v) : '';
        case 'seg':
            return encodeSegment(valueText(v));
        case 'text':
            return plainTextHtml(valueText(v));
        case 'md':
            return renderMarkdownLite(valueText(v));
        default:
            return '';
    }
}

function truthy(v: Value): boolean {
    return v !== null && v !== '' && v !== false && !(Array.isArray(v) && v.length === 0);
}

function tokens(s: string, scope: Scope, months: string[]): string {
    return s.replace(TOKEN, (_all, name: string, mod: string | undefined) => tokenValue(scope(name), mod, months));
}

/** Tokens and `qs:if` of a piece of template. `qs:if` does not nest: the first closing marker ends it. */
function scoped(s: string, scope: Scope, months: string[]): string {
    let out = '';
    let i = 0;
    let closeless = false;
    while (i < s.length) {
        const at = closeless ? -1 : s.indexOf('<!--qs:if ', i);
        if (at === -1) {
            out += tokens(s.slice(i), scope, months);
            break;
        }
        IF_OPEN.lastIndex = at;
        const m = IF_OPEN.exec(s);
        const end = m ? s.indexOf(IF_CLOSE, at + m[0].length) : -1;
        if (m && end === -1) {
            closeless = true;
        }
        if (!m || end === -1) {
            out += tokens(s.slice(i, at + 1), scope, months);
            i = at + 1;
            continue;
        }
        out += tokens(s.slice(i, at), scope, months);
        if (truthy(scope(m[1]))) {
            out += tokens(s.slice(at + m[0].length, end), scope, months);
        }
        i = end + IF_CLOSE.length;
    }
    return out;
}

interface ListSpec {
    collection: string;
    filters: DataFilter[];
    sort: DataSort | null;
    size: number;
    paged: boolean;
    months: string[];
    unavailable: string;
}

function parseSpec(json: string): ListSpec | null {
    let o: unknown;
    try {
        o = JSON.parse(json);
    } catch {
        return null;
    }
    if (typeof o !== 'object' || o === null || Array.isArray(o)) {
        return null;
    }
    const r = o as Record<string, unknown>;
    if (typeof r.collection !== 'string' || r.collection === '' || !Number.isInteger(r.size) || (r.size as number) < 1 || (r.size as number) > 1000) {
        return null;
    }
    const filters: DataFilter[] = [];
    if (r.filters !== undefined && r.filters !== null) {
        if (!Array.isArray(r.filters) || r.filters.length > 5) {
            return null;
        }
        for (const f of r.filters) {
            if (typeof f !== 'object' || f === null || typeof f.field !== 'string' || typeof f.op !== 'string' || (f.value !== undefined && typeof f.value !== 'string')) {
                return null;
            }
            filters.push({ field: f.field, op: f.op, value: f.value ?? '' });
        }
    }
    let sort: DataSort | null = null;
    if (r.sort !== undefined && r.sort !== null) {
        const s = r.sort as Record<string, unknown>;
        if (typeof s !== 'object' || Array.isArray(s) || typeof s.field !== 'string' || (s.dir !== 'asc' && s.dir !== 'desc')) {
            return null;
        }
        sort = { field: s.field, dir: s.dir };
    }
    if (r.paged !== undefined && typeof r.paged !== 'boolean') {
        return null;
    }
    if (r.unavailable !== undefined && typeof r.unavailable !== 'string') {
        return null;
    }
    return {
        collection: r.collection,
        filters,
        sort,
        size: r.size as number,
        paged: r.paged === true,
        months: readMonths(r.months),
        unavailable: (r.unavailable as string | undefined) ?? '',
    };
}

function readMonths(v: unknown): string[] {
    return Array.isArray(v) && v.length === 12 && v.every((x) => typeof x === 'string') ? (v as string[]) : ENGLISH_MONTHS;
}

const PARAM = /^[A-Za-z0-9._~%+,;:@/=!$'()*-]*$/;

/** The request's address with the page parameter `p` set (page 1 has none): the path must start with one `/` and have no backslash, space or control character, else it is `/`; parameters with other characters are dropped. */
export function pagerUrl(url: string | undefined, page: number): string {
    let target = typeof url === 'string' ? url : '/';
    const hash = target.indexOf('#');
    if (hash !== -1) {
        target = target.slice(0, hash);
    }
    const q = target.indexOf('?');
    let path = q === -1 ? target : target.slice(0, q);
    const query = q === -1 ? '' : target.slice(q + 1);
    let ok = path.charAt(0) === '/' && path.charAt(1) !== '/';
    for (let i = 0; ok && i < path.length; i++) {
        const c = path.charCodeAt(i);
        ok = c > 0x20 && c !== 0x7f && c !== 0x5c;
    }
    if (!ok) {
        path = '/';
    }
    const params = query.split('&').filter((p) => p !== '' && p.split('=')[0] !== 'p' && PARAM.test(p));
    if (page > 1) {
        params.push(`p=${page}`);
    }
    return path + (params.length > 0 ? '?' + params.join('&') : '');
}

function fillList(spec: ListSpec, body: string, ctx: FillContext): string {
    const source = typeof ctx.rows === 'function' ? ctx.rows(spec.collection) : null;
    if (!source) {
        return spec.unavailable === '' ? '' : `<p class="qs-data-unavailable">${esc(spec.unavailable)}</p>`;
    }
    const fields = Array.isArray(source.fields) ? source.fields : [];
    const base = { filters: spec.filters, sort: spec.sort, fields };
    const total = queryRows(source.rows, { ...base, take: 0 }).total;
    const pages = Math.max(1, Math.ceil(total / spec.size));
    const wanted = typeof ctx.page === 'number' && Number.isInteger(ctx.page) && ctx.page >= 1 ? ctx.page : 1;
    const page = spec.paged ? Math.min(wanted, pages) : 1;
    const items = queryRows(source.rows, { ...base, skip: (page - 1) * spec.size, take: spec.size }).items;
    const pager: Record<string, string> = { page: String(page), pages: String(pages) };
    pager.prevUrl = page > 1 ? pagerUrl(ctx.url, page - 1) : '';
    pager.nextUrl = page < pages ? pagerUrl(ctx.url, page + 1) : '';

    const used = new Set<string>();
    let out = '';
    let i = 0;
    while (i < body.length) {
        let best = -1;
        let kind = '';
        for (const k of ['each', 'empty', 'pager']) {
            const at = used.has(k) ? -1 : body.indexOf(`<!--qs:${k}-->`, i);
            if (at !== -1 && (best === -1 || at < best)) {
                best = at;
                kind = k;
            }
        }
        if (best === -1) {
            out += body.slice(i);
            break;
        }
        used.add(kind);
        const openEnd = best + `<!--qs:${kind}-->`.length;
        const close = body.indexOf(`<!--/qs:${kind}-->`, openEnd);
        if (close === -1) {
            out += body.slice(i, openEnd);
            i = openEnd;
            continue;
        }
        out += body.slice(i, best);
        const inner = body.slice(openEnd, close);
        if (kind === 'each') {
            for (const row of items) {
                out += scoped(inner, (n) => rowValue(row, n), spec.months);
            }
        } else if (kind === 'empty') {
            out += items.length === 0 ? inner : '';
        } else if (spec.paged && pages > 1) {
            out += scoped(inner, (n) => (Object.prototype.hasOwnProperty.call(pager, n) ? pager[n] : null), spec.months);
        }
        i = close + `<!--/qs:${kind}-->`.length;
    }
    return out;
}

/**
 * Fills the regions of a built file. A file that starts with `<!--qs:item {json}-->` is an item file: the marker is
 * removed and the text outside list regions is filled with `context.row`. A list region is
 * `<!--qs:list {json}-->` ... `<!--/qs:list-->` (the first closing marker ends it; regions do not nest): see the README
 * for the sub-regions `qs:each`, `qs:empty` and `qs:pager`. Rules for the edge cases:
 * - an opening marker without its closing marker (list, each, empty, pager, if) is left as it is, and for a list the rest
 *   of the file is left as it is; only the first `each`, `empty` and `pager` of a region count, later ones stay as text;
 * - a list whose JSON is invalid or incomplete gives nothing; a source that is unavailable gives its `unavailable` text
 *   in `<p class="qs-data-unavailable">` (nothing when the text is empty);
 * - `{{name}}` of a field the row lacks, an unknown modifier, or a name with a bad form gives '' or stays literal (a
 *   bad form is not a token); values are inserted once and never read again as a template;
 * - the text outside regions of a file that is not an item file is left exactly as it is.
 */
export function fillTemplate(html: string, context: FillContext = {}): string {
    let s = typeof html === 'string' ? html : '';
    let scope: Scope | null = null;
    let months = ENGLISH_MONTHS;
    if (s.startsWith('<!--qs:item ')) {
        const end = s.indexOf('-->');
        if (end !== -1) {
            try {
                const o = JSON.parse(s.slice('<!--qs:item '.length, end));
                months = readMonths(o && typeof o === 'object' ? o.months : undefined);
            } catch {
                months = ENGLISH_MONTHS;
            }
            s = s.slice(end + 3);
            const row = context.row ?? null;
            scope = (n) => rowValue(row, n);
        }
    }
    const text = (t: string): string => (scope ? scoped(t, scope, months) : t);
    let out = '';
    let i = 0;
    while (i < s.length) {
        const at = s.indexOf('<!--qs:list ', i);
        if (at === -1) {
            out += text(s.slice(i));
            break;
        }
        const markEnd = s.indexOf('-->', at);
        const close = markEnd === -1 ? -1 : s.indexOf('<!--/qs:list-->', markEnd + 3);
        if (close === -1) {
            out += text(s.slice(i, at)) + s.slice(at);
            break;
        }
        out += text(s.slice(i, at));
        const spec = parseSpec(s.slice(at + '<!--qs:list '.length, markEnd));
        if (spec) {
            out += fillList(spec, s.slice(markEnd + 3, close), context);
        }
        i = close + '<!--/qs:list-->'.length;
    }
    return out;
}

export { compareCodePoints, formatNumber };
