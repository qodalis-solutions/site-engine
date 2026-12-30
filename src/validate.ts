import { DEFAULT_MAX_ITEMS, DEFAULT_MAX_LENGTH, MAX_BLOCKS, MAX_DEPTH, MAX_DOCUMENT_BYTES } from './catalog';
import { isValidAnchor, isValidUrl, urlTooLong } from './links';
import { BREAKPOINTS, STYLE_SPEC, styleValueOk } from './styles';
import type { BlockDefinition, Catalog, CollectionInfo, Field, PageContext, Refs, ValidationError } from './types';
import { codePointLength, isObject, toSet, utf8Bytes } from './util';

const ID_PATTERN = /^[A-Za-z0-9_-]{1,32}$/;
const HIDE_ON = ['mobile', 'tablet', 'desktop'];
export const MAX_REF_LENGTH = 64;

interface Ctx {
    catalog: Map<string, BlockDefinition>;
    errors: ValidationError[];
    ids: Set<string>;
    anchors: Set<string>;
    media?: Set<string>;
    palette?: Set<string>;
    forms?: Set<string>;
    pages?: Set<string>;
    collections?: Record<string, CollectionInfo>;
    itemPages?: Record<string, string>;
    page: PageContext;
    def: BlockDefinition | null;
    settings: Record<string, unknown> | null;
    pagedSeen: boolean;
}

const COLLECTION_ID = /^[a-z][a-z0-9-]{0,31}\/[a-z0-9][a-z0-9-]{0,63}$/;
const FIELD_NAME = /^[A-Za-z][A-Za-z0-9_]{0,63}$/;
const has = (o: object, k: string): boolean => Object.prototype.hasOwnProperty.call(o, k);

/** The value counts as absent: undefined, null or the empty string. */
function isEmpty(v: unknown): boolean {
    return v === undefined || v === null || v === '';
}

function add(ctx: Ctx, path: string, code: string, message: string, blockId?: string): void {
    const e: ValidationError = { path, code, message };
    if (blockId !== undefined) {
        e.blockId = blockId;
    }
    ctx.errors.push(e);
}

/**
 * Validates a document. `refs` switches the `unknown_*` checks on (a kind missing from it is an empty list); `page`
 * is the page that holds the document (absent: an ordinary page); when it is given its own errors (`kind`,
 * `itemCollection`) come first.
 */
export function validateDocument(doc: unknown, catalog: Catalog, refs?: Refs, page?: PageContext): ValidationError[] {
    const ctx: Ctx = {
        catalog: new Map(catalog.blocks.map((b) => [b.type, b])),
        errors: [],
        ids: new Set(),
        anchors: new Set(),
        page: page ?? {},
        def: null,
        settings: null,
        pagedSeen: false,
    };
    if (refs) {
        ctx.collections = isObject(refs.collections) ? refs.collections : {};
        ctx.itemPages = isObject(refs.itemPages) ? refs.itemPages : undefined;
        ctx.media = toSet(refs.mediaIds);
        ctx.palette = refs.paletteIds === undefined || refs.paletteIds === null ? undefined : toSet(refs.paletteIds);
        ctx.forms = toSet(refs.formIds);
        ctx.pages = toSet(refs.pageIds);
    }
    if (page) {
        validatePage(ctx, page);
    }
    if (!isObject(doc)) {
        add(ctx, '', 'invalid_document', 'The document must be an object.');
        return ctx.errors;
    }
    if (doc.version !== 1) {
        add(ctx, 'version', 'invalid_document', 'The document version must be 1.');
    }
    if (!Array.isArray(doc.blocks)) {
        add(ctx, 'blocks', 'invalid_document', 'The document must have a list of blocks.');
        return ctx.errors;
    }
    if (utf8Bytes(JSON.stringify(doc)).length > MAX_DOCUMENT_BYTES) {
        add(ctx, '', 'too_long', 'The document is larger than 512 KB.');
        return ctx.errors;
    }
    if (countBlocks(doc.blocks) > MAX_BLOCKS) {
        add(ctx, 'blocks', 'too_many_blocks', `A document has at most ${MAX_BLOCKS} blocks.`);
        return ctx.errors;
    }
    doc.blocks.forEach((b, i) => validateBlock(ctx, b, `blocks[${i}]`, 1, null));
    return ctx.errors;
}

