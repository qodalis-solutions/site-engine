// Reference implementation of the rules for rows of a collection (`queryRows`, number formatting). Pure: no
// dependency, no locale, nothing that depends on the JavaScript runtime. Vectors: vectors/data/*.json.
import { scrub } from './scrub';
import type { DataRow } from './types';

export interface DataFilter {
    field: string;
    /** `eq`, `ne`, `contains`, `gt`, `lt`, `empty`, `notEmpty`; any other operator matches no row. */
    op: string;
    /** Text; absent counts as ''. */
    value?: string;
}

export interface DataSort {
    field: string;
    dir: 'asc' | 'desc';
}

export interface QueryOptions {
    /** All must match. */
    filters?: DataFilter[];
    sort?: DataSort | null;
    /** Rows to leave out at the start: an integer, below 0 counts as 0. */
    skip?: number;
    /** Rows to return at most: absent is all of them, below 0 counts as 0. */
    take?: number;
    /** The only fields that may be read: filters and sorts on another field are not applied (a filter then matches no row), and the rows returned hold exactly these fields in this order (a missing one is null). Absent: no limit, rows as they are. */
    fields?: string[];
}

const OPS = ['eq', 'ne', 'contains', 'gt', 'lt', 'empty', 'notEmpty'];
const own = (o: object, k: string): boolean => Object.prototype.hasOwnProperty.call(o, k);

/** The value of a field: only a string, a finite number, a boolean or a list of strings counts; everything else (and a missing field) is null. */
export function rowValue(row: unknown, name: string): string | number | boolean | string[] | null {
    if (typeof row !== 'object' || row === null || Array.isArray(row) || !own(row, name)) {
        return null;
    }
    const v = (row as Record<string, unknown>)[name];
    if (typeof v === 'string') {
        return scrub(v);
    }
    if (typeof v === 'boolean') {
        return v;
    }
    if (typeof v === 'number') {
        return Number.isFinite(v) ? v : null;
    }
    if (Array.isArray(v)) {
        return v.filter((x): x is string => typeof x === 'string').map(scrub);
    }
    return null;
}

/** The shortest decimal text that reads back as the same number, never with an exponent (1e21 is 1000000000000000000000, 1e-7 is 0.0000001), `-0` is `0`, integers have no `.0`. Not a finite number: ''. */
export function formatNumber(n: number): string {
    if (typeof n !== 'number' || !Number.isFinite(n)) {
        return '';
    }
    const s = String(n);
    const m = /^(-?)([0-9])(?:\.([0-9]+))?e([+-][0-9]+)$/.exec(s);
    if (!m) {
        return s;
    }
    const digits = m[2] + (m[3] ?? '');
    const point = 1 + parseInt(m[4], 10);
    if (point <= 0) {
        return `${m[1]}0.${'0'.repeat(-point)}${digits}`;
    }
    if (point >= digits.length) {
        return m[1] + digits + '0'.repeat(point - digits.length);
    }
    return `${m[1]}${digits.slice(0, point)}.${digits.slice(point)}`;
}

/** The text of a value: a number as `formatNumber`, a boolean as `true`/`false`, a list joined with ', ', null as ''. */
export function valueText(v: string | number | boolean | string[] | null): string {
    if (v === null) {
        return '';
    }
    if (typeof v === 'number') {
        return formatNumber(v);
    }
    if (typeof v === 'boolean') {
        return v ? 'true' : 'false';
    }
    return Array.isArray(v) ? v.join(', ') : v;
}

/** Compares two strings by code point (not by UTF-16 unit): negative, 0 or positive. */
export function compareCodePoints(a: string, b: string): number {
    let i = 0;
    let j = 0;
    while (i < a.length && j < b.length) {
        const x = a.codePointAt(i) as number;
        const y = b.codePointAt(j) as number;
        if (x !== y) {
            return x < y ? -1 : 1;
        }
        i += x > 0xffff ? 2 : 1;
        j += y > 0xffff ? 2 : 1;
    }
    return a.length - i === b.length - j ? 0 : a.length - i < b.length - j ? -1 : 1;
}

/** Folds ASCII capitals only. */
const fold = (s: string): string => s.replace(/[A-Z]/g, (c) => String.fromCharCode(c.charCodeAt(0) + 32));

function parseNumber(s: string): number | null {
    return /^-?[0-9]+(\.[0-9]+)?$/.test(s) ? Number(s) : null;
}

const isEmptyValue = (v: ReturnType<typeof rowValue>): boolean => v === null || v === '' || (Array.isArray(v) && v.length === 0);

