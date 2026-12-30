import { DEFAULT_MAX_ITEMS, DEFAULT_MAX_LENGTH, MAX_BLOCKS, MAX_DEPTH, MAX_DOCUMENT_BYTES } from './catalog';
import { isValidAnchor, isValidUrl, urlTooLong } from './links';
import type { BlockDefinition, Catalog, Field, Refs, ValidationError } from './types';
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
    forms?: Set<string>;
    pages?: Set<string>;
}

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

export function validateDocument(doc: unknown, catalog: Catalog, refs?: Refs): ValidationError[] {
    const ctx: Ctx = {
        catalog: new Map(catalog.blocks.map((b) => [b.type, b])),
        errors: [],
        ids: new Set(),
        anchors: new Set(),
    };
    if (refs) {
        ctx.media = toSet(refs.mediaIds);
        ctx.forms = toSet(refs.formIds);
        ctx.pages = toSet(refs.pageIds);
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

    if (!isObject(node.settings)) {
        add(ctx, `${path}.settings`, 'invalid_document', 'A block must have settings (an object).', blockId);
    } else {
        for (const field of def.fields) {
            validateField(ctx, field, node.settings[field.name], `${path}.settings.${field.name}`, blockId);
        }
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

function validateField(ctx: Ctx, field: Field, value: unknown, path: string, blockId?: string): void {
    if (isEmpty(value) || (field.type === 'list' && Array.isArray(value) && value.length === 0)) {
        if (field.required) {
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