function validatePage(ctx: Ctx, page: PageContext): void {
    const raw = page as Record<string, unknown>;
    if (raw.kind !== undefined && raw.kind !== null && raw.kind !== 'page' && raw.kind !== 'item') {
        add(ctx, 'kind', 'invalid_option', 'A page is a page or an item page.');
        return;
    }
    if (raw.kind !== 'item') {
        return;
    }
    const c = raw.itemCollection;
    if (c === undefined || c === null || c === '') {
        add(ctx, 'itemCollection', 'required', 'An item page needs a collection.');
    } else if (typeof c !== 'string') {
        add(ctx, 'itemCollection', 'invalid_type', 'The collection must be text.');
    } else if (!COLLECTION_ID.test(c) || (ctx.collections && !has(ctx.collections, c))) {
        add(ctx, 'itemCollection', 'unknown_collection', 'The collection does not exist.');
    } else if (ctx.collections) {
        const k = ctx.collections[c].keyField;
        if (typeof k !== 'string' || k === '') {
            add(ctx, 'itemCollection', 'not_an_item_collection', 'The collection has no key field, so it cannot have item pages.');
        }
    }
}

function countBlocks(blocks: unknown[]): number {
    let n = 0;
    for (const b of blocks) {
        n++;
        if (isObject(b) && Array.isArray(b.children)) {
            n += countBlocks(b.children);
        }
    }
    return n;
}

function validateBlock(
    ctx: Ctx,
    node: unknown,
    path: string,
    depth: number,
    parent: BlockDefinition | null,
): void {
    if (!isObject(node)) {
        add(ctx, path, 'invalid_document', 'A block must be an object.');
        return;
    }
    let blockId: string | undefined;
    if (typeof node.id === 'string' && ID_PATTERN.test(node.id)) {
        blockId = node.id;
        if (ctx.ids.has(node.id)) {
            add(ctx, `${path}.id`, 'duplicate_id', `The block id "${node.id}" is used twice.`, blockId);
        }
        ctx.ids.add(node.id);
    } else {
        add(ctx, `${path}.id`, 'invalid_id', 'A block id has 1 to 32 characters of A-Z, a-z, 0-9, _ and -.');
    }

    const def = typeof node.type === 'string' ? ctx.catalog.get(node.type) : undefined;
    if (!def) {
        add(ctx, `${path}.type`, 'unknown_block', 'Unknown block type.', blockId);
        return;
    }
    if (def.itemPageOnly && ctx.page.kind !== 'item') {
        add(ctx, `${path}.type`, 'item_block_outside_item_page', `A ${def.type} block belongs on an item page.`, blockId);
    }
    if (parent) {
        const allowed = parent.allowedChildren
            ? parent.allowedChildren.includes(def.type)
            : def.type !== 'section';
        if (!allowed) {
            add(ctx, `${path}.type`, 'child_not_allowed', `A ${parent.type} cannot contain a ${def.type}.`, blockId);
        }
    }

    if (node.hideOn !== undefined) {
        if (!Array.isArray(node.hideOn)) {
            add(ctx, `${path}.hideOn`, 'invalid_type', 'hideOn must be a list.', blockId);
        } else {
            node.hideOn.forEach((v, k) => {
                if (typeof v !== 'string' || !HIDE_ON.includes(v)) {
                    add(ctx, `${path}.hideOn[${k}]`, 'invalid_option', 'Use mobile, tablet or desktop.', blockId);
                }
            });
        }
    }

    if (node.style !== undefined && node.style !== null) {
        validateStyle(ctx, node.style, `${path}.style`, def, blockId);
    }

    if (!isObject(node.settings)) {
        add(ctx, `${path}.settings`, 'invalid_document', 'A block must have settings (an object).', blockId);
    } else {
        ctx.def = def;
        ctx.settings = node.settings;
        for (const field of def.fields) {
            validateField(ctx, field, node.settings[field.name], `${path}.settings.${field.name}`, blockId);
        }
        if (def.type === 'data-list') {
            checkDataList(ctx, node.settings, `${path}.settings`, blockId);
        }
        ctx.def = null;
        ctx.settings = null;
    }

    if (node.children !== undefined) {
        if (!Array.isArray(node.children)) {
            add(ctx, `${path}.children`, 'invalid_type', 'children must be a list.', blockId);
        } else if (node.children.length > 0) {
            if (!def.container) {
                add(ctx, `${path}.children`, 'not_container', `A ${def.type} cannot have children.`, blockId);
            } else if (depth + 1 > MAX_DEPTH) {
                add(ctx, `${path}.children`, 'too_deep', 'Blocks can be nested three levels deep.', blockId);
            } else {
                node.children.forEach((c, k) =>
                    validateBlock(ctx, c, `${path}.children[${k}]`, depth + 1, def),
                );
            }
        }
    }
}