function matches(v: ReturnType<typeof rowValue>, op: string, value: string): boolean {
    switch (op) {
        case 'empty':
            return isEmptyValue(v);
        case 'notEmpty':
            return !isEmptyValue(v);
        case 'eq':
            return equals(v, value);
        case 'ne':
            return !equals(v, value);
        case 'contains': {
            if (v === null) {
                return false;
            }
            const needle = fold(value);
            return (Array.isArray(v) ? v : [valueText(v)]).some((t) => fold(t).includes(needle));
        }
        case 'gt':
        case 'lt': {
            let c: number;
            if (typeof v === 'string') {
                c = compareCodePoints(v, value);
            } else if (typeof v === 'number') {
                const n = parseNumber(value);
                if (n === null) {
                    return false;
                }
                c = v < n ? -1 : v > n ? 1 : 0;
            } else {
                return false;
            }
            return op === 'gt' ? c > 0 : c < 0;
        }
        default:
            return false;
    }
}

function equals(v: ReturnType<typeof rowValue>, value: string): boolean {
    if (Array.isArray(v)) {
        return v.includes(value);
    }
    if (typeof v === 'string') {
        return v === value;
    }
    if (typeof v === 'number') {
        const n = parseNumber(value);
        return n !== null && n === v;
    }
    if (typeof v === 'boolean') {
        return value === (v ? 'true' : 'false');
    }
    return false;
}

const rank = (v: string | number | boolean): number => (typeof v === 'number' ? 0 : typeof v === 'boolean' ? 1 : 2);

function sortKey(v: ReturnType<typeof rowValue>): string | number | boolean | null {
    return Array.isArray(v) ? (v.length > 0 ? v[0] : null) : v;
}

function compareKeys(a: string | number | boolean, b: string | number | boolean): number {
    if (rank(a) !== rank(b)) {
        return rank(a) < rank(b) ? -1 : 1;
    }
    if (typeof a === 'string') {
        return compareCodePoints(a, b as string);
    }
    const x = typeof a === 'boolean' ? (a ? 1 : 0) : a;
    const y = typeof b === 'boolean' ? (b ? 1 : 0) : (b as number);
    return x < y ? -1 : x > y ? 1 : 0;
}

const count = (n: unknown, fallback: number): number =>
    typeof n === 'number' && Number.isFinite(n) ? Math.max(0, Math.floor(n)) : fallback;

/**
 * Filters, sorts and pages rows in memory. Rules:
 * - the filters are ANDed; `total` is the number of rows after them, before `skip` and `take`;
 * - strings compare by code point, `contains` folds ASCII capitals only, numbers compare as numbers (a filter
 *   value that is not `-?digits[.digits]` never equals or orders against a number), dates are strings (ISO text);
 * - `eq` on a list matches when one item equals the value, `contains` when one item contains it, `ne` is not `eq`;
 *   `eq` on a boolean takes `true` or `false`; null equals nothing; `empty` is null, '' or an empty list;
 * - `gt` and `lt` work on strings and numbers only (else no match);
 * - a filter with an unknown operator, or on a field outside `fields`, matches no row;
 * - a sort on a field outside `fields` is not applied; null (and an empty list) sorts last in both directions;
 *   a list sorts by its first item; values of different types order number, boolean, string; the sort is stable;
 * - without a sort the rows keep their order.
 */
export function queryRows(rows: DataRow[], options: QueryOptions = {}): { items: DataRow[]; total: number } {
    const allowed = Array.isArray(options.fields) ? new Set(options.fields) : null;
    const filters = Array.isArray(options.filters) ? options.filters : [];
    let list = (Array.isArray(rows) ? rows : []).filter((row) =>
        filters.every((f) => {
            if (!f || typeof f.field !== 'string' || !OPS.includes(f.op) || (allowed && !allowed.has(f.field))) {
                return false;
            }
            return matches(rowValue(row, f.field), f.op, typeof f.value === 'string' ? scrub(f.value) : '');
        }),
    );
    const total = list.length;
    const sort = options.sort;
    if (sort && typeof sort.field === 'string' && (!allowed || allowed.has(sort.field))) {
        const desc = sort.dir === 'desc';
        list = list
            .map((row, index) => ({ row, index, key: sortKey(rowValue(row, sort.field)) }))
            .sort((a, b) => {
                if (a.key === null || b.key === null) {
                    return a.key === b.key ? a.index - b.index : a.key === null ? 1 : -1;
                }
                const c = compareKeys(a.key, b.key);
                return c !== 0 ? (desc ? -c : c) : a.index - b.index;
            })
            .map((x) => x.row);
    }
    const skip = count(options.skip, 0);
    const take = options.take === undefined || options.take === null ? list.length : count(options.take, 0);
    list = list.slice(skip, skip + take);
    if (allowed) {
        const names = options.fields as string[];
        list = list.map((row) => {
            const out: DataRow = {};
            for (const n of names) {
                out[n] = rowValue(row, n);
            }
            return out;
        });
    }
    return { items: list, total };
}
