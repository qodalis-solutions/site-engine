import type { BlockDefinition, Catalog, Field, PageDocument } from './types';
import { hideOnToStyle } from './styles';
import { isObject, removeNul, sortedKeys } from './util';

const FORBIDDEN_KEYS = new Set(['__proto__', 'constructor', 'prototype']);

/**
 * Step 1: a copy of the value without NUL characters in any string or object key. A key is cleaned first and the
 * cleaned key is then checked: `__proto__`, `constructor` and `prototype` are never copied. When two keys become
 * equal, the later one wins in the order of the raw keys sorted by code point (never the order the language keeps them in).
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
        for (const raw of sortedKeys(value)) {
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
    return moveHeroLayout(moveHideOn(out));
}

const HERO_LAYOUT_TO_VARIANT: Record<string, string> = { centered: 'centered', split: 'image-right', 'image-background': 'image-behind' };

/** A hero with the deprecated `layout` and no `variant` gets the matching `variant` (centered, image-right, image-behind) and loses `layout`. A hero with a `variant` keeps its `layout` untouched; an unknown `layout` stays for the validator. */
function moveHeroLayout(node: Record<string, unknown>): Record<string, unknown> {
    const s = node.settings;
    if (node.type !== 'hero' || !isObject(s) || typeof s.layout !== 'string' || !Object.prototype.hasOwnProperty.call(HERO_LAYOUT_TO_VARIANT, s.layout)) {
        return node;
    }
    if (s.variant !== undefined && s.variant !== null && s.variant !== '') {
        return node;
    }
    const { layout, ...rest } = s;
    return { ...node, settings: { ...rest, variant: HERO_LAYOUT_TO_VARIANT[layout] } };
}

/**
 * `hideOn` becomes `style` when it is a list of `mobile`, `tablet` and `desktop` (otherwise it stays, for the validator).
 * The cascade is base (desktop), then tablet, then mobile: `base.hidden: true` when `desktop` is listed, `tablet.hidden`
 * when `tablet` differs from `desktop`, `mobile.hidden` when `mobile` differs from `tablet` (so `["mobile"]` is
 * `{mobile: {hidden: true}}`, `["tablet"]` is `{tablet: {hidden: true}, mobile: {hidden: false}}`, `["desktop"]` is
 * `{base: {hidden: true}, tablet: {hidden: false}}`). A `hidden` the style already has wins. The key `hideOn` is removed.
 */
function moveHideOn(node: Record<string, unknown>): Record<string, unknown> {
    if (!Object.prototype.hasOwnProperty.call(node, 'hideOn')) {
        return node;
    }
    const legacy = hideOnToStyle(node.hideOn);
    if (!legacy) {
        return node;
    }
    const { hideOn: _drop, ...rest } = node;
    if (Object.keys(legacy).length === 0) {
        return rest;
    }
    const style: Record<string, unknown> = isObject(rest.style) ? { ...rest.style } : {};
    if (rest.style !== undefined && !isObject(rest.style)) {
        return node;
    }
    for (const bp of ['base', 'tablet', 'mobile'] as const) {
        const h = legacy[bp];
        if (!h) {
            continue;
        }
        const existing = style[bp];
        if (existing !== undefined && !isObject(existing)) {
            continue;
        }
        const set: Record<string, unknown> = isObject(existing) ? { ...existing } : {};
        if (!Object.prototype.hasOwnProperty.call(set, 'hidden')) {
            set.hidden = h.hidden;
        }
        style[bp] = set;
    }
    return { ...rest, style };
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
