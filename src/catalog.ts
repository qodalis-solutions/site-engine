import { ICON_NAMES } from './icons';
import { CONTAINER_STYLES, DEFAULT_STYLES } from './styles';
import type { BlockDefinition, Catalog, Field } from './types';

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

const datafield = (name: string, label: string, extra: Partial<Field> = {}): Field => ({
    name,
    label,
    type: 'datafield',
    ...extra,
});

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
            str('eyebrow', 'Eyebrow', { maxLength: 100 }),
            str('title', 'Title', { required: true, maxLength: 200 }),
            md('text', 'Text', { maxLength: 2000 }),
            media('image', 'Image'),
            select('layout', 'Layout', ['centered', 'split', 'image-background'], 'centered'),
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
};
for (const b of blocks) {
    b.styles = STYLES_BY_TYPE[b.type] ?? (b.container ? CONTAINER_STYLES : DEFAULT_STYLES);
}

export const catalog: Catalog = { version: 1, blocks };

/** Default `maxLength` per text field type, `maxItems` for lists. */
export const DEFAULT_MAX_LENGTH = { string: 300, text: 2000, markdown: 20000 } as const;
export const DEFAULT_MAX_ITEMS = 24;
export const MAX_BLOCKS = 300;
export const MAX_DEPTH = 3;
export const MAX_DOCUMENT_BYTES = 512 * 1024;
