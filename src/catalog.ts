import { siteScriptPresets } from './site-script-presets';
import { engineScripts } from './site-scripts';
import { ICON_NAMES, SOCIAL_NAMES } from './icons';
import { BREAKPOINTS, CONTAINER_STYLES, DEFAULT_STYLES, PALETTE_REF, STYLE_SPEC } from './styles';
import type { BlockDefinition, Catalog, Field, StyleKeyDefinition } from './types';

type Opt = string | [string, string];

function opts(values: Opt[]): Array<{ value: string; label: string }> {
    return values.map((v) => {
        const [value, label] = Array.isArray(v) ? v : [v, titleCase(v)];
        return { value, label };
    });
}

function titleCase(v: string): string {
    const s = v.replace(/-/g, ' ');
    return s.charAt(0).toUpperCase() + s.slice(1);
}

function select(name: string, label: string, values: Opt[], def: string, extra: Partial<Field> = {}): Field {
    return { name, label, type: 'select', options: opts(values), default: def, ...extra };
}

const str = (name: string, label: string, extra: Partial<Field> = {}): Field => ({
    name,
    label,
    type: 'string',
    ...extra,
});
const anchor = (name: string, label: string): Field => ({ name, label, type: 'anchor' });
const text = (name: string, label: string, extra: Partial<Field> = {}): Field => ({
    name,
    label,
    type: 'text',
    ...extra,
});
const md = (name: string, label: string, extra: Partial<Field> = {}): Field => ({
    name,
    label,
    type: 'markdown',
    ...extra,
});
const media = (name: string, label: string, extra: Partial<Field> = {}): Field => ({
    name,
    label,
    type: 'media',
    ...extra,
});
const link = (name: string, label: string, extra: Partial<Field> = {}): Field => ({
    name,
    label,
    type: 'link',
    ...extra,
});
const bool = (name: string, label: string, def = false): Field => ({
    name,
    label,
    type: 'boolean',
    default: def,
});
const list = (name: string, label: string, itemFields: Field[], itemLabel: string, extra: Partial<Field> = {}): Field => ({
    name,
    label,
    type: 'list',
    itemFields,
    itemLabel,
    ...extra,
});

const menuField = (name: string, label: string, extra: Partial<Field> = {}): Field => ({
    name,
    label,
    type: 'menu',
    ...extra,
});

const datafield = (name: string, label: string, extra: Partial<Field> = {}): Field => ({
    name,
    label,
    type: 'datafield',
    ...extra,
});

/** The design of a block: only markup and classes change, never the fields. The first value is the default. */
const variant = (values: Opt[]): Field => select('variant', 'Design', values, Array.isArray(values[0]) ? values[0][0] : values[0]);

const columnCount = (name: string, def: string, values: string[]): Field =>
    select(name, 'Columns', values, def);

const ctaFields = (): Field[] => [
    str('primaryLabel', 'Primary button label', { maxLength: 60 }),
    link('primaryLink', 'Primary button link'),
    str('secondaryLabel', 'Secondary button label', { maxLength: 60 }),
    link('secondaryLink', 'Secondary button link'),
];