/**
 * `style`: an object whose keys are `base`, `tablet` and `mobile` (any other key: `unknown_style`), each a set whose keys
 * are style keys the block takes (any other key, one the block does not take included: `unknown_style`) with a value of the
 * key (else `invalid_style`; `backgroundImage` only in `base`, and a media id the site does not have is `unknown_media`).
 * A value that is `null` or `''` counts as absent. Keys are checked in the order of the object.
 */
function validateStyle(ctx: Ctx, style: unknown, path: string, def: BlockDefinition, blockId?: string): void {
    if (!isObject(style)) {
        add(ctx, path, 'invalid_type', 'The style must be an object.', blockId);
        return;
    }
    const allowed = def.styles ?? Object.keys(STYLE_SPEC);
    for (const bp of Object.keys(style)) {
        if (!(BREAKPOINTS as readonly string[]).includes(bp)) {
            add(ctx, `${path}.${bp}`, 'unknown_style', 'A style has base, tablet and mobile.', blockId);
            continue;
        }
        const set = style[bp];
        if (set === undefined || set === null) {
            continue;
        }
        if (!isObject(set)) {
            add(ctx, `${path}.${bp}`, 'invalid_type', 'A style set must be an object.', blockId);
            continue;
        }
        for (const key of Object.keys(set)) {
            const p = `${path}.${bp}.${key}`;
            const value = set[key];
            if (!has(STYLE_SPEC, key) || !allowed.includes(key)) {
                add(ctx, p, 'unknown_style', `${def.title} has no style "${key}".`, blockId);
            } else if (isEmpty(value)) {
                continue;
            } else if (!styleValueOk(key, value)) {
                add(ctx, p, 'invalid_style', `Not a value of "${key}".`, blockId);
            } else if (key === 'backgroundImage') {
                if (bp !== 'base') {
                    add(ctx, p, 'invalid_style', 'A background image is set for every width, not for tablet or mobile.', blockId);
                } else if (ctx.media && !ctx.media.has(value as string)) {
                    add(ctx, p, 'unknown_media', 'The background image does not exist.', blockId);
                }
            } else if (typeof value === 'string' && value.startsWith('palette:') && ctx.palette && !ctx.palette.has(value.slice(8))) {
                add(ctx, p, 'invalid_style', 'The theme has no palette colour with that id.', blockId);
            }
        }
    }
}

