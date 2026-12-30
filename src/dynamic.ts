// Dynamic data in the renderer: `{{field}}` tokens in the settings of an item page, and the marker of a list region.
import { token } from './context';
import type { RenderCtx } from './context';
import type { BlockDefinition, CollectionInfo, Field, PageDocument } from './types';
import { isObject } from './util';

const OWN = (o: object, k: string): boolean => Object.prototype.hasOwnProperty.call(o, k);
const TOKEN = /\{\{([A-Za-z][A-Za-z0-9_]{0,63})\}\}/g;

export function collectionInfo(collections: Record<string, CollectionInfo> | undefined, id: unknown): CollectionInfo | null {
    return typeof id === 'string' && collections && OWN(collections, id) ? collections[id] : null;
}

/** A `{{name}}` of a field of the item page's collection becomes a template token (dates as `|date`); anything else stays text (the `{{` is written escaped at the end). */
export function tokenizeString(s: string, ctx: RenderCtx): string {
    const info = ctx.item?.info;
    if (!info) {
        return s;
    }
    return s.replace(TOKEN, (all, name: string) => {
        const f = info.fields.find((x) => x.name === name);
        return f ? token(ctx, name, f.type === 'date' ? 'date' : undefined) : all;
    });
}

function tokenizeValue(value: unknown, field: Field, ctx: RenderCtx): unknown {
    if (typeof value === 'string' && (field.type === 'string' || field.type === 'text' || field.type === 'markdown')) {
        return tokenizeString(value, ctx);
    }
    if (field.type === 'list' && Array.isArray(value) && field.itemFields) {
        return value.map((row) => (isObject(row) ? tokenizeSettings(row, field.itemFields as Field[], ctx) : row));
    }
    return value;
}

function tokenizeSettings(settings: Record<string, unknown>, fields: Field[], ctx: RenderCtx): Record<string, unknown> {
    const out: Record<string, unknown> = { ...settings };
    for (const f of fields) {
        if (OWN(settings, f.name)) {
            out[f.name] = tokenizeValue(settings[f.name], f, ctx);
        }
    }
    return out;
}

function tokenizeBlock(node: unknown, defs: Map<string, BlockDefinition>, ctx: RenderCtx): unknown {
    if (!isObject(node)) {
        return node;
    }
    const def = typeof node.type === 'string' ? defs.get(node.type) : undefined;
    const out: Record<string, unknown> = { ...node };
    if (def && isObject(node.settings)) {
        out.settings = tokenizeSettings(node.settings, def.fields, ctx);
    }
    if (Array.isArray(node.children)) {
        out.children = node.children.map((c) => tokenizeBlock(c, defs, ctx));
    }
    return out;
}

/** A copy of an item page's document with the tokens of its string, text and markdown settings made. */
export function tokenizeDocument(doc: PageDocument, defs: Map<string, BlockDefinition>, ctx: RenderCtx): PageDocument {
    if (!isObject(doc) || !Array.isArray(doc.blocks)) {
        return doc;
    }
    return { ...doc, blocks: doc.blocks.map((b) => tokenizeBlock(b, defs, ctx)) as PageDocument['blocks'] };
}

/** JSON for a region marker: `-` and `>` are written as `\u002d` and `\u003e`, so it can never end the comment. */
export function markerJson(value: unknown): string {
    return JSON.stringify(value).replace(/-/g, '\\u002d').replace(/>/g, '\\u003e').replace(/</g, '\\u003c');
}