const blocks: BlockDefinition[] = [
    {
        type: 'section',
        title: 'Section',
        category: 'layout',
        container: true,
        fields: [
            select('background', 'Background', ['none', 'surface', 'primary'], 'none'),
            select('width', 'Width', ['normal', 'wide', 'full'], 'normal'),
            select('padding', 'Padding', ['none', 'small', 'medium', 'large'], 'medium'),
            anchor('anchor', 'Anchor'),
        ],
    },
    {
        type: 'columns',
        title: 'Columns',
        category: 'layout',
        container: true,
        fields: [
            columnCount('count', '2', ['2', '3', '4']),
            select('gap', 'Gap', ['small', 'medium', 'large'], 'medium'),
            select('align', 'Vertical alignment', ['top', 'center'], 'top'),
            select('stackOn', 'Stack on', ['mobile', 'tablet'], 'mobile'),
        ],
    },
    {
        type: 'spacer',
        title: 'Spacer',
        category: 'layout',
        fields: [
            select('size', 'Size', ['small', 'medium', 'large'], 'medium'),
            bool('divider', 'Show a divider line'),
        ],
    },
    {
        type: 'hero',
        title: 'Hero',
        category: 'marketing',
        fields: [
            variant(['centered', 'image-left', 'image-right', 'image-behind', 'minimal']),
            str('eyebrow', 'Eyebrow', { maxLength: 100 }),
            str('title', 'Title', { required: true, maxLength: 200 }),
            md('text', 'Text', { maxLength: 2000 }),
            media('image', 'Image'),
            select('layout', 'Layout (replaced by Design)', ['centered', 'split', 'image-background'], 'centered', { deprecated: true }),
            ...ctaFields(),
        ],
    },
    {
        type: 'richText',
        title: 'Rich text',
        category: 'content',
        fields: [
            md('body', 'Body', { required: true }),
            select('align', 'Alignment', ['left', 'center'], 'left'),
            select('width', 'Width', ['narrow', 'normal'], 'normal'),
        ],
    },
    {
        type: 'image',
        title: 'Image',
        category: 'media',
        fields: [
            media('image', 'Image', { required: true }),
            str('caption', 'Caption'),
            link('link', 'Link'),
            select('width', 'Width', ['normal', 'wide', 'full'], 'normal'),
            bool('rounded', 'Rounded corners'),
        ],
    },
    {
        type: 'gallery',
        title: 'Gallery',
        category: 'media',
        fields: [
            variant(['grid', 'masonry', 'rows']),
            list(
                'images',
                'Images',
                [media('image', 'Image', { required: true }), str('caption', 'Caption')],
                'caption',
            ),
            columnCount('columns', '3', ['2', '3', '4']),
        ],
    },
    {
        type: 'video',
        title: 'Video',
        category: 'media',
        fields: [
            str('url', 'Video address (YouTube or Vimeo)', { required: true, maxLength: 500, tokens: false }),
            str('title', 'Title (for screen readers)', { required: true }),
            str('caption', 'Caption'),
        ],
    },
    {
        type: 'cards',
        title: 'Cards',
        category: 'content',
        fields: [
            variant(['grid', 'horizontal', 'overlay']),
            str('title', 'Title'),
            list(
                'items',
                'Cards',
                [
                    str('title', 'Title', { required: true }),
                    text('text', 'Text'),
                    media('image', 'Image'),
                    str('linkLabel', 'Link label', { maxLength: 60 }),
                    link('link', 'Link'),
                ],
                'title',
            ),
            columnCount('columns', '3', ['2', '3', '4']),
            select('style', 'Style', ['outlined', 'elevated', 'plain'], 'outlined'),
        ],
    },
    {
        type: 'features',
        title: 'Features',
        category: 'marketing',
        fields: [
            variant(['grid', 'list', 'boxed']),
            str('title', 'Title'),
            text('text', 'Text'),
            list(
                'items',
                'Features',
                [
                    select('icon', 'Icon', ['none', ...ICON_NAMES], 'none'),
                    str('title', 'Title', { required: true }),
                    text('text', 'Text'),
                ],
                'title',
            ),
            columnCount('columns', '3', ['2', '3', '4']),
        ],
    },
    {
        type: 'cta',
        title: 'Call to action',
        category: 'marketing',
        fields: [
            variant(['centered', 'split', 'minimal']),
            str('title', 'Title', { required: true }),
            text('text', 'Text'),
            ...ctaFields(),
            select('style', 'Style', ['band', 'card'], 'band'),
        ],
    },
    {
        type: 'pricing',
        title: 'Pricing',
        category: 'marketing',
        fields: [
            variant(['cards', 'minimal', 'compact']),
            str('title', 'Title'),
            text('text', 'Text'),
            list(
                'plans',
                'Plans',
                [
                    str('name', 'Name', { required: true, maxLength: 100 }),
                    str('price', 'Price', { required: true, maxLength: 40 }),
                    str('period', 'Period', { maxLength: 40 }),
                    str('description', 'Description'),
                    text('features', 'Features (one per line)'),
                    str('buttonLabel', 'Button label', { maxLength: 60 }),
                    link('buttonLink', 'Button link'),
                    bool('highlighted', 'Highlight this plan'),
                ],
                'name',
            ),
        ],
    },
    {
        type: 'faq',
        title: 'FAQ',
        category: 'content',
        fields: [
            variant(['accordion', 'plain', 'columns']),
            str('title', 'Title'),
            list(
                'items',
                'Questions',
                [str('question', 'Question', { required: true }), md('answer', 'Answer', { required: true })],
                'question',
            ),
        ],
    },
    {
        type: 'testimonials',
        title: 'Testimonials',
        category: 'marketing',
        fields: [
            variant(['cards', 'quote', 'minimal']),
            str('title', 'Title'),
            list(
                'items',
                'Testimonials',
                [
                    text('quote', 'Quote', { required: true }),
                    str('name', 'Name', { required: true, maxLength: 100 }),
                    str('role', 'Role', { maxLength: 100 }),
                    media('photo', 'Photo'),
                ],
                'name',
            ),
            columnCount('columns', '2', ['1', '2', '3']),
        ],
    },
    {
        type: 'logos',
        title: 'Logos',
        category: 'marketing',
        fields: [
            variant(['row', 'grid', 'boxed']),
            str('title', 'Title'),
            list('items', 'Logos', [media('image', 'Logo', { required: true }), link('link', 'Link')], 'image'),
            bool('grayscale', 'Grayscale'),
        ],
    },
    {
        type: 'stats',
        title: 'Stats',
        category: 'marketing',
        fields: [
            variant(['row', 'cards', 'divided']),
            list(
                'items',
                'Stats',
                [
                    str('value', 'Value', { required: true, maxLength: 40 }),
                    str('label', 'Label', { required: true, maxLength: 100 }),
                ],
                'label',
            ),
            columnCount('columns', '3', ['2', '3', '4']),
        ],
    },
    {
        type: 'heading',
        title: 'Heading',
        category: 'content',
        fields: [
            str('text', 'Text', { required: true }),
            select('level', 'Level', [['2', 'Heading 2'], ['3', 'Heading 3'], ['4', 'Heading 4']], '2'),
            select('align', 'Alignment', ['left', 'center'], 'left'),
            anchor('anchor', 'Anchor'),
        ],
    },
    {
        type: 'container',
        title: 'Container',
        category: 'layout',
        container: true,
        fields: [
            select('direction', 'Direction', ['column', 'row'], 'column'),
            select('align', 'Align items', [['start', 'Start'], ['center', 'Center'], ['end', 'End'], ['stretch', 'Stretch']], 'stretch'),
            select('justify', 'Distribute', [['start', 'Start'], ['center', 'Center'], ['between', 'Space between'], ['end', 'End']], 'start'),
            bool('wrap', 'Wrap onto new lines', true),
            anchor('anchor', 'Anchor'),
        ],
    },
    {
        type: 'grid',
        title: 'Grid',
        category: 'layout',
        container: true,
        fields: [
            columnCount('columns', '3', ['1', '2', '3', '4', '5', '6']),
            columnCount('columnsTablet', '2', ['1', '2', '3', '4']),
            columnCount('columnsMobile', '1', ['1', '2']),
            anchor('anchor', 'Anchor'),
        ],
    },
    {
        type: 'buttons',
        title: 'Buttons',
        category: 'content',
        fields: [
            list(
                'items',
                'Buttons',
                [
                    str('label', 'Label', { required: true, maxLength: 60 }),
                    link('link', 'Link', { required: true }),
                    select('style', 'Style', ['primary', 'secondary', 'link'], 'primary'),
                ],
                'label',
                { maxItems: 6 },
            ),
            select('align', 'Alignment', ['left', 'center', 'right'], 'left'),
        ],
    },
    {
        type: 'divider',
        title: 'Divider',
        category: 'layout',
        fields: [
            select('style', 'Style', ['line', 'dashed', 'dots'], 'line'),
            str('label', 'Label', { maxLength: 100 }),
        ],
    },
    {
        type: 'iconList',
        title: 'Icon list',
        category: 'content',
        fields: [
            str('title', 'Title'),
            list(
                'items',
                'Items',
                [
                    select('icon', 'Icon', ['check', ...ICON_NAMES.filter((n) => n !== 'check')], 'check'),
                    str('text', 'Text', { required: true }),
                    str('description', 'Description'),
                ],
                'text',
            ),
            columnCount('columns', '1', ['1', '2', '3']),
        ],
    },
    {
        type: 'quote',
        title: 'Quote',
        category: 'content',
        fields: [
            variant(['plain', 'bar', 'large']),
            text('text', 'Quote', { required: true }),
            str('author', 'Author', { maxLength: 100 }),
            str('role', 'Role', { maxLength: 100 }),
            media('image', 'Photo'),
        ],
    },
    {
        type: 'table',
        title: 'Table',
        category: 'content',
        fields: [
            str('caption', 'Caption'),
            md('body', 'Table (a Markdown table)', { required: true, table: true }),
            bool('striped', 'Striped rows'),
            bool('stickyHeader', 'Keep the header row visible'),
        ],
    },
    {
        type: 'tabs',
        title: 'Tabs',
        category: 'content',
        fields: [
            str('title', 'Title'),
            text('text', 'Text'),
            list(
                'items',
                'Tabs',
                [str('label', 'Label', { required: true, maxLength: 60 }), md('body', 'Content', { required: true })],
                'label',
                { maxItems: 8, required: true },
            ),
            variant(['underline', 'pills']),
        ],
    },
    {
        type: 'carousel',
        title: 'Carousel',
        category: 'media',
        fields: [
            list(
                'items',
                'Slides',
                [
                    media('image', 'Image', { required: true }),
                    str('title', 'Title'),
                    text('text', 'Text'),
                    link('link', 'Link'),
                ],
                'title',
                { required: true },
            ),
            columnCount('perView', '1', ['1', '2', '3']),
            select('aspect', 'Image shape', ['wide', 'square', 'tall'], 'wide'),
        ],
    },
    {
        type: 'steps',
        title: 'Steps',
        category: 'content',
        fields: [
            variant(['vertical', 'horizontal']),
            str('title', 'Title'),
            list('items', 'Steps', [str('title', 'Title', { required: true }), text('text', 'Text')], 'title', { required: true }),
            bool('numbered', 'Show step numbers', true),
        ],
    },
    {
        type: 'team',
        title: 'Team',
        category: 'marketing',
        fields: [
            variant(['cards', 'minimal']),
            str('title', 'Title'),
            list(
                'items',
                'People',
                [
                    str('name', 'Name', { required: true, maxLength: 100 }),
                    str('role', 'Role', { maxLength: 100 }),
                    media('image', 'Photo'),
                    text('text', 'About'),
                    link('link', 'Link'),
                ],
                'name',
            ),
            columnCount('columns', '3', ['2', '3', '4']),
        ],
    },
    {
        type: 'banner',
        title: 'Banner',
        category: 'marketing',
        fields: [
            select('tone', 'Tone', ['info', 'success', 'warning', 'primary'], 'info'),
            str('text', 'Text', { required: true, maxLength: 300 }),
            str('linkLabel', 'Link label', { maxLength: 60 }),
            link('link', 'Link'),
        ],
    },
    {
        type: 'breadcrumbs',
        title: 'Breadcrumbs',
        category: 'content',
        fields: [
            select('separator', 'Separator', ['slash', 'chevron', 'dot'], 'chevron'),
            bool('showHome', 'Start with the home page', true),
        ],
    },
    {
        type: 'social',
        title: 'Social links',
        category: 'content',
        fields: [
            list(
                'items',
                'Links',
                [select('network', 'Network', SOCIAL_NAMES, 'website'), link('link', 'Link', { required: true })],
                'network',
                { maxItems: 12, required: true },
            ),
            select('align', 'Alignment', ['left', 'center', 'right'], 'left'),
        ],
    },
    {
        type: 'menu',
        title: 'Menu',
        category: 'content',
        fields: [
            menuField('menu', 'Menu', { required: true }),
            str('label', 'Accessible name (default: the menu name)', { maxLength: 60 }),
            select('layout', 'Layout', [['bar', 'Bar (collapses to a button on a phone)'], ['vertical', 'Vertical list'], ['inline', 'Inline links']], 'bar'),
            select('align', 'Alignment', ['left', 'center', 'right'], 'left'),
        ],
    },
    {
        type: 'logo',
        title: 'Logo',
        category: 'media',
        fields: [
            media('image', 'Logo (default: the site logo)'),
            str('text', 'Text (default: the site title)', { maxLength: 100 }),
            select('size', 'Size', ['small', 'medium', 'large'], 'medium'),
        ],
    },
    {
        type: 'shared',
        title: 'Shared block',
        category: 'layout',
        fields: [{ name: 'part', label: 'Shared part', type: 'part', required: true }],
    },
    {
        type: 'data-list',
        title: 'Data list',
        category: 'content',
        fields: [
            { name: 'collection', label: 'Collection', type: 'collection', required: true },
            select('layout', 'Layout', ['cards', 'list', 'table'], 'cards'),
            datafield('titleField', 'Title field', {
                collectionFrom: 'collection',
                fieldTypes: ['text', 'number', 'date'],
                requiredWhen: { field: 'layout', values: ['cards', 'list'] },
            }),
            datafield('textField', 'Text field', { collectionFrom: 'collection', fieldTypes: ['text', 'longtext', 'markdown'] }),
            datafield('imageField', 'Image field', { collectionFrom: 'collection', fieldTypes: ['image'] }),
            datafield('dateField', 'Date field', { collectionFrom: 'collection', fieldTypes: ['date'] }),
            list(
                'columns',
                'Table columns',
                [datafield('field', 'Field', { collectionFrom: 'collection', required: true }), str('label', 'Label', { required: true, maxLength: 60, tokens: false })],
                'label',
                { maxItems: 8, requiredWhen: { field: 'layout', values: ['table'] } },
            ),
            select('linkTo', 'Link rows to', [['none', 'Nothing'], ['item', 'An item page'], ['field', 'A link field']], 'none'),
            link('itemPage', 'Item page', { requiredWhen: { field: 'linkTo', values: ['item'] } }),
            datafield('linkField', 'Link field', { collectionFrom: 'collection', fieldTypes: ['url'], requiredWhen: { field: 'linkTo', values: ['field'] } }),
            list(
                'filters',
                'Filters',
                [
                    datafield('field', 'Field', { collectionFrom: 'collection', required: true }),
                    select('op', 'Operator', [['eq', 'Equals'], ['ne', 'Does not equal'], ['contains', 'Contains'], ['gt', 'Greater than'], ['lt', 'Less than'], ['empty', 'Is empty'], ['notEmpty', 'Is not empty']], 'eq'),
                    str('value', 'Value', { maxLength: 200, tokens: false }),
                ],
                'field',
                { maxItems: 5 },
            ),
            datafield('sortField', 'Sort by', { collectionFrom: 'collection' }),
            select('sortDir', 'Sort direction', [['asc', 'Ascending'], ['desc', 'Descending']], 'asc'),
            { name: 'size', label: 'Rows per page', type: 'number', min: 1, max: 50, default: 10 },
            bool('paged', 'Split into pages'),
            str('heading', 'Heading', { tokens: false }),
            str('emptyText', 'Text when there are no rows', { maxLength: 200, tokens: false }),
            str('rowActionLabel', 'Button on every row', { maxLength: 60, tokens: false }),
            link('rowAction', 'Button on every row: link'),
        ],
    },
    {
        type: 'data-text',
        title: 'Data text',
        category: 'content',
        itemPageOnly: true,
        fields: [datafield('field', 'Field', { fieldTypes: ['longtext', 'markdown'], required: true })],
    },
    {
        type: 'data-image',
        title: 'Data image',
        category: 'media',
        itemPageOnly: true,
        fields: [
            datafield('field', 'Image field', { fieldTypes: ['image'], required: true }),
            datafield('altField', 'Alternative text field', { fieldTypes: ['text', 'longtext'] }),
        ],
    },
    {
        type: 'form',
        title: 'Form',
        category: 'form',
        fields: [
            { name: 'form', label: 'Form', type: 'form', required: true },
            str('title', 'Title'),
            text('text', 'Text'),
        ],
    },
];

