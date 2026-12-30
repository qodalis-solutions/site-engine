import { textBinding } from './site-texts';
import { actionLink, actionValueOk } from './site-actions';
import { MAX_TABLE_COLUMNS, MAX_TABLE_ROWS, tableTooBig } from './table';
import { DEFAULT_MAX_ITEMS, DEFAULT_MAX_LENGTH, MAX_BLOCKS, MAX_DEPTH, MAX_DOCUMENT_BYTES, MAX_SHARED_BLOCKS } from './catalog';
import { isValidAnchor, isValidUrl, urlTooLong } from './links';
import { BREAKPOINTS, STYLE_SPEC, styleValueOk } from './styles';
import { OWN_TYPE } from './theme-blocks';
import type { BlockDefinition, Catalog, CollectionInfo, Field, PageContext, Refs, ValidationError } from './types';
import { codePointLength, isObject, sortedKeys, toSet, utf8Bytes } from './util';

const ID_PATTERN = /^[A-Za-z0-9_-]{1,32}$/;
const HIDE_ON = ['mobile', 'tablet', 'desktop'];
export const MAX_REF_LENGTH = 64;

interface Ctx {
    catalog: Map<string, BlockDefinition>;
    errors: ValidationError[];
    ids: Set<string>;
    anchors: Set<string>;
    media?: Set<string>;
    menus?: Set<string>;
    parts?: Record<string, { kind: string }>;
    palette?: Set<string>;
    forms?: Set<string>;
    pages?: Set<string>;
    actions?: Set<string>;
    textNames?: Set<string>;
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
        ctx.menus = refs.menuIds === undefined || refs.menuIds === null ? undefined : toSet(refs.menuIds);
        ctx.parts = isObject(refs.parts) ? (refs.parts as Record<string, { kind: string }>) : undefined;
        ctx.palette = refs.paletteIds === undefined || refs.paletteIds === null ? undefined : toSet(refs.paletteIds);
        ctx.forms = toSet(refs.formIds);
        ctx.pages = toSet(refs.pageIds);
        ctx.textNames = refs.textNames === undefined || refs.textNames === null ? undefined : toSet(refs.textNames);
        ctx.actions = refs.actionIds === undefined || refs.actionIds === null ? undefined : toSet(refs.actionIds);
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
    if (countBlocksOfType(doc.blocks, 'shared') > MAX_SHARED_BLOCKS) {
        add(ctx, 'blocks', 'too_many_shared', `A document has at most ${MAX_SHARED_BLOCKS} shared blocks.`);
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

function countBlocksOfType(blocks: unknown[], type: string): number {
    let n = 0;
    for (const b of blocks) {
        if (isObject(b)) {
            if (b.type === type) {
                n++;
            }
            if (Array.isArray(b.children)) {
                n += countBlocksOfType(b.children, type);
            }
        }
    }
    return n;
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
    if (typeof node.id === 'string' && ID_PATTERN.test(node.id) && !node.id.startsWith('builtin-')) {
        blockId = node.id;
        if (ctx.ids.has(node.id)) {
            add(ctx, `${path}.id`, 'duplicate_id', `The block id "${node.id}" is used twice.`, blockId);
        }
        ctx.ids.add(node.id);
    } else {
        add(ctx, `${path}.id`, 'invalid_id', 'A block id has 1 to 32 characters of A-Z, a-z, 0-9, _ and -, and does not start with "builtin-".');
    }

    const def = typeof node.type === 'string' ? ctx.catalog.get(node.type) : undefined;
    if (!def) {
        if (typeof node.type === 'string' && OWN_TYPE.test(node.type)) {
            // a block of a theme or a plugin the site does not have (any more): the document stays valid, the page leaves the block out
            validateForeign(ctx, node, path, depth, blockId);
            return;
        }
        add(ctx, `${path}.type`, 'unknown_block', 'Unknown block type.', blockId);
        return;
    }
    validateVariant(ctx, node, path, blockId);
    if (def.itemPageOnly && ctx.page.kind !== 'item') {
        add(ctx, `${path}.type`, 'item_block_outside_item_page', `A ${def.type} block belongs on an item page.`, blockId);
    }
    if (def.type === 'shared' && ctx.page.part) {
        add(ctx, `${path}.type`, 'shared_in_part', 'A shared block cannot be placed in a header, a footer or a shared part.', blockId);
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
                add(ctx, `${path}.children`, 'too_deep', 'Blocks can be nested six levels deep.', blockId);
            } else {
                node.children.forEach((c, k) =>
                    validateBlock(ctx, c, `${path}.children[${k}]`, depth + 1, def),
                );
            }
        }
    }
}

const VARIANT = /^[a-z][a-z0-9-]{0,31}$/;

