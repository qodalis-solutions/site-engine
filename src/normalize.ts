import type { BlockDefinition, Catalog, Field, PageDocument } from './types';
import { isObject, removeNul } from './util';

const FORBIDDEN_KEYS = new Set(['__proto__', 'constructor', 'prototype']);

/**
 * Step 1: a copy of the value without NUL characters in any string or object key. A key is cleaned first and the
 * cleaned key is then checked: `__proto__`, `constructor` and `prototype` are never copied. When two keys become
 * equal, the later one in the input's key order wins.
 */
function clean(value: unknown): unknown {
    if (typeof value === 'string') {
        return removeNul(value);
    }
    if (Array.isArray(value)) {
        return value.map(clean);
    }
    if (isObject(value)) {
        const out: Record<string, unknown> = {};
        for (const raw of Object.keys(value)) {
            const k = removeNul(raw);
            if (!FORBIDDEN_KEYS.has(k)) {
                out[k] = clean(value[raw]);
            }
        }
        return out;
    }
    return value;
}

/** Step 2: keep only the keys the catalogue defines (list rows: the keys of `itemFields`). */
function pick(raw: Record<string, unknown>, fields: Field[]): Record<string, unknown> {
    const out: Record<string, unknown> = {};
    for (const f of fields) {
        if (!Object.prototype.hasOwnProperty.call(raw, f.name)) {
            continue;
        }
        const v = raw[f.name];
        if (f.type === 'list' && Array.isArray(v)) {
            out[f.name] = v.map((item) => (isObject(item) && f.itemFields ? pick(item, f.itemFields) : item));
        } else {
            out[f.name] = v;
        }
    }
    return out;
}

function strip(node: unknown, defs: Map<string, BlockDefinition>): unknown {
    if (!isObject(node)) {
        return node;
    }
    const def = typeof node.type === 'string' ? defs.get(node.type) : undefined;
    const out: Record<string, unknown> = {};
    for (const k of Object.keys(node)) {
        const v = node[k];
        if (k === 'settings' && isObject(v) && def) {
            out[k] = pick(v, def.fields);
        } else if (k === 'children' && Array.isArray(v)) {
            out[k] = v.map((c) => strip(c, defs));
        } else {
            out[k] = v;
        }
    }
    return out;
}

/**
 * Returns a copy of the document in two steps: (1) NUL characters are removed from every string and every key
 * (so `"ti\u0000tle"` is the key `title`; on a collision the later key wins), and the keys `__proto__`,
 * `constructor` and `prototype` are never copied; (2) the settings of every block of a catalogue type keep only
 * the keys of the catalogue's fields, also in list rows. Applies nothing else: invalid values stay for
 * `validateDocument` to report. Run it before validating.
 */
export function normalizeDocument(doc: PageDocument, catalog: Catalog): PageDocument {
    if (!isObject(doc)) {
        return doc;
    }
    const defs = new Map(catalog.blocks.map((b) => [b.type, b]));
    const cleaned = clean(doc) as Record<string, unknown>;
    if (Array.isArray(cleaned.blocks)) {
        cleaned.blocks = cleaned.blocks.map((b) => strip(b, defs));
    }
    return cleaned as unknown as PageDocument;
}