function checkDataList(ctx: Ctx, settings: Record<string, unknown>, path: string, blockId?: string): void {
    if (settings.paged === true) {
        if (ctx.pagedSeen) {
            add(ctx, `${path}.paged`, 'multiple_paged_lists', 'A page can have only one paged list.', blockId);
        }
        ctx.pagedSeen = true;
    }
    const link = settings.itemPage;
    if (settings.linkTo === 'item' && ctx.itemPages && isObject(link) && link.type === 'page' && typeof link.pageId === 'string' && link.pageId !== '') {
        const known = !ctx.pages || ctx.pages.has(link.pageId);
        if (known && (!has(ctx.itemPages, link.pageId) || ctx.itemPages[link.pageId] !== settings.collection)) {
            add(ctx, `${path}.itemPage.pageId`, 'not_an_item_collection', 'The linked page is not an item page of this collection.', blockId);
        }
    }
}

/** The collection a `datafield` reads from, or null when it cannot be told (nothing to check against then). */
function fieldCollection(ctx: Ctx, field: Field): string | null {
    if (field.collectionFrom) {
        const v = ctx.settings && has(ctx.settings, field.collectionFrom) ? ctx.settings[field.collectionFrom] : null;
        return typeof v === 'string' ? v : null;
    }
    const c = ctx.page.kind === 'item' ? ctx.page.itemCollection : null;
    return typeof c === 'string' ? c : null;
}

function isRequired(ctx: Ctx, field: Field): boolean {
    if (field.required) {
        return true;
    }
    const w = field.requiredWhen;
    if (!w || !ctx.settings || !ctx.def) {
        return false;
    }
    let v = has(ctx.settings, w.field) ? ctx.settings[w.field] : undefined;
    if (isEmpty(v)) {
        v = ctx.def.fields.find((f) => f.name === w.field)?.default;
    }
    return typeof v === 'string' && w.values.includes(v);
}

