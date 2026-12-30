import type { BlockDefinition, Catalog, Field, PageDocument } from './types';
import { isObject, removeNul } from './util';

const FORBIDDEN_KEYS = new Set(['__proto__', 'constructor', 'prototype']);

/** Removes NUL characters from every string, deep. Never copies `__proto__`, `constructor` or `prototype`. */
function clean(value: unknown): unknown {
    if (typeof value === 'string') {
        return removeNul(value);
    }
    if (Array.isArray(value)) {
        return value.map(clean);
    }
    if (isObject(value)) {
        const out: Record<string, unknown> = {};
        for (const k of Object.keys(value)) {
            if (!FORBIDDEN_KEYS.has(k)) {
                out[removeNul(k)] = clean(value[k]);
            }
        }
        return out;
    }
    return value;
}

function normalizeFields(raw: Record<string, unknown>, fields: Field[]): Record<string, unknown> {
    const out: Record<string, unknown> = {};
    for (const f of fields) {
        if (!Object.prototype.hasOwnProperty.call(raw, f.name)) {
            continue;
        }
        const v = raw[f.name];
        if (f.type === 'list' && Array.isArray(v)) {
            out[f.name] = v.map((item) =>
                isObject(item) && f.itemFields ? normalizeFields(item, f.itemFields) : clean(item),
            );
        } else {
            out[f.name] = clean(v);
        }
    }
    return out;
}

function normalizeBlock(node: unknown, defs: Map<string, BlockDefinition>): unknown {
    if (!isObject(node)) {
        return clean(node);
    }
    const out: Record<string, unknown> = {};
    const def = typeof node.type === 'string' ? defs.get(node.type) : undefined;
    for (const k of Object.keys(node)) {
        if (FORBIDDEN_KEYS.has(k)) {
            continue;
        }
        const v = node[k];
        if (k === 'settings' && isObject(v) && def) {
            out[k] = normalizeFields(v, def.fields);
        } else if (k === 'children' && Array.isArray(v)) {
            out[k] = v.map((c) => normalizeBlock(c, defs));
        } else {
            out[removeNul(k)] = clean(v);
        }
    }
    return out;
}

/**
 * Returns a copy of the document without settings keys the catalogue does not define (also in list rows)
 * and without NUL characters. Applies nothing else: invalid values stay for `validateDocument` to report.
 */
export function normalizeDocument(doc: PageDocument, catalog: Catalog): PageDocument {
    if (!isObject(doc)) {
        return doc;
    }
    const defs = new Map(catalog.blocks.map((b) => [b.type, b]));
    const out: Record<string, unknown> = {};
    for (const k of Object.keys(doc)) {
        if (FORBIDDEN_KEYS.has(k)) {
            continue;
        }
        const v = (doc as unknown as Record<string, unknown>)[k];
        out[removeNul(k)] = k === 'blocks' && Array.isArray(v) ? v.map((b) => normalizeBlock(b, defs)) : clean(v);
    }
    return out as unknown as PageDocument;
}
