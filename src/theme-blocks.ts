import { catalog } from './catalog';
import { CONTAINER_STYLES, DEFAULT_STYLES } from './styles';
import type { BlockCategory, BlockDefinition, BlockPack, BundleTheme, Catalog, Field, FieldType, ThemeBlock, ThemeBlockStyle } from './types';
import { isObject } from './util';

export interface FieldIssue {
    path: string;
    code: string;
    message: string;
}

export const OWN_TYPE = /^([a-z][a-z0-9-]{1,39}):([a-z][a-z0-9-]{0,39})$/;
export const STYLE_ID = /^[a-z][a-z0-9-]{0,31}$/;
const FIELD_NAME = /^[A-Za-z][A-Za-z0-9_]{0,63}$/;
const OPTION_VALUE = /^[A-Za-z0-9_-]{1,40}$/;
const FIELD_TYPES: FieldType[] = ['string', 'text', 'markdown', 'number', 'boolean', 'anchor', 'anchorRef', 'select', 'media', 'link', 'form', 'collection', 'datafield', 'menu', 'part', 'list'];
const CATEGORIES: BlockCategory[] = ['layout', 'content', 'media', 'marketing', 'form'];
export const MAX_FIELDS = 40;
export const MAX_BLOCKS_PER_PACKAGE = 64;
export const MAX_STYLES_PER_BLOCK = 12;
const CLASS_TOKEN = /^[A-Za-z][A-Za-z0-9_-]{0,63}$/;

const isInt = (v: unknown, min: number, max: number): v is number => typeof v === 'number' && Number.isInteger(v) && v >= min && v <= max;

/** A field of an own block, copied key by key (nothing unknown survives) and checked; null when it is unusable. */
function sanitizeField(raw: unknown, path: string, depth: number, issues: FieldIssue[]): Field | null {
    const bad = (code: string, message: string): null => {
        issues.push({ path, code, message });
        return null;
    };
    if (!isObject(raw)) {
        return bad('invalid_field', 'A field must be an object.');
    }
    const name = raw.name;
    if (typeof name !== 'string' || !FIELD_NAME.test(name) || name === 'children') {
        return bad('invalid_field', 'A field name is a letter followed by letters, digits and _ (up to 64), and is not "children".');
    }
    const label = raw.label;
    if (typeof label !== 'string' || label.trim() === '' || [...label].length > 80) {
        return bad('invalid_field', `The field ${name} needs a label of 1 to 80 characters.`);
    }
    const type = raw.type;
    if (typeof type !== 'string' || !FIELD_TYPES.includes(type as FieldType)) {
        return bad('invalid_field', `The field ${name} has an unknown type.`);
    }
    const f: Field = { name, label, type: type as FieldType };
    if (raw.required !== undefined) {
        if (typeof raw.required !== 'boolean') {
            return bad('invalid_field', `required of ${name} must be true or false.`);
        }
        f.required = raw.required;
    }
    for (const key of ['maxLength', 'maxItems'] as const) {
        if (raw[key] !== undefined) {
            if (!isInt(raw[key], 1, key === 'maxItems' ? 100 : 20000)) {
                return bad('invalid_field', `${key} of ${name} must be a whole number${key === 'maxItems' ? ' from 1 to 100' : ' from 1 to 20000'}.`);
            }
            f[key] = raw[key] as number;
        }
    }
    for (const key of ['min', 'max'] as const) {
        if (raw[key] !== undefined) {
            if (typeof raw[key] !== 'number' || !Number.isFinite(raw[key])) {
                return bad('invalid_field', `${key} of ${name} must be a number.`);
            }
            f[key] = raw[key] as number;
        }
    }
    for (const key of ['tokens', 'deprecated', 'table'] as const) {
        if (raw[key] !== undefined) {
            if ((key === 'tokens' && raw[key] !== false) || (key !== 'tokens' && typeof raw[key] !== 'boolean')) {
                return bad('invalid_field', `${key} of ${name} is not valid.`);
            }
            (f as unknown as Record<string, unknown>)[key] = raw[key];
        }
    }
    if (raw.itemLabel !== undefined) {
        if (typeof raw.itemLabel !== 'string' || !FIELD_NAME.test(raw.itemLabel)) {
            return bad('invalid_field', `itemLabel of ${name} is not a field name.`);
        }
        f.itemLabel = raw.itemLabel;
    }
    if (type === 'select') {
        if (!Array.isArray(raw.options) || raw.options.length < 1 || raw.options.length > 50) {
            return bad('invalid_field', `The select ${name} needs 1 to 50 options.`);
        }
        const options: Array<{ value: string; label: string }> = [];
        for (const o of raw.options) {
            if (!isObject(o) || typeof o.value !== 'string' || !OPTION_VALUE.test(o.value) || typeof o.label !== 'string' || o.label === '' || [...o.label].length > 80 || options.some((x) => x.value === o.value)) {
                return bad('invalid_field', `An option of ${name} needs a unique value (A-Z, a-z, 0-9, _ and -) and a label.`);
            }
            options.push({ value: o.value, label: o.label });
        }
        f.options = options;
    }
    if (raw.default !== undefined) {
        const d = raw.default;
        const ok =
            type === 'boolean' ? typeof d === 'boolean' : type === 'number' ? typeof d === 'number' && Number.isFinite(d) : type === 'select' ? typeof d === 'string' && (f.options ?? []).some((o) => o.value === d) : type === 'list' ? false : typeof d === 'string' && [...d].length <= 2000;
        if (!ok) {
            return bad('invalid_field', `The default of ${name} does not fit its type.`);
        }
        f.default = d;
    }
    if (type === 'list') {
        if (depth >= 1) {
            return bad('invalid_field', `The list ${name} cannot sit inside another list.`);
        }
        if (!Array.isArray(raw.itemFields) || raw.itemFields.length < 1 || raw.itemFields.length > 20) {
            return bad('invalid_field', `The list ${name} needs 1 to 20 itemFields.`);
        }
        const items: Field[] = [];
        for (let i = 0; i < raw.itemFields.length; i++) {
            const item = sanitizeField(raw.itemFields[i], `${path}.itemFields[${i}]`, depth + 1, issues);
            if (!item) {
                return null;
            }
            if (items.some((x) => x.name === item.name)) {
                return bad('invalid_field', `The list ${name} has two item fields called ${item.name}.`);
            }
            items.push(item);
        }
        if (f.itemLabel && !items.some((x) => x.name === f.itemLabel)) {
            return bad('invalid_field', `itemLabel of ${name} names no item field.`);
        }
        f.itemFields = items;
    }
    return f;
}