function validateField(ctx: Ctx, field: Field, value: unknown, path: string, blockId?: string): void {
    if (isEmpty(value) || (field.type === 'list' && Array.isArray(value) && value.length === 0)) {
        if (isRequired(ctx, field)) {
            add(ctx, path, 'required', `${field.label} is required.`, blockId);
        }
        return;
    }
    switch (field.type) {
        case 'string':
        case 'text':
        case 'markdown': {
            if (typeof value !== 'string') {
                add(ctx, path, 'invalid_type', `${field.label} must be text.`, blockId);
                return;
            }
            if (field.type === 'string' && /[\r\n]/.test(value)) {
                add(ctx, path, 'invalid_type', `${field.label} must be one line.`, blockId);
                return;
            }
            const max = field.maxLength ?? DEFAULT_MAX_LENGTH[field.type];
            if (codePointLength(value) > max) {
                add(ctx, path, 'too_long', `${field.label} has at most ${max} characters.`, blockId);
                return;
            }
            return;
        }
        case 'anchor': {
            if (typeof value !== 'string') {
                add(ctx, path, 'invalid_type', `${field.label} must be text.`, blockId);
            } else if (!isValidAnchor(value)) {
                add(ctx, path, 'invalid_anchor', `${field.label} has 1 to 64 characters of a-z, 0-9 and -, and is not "main" or a name ending in -sent or -error.`, blockId);
            } else if (ctx.anchors.has(value)) {
                add(ctx, path, 'duplicate_anchor', `The anchor "${value}" is used twice.`, blockId);
            } else {
                ctx.anchors.add(value);
            }
            return;
        }
        case 'number': {
            if (typeof value !== 'number' || !Number.isFinite(value)) {
                add(ctx, path, 'invalid_type', `${field.label} must be a number.`, blockId);
                return;
            }
            if ((field.min !== undefined && value < field.min) || (field.max !== undefined && value > field.max)) {
                add(ctx, path, 'out_of_range', `${field.label} is out of range.`, blockId);
            }
            return;
        }
        case 'boolean':
            if (typeof value !== 'boolean') {
                add(ctx, path, 'invalid_type', `${field.label} must be true or false.`, blockId);
            }
            return;
        case 'select':
            if (typeof value !== 'string') {
                add(ctx, path, 'invalid_type', `${field.label} must be text.`, blockId);
            } else if (!(field.options ?? []).some((o) => o.value === value)) {
                add(ctx, path, 'invalid_option', `${field.label} is not one of the options.`, blockId);
            }
            return;
        case 'media':
        case 'form': {
            if (typeof value !== 'string') {
                add(ctx, path, 'invalid_type', `${field.label} must be an id.`, blockId);
                return;
            }
            if (codePointLength(value) > MAX_REF_LENGTH) {
                add(ctx, path, 'too_long', `${field.label} is not a valid id.`, blockId);
                return;
            }
            const known = field.type === 'media' ? ctx.media : ctx.forms;
            if (known && !known.has(value)) {
                add(
                    ctx,
                    path,
                    field.type === 'media' ? 'unknown_media' : 'unknown_form',
                    `${field.label} does not exist.`,
                    blockId,
                );
            }
            return;
        }
        case 'collection': {
            if (typeof value !== 'string') {
                add(ctx, path, 'invalid_type', `${field.label} must be text.`, blockId);
            } else if (!COLLECTION_ID.test(value) || (ctx.collections && !has(ctx.collections, value))) {
                add(ctx, path, 'unknown_collection', `${field.label} does not exist.`, blockId);
            }
            return;
        }
        case 'datafield': {
            if (typeof value !== 'string') {
                add(ctx, path, 'invalid_type', `${field.label} must be text.`, blockId);
                return;
            }
            if (!FIELD_NAME.test(value)) {
                add(ctx, path, 'unknown_field', `${field.label} is not a field name.`, blockId);
                return;
            }
            const id = fieldCollection(ctx, field);
            const info = id !== null && ctx.collections && has(ctx.collections, id) ? ctx.collections[id] : null;
            if (info) {
                const f = (Array.isArray(info.fields) ? info.fields : []).find((x) => isObject(x) && x.name === value);
                if (!f || (field.fieldTypes && !field.fieldTypes.includes(f.type))) {
                    add(ctx, path, 'unknown_field', `${field.label} is not a usable field of the collection.`, blockId);
                }
            }
            return;
        }
        case 'link':
            validateLink(ctx, field, value, path, blockId);
            return;
        case 'list': {
            if (!Array.isArray(value)) {
                add(ctx, path, 'invalid_type', `${field.label} must be a list.`, blockId);
                return;
            }
            const max = field.maxItems ?? DEFAULT_MAX_ITEMS;
            if (value.length > max) {
                add(ctx, path, 'too_many_items', `${field.label} has at most ${max} items.`, blockId);
                return;
            }
            value.forEach((item, i) => {
                const p = `${path}[${i}]`;
                if (!isObject(item)) {
                    add(ctx, p, 'invalid_type', 'A list item must be an object.', blockId);
                    return;
                }
                for (const f of field.itemFields ?? []) {
                    validateField(ctx, f, item[f.name], `${p}.${f.name}`, blockId);
                }
            });
            return;
        }
    }
}

function validateLink(ctx: Ctx, field: Field, value: unknown, path: string, blockId?: string): void {
    if (!isObject(value)) {
        add(ctx, path, 'invalid_type', `${field.label} must be a link.`, blockId);
        return;
    }
    if (value.type === 'page') {
        if (typeof value.pageId !== 'string' || value.pageId === '') {
            add(ctx, `${path}.pageId`, 'invalid_link', 'A page link needs a page id.', blockId);
        } else if (ctx.pages && !ctx.pages.has(value.pageId)) {
            add(ctx, `${path}.pageId`, 'unknown_page', 'The linked page does not exist.', blockId);
        }
    } else if (value.type === 'url') {
        if (typeof value.url !== 'string' || !isValidUrl(value.url)) {
            add(ctx, `${path}.url`, 'invalid_link', 'Use an http(s), mailto or tel address, a path starting with / or an anchor.', blockId);
        } else if (urlTooLong(value.url)) {
            add(ctx, `${path}.url`, 'too_long', 'The address has at most 2000 characters.', blockId);
        }
    } else {
        add(ctx, `${path}.type`, 'invalid_type', 'A link is a page or a url.', blockId);
    }
}
