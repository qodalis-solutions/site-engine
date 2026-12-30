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

/**
 * Tokens of a markdown text. A `{{name}}` inside the address of a link or an image (`](` up to the next `)`), inside
 * `<...>` (an automatic link) or on a line that defines a reference (`[label]: address`) is not a token: it stays
 * text and the address is written with the literal characters. Each search for a closing character is done once.
 */
export function tokenizeMarkdown(s: string, ctx: RenderCtx): string {
    if (!ctx.item || s.indexOf('{{') === -1) {
        return s;
    }
    const mask: Array<[number, number]> = [];
    const find = (ch: string): ((from: number) => number) => {
        let at = -2;
        let from = 0;
        return (p) => {
            if (at !== -2 && p >= from && (at === -1 || p <= at)) {
                return at;
            }
            at = s.indexOf(ch, p);
            from = p;
            return at;
        };
    };
    const close = find(')');
    for (let i = s.indexOf(']('); i !== -1; i = s.indexOf('](', i + 2)) {
        const e = close(i + 2);
        mask.push([i, e === -1 ? s.length : e]);
        if (e === -1) {
            break;
        }
    }
    const gt = find('>');
    for (let i = s.indexOf('<'); i !== -1; i = s.indexOf('<', i + 1)) {
        const e = gt(i + 1);
        if (e === -1) {
            break;
        }
        mask.push([i, e]);
    }
    let lineStart = 0;
    while (lineStart < s.length) {
        let lineEnd = s.indexOf('\n', lineStart);
        if (lineEnd === -1) {
            lineEnd = s.length;
        }
        let k = lineStart;
        while (k < lineEnd && k - lineStart < 3 && s.charAt(k) === ' ') {
            k++;
        }
        if (s.charAt(k) === '[') {
            const rb = s.indexOf(']', k);
            if (rb !== -1 && rb < lineEnd && s.charAt(rb + 1) === ':') {
                mask.push([lineStart, lineEnd]);
            }
        }
        lineStart = lineEnd + 1;
    }
    if (mask.length === 0) {
        return tokenizeString(s, ctx);
    }
    mask.sort((a, b) => a[0] - b[0]);
    let out = '';
    let pos = 0;
    for (const [a, b] of mask) {
        if (b <= pos) {
            continue;
        }
        const start = Math.max(a, pos);
        out += tokenizeString(s.slice(pos, start), ctx) + s.slice(start, b);
        pos = b;
    }
    return out + tokenizeString(s.slice(pos), ctx);
}

function tokenizeValue(value: unknown, field: Field, ctx: RenderCtx): unknown {
    if (field.tokens === false) {
        return value;
    }
    if (typeof value === 'string' && field.type === 'markdown') {
        return tokenizeMarkdown(value, ctx);
    }
    if (typeof value === 'string' && (field.type === 'string' || field.type === 'text')) {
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