/** The fields of an own block, sanitized; `fields` is null when any of them is invalid. */
export function sanitizeFields(raw: unknown, path: string): { fields: Field[] | null; issues: FieldIssue[] } {
    const issues: FieldIssue[] = [];
    if (!Array.isArray(raw)) {
        return { fields: null, issues: [{ path, code: 'invalid_field', message: 'fields must be a list.' }] };
    }
    if (raw.length > MAX_FIELDS) {
        return { fields: null, issues: [{ path, code: 'invalid_field', message: `A block has at most ${MAX_FIELDS} fields.` }] };
    }
    const out: Field[] = [];
    for (let i = 0; i < raw.length; i++) {
        const f = sanitizeField(raw[i], `${path}[${i}]`, 0, issues);
        if (f && out.some((x) => x.name === f.name)) {
            issues.push({ path: `${path}[${i}]`, code: 'invalid_field', message: `Two fields are called ${f.name}.` });
            return { fields: null, issues };
        }
        if (!f) {
            return { fields: null, issues };
        }
        // requiredWhen and the like are not copied from a theme: they name other fields and are easy to get wrong
        out.push(f);
    }
    return { fields: out, issues };
}

/** The class names of a block style: one to four tokens. */
export function validClassName(v: unknown): v is string {
    return typeof v === 'string' && /^\S+( \S+){0,3}$/.test(v) && v.split(' ').every((t) => CLASS_TOKEN.test(t));
}

export function sanitizeStyles(raw: unknown): ThemeBlockStyle[] {
    if (!Array.isArray(raw)) {
        return [];
    }
    const out: ThemeBlockStyle[] = [];
    for (const s of raw) {
        if (isObject(s) && typeof s.id === 'string' && STYLE_ID.test(s.id) && typeof s.name === 'string' && s.name !== '' && [...s.name].length <= 40 && validClassName(s.className) && !out.some((x) => x.id === s.id) && out.length < MAX_STYLES_PER_BLOCK) {
            out.push({ id: s.id, name: s.name, className: s.className });
        }
    }
    return out;
}