/** The style keys of a block: all of them for containers, all but `gap` for content blocks, a few for the small ones. */
const STYLES_BY_TYPE: Record<string, string[]> = {
    spacer: ['marginTop', 'marginBottom', 'hidden'],
    menu: ['marginTop', 'marginBottom', 'align', 'textSize', 'textColor', 'hidden'],
    logo: ['marginTop', 'marginBottom', 'paddingTop', 'paddingBottom', 'hidden'],
    shared: ['marginTop', 'marginBottom', 'hidden'],
};
for (const b of blocks) {
    b.styles = STYLES_BY_TYPE[b.type] ?? (b.container ? CONTAINER_STYLES : DEFAULT_STYLES);
}

function styleDefinitions(): NonNullable<Catalog['styles']> {
    const keys: Record<string, StyleKeyDefinition> = {};
    for (const [key, spec] of Object.entries(STYLE_SPEC)) {
        const def: StyleKeyDefinition = { abbr: spec.abbr, kind: spec.kind };
        if (spec.kind === 'enum' || spec.kind === 'color') {
            def.values = [...spec.values];
        }
        if (spec.kind === 'color') {
            def.paletteRef = PALETTE_REF.source;
        }
        if (spec.kind === 'media') {
            def.maxLength = 64;
            def.baseOnly = true;
        }
        keys[key] = def;
    }
    return { breakpoints: [...BREAKPOINTS], keys };
}

export const catalog: Catalog = { version: 1, blocks, styles: styleDefinitions(), siteScriptPresets, engineScripts };

/** Default `maxLength` per text field type, `maxItems` for lists. */
export const DEFAULT_MAX_LENGTH = { string: 300, text: 2000, markdown: 20000 } as const;
export const DEFAULT_MAX_ITEMS = 24;
export const MAX_BLOCKS = 500;
export const MAX_DEPTH = 6;
/** A document holds at most this many `shared` blocks (each one renders a whole part again). */
export const MAX_SHARED_BLOCKS = 20;
/** A page renders at most this many blocks, the blocks of its header, footer and shared parts included; the rest is left out with a `page_too_large` warning. */
export const MAX_RENDERED_BLOCKS = 2000;
/** A page stops adding blocks once the HTML of its blocks passes this many bytes (UTF-8); same warning as the block budget. */
export const MAX_PAGE_BYTES = 2 * 1024 * 1024;
export const MAX_DOCUMENT_BYTES = 512 * 1024;