/** `variant` is a block style id of the theme: its form is checked, an id the theme does not have is not an error (a theme can change under a document). */
function validateVariant(ctx: Ctx, node: Record<string, unknown>, path: string, blockId?: string): void {
    if (node.variant !== undefined && node.variant !== null && (typeof node.variant !== 'string' || !VARIANT.test(node.variant))) {
        add(ctx, `${path}.variant`, 'invalid_variant', 'A block style id has 1 to 32 characters of a-z, 0-9 and -, and starts with a letter.', blockId);
    }
}

/** A block whose type has the form of a theme's or plugin's (`owner:name`) but is not in the catalogue: only the structure is checked. */
function validateForeign(ctx: Ctx, node: Record<string, unknown>, path: string, depth: number, blockId?: string): void {
    validateVariant(ctx, node, path, blockId);
    if (!isObject(node.settings)) {
        add(ctx, `${path}.settings`, 'invalid_document', 'A block must have settings (an object).', blockId);
    }
    if (node.children !== undefined) {
        if (!Array.isArray(node.children)) {
            add(ctx, `${path}.children`, 'invalid_type', 'children must be a list.', blockId);
        } else if (node.children.length > 0) {
            if (depth + 1 > MAX_DEPTH) {
                add(ctx, `${path}.children`, 'too_deep', 'Blocks can be nested six levels deep.', blockId);
            } else {
                node.children.forEach((c, k) => validateBlock(ctx, c, `${path}.children[${k}]`, depth + 1, null));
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
    const allowed = def.styles ?? [];
    // fixed order: base, tablet, mobile, then any other key sorted by code point (never the order the object keeps its keys in)
    const known = (BREAKPOINTS as readonly string[]).filter((bp) => has(style, bp));
    const others = sortedKeys(style).filter((k) => !(BREAKPOINTS as readonly string[]).includes(k));
    for (const bp of [...known, ...others]) {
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
        for (const key of sortedKeys(set)) {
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
            const bound = textBinding(value);
            if (bound !== null) {
                if (ctx.textNames && !ctx.textNames.has(bound)) {
                    add(ctx, path, 'unknown_text', 'The site has no text with this name.', blockId);
                }
                return;
            }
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
            if (field.table && tableTooBig(value)) {
                add(ctx, path, 'too_many_items', `${field.label} has at most ${MAX_TABLE_ROWS} rows and ${MAX_TABLE_COLUMNS} columns.`, blockId);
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
        case 'anchorRef': {
            // a reference: the same name rules as an anchor, but it is not declared, so it never repeats
            if (typeof value !== 'string') {
                add(ctx, path, 'invalid_type', `${field.label} must be text.`, blockId);
            } else if (!isValidAnchor(value)) {
                add(ctx, path, 'invalid_anchor', `${field.label} has 1 to 64 characters of a-z, 0-9 and -, and is not "main" or a name ending in -sent or -error.`, blockId);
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
        case 'menu': {
            if (typeof value !== 'string') {
                add(ctx, path, 'invalid_type', `${field.label} must be an id.`, blockId);
            } else if (codePointLength(value) > MAX_REF_LENGTH) {
                add(ctx, path, 'too_long', `${field.label} is not a valid id.`, blockId);
            } else if (ctx.menus && !ctx.menus.has(value)) {
                add(ctx, path, 'unknown_menu', `${field.label} does not exist.`, blockId);
            }
            return;
        }
        case 'part': {
            if (typeof value !== 'string') {
                add(ctx, path, 'invalid_type', `${field.label} must be an id.`, blockId);
            } else if (codePointLength(value) > MAX_REF_LENGTH) {
                add(ctx, path, 'too_long', `${field.label} is not a valid id.`, blockId);
            } else if (ctx.parts) {
                if (!has(ctx.parts, value)) {
                    add(ctx, path, 'unknown_part', `${field.label} does not exist.`, blockId);
                } else if (!isObject(ctx.parts[value]) || ctx.parts[value].kind !== 'shared') {
                    add(ctx, path, 'wrong_part_kind', `${field.label} is not a shared part.`, blockId);
                }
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
    } else if (value.type === 'action') {
        const keys = Object.keys(value);
        if (typeof value.actionId === 'string' && keys.every((k) => k === 'type' || k === 'actionId' || k === 'values')) {
            if (!/^[A-Za-z0-9_-]{1,32}$/.test(value.actionId)) {
                add(ctx, `${path}.actionId`, 'invalid_link', 'An action link needs the id of an action.', blockId);
            } else if (ctx.actions && !ctx.actions.has(value.actionId)) {
                add(ctx, `${path}.actionId`, 'unknown_action', 'The action does not exist.', blockId);
            }
            if (value.values !== undefined) {
                const v = value.values;
                if (!isObject(v) || Object.keys(v).length > 10 || Object.entries(v).some(([k, x]) => !actionValueOk(k, x))) {
                    add(ctx, `${path}.values`, 'invalid_link', 'values are text (500 characters) or { from: "row", field } for the names the action allows (at most 10).', blockId);
                }
            }
        } else if (typeof value.placeholder === 'string' && keys.every((k) => k === 'type' || k === 'placeholder')) {
            if (actionLink(value) === null) {
                add(ctx, `${path}.placeholder`, 'invalid_link', 'The placeholder is a name of 1 to 80 characters.', blockId);
            }
        } else {
            add(ctx, `${path}`, 'invalid_link', 'An action link is { type: "action", actionId } (or { type: "action", placeholder: name } in a theme).', blockId);
        }
    } else {
        add(ctx, `${path}.type`, 'invalid_type', 'A link is a page, a url or an action.', blockId);
    }
}

const PART_ID = /^[A-Za-z0-9_-]{1,64}$/;
const PART_KINDS = ['header', 'footer', 'shared'];

/**
 * The `header` and `footer` settings of a page (or, with `site: true`, the site's default header and footer).
 * A page says `default`, `none` or the id of a part of that kind; the site says `null`/absent (the built-in one) or the
 * id of a part. Errors, `header` first, at `header` or `footer`: not text → `invalid_type`; not `default`/`none` (page
 * only) and not a part id → `unknown_part` (only when `parts` is given); a part of another kind → `wrong_part_kind`.
 * A value that is `null` or `''` is absent.
 */
export function validateChrome(
    value: { header?: unknown; footer?: unknown },
    parts?: Record<string, { kind: string }>,
    options: { site?: boolean } = {},
): ValidationError[] {
    const errors: ValidationError[] = [];
    const v = isObject(value) ? value : {};
    for (const kind of ['header', 'footer'] as const) {
        const x = v[kind];
        if (isEmpty(x)) {
            continue;
        }
        const path = kind;
        if (typeof x !== 'string') {
            errors.push({ path, code: 'invalid_type', message: `The ${kind} must be text.` });
        } else if (!options.site && (x === 'default' || x === 'none')) {
            continue;
        } else if (codePointLength(x) > MAX_REF_LENGTH) {
            errors.push({ path, code: 'too_long', message: `The ${kind} is not a valid id.` });
        } else if (parts) {
            if (!has(parts, x)) {
                errors.push({ path, code: 'unknown_part', message: `The ${kind} does not exist.` });
            } else if (!isObject(parts[x]) || parts[x].kind !== kind) {
                errors.push({ path, code: 'wrong_part_kind', message: `That part is not a ${kind}.` });
            }
        }
    }
    return errors;
}

/**
 * The list of parts of a site: not a list → `invalid_type` at `parts`; per entry, at `parts[i]`: not an object →
 * `invalid_type`; `id` missing → `required`, not text → `invalid_type`, not `[A-Za-z0-9_-]{1,64}` → `invalid_id`, used before →
 * `duplicate_id` (at `.id`); `kind` missing → `required`, not `header`, `footer` or `shared` → `invalid_option` (at `.kind`).
 * Documents are validated with `validateDocument(doc, catalog, refs, { part: kind })`.
 */
export function validateParts(parts: unknown): ValidationError[] {
    const errors: ValidationError[] = [];
    if (parts === undefined || parts === null) {
        return errors;
    }
    if (!Array.isArray(parts)) {
        return [{ path: 'parts', code: 'invalid_type', message: 'The parts must be a list.' }];
    }
    const seen = new Set<string>();
    parts.forEach((p, i) => {
        const base = `parts[${i}]`;
        if (!isObject(p)) {
            errors.push({ path: base, code: 'invalid_type', message: 'A part must be an object.' });
            return;
        }
        if (isEmpty(p.id)) {
            errors.push({ path: `${base}.id`, code: 'required', message: 'id is required.' });
        } else if (typeof p.id !== 'string') {
            errors.push({ path: `${base}.id`, code: 'invalid_type', message: 'id must be text.' });
        } else if (!PART_ID.test(p.id)) {
            errors.push({ path: `${base}.id`, code: 'invalid_id', message: 'An id has 1 to 64 characters of a-z, A-Z, 0-9, _ and -.' });
        } else if (seen.has(p.id)) {
            errors.push({ path: `${base}.id`, code: 'duplicate_id', message: `The id "${p.id}" is used twice.` });
        } else {
            seen.add(p.id);
        }
        if (isEmpty(p.kind)) {
            errors.push({ path: `${base}.kind`, code: 'required', message: 'kind is required.' });
        } else if (typeof p.kind !== 'string' || !PART_KINDS.includes(p.kind)) {
            errors.push({ path: `${base}.kind`, code: 'invalid_option', message: 'A part is a header, a footer or a shared part.' });
        }
    });
    return errors;
}