/** The definition of an own block, or null when the block is unusable (bad type for its owner, bad fields). */
export function ownDefinition(block: ThemeBlock, owner: { kind: 'theme' | 'pack'; id: string }, variants: ThemeBlockStyle[]): BlockDefinition | null {
    if (!isObject(block) || typeof block.type !== 'string') {
        return null;
    }
    const m = OWN_TYPE.exec(block.type);
    if (!m || m[1] !== owner.id || typeof block.name !== 'string' || block.name === '') {
        return null;
    }
    const { fields } = sanitizeFields(block.fields, 'fields');
    if (!fields) {
        return null;
    }
    const category = typeof block.category === 'string' && block.category !== '' ? block.category : 'Other';
    const def: BlockDefinition = {
        type: block.type,
        title: block.name,
        category: (CATEGORIES as string[]).includes(category) ? (category as BlockCategory) : 'content',
        fields,
        styles: block.container === true ? CONTAINER_STYLES : DEFAULT_STYLES,
        source: { kind: owner.kind, id: owner.id },
        group: category,
    };
    if (block.container === true) {
        def.container = true;
    }
    if (typeof block.icon === 'string') {
        def.icon = block.icon;
    }
    if (typeof block.description === 'string') {
        def.description = block.description;
    }
    if (block.needsStorage === true) {
        def.needsStorage = true;
    }
    if (variants.length > 0) {
        def.variants = variants;
    }
    return def;
}

/**
 * The catalogue an editor and the validator use for a site: the engine's blocks (with the block styles the theme gives them) followed
 * by the own blocks of the theme and then of every pack (by pack id). Without a theme that has blocks or styles and without packs
 * it is `catalog` itself.
 */
export function catalogFor(
    theme?: Pick<BundleTheme, 'id' | 'blocks' | 'blockStyles'> | null,
    packs?: ReadonlyArray<Pick<BlockPack, 'id' | 'blocks'>> | null,
): Catalog {
    const styles = theme && isObject(theme.blockStyles) ? theme.blockStyles : {};
    const own: BlockDefinition[] = [];
    const seen = new Set<string>();
    const add = (defs: BlockDefinition[]): void => {
        for (const d of defs) {
            if (!seen.has(d.type) && own.length < 512) {
                seen.add(d.type);
                own.push(d);
            }
        }
    };
    const defsOf = (blocks: unknown, owner: { kind: 'theme' | 'pack'; id: string }, styleOf: (type: string) => ThemeBlockStyle[]): BlockDefinition[] =>
        (Array.isArray(blocks) ? blocks.slice(0, MAX_BLOCKS_PER_PACKAGE) : []).map((b) => ownDefinition(b as ThemeBlock, owner, styleOf(isObject(b) && typeof b.type === 'string' ? b.type : ''))).filter((d): d is BlockDefinition => d !== null);
    const own1 = (type: string): ThemeBlockStyle[] => (Object.prototype.hasOwnProperty.call(styles, type) ? sanitizeStyles(styles[type]) : []);
    if (theme && typeof theme.id === 'string') {
        add(defsOf(theme.blocks, { kind: 'theme', id: theme.id }, own1));
    }
    for (const pack of [...(packs ?? [])].filter((p) => isObject(p) && typeof p.id === 'string').sort((a, b) => (a.id < b.id ? -1 : a.id > b.id ? 1 : 0))) {
        add(defsOf(pack.blocks, { kind: 'pack', id: pack.id }, () => []));
    }
    const styled = Object.keys(styles).filter((t) => catalog.blocks.some((b) => b.type === t) && sanitizeStyles(styles[t]).length > 0);
    if (own.length === 0 && styled.length === 0) {
        return catalog;
    }
    const blocks = catalog.blocks.map((b) => (styled.includes(b.type) ? { ...b, variants: sanitizeStyles(styles[b.type]) } : b));
    return { ...catalog, blocks: [...blocks, ...own] };
}
