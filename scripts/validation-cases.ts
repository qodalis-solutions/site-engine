// The cases of vectors/validation.json. The expected errors are written by hand (path and code, in the order
// the README states); the tests check that the engine agrees.
import { STYLE_SPEC } from '../src/styles';
import { templates } from '../src/templates';
import type { BlockNode, Catalog, CollectionInfo, PageContext } from '../src/types';
import { ALL_BLOCKS_REFS, allBlocksDocument, block, doc, page, url } from './fixtures';

export interface ValidationCase {
    name: string;
    document: unknown;
    refs?: {
        mediaIds: string[];
        formIds: string[];
        pageIds: string[];
        collections?: Record<string, CollectionInfo>;
        itemPages?: Record<string, string>;
        paletteIds?: string[];
        menuIds?: string[];
        parts?: Record<string, { kind: 'header' | 'footer' | 'shared' }>;
    };
    /** The page that holds the document; its own errors (`kind`, `itemCollection`) come first. */
    page?: PageContext;
    /** Present only for cases that need fields the standard catalogue does not use (number, required lists...). */
    catalog?: Catalog;
    errors: Array<{ path: string; code: string }>;
}

const e = (path: string, code: string) => ({ path, code });
const rep = (s: string, n: number) => s.repeat(n);
const styled = (b: BlockNode, v: unknown): BlockNode => ({ ...b, style: v } as unknown as BlockNode);
const hide = (b: BlockNode, v: unknown): BlockNode => ({ ...b, hideOn: v } as unknown as BlockNode);

const custom: Catalog = {
    version: 1,
    blocks: [
        {
            type: 'box',
            title: 'Box',
            category: 'layout',
            container: true,
            allowedChildren: ['leaf'],
            fields: [],
        },
        { type: 'other', title: 'Other', category: 'content', fields: [] },
        {
            type: 'leaf',
            title: 'Leaf',
            category: 'content',
            fields: [
                { name: 'n', label: 'N', type: 'number', min: 1, max: 10 },
                { name: 'free', label: 'Free number', type: 'number', required: true },
                {
                    name: 'rows',
                    label: 'Rows',
                    type: 'list',
                    required: true,
                    maxItems: 2,
                    itemFields: [
                        { name: 'name', label: 'Name', type: 'string', required: true },
                        { name: 'qty', label: 'Qty', type: 'number', min: 0 },
                    ],
                },
                { name: 'short', label: 'Short', type: 'string', maxLength: 5 },
                { name: 'note', label: 'Note', type: 'text', maxLength: 10 },
                { name: 'flag', label: 'Flag', type: 'boolean' },
            ],
        },
    ],
};

const leaf = (id: string, settings: Record<string, unknown>) =>
    block(id, 'leaf', { free: 1, rows: [{ name: 'a' }], ...settings });

const linkCase = (name: string, value: unknown, errors: ValidationCase['errors']): ValidationCase => ({
    name,
    document: doc(block('b1', 'image', { image: 'M1', link: value })),
    errors,
});

const badUrl = (name: string, u: unknown): ValidationCase =>
    linkCase(name, { type: 'url', url: u }, [e('blocks[0].settings.link.url', 'invalid_link')]);

export function validationCases(): ValidationCase[] {
    const cases: ValidationCase[] = [];
    const add = (c: ValidationCase) => cases.push(c);

    // valid documents
    add({ name: 'valid: empty document', document: doc(), errors: [] });
    for (const t of templates) {
        add({ name: `valid: template ${t.id}`, document: t.document, errors: [] });
    }
    add({ name: 'valid: every block type, with refs', document: allBlocksDocument(), refs: ALL_BLOCKS_REFS, errors: [] });
    add({ name: 'valid: every block type, without refs', document: allBlocksDocument(), errors: [] });
    add({ name: 'valid: unknown settings keys are ignored', document: doc(block('b1', 'spacer', { size: 'small', bogus: 1 })), errors: [] });
    add({ name: 'valid: optional values may be null or empty', document: doc(block('b1', 'hero', { title: 'T', eyebrow: '', image: null, text: null })), errors: [] });
    add({ name: 'valid: block id of 32 characters', document: doc(block(rep('a', 32), 'spacer')), errors: [] });
    add({ name: 'valid: hideOn', document: doc({ ...block('b1', 'spacer'), hideOn: ['mobile', 'tablet', 'desktop'] }), errors: [] });
    add({ name: 'valid: empty children on a leaf', document: doc({ ...block('b1', 'spacer'), children: [] }), errors: [] });
    add({
        name: 'valid: every kind of link address',
        document: doc(
            block('b1', 'cards', {
                items: [
                    { title: 'a', link: url('http://example.org') },
                    { title: 'b', link: url('https://example.org/a?b=c#d') },
                    { title: 'c', link: url('mailto:a@example.org') },
                    { title: 'd', link: url('tel:+40123') },
                    { title: 'e', link: url('/path') },
                    { title: 'f', link: url('#anchor') },
                    { title: 'g', link: url('/') },
                    { title: 'h', link: url('HTTPS://EXAMPLE.ORG') },
                    { title: 'i', link: page('P1') },
                ],
            }),
        ),
        errors: [],
    });
    add({ name: 'valid: 300 blocks (still valid)', document: doc(...Array.from({ length: 300 }, (_, i) => block(`s${i}`, 'spacer'))), errors: [] });
    add({
        name: 'valid: section, columns, leaf (depth 3)',
        document: doc(block('s', 'section', {}, [block('c', 'columns', {}, [block('l', 'spacer')])])),
        errors: [],
    });
    add({
        name: 'valid: columns in columns (depth 3)',
        document: doc(block('c1', 'columns', {}, [block('c2', 'columns', {}, [block('l', 'spacer')])])),
        errors: [],
    });
    add({ name: 'valid: 24 list items', document: doc(block('g', 'gallery', { images: Array.from({ length: 24 }, () => ({ image: 'M1' })) })), errors: [] });

    // document shape
    add({ name: 'invalid_document: null', document: null, errors: [e('', 'invalid_document')] });
    add({ name: 'invalid_document: an array', document: [], errors: [e('', 'invalid_document')] });
    add({ name: 'invalid_document: version 2', document: { version: 2, blocks: [] }, errors: [e('version', 'invalid_document')] });
    add({ name: 'invalid_document: version missing', document: { blocks: [] }, errors: [e('version', 'invalid_document')] });
    add({ name: 'invalid_document: blocks is not a list', document: { version: 1, blocks: {} }, errors: [e('blocks', 'invalid_document')] });
    add({ name: 'invalid_document: wrong version and blocks', document: { version: 2, blocks: 'x' }, errors: [e('version', 'invalid_document'), e('blocks', 'invalid_document')] });
    add({ name: 'invalid_document: a block is not an object', document: { version: 1, blocks: [5] }, errors: [e('blocks[0]', 'invalid_document')] });
    add({ name: 'invalid_document: settings missing', document: { version: 1, blocks: [{ id: 'a', type: 'spacer' }] }, errors: [e('blocks[0].settings', 'invalid_document')] });
    add({ name: 'invalid_document: settings is a list', document: { version: 1, blocks: [{ id: 'a', type: 'spacer', settings: [] }] }, errors: [e('blocks[0].settings', 'invalid_document')] });

    // types and ids
    add({ name: 'unknown_block: unknown type', document: doc(block('a', 'nope')), errors: [e('blocks[0].type', 'unknown_block')] });
    add({ name: 'unknown_block: type is not a string', document: { version: 1, blocks: [{ id: 'a', type: 5, settings: {} }] }, errors: [e('blocks[0].type', 'unknown_block')] });
    add({
        name: 'unknown_block: nothing else is checked in an unknown block',
        document: doc(block('a', 'nope', { title: 5 }, [block('b', 'spacer', { size: 'huge' })])),
        errors: [e('blocks[0].type', 'unknown_block')],
    });
    add({ name: 'invalid_id: missing', document: { version: 1, blocks: [{ type: 'spacer', settings: {} }] }, errors: [e('blocks[0].id', 'invalid_id')] });
    add({ name: 'invalid_id: empty', document: doc(block('', 'spacer')), errors: [e('blocks[0].id', 'invalid_id')] });
    add({ name: 'invalid_id: 33 characters', document: doc(block(rep('a', 33), 'spacer')), errors: [e('blocks[0].id', 'invalid_id')] });
    add({ name: 'invalid_id: characters outside A-Z a-z 0-9 _ -', document: doc(block('a b', 'spacer')), errors: [e('blocks[0].id', 'invalid_id')] });
    add({ name: 'invalid_id: not a string', document: { version: 1, blocks: [{ id: 5, type: 'spacer', settings: {} }] }, errors: [e('blocks[0].id', 'invalid_id')] });
    add({
        name: 'invalid_id and unknown_block in one block',
        document: { version: 1, blocks: [{ id: '!', type: 'nope', settings: {} }] },
        errors: [e('blocks[0].id', 'invalid_id'), e('blocks[0].type', 'unknown_block')],
    });
    add({ name: 'duplicate_id: two top-level blocks', document: doc(block('a', 'spacer'), block('a', 'spacer')), errors: [e('blocks[1].id', 'duplicate_id')] });
    add({
        name: 'duplicate_id: a child repeats its parent',
        document: doc(block('a', 'section', {}, [block('a', 'spacer')])),
        errors: [e('blocks[0].children[0].id', 'duplicate_id')],
    });
    add({
        name: 'duplicate_id: three blocks, two errors',
        document: doc(block('a', 'spacer'), block('a', 'spacer'), block('a', 'spacer')),
        errors: [e('blocks[1].id', 'duplicate_id'), e('blocks[2].id', 'duplicate_id')],
    });
    add({
        name: 'duplicate_id: invalid ids are not counted as duplicates',
        document: doc(block('', 'spacer'), block('', 'spacer')),
        errors: [e('blocks[0].id', 'invalid_id'), e('blocks[1].id', 'invalid_id')],
    });
    add({ name: 'invalid_option: hideOn entry', document: doc(hide(block('a', 'spacer'), ['phone'])), errors: [e('blocks[0].hideOn[0]', 'invalid_option')] });
    add({ name: 'invalid_type: hideOn is not a list', document: doc(hide(block('a', 'spacer'), 'mobile')), errors: [e('blocks[0].hideOn', 'invalid_type')] });

    // containers and nesting
    add({ name: 'not_container: a leaf with children', document: doc(block('a', 'spacer', {}, [block('b', 'spacer')])), errors: [e('blocks[0].children', 'not_container')] });
    add({ name: 'invalid_type: children is not a list', document: { version: 1, blocks: [{ id: 'a', type: 'section', settings: {}, children: {} }] }, errors: [e('blocks[0].children', 'invalid_type')] });
    add({
        name: 'child_not_allowed: a section in a section',
        document: doc(block('a', 'section', {}, [block('b', 'section')])),
        errors: [e('blocks[0].children[0].type', 'child_not_allowed')],
    });
    add({
        name: 'child_not_allowed: a section in columns, the rest of it is still checked',
        document: doc(block('a', 'columns', {}, [block('b', 'section', { padding: 'huge' })])),
        errors: [e('blocks[0].children[0].type', 'child_not_allowed'), e('blocks[0].children[0].settings.padding', 'invalid_option')],
    });
    // depth 6: a section and five containers hold a leaf at the sixth level; one more level is too deep
    const chain = (levels: number): BlockNode => {
        let node = block('leaf', 'spacer');
        for (let i = levels - 1; i >= 1; i--) {
            node = block(`c${i}`, i === 1 ? 'section' : 'container', {}, [node]);
        }
        return node;
    };
    add({ name: 'valid: six levels (a section, four containers and a leaf)', document: doc(chain(6)), errors: [] });
    add({
        name: 'too_deep: seven levels',
        document: doc(chain(7)),
        errors: [e('blocks[0].children[0].children[0].children[0].children[0].children[0].children', 'too_deep')],
    });
    add({
        name: 'too_deep: three levels used to be the limit and columns in columns in a section is valid now',
        document: doc(block('a', 'section', {}, [block('b', 'columns', {}, [block('c', 'columns', {}, [block('d', 'spacer')])])])),
        errors: [],
    });
    add({ name: 'valid: 500 blocks', document: doc(...Array.from({ length: 500 }, (_, i) => block(`s${i}`, 'spacer'))), errors: [] });
    add({
        name: 'too_many_blocks: 501 blocks',
        document: doc(...Array.from({ length: 501 }, (_, i) => block(`s${i}`, 'spacer'))),
        errors: [e('blocks', 'too_many_blocks')],
    });
    add({
        name: 'too_many_blocks: nested blocks count',
        document: doc(block('s', 'section', {}, Array.from({ length: 500 }, (_, i) => block(`s${i}`, 'spacer')))),
        errors: [e('blocks', 'too_many_blocks')],
    });

    const sharedRefs = ALL_BLOCKS_REFS;
    const shared = (n: number, prefix = 's') => Array.from({ length: n }, (_, i) => block(`${prefix}${i}`, 'shared', { part: 'SH1' }));
    add({ name: 'too_many_shared: 20 shared blocks are valid', document: doc(...shared(20)), refs: sharedRefs, errors: [] });
    add({ name: 'too_many_shared: 21 shared blocks at the top level', document: doc(...shared(21)), refs: sharedRefs, errors: [e('blocks', 'too_many_shared')] });
    add({ name: 'too_many_shared: nested shared blocks count too, the error comes before the block errors', document: doc(block('c', 'container', {}, shared(21)), block('x', 'hero', {})), refs: sharedRefs, errors: [e('blocks', 'too_many_shared'), e('blocks[1].settings.title', 'required')] });
    add({ name: 'too_many_shared: 21 shared blocks in a part document (too_many_shared and shared_in_part)', document: doc(...shared(21)), refs: sharedRefs, page: { part: 'header' }, errors: [e('blocks', 'too_many_shared'), ...Array.from({ length: 21 }, (_, i) => e(`blocks[${i}].type`, 'shared_in_part'))] });

    const tbl = (body: string, errors: ValidationCase['errors'], name: string) => add({ name: `table: ${name}`, document: doc(block('t', 'table', { body })), errors });
    tbl('| a | b |\n|---|---|\n' + Array.from({ length: 100 }, (_, i) => `| ${i} | x |`).join('\n'), [], '100 rows are valid');
    tbl('| a | b |\n|---|---|\n' + Array.from({ length: 101 }, (_, i) => `| ${i} | x |`).join('\n'), [e('blocks[0].settings.body', 'too_many_items')], '101 rows');
    tbl(`|${Array.from({ length: 12 }, () => ' a ').join('|')}|\n|${Array.from({ length: 12 }, () => '---').join('|')}|\n|${Array.from({ length: 12 }, () => ' 1 ').join('|')}|`, [], '12 columns with outer pipes');
    tbl(`${Array.from({ length: 13 }, () => 'a').join('|')}\n${Array.from({ length: 13 }, () => '-').join('|')}\n${Array.from({ length: 13 }, () => '1').join('|')}`, [e('blocks[0].settings.body', 'too_many_items')], '13 columns without outer pipes');
    tbl(`${Array.from({ length: 12 }, () => 'a').join('|')}\n${Array.from({ length: 12 }, () => '-').join('|')}\n${Array.from({ length: 11 }, () => '1').join('|')}\\|1`, [], 'an escaped pipe is no cell border');
    tbl('| a |\n|---|\nplain paragraph\n\n| 1 |', [], 'lines without a pipe are not rows');
    add({ name: 'invalid_id: builtin- is reserved', document: doc(block('builtin-x', 'spacer'), block('Builtin-x', 'spacer'), block('builtin', 'spacer')), errors: [e('blocks[0].id', 'invalid_id')] });
    add({ name: 'invalid_id: the reserved id is not remembered as used', document: doc(block('builtin-a', 'spacer'), block('builtin-a', 'spacer')), errors: [e('blocks[0].id', 'invalid_id'), e('blocks[1].id', 'invalid_id')] });

    // required
    add({ name: 'required: string missing', document: doc(block('a', 'hero')), errors: [e('blocks[0].settings.title', 'required')] });
    add({ name: 'required: empty string', document: doc(block('a', 'hero', { title: '' })), errors: [e('blocks[0].settings.title', 'required')] });
    add({ name: 'required: null', document: doc(block('a', 'hero', { title: null })), errors: [e('blocks[0].settings.title', 'required')] });
    add({ name: 'required: markdown', document: doc(block('a', 'richText')), errors: [e('blocks[0].settings.body', 'required')] });
    add({ name: 'required: media', document: doc(block('a', 'image')), errors: [e('blocks[0].settings.image', 'required')] });
    add({ name: 'required: form', document: doc(block('a', 'form')), errors: [e('blocks[0].settings.form', 'required')] });
    add({ name: 'required: two fields, in catalogue order', document: doc(block('a', 'video')), errors: [e('blocks[0].settings.url', 'required'), e('blocks[0].settings.title', 'required')] });
    add({ name: 'required: field of a list item', document: doc(block('a', 'gallery', { images: [{ image: 'M1' }, {}] })), errors: [e('blocks[0].settings.images[1].image', 'required')] });
    add({
        name: 'required: fields of several list items, in order',
        document: doc(block('a', 'testimonials', { items: [{ quote: 'q' }, { name: 'n' }] })),
        errors: [e('blocks[0].settings.items[0].name', 'required'), e('blocks[0].settings.items[1].quote', 'required')],
    });

    // strings, text, markdown
    add({ name: 'too_long: string over its maxLength (hero title, 200)', document: doc(block('a', 'hero', { title: rep('a', 201) })), errors: [e('blocks[0].settings.title', 'too_long')] });
    add({ name: 'valid: string of exactly its maxLength', document: doc(block('a', 'hero', { title: rep('a', 200) })), errors: [] });
    add({ name: 'valid: 300 emoji count as 300 characters', document: doc(block('a', 'heading', { text: rep('\u{1F600}', 300) })), errors: [] });
    add({ name: 'too_long: 301 emoji', document: doc(block('a', 'heading', { text: rep('\u{1F600}', 301) })), errors: [e('blocks[0].settings.text', 'too_long')] });
    add({ name: 'invalid_type: a line break in a string', document: doc(block('a', 'heading', { text: 'one\ntwo' })), errors: [e('blocks[0].settings.text', 'invalid_type')] });
    add({ name: 'invalid_type: a number in a string', document: doc(block('a', 'heading', { text: 5 })), errors: [e('blocks[0].settings.text', 'invalid_type')] });
    add({ name: 'valid: text field with line breaks, 2000 characters', document: doc(block('a', 'cta', { title: 'T', text: rep('a\n', 1000) })), errors: [] });
    add({ name: 'too_long: text over 2000', document: doc(block('a', 'cta', { title: 'T', text: rep('a', 2001) })), errors: [e('blocks[0].settings.text', 'too_long')] });
    add({ name: 'valid: markdown of 20000 characters', document: doc(block('a', 'richText', { body: rep('a', 20000) })), errors: [] });
    add({ name: 'too_long: markdown over 20000', document: doc(block('a', 'richText', { body: rep('a', 20001) })), errors: [e('blocks[0].settings.body', 'too_long')] });
    add({ name: 'invalid_type: markdown is a number', document: doc(block('a', 'richText', { body: 5 })), errors: [e('blocks[0].settings.body', 'invalid_type')] });
    add({ name: 'too_long: hero text has its own maxLength (2000)', document: doc(block('a', 'hero', { title: 'T', text: rep('a', 2001) })), errors: [e('blocks[0].settings.text', 'too_long')] });

    // boolean, select, media, form
    add({ name: 'invalid_type: boolean given text', document: doc(block('a', 'spacer', { divider: 'yes' })), errors: [e('blocks[0].settings.divider', 'invalid_type')] });
    add({ name: 'valid: boolean false', document: doc(block('a', 'spacer', { divider: false })), errors: [] });
    add({ name: 'invalid_option: select value', document: doc(block('a', 'section', { background: 'red' })), errors: [e('blocks[0].settings.background', 'invalid_option')] });
    add({ name: 'invalid_type: select given a number', document: doc(block('a', 'spacer', { size: 3 })), errors: [e('blocks[0].settings.size', 'invalid_type')] });
    add({ name: 'invalid_type: select of numbers is text ("3", not 3)', document: doc(block('a', 'columns', { count: 3 })), errors: [e('blocks[0].settings.count', 'invalid_type')] });
    add({ name: 'invalid_option: list item select', document: doc(block('a', 'features', { items: [{ title: 'x', icon: 'nope' }] })), errors: [e('blocks[0].settings.items[0].icon', 'invalid_option')] });
    add({ name: 'invalid_type: media id is a number', document: doc(block('a', 'image', { image: 5 })), errors: [e('blocks[0].settings.image', 'invalid_type')] });
    add({ name: 'too_long: media id of 65 characters', document: doc(block('a', 'image', { image: rep('a', 65) })), errors: [e('blocks[0].settings.image', 'too_long')] });
    add({ name: 'invalid_type: form id is a number', document: doc(block('a', 'form', { form: 5 })), errors: [e('blocks[0].settings.form', 'invalid_type')] });

    // links
    add(badUrl('invalid_link: javascript:', 'javascript:alert(1)'));
    add(badUrl('invalid_link: JavaScript: in mixed case', 'JaVaScRiPt:alert(1)'));
    add(badUrl('invalid_link: data:', 'data:text/html,hi'));
    add(badUrl('invalid_link: protocol-relative //', '//evil.example'));
    add(badUrl('invalid_link: /\\ (a browser reads it as //)', '/\\evil.example'));
    add(badUrl('invalid_link: ftp:', 'ftp://example.org/file'));
    add(badUrl('invalid_link: relative path', 'about'));
    add(badUrl('invalid_link: empty address', ''));
    add(badUrl('invalid_link: nothing after https://', 'https://'));
    add(badUrl('invalid_link: nothing after mailto:', 'mailto:'));
    add(badUrl('invalid_link: space inside', 'https://example.org/a b'));
    add(badUrl('invalid_link: line break inside', 'https://example.org/\nx'));
    add(badUrl('invalid_link: not a string', 5));
    add(linkCase('too_long: address over 2000 characters', url('https://example.org/' + rep('a', 2000)), [e('blocks[0].settings.link.url', 'too_long')]));
    add(linkCase('invalid_type: link is not an object', 'https://example.org', [e('blocks[0].settings.link', 'invalid_type')]));
    add(linkCase('invalid_type: link of an unknown kind', { type: 'file', url: '/a' }, [e('blocks[0].settings.link.type', 'invalid_type')]));
    add(linkCase('invalid_link: page link without a page id', { type: 'page' }, [e('blocks[0].settings.link.pageId', 'invalid_link')]));
    add(linkCase('invalid_link: page link with an empty page id', { type: 'page', pageId: '' }, [e('blocks[0].settings.link.pageId', 'invalid_link')]));
    add({
        name: 'invalid_link: link inside a list item',
        document: doc(block('a', 'cards', { items: [{ title: 'x', link: url('javascript:x') }] })),
        errors: [e('blocks[0].settings.items[0].link.url', 'invalid_link')],
    });

    // lists
    add({ name: 'too_many_items: 25 gallery images', document: doc(block('a', 'gallery', { images: Array.from({ length: 25 }, () => ({ image: 'M1' })) })), errors: [e('blocks[0].settings.images', 'too_many_items')] });
    add({ name: 'invalid_type: list is not a list', document: doc(block('a', 'gallery', { images: 'x' })), errors: [e('blocks[0].settings.images', 'invalid_type')] });
    add({ name: 'invalid_type: list item is not an object', document: doc(block('a', 'gallery', { images: [5] })), errors: [e('blocks[0].settings.images[0]', 'invalid_type')] });
    add({
        name: 'paths: nested block, list item, field',
        document: doc(block('s', 'section', {}, [block('x', 'spacer'), block('c', 'columns', {}, [block('f', 'faq', { items: [{ question: 'q', answer: 'a' }, { answer: 'a' }] })])])),
        errors: [e('blocks[0].children[1].children[0].settings.items[1].question', 'required')],
    });

    // refs
    const refs = { mediaIds: ['M1'], formIds: ['F1'], pageIds: ['P1'] };
    add({ name: 'unknown_media: with refs', document: doc(block('a', 'image', { image: 'M9' })), refs, errors: [e('blocks[0].settings.image', 'unknown_media')] });
    add({ name: 'unknown_media: skipped without refs', document: doc(block('a', 'image', { image: 'M9' })), errors: [] });
    add({ name: 'valid: known media with refs', document: doc(block('a', 'image', { image: 'M1' })), refs, errors: [] });
    add({ name: 'unknown_media: inside a list item', document: doc(block('a', 'gallery', { images: [{ image: 'M1' }, { image: 'M9' }] })), refs, errors: [e('blocks[0].settings.images[1].image', 'unknown_media')] });
    add({ name: 'unknown_form: with refs', document: doc(block('a', 'form', { form: 'F9' })), refs, errors: [e('blocks[0].settings.form', 'unknown_form')] });
    add({ name: 'unknown_form: skipped without refs', document: doc(block('a', 'form', { form: 'F9' })), errors: [] });
    add({ name: 'unknown_page: with refs', document: doc(block('a', 'image', { image: 'M1', link: page('P9') })), refs, errors: [e('blocks[0].settings.link.pageId', 'unknown_page')] });
    add({ name: 'unknown_page: skipped without refs', document: doc(block('a', 'image', { image: 'M1', link: page('P9') })), errors: [] });
    add({ name: 'valid: known page with refs', document: doc(block('a', 'image', { image: 'M1', link: page('P1') })), refs, errors: [] });
    add({
        name: 'refs: empty refs reject every id',
        document: doc(block('a', 'image', { image: 'M1' }), block('b', 'form', { form: 'F1' })),
        refs: { mediaIds: [], formIds: [], pageIds: [] },
        errors: [e('blocks[0].settings.image', 'unknown_media'), e('blocks[1].settings.form', 'unknown_form')],
    });

    // order
    add({
        name: 'order: catalogue field order inside a block',
        document: doc(block('a', 'hero', { primaryLink: url('javascript:x'), eyebrow: rep('a', 101) })),
        errors: [e('blocks[0].settings.eyebrow', 'too_long'), e('blocks[0].settings.title', 'required'), e('blocks[0].settings.primaryLink.url', 'invalid_link')],
    });
    add({
        name: 'order: document order, a parent before its children, then the next block',
        document: doc(
            block('a', 'section', { background: 'red' }, [block('b', 'hero', {}), block('c', 'spacer', { size: 'huge' })]),
            block('d', 'heading', {}),
        ),
        errors: [
            e('blocks[0].settings.background', 'invalid_option'),
            e('blocks[0].children[0].settings.title', 'required'),
            e('blocks[0].children[1].settings.size', 'invalid_option'),
            e('blocks[1].settings.text', 'required'),
        ],
    });
    add({
        name: 'order: id, type, hideOn, settings, children of one block',
        document: doc(hide(block('a b', 'section', { background: 'red' }, [block('c', 'hero', {})]), ['x'])),
        errors: [
            e('blocks[0].id', 'invalid_id'),
            e('blocks[0].hideOn[0]', 'invalid_option'),
            e('blocks[0].settings.background', 'invalid_option'),
            e('blocks[0].children[0].settings.title', 'required'),
        ],
    });


    // anchors
    const anc = (name: string, anchors: Array<[string, unknown]>, errors: ValidationCase['errors']) =>
        add({
            name,
            document: doc(...anchors.map(([id, a], i) => block(id, i % 2 === 0 ? 'section' : 'heading', i % 2 === 0 ? { anchor: a } : { text: 'T', anchor: a }))),
            errors,
        });
    anc('valid: anchors', [['a', 'intro'], ['b', 'my-anchor-1'], ['c', 'sent'], ['d', '-'], ['e', rep('a', 64)]], []);
    anc('valid: an empty or null anchor is absent', [['a', ''], ['b', null], ['c', '']], []);
    anc('valid: the same anchor text is not a duplicate when it is empty', [['a', ''], ['b', '']], []);
    anc('invalid_anchor: a space', [['a', 'Has Space']], [e('blocks[0].settings.anchor', 'invalid_anchor')]);
    anc('invalid_anchor: capital letters', [['a', 'Intro']], [e('blocks[0].settings.anchor', 'invalid_anchor')]);
    anc('invalid_anchor: an underscore', [['a', 'my_anchor']], [e('blocks[0].settings.anchor', 'invalid_anchor')]);
    anc('invalid_anchor: 65 characters', [['a', rep('a', 65)]], [e('blocks[0].settings.anchor', 'invalid_anchor')]);
    anc('invalid_anchor: main', [['a', 'main']], [e('blocks[0].settings.anchor', 'invalid_anchor')]);
    anc('invalid_anchor: ends with -sent', [['a', 'contact-sent']], [e('blocks[0].settings.anchor', 'invalid_anchor')]);
    anc('invalid_anchor: ends with -error', [['a', 'x-error']], [e('blocks[0].settings.anchor', 'invalid_anchor')]);
    anc('invalid_anchor: -sent alone', [['a', '-sent']], [e('blocks[0].settings.anchor', 'invalid_anchor')]);
    anc('invalid_anchor: a trailing line break (the whole value must match)', [['a', 'intro\n']], [e('blocks[0].settings.anchor', 'invalid_anchor')]);
    anc('invalid_anchor: a non-ASCII letter', [['a', 'caf\u00e9']], [e('blocks[0].settings.anchor', 'invalid_anchor')]);
    anc('invalid_type: an anchor that is not text', [['a', 5]], [e('blocks[0].settings.anchor', 'invalid_type')]);
    anc('duplicate_anchor: a section and a heading', [['a', 'x'], ['b', 'x']], [e('blocks[1].settings.anchor', 'duplicate_anchor')]);
    anc('duplicate_anchor: three uses, two errors', [['a', 'x'], ['b', 'x'], ['c', 'x']], [e('blocks[1].settings.anchor', 'duplicate_anchor'), e('blocks[2].settings.anchor', 'duplicate_anchor')]);
    anc('duplicate_anchor: invalid anchors are not remembered', [['a', 'main'], ['b', 'main']], [e('blocks[0].settings.anchor', 'invalid_anchor'), e('blocks[1].settings.anchor', 'invalid_anchor')]);
    add({
        name: 'duplicate_anchor: a nested heading repeats its section',
        document: doc(block('s', 'section', { anchor: 'top' }, [block('h', 'heading', { text: 'T', anchor: 'top' })])),
        errors: [e('blocks[0].children[0].settings.anchor', 'duplicate_anchor')],
    });

    // exact edge cases
    add({ name: 'invalid_id: a trailing line break', document: doc(block('ab\n', 'spacer')), errors: [e('blocks[0].id', 'invalid_id')] });
    add({ name: 'invalid_document: version true is not 1', document: { version: true, blocks: [] }, errors: [e('version', 'invalid_document')] });
    add({ name: 'invalid_document: version "1" is not 1', document: { version: '1', blocks: [] }, errors: [e('version', 'invalid_document')] });
    add({ name: 'valid: a url with U+2028 and U+00A0 inside', document: doc(block('b1', 'image', { image: 'M1', link: url('https://example.org/a\u2028b\u00a0c') })), errors: [] });
    add({ name: 'valid: the urls # and /', document: doc(block('b1', 'cards', { items: [{ title: 'a', link: url('#') }, { title: 'b', link: url('/') }] })), errors: [] });
    add({ name: 'invalid_link: a url with a tab', document: doc(block('b1', 'image', { image: 'M1', link: url('https://example.org/a\tb') })), errors: [e('blocks[0].settings.link.url', 'invalid_link')] });
    add({ name: 'invalid_link: a url with DEL', document: doc(block('b1', 'image', { image: 'M1', link: url('https://example.org/a\u007fb') })), errors: [e('blocks[0].settings.link.url', 'invalid_link')] });
    add({ name: 'invalid_link: a leading space', document: doc(block('b1', 'image', { image: 'M1', link: url(' /a') })), errors: [e('blocks[0].settings.link.url', 'invalid_link')] });


    // present-but-null, links, refs, numbers and entries that are not blocks (pinned edge cases)
    const withKey = (b: BlockNode, key: string, v: unknown): BlockNode => ({ ...b, [key]: v } as unknown as BlockNode);
    add({ name: 'null: hideOn null is present and invalid', document: doc(withKey(block('a', 'spacer'), 'hideOn', null)), errors: [e('blocks[0].hideOn', 'invalid_type')] });
    add({ name: 'null: children null on a leaf is present and invalid (invalid_type, not not_container)', document: doc(withKey(block('a', 'spacer'), 'children', null)), errors: [e('blocks[0].children', 'invalid_type')] });
    add({ name: 'null: children null on a container is present and invalid', document: doc(withKey(block('a', 'section'), 'children', null)), errors: [e('blocks[0].children', 'invalid_type')] });
    add({ name: 'null: settings null', document: { version: 1, blocks: [{ id: 'a', type: 'spacer', settings: null }] }, errors: [e('blocks[0].settings', 'invalid_document')] });
    add({ name: 'null: an unknown key may be null', document: doc(withKey(block('a', 'spacer'), 'extra', null)), errors: [] });

    add(linkCase('link: a missing type is invalid_type at .type', { url: '/a' }, [e('blocks[0].settings.link.type', 'invalid_type')]));
    add(linkCase('link: type null is invalid_type at .type', { type: null, url: '/a' }, [e('blocks[0].settings.link.type', 'invalid_type')]));
    add(linkCase('link: a url link without a url is invalid_link at .url', { type: 'url' }, [e('blocks[0].settings.link.url', 'invalid_link')]));
    add(linkCase('link: a page link with a numeric page id is invalid_link', { type: 'page', pageId: 5 }, [e('blocks[0].settings.link.pageId', 'invalid_link')]));
    add(linkCase('link: invalid and over 2000 code points is only invalid_link', url('javascript:' + rep('a', 2100)), [e('blocks[0].settings.link.url', 'invalid_link')]));
    add(linkCase('link: valid and over 2000 code points is too_long', url('/' + rep('a', 2000)), [e('blocks[0].settings.link.url', 'too_long')]));
    add(linkCase('link: exactly 2000 code points is valid', url('/' + rep('a', 1999)), []));
    add({
        name: 'unknown_page: the path ends in .link.pageId, also in a list item',
        document: doc(block('a', 'cards', { items: [{ title: 'x', link: page('P1') }, { title: 'y', link: page('P9') }] })),
        refs: { mediaIds: [], formIds: [], pageIds: ['P1'] },
        errors: [e('blocks[0].settings.items[1].link.pageId', 'unknown_page')],
    });
    add({
        name: 'unknown_page is not reported for a page link that is invalid_link',
        document: doc(block('a', 'image', { image: 'M1', link: { type: 'page', pageId: '' } })),
        refs: { mediaIds: ['M1'], formIds: [], pageIds: [] },
        errors: [e('blocks[0].settings.link.pageId', 'invalid_link')],
    });

    // refs with missing kinds: a missing kind is an empty list (every id of that kind is unknown)
    const partial = (name: string, refs: unknown, errors: ValidationCase['errors']) =>
        add({
            name,
            document: doc(block('a', 'image', { image: 'M1' }), block('b', 'form', { form: 'F1' }), block('c', 'image', { image: 'M1', link: page('P1') })),
            refs: refs as ValidationCase['refs'],
            errors,
        });
    partial('refs: only mediaIds, the form and page kinds are empty lists', { mediaIds: ['M1'] }, [e('blocks[1].settings.form', 'unknown_form'), e('blocks[2].settings.link.pageId', 'unknown_page')]);
    partial('refs: only formIds and pageIds, media is an empty list', { formIds: ['F1'], pageIds: ['P1'] }, [e('blocks[0].settings.image', 'unknown_media'), e('blocks[2].settings.image', 'unknown_media')]);
    partial('refs: an empty object is the same as three empty lists', {}, [e('blocks[0].settings.image', 'unknown_media'), e('blocks[1].settings.form', 'unknown_form'), e('blocks[2].settings.image', 'unknown_media'), e('blocks[2].settings.link.pageId', 'unknown_page')]);
    partial('refs: all three kinds', { mediaIds: ['M1'], formIds: ['F1'], pageIds: ['P1'] }, []);

    // entries that are not blocks
    add({ name: 'entry: null in blocks', document: { version: 1, blocks: [null] }, errors: [e('blocks[0]', 'invalid_document')] });
    add({ name: 'entry: a string in blocks', document: { version: 1, blocks: ['x'] }, errors: [e('blocks[0]', 'invalid_document')] });
    add({ name: 'entry: a list in blocks', document: { version: 1, blocks: [[]] }, errors: [e('blocks[0]', 'invalid_document')] });
    add({
        name: 'entry: several, with valid blocks between them',
        document: { version: 1, blocks: [null, block('a', 'spacer'), 5, block('b', 'spacer'), true] },
        errors: [e('blocks[0]', 'invalid_document'), e('blocks[2]', 'invalid_document'), e('blocks[4]', 'invalid_document')],
    });
    add({
        name: 'entry: null, string and list in the children of a container',
        document: doc(block('a', 'section', {}, [null, 'x', [], block('b', 'spacer')] as unknown as BlockNode[])),
        errors: [e('blocks[0].children[0]', 'invalid_document'), e('blocks[0].children[1]', 'invalid_document'), e('blocks[0].children[2]', 'invalid_document')],
    });
    add({
        name: 'entry: children of a leaf are not looked at, only not_container is reported',
        document: doc(block('a', 'spacer', {}, [null] as unknown as BlockNode[])),
        errors: [e('blocks[0].children', 'not_container')],
    });
    add({
        name: 'entry: an entry that is not a block counts toward the 500 blocks (500 blocks and a null)',
        document: { version: 1, blocks: [...Array.from({ length: 500 }, (_, i) => block(`s${i}`, 'spacer')), null] },
        errors: [e('blocks', 'too_many_blocks')],
    });
    add({
        name: 'entry: nulls in children count too (a section and 500 nulls)',
        document: doc(block('a', 'section', {}, Array.from({ length: 500 }, () => null) as unknown as BlockNode[])),
        errors: [e('blocks', 'too_many_blocks')],
    });
    add({
        name: 'entry: 499 blocks and one null is exactly 500 and is checked',
        document: { version: 1, blocks: [...Array.from({ length: 499 }, (_, i) => block(`s${i}`, 'spacer')), null] },
        errors: [e('blocks[499]', 'invalid_document')],
    });


    // dynamic data (phase 3)
    const ARTICLES: CollectionInfo = {
        keyField: 'slug',
        fields: [
            { name: 'title', type: 'text' },
            { name: 'slug', type: 'text' },
            { name: 'excerpt', type: 'longtext' },
            { name: 'body', type: 'markdown' },
            { name: 'cover', type: 'image' },
            { name: 'publishedAt', type: 'date' },
            { name: 'tags', type: 'list' },
            { name: 'views', type: 'number' },
            { name: 'link', type: 'url' },
        ],
    };
    const NOKEY: CollectionInfo = { keyField: null, fields: [{ name: 'name', type: 'text' }] };
    const dataRefs = (extra: Partial<NonNullable<ValidationCase['refs']>> = {}) => ({
        mediaIds: [],
        formIds: [],
        pageIds: ['P1', 'P2'],
        collections: { 'content/articles': ARTICLES, 'datasets/people': NOKEY },
        itemPages: { P2: 'content/articles' },
        ...extra,
    });
    const dl = (id: string, settings: Record<string, unknown> = {}) =>
        block(id, 'data-list', { collection: 'content/articles', titleField: 'title', ...settings });
    const d = (name: string, document: unknown, errors: ValidationCase['errors'], extra: Partial<ValidationCase> = {}) =>
        add({ name: `data: ${name}`, document, errors, ...extra });
    const withRefs = { refs: dataRefs() };
    const itemPage: PageContext = { kind: 'item', itemCollection: 'content/articles' };

    d('a valid data list', doc(dl('a')), [], withRefs);
    d('a full data list', doc(dl('a', { layout: 'cards', textField: 'excerpt', imageField: 'cover', dateField: 'publishedAt', linkTo: 'item', itemPage: page('P2'), sortField: 'publishedAt', sortDir: 'desc', size: 12, paged: true, heading: 'News', emptyText: 'Nothing yet', filters: [{ field: 'tags', op: 'contains', value: 'news' }, { field: 'title', op: 'notEmpty' }] })), [], withRefs);
    d('without refs the names are only checked for form', doc(dl('a', { collection: 'other/thing', titleField: 'whatever' })), []);
    d('collection missing', doc(block('a', 'data-list', { titleField: 'title' })), [e('blocks[0].settings.collection', 'required')]);
    d('collection given a number', doc(dl('a', { collection: 5 })), [e('blocks[0].settings.collection', 'invalid_type')]);
    d('collection is not of the form source/collection', doc(dl('a', { collection: 'articles' })), [e('blocks[0].settings.collection', 'unknown_collection')]);
    d('collection with capitals is not a collection id', doc(dl('a', { collection: 'Content/articles' })), [e('blocks[0].settings.collection', 'unknown_collection')]);
    d('collection that refs do not know', doc(dl('a', { collection: 'content/pages' })), [e('blocks[0].settings.collection', 'unknown_collection')], withRefs);
    d('refs without collections know no collection', doc(dl('a')), [e('blocks[0].settings.collection', 'unknown_collection')], { refs: { mediaIds: [], formIds: [], pageIds: [] } });
    d('an unknown collection does not make its fields unknown too', doc(dl('a', { collection: 'content/pages', textField: 'nope' })), [e('blocks[0].settings.collection', 'unknown_collection')], withRefs);
    d('a field that is not in the collection', doc(dl('a', { titleField: 'headline' })), [e('blocks[0].settings.titleField', 'unknown_field')], withRefs);
    d('a field of a type the setting does not take (image as title)', doc(dl('a', { titleField: 'cover' })), [e('blocks[0].settings.titleField', 'unknown_field')], withRefs);
    d('a field with a bad name is unknown even without refs', doc(dl('a', { titleField: 'my title' })), [e('blocks[0].settings.titleField', 'unknown_field')]);
    d('a field given a number', doc(dl('a', { titleField: 3 })), [e('blocks[0].settings.titleField', 'invalid_type')]);
    d('textField must be text, longtext or markdown', doc(dl('a', { textField: 'views' })), [e('blocks[0].settings.textField', 'unknown_field')], withRefs);
    d('imageField must be an image', doc(dl('a', { imageField: 'title' })), [e('blocks[0].settings.imageField', 'unknown_field')], withRefs);
    d('dateField must be a date', doc(dl('a', { dateField: 'title' })), [e('blocks[0].settings.dateField', 'unknown_field')], withRefs);
    d('titleField is required for cards (the default layout)', doc(block('a', 'data-list', { collection: 'content/articles' })), [e('blocks[0].settings.titleField', 'required')], withRefs);
    d('titleField is required for list', doc(block('a', 'data-list', { collection: 'content/articles', layout: 'list' })), [e('blocks[0].settings.titleField', 'required')], withRefs);
    d('titleField is not required for table, columns are', doc(block('a', 'data-list', { collection: 'content/articles', layout: 'table' })), [e('blocks[0].settings.columns', 'required')], withRefs);
    d('a table with columns', doc(block('a', 'data-list', { collection: 'content/articles', layout: 'table', columns: [{ field: 'title', label: 'Title' }, { field: 'tags', label: 'Tags' }] })), [], withRefs);
    d('a table column with an unknown field and no label', doc(block('a', 'data-list', { collection: 'content/articles', layout: 'table', columns: [{ field: 'nope', label: 'X' }, { field: 'title' }] })), [e('blocks[0].settings.columns[0].field', 'unknown_field'), e('blocks[0].settings.columns[1].label', 'required')], withRefs);
    d('more than 8 columns', doc(block('a', 'data-list', { collection: 'content/articles', layout: 'table', columns: Array.from({ length: 9 }, () => ({ field: 'title', label: 'T' })) })), [e('blocks[0].settings.columns', 'too_many_items')], withRefs);
    d('layout that is not an option', doc(dl('a', { layout: 'grid' })), [e('blocks[0].settings.layout', 'invalid_option')], withRefs);
    d('linkTo item needs an item page', doc(dl('a', { linkTo: 'item' })), [e('blocks[0].settings.itemPage', 'required')], withRefs);
    d('linkTo field needs a link field', doc(dl('a', { linkTo: 'field' })), [e('blocks[0].settings.linkField', 'required')], withRefs);
    d('linkTo field with a url field', doc(dl('a', { linkTo: 'field', linkField: 'link' })), [], withRefs);
    d('linkTo field with a field that is not a url', doc(dl('a', { linkTo: 'field', linkField: 'title' })), [e('blocks[0].settings.linkField', 'unknown_field')], withRefs);
    d('itemPage is not needed when linkTo is none', doc(dl('a', { itemPage: page('P404') })), [e('blocks[0].settings.itemPage.pageId', 'unknown_page')], withRefs);
    d('item page that does not exist', doc(dl('a', { linkTo: 'item', itemPage: page('P404') })), [e('blocks[0].settings.itemPage.pageId', 'unknown_page')], withRefs);
    d('item page that is an ordinary page', doc(dl('a', { linkTo: 'item', itemPage: page('P1') })), [e('blocks[0].settings.itemPage.pageId', 'not_an_item_collection')], withRefs);
    d('item page of another collection', doc(dl('a', { linkTo: 'item', itemPage: page('P2'), collection: 'datasets/people', titleField: 'name' })), [e('blocks[0].settings.itemPage.pageId', 'not_an_item_collection')], withRefs);
    d('item page link given as a url', doc(dl('a', { linkTo: 'item', itemPage: url('/blog/x') })), [], withRefs);
    d('without refs.itemPages the item page is not checked', doc(dl('a', { linkTo: 'item', itemPage: page('P1') })), [], { refs: dataRefs({ itemPages: undefined }) });
    d('filters: all operators', doc(dl('a', { filters: ['eq', 'ne', 'contains', 'gt', 'lt'].map((op) => ({ field: 'title', op, value: 'x' })) })), [], withRefs);
    d('filters: empty and notEmpty need no value', doc(dl('a', { filters: [{ field: 'title', op: 'empty' }, { field: 'tags', op: 'notEmpty' }] })), [], withRefs);
    d('filters: unknown operator, field and a missing field', doc(dl('a', { filters: [{ field: 'title', op: 'like', value: 'x' }, { field: 'nope', op: 'eq', value: 'x' }, { op: 'eq' }] })), [e('blocks[0].settings.filters[0].op', 'invalid_option'), e('blocks[0].settings.filters[1].field', 'unknown_field'), e('blocks[0].settings.filters[2].field', 'required')], withRefs);
    d('filters: six are too many', doc(dl('a', { filters: Array.from({ length: 6 }, () => ({ field: 'title', op: 'empty' })) })), [e('blocks[0].settings.filters', 'too_many_items')], withRefs);
    d('filters: a value over 200 characters', doc(dl('a', { filters: [{ field: 'title', op: 'eq', value: rep('x', 201) }] })), [e('blocks[0].settings.filters[0].value', 'too_long')], withRefs);
    d('sortField accepts any field', doc(dl('a', { sortField: 'views', sortDir: 'desc' }), dl('b', { sortField: 'nope' })), [e('blocks[1].settings.sortField', 'unknown_field')], withRefs);
    d('sortDir that is not an option', doc(dl('a', { sortDir: 'up' })), [e('blocks[0].settings.sortDir', 'invalid_option')], withRefs);
    d('size at the limits', doc(dl('a', { size: 1 }), dl('b', { size: 50 })), [], withRefs);
    d('size out of range', doc(dl('a', { size: 0 }), dl('b', { size: 51 })), [e('blocks[0].settings.size', 'out_of_range'), e('blocks[1].settings.size', 'out_of_range')], withRefs);
    d('size given text', doc(dl('a', { size: '10' })), [e('blocks[0].settings.size', 'invalid_type')], withRefs);
    d('paged given text', doc(dl('a', { paged: 'yes' })), [e('blocks[0].settings.paged', 'invalid_type')], withRefs);
    d('two paged lists: the second is reported', doc(dl('a', { paged: true }), dl('b', { paged: true })), [e('blocks[1].settings.paged', 'multiple_paged_lists')]);
    d('three paged lists: the second and third', doc(dl('a', { paged: true }), dl('b', { paged: true }), dl('c', { paged: true })), [e('blocks[1].settings.paged', 'multiple_paged_lists'), e('blocks[2].settings.paged', 'multiple_paged_lists')]);
    d('a paged list and lists that are not paged', doc(dl('a', { paged: true }), dl('b'), dl('c', { paged: false })), []);
    d('paged lists in sections count together', doc(block('s', 'section', {}, [dl('a', { paged: true })]), dl('b', { paged: true })), [e('blocks[1].settings.paged', 'multiple_paged_lists')]);
    d('a paged list with another error still counts', doc(dl('a', { paged: true, size: 0 }), dl('b', { paged: true })), [e('blocks[0].settings.size', 'out_of_range'), e('blocks[1].settings.paged', 'multiple_paged_lists')]);
    d('heading and emptyText over their limits', doc(dl('a', { heading: rep('h', 301), emptyText: rep('e', 201) })), [e('blocks[0].settings.heading', 'too_long'), e('blocks[0].settings.emptyText', 'too_long')]);
    d('a data list inside a columns block', doc(block('s', 'section', {}, [block('c', 'columns', {}, [dl('a')])])), [], withRefs);

    // item pages
    d('data-text on an item page', doc(block('a', 'data-text', { field: 'body' })), [], { refs: dataRefs(), page: itemPage });
    d('data-text on an ordinary page', doc(block('a', 'data-text', { field: 'body' })), [e('blocks[0].type', 'item_block_outside_item_page')]);
    d('data-text on a page whose kind is page', doc(block('a', 'data-text', { field: 'body' })), [e('blocks[0].type', 'item_block_outside_item_page')], { page: { kind: 'page' } });
    d('data-image on an ordinary page', doc(block('a', 'data-image', { field: 'cover' })), [e('blocks[0].type', 'item_block_outside_item_page')], { refs: dataRefs() });
    d('data-image on an item page with an alt field', doc(block('a', 'data-image', { field: 'cover', altField: 'title' })), [], { refs: dataRefs(), page: itemPage });
    d('data-image field must be an image', doc(block('a', 'data-image', { field: 'title' })), [e('blocks[0].settings.field', 'unknown_field')], { refs: dataRefs(), page: itemPage });
    d('data-image altField must be text', doc(block('a', 'data-image', { field: 'cover', altField: 'views' })), [e('blocks[0].settings.altField', 'unknown_field')], { refs: dataRefs(), page: itemPage });
    d('data-text field must be longtext or markdown', doc(block('a', 'data-text', { field: 'title' }), block('b', 'data-text', { field: 'excerpt' })), [e('blocks[0].settings.field', 'unknown_field')], { refs: dataRefs(), page: itemPage });
    d('data-text field is required', doc(block('a', 'data-text', {})), [e('blocks[0].settings.field', 'required')], { page: itemPage });
    d('on an ordinary page the field cannot be checked, the block is still refused', doc(block('a', 'data-text', { field: 'nope' })), [e('blocks[0].type', 'item_block_outside_item_page')], { refs: dataRefs() });
    d('data-text without refs is checked only for form', doc(block('a', 'data-text', { field: 'anything' })), [], { page: itemPage });
    d('data-text field with a bad name', doc(block('a', 'data-text', { field: 'a b' })), [e('blocks[0].settings.field', 'unknown_field')], { page: itemPage });
    d('a data list on an item page reads its own collection setting, not the page collection', doc(dl('a', { collection: 'datasets/people', titleField: 'name' })), [], { refs: dataRefs(), page: itemPage });
    d('the item page collection is unknown to refs', doc(), [e('itemCollection', 'unknown_collection')], { refs: dataRefs(), page: { kind: 'item', itemCollection: 'content/pages' } });
    d('the item page collection has no key field', doc(), [e('itemCollection', 'not_an_item_collection')], { refs: dataRefs(), page: { kind: 'item', itemCollection: 'datasets/people' } });
    d('an item page without a collection', doc(), [e('itemCollection', 'required')], { page: { kind: 'item' } });
    d('an item page with a null collection', doc(), [e('itemCollection', 'required')], { page: { kind: 'item', itemCollection: null } });
    d('an item page with an empty collection', doc(), [e('itemCollection', 'required')], { page: { kind: 'item', itemCollection: '' } });
    d('an item page whose collection has a bad form', doc(), [e('itemCollection', 'unknown_collection')], { page: { kind: 'item', itemCollection: 'Articles' } });
    d('an item page whose collection is a number', doc(), [e('itemCollection', 'invalid_type')], { page: { kind: 'item', itemCollection: 5 as unknown as string } });
    d('an item page, valid, with refs', doc(), [], { refs: dataRefs(), page: itemPage });
    d('an item page, valid, without refs', doc(), [], { page: itemPage });
    d('a page kind that is not an option', doc(), [e('kind', 'invalid_option')], { page: { kind: 'article' as unknown as 'page' } });
    d('an ordinary page ignores itemCollection', doc(), [], { page: { kind: 'page', itemCollection: 'nonsense' } });
    d('page errors come before document errors', { version: 2, blocks: [] }, [e('itemCollection', 'required'), e('version', 'invalid_document')], { page: { kind: 'item' } });
    d('{{field}} tokens are plain text in settings, valid or not, on any page', doc(block('a', 'heading', { text: 'About {{title}} and {{nope}} {{' })), [], withRefs);
    d('{{field}} tokens on an item page are not checked either', doc(block('a', 'heading', { text: '{{title}} {{nope}}' })), [], { refs: dataRefs(), page: itemPage });
    d('a data block is unknown to a catalogue that does not have it', doc(block('a', 'data-list', {})), [e('blocks[0].type', 'unknown_block')], { catalog: custom });

    // ---- styles
    const sec = (style: unknown) => doc(styled(block('a', 'section'), style));
    const st = (name: string, style: unknown, errors: ValidationCase['errors'], extra: Partial<ValidationCase> = {}) =>
        add({ name: `style: ${name}`, document: sec(style), errors, ...extra });
    st('absent is fine', undefined, []);
    st('null is absent', null, []);
    st('an empty object', {}, []);
    st('empty sets', { base: {}, tablet: {}, mobile: {} }, []);
    st('every key at the base', { base: { paddingTop: 'lg', paddingBottom: '2xl', paddingX: 'none', marginTop: 'xs', marginBottom: 'md', gap: 'sm', width: 'wide', align: 'center', background: 'surface', textColor: 'muted', borderColor: 'primary', overlay: 'dark', textSize: 'xl', radius: 'full', border: 'thick', shadow: 'lg', minHeight: 'screen', hidden: false } }, []);
    st('tablet and mobile override', { base: { paddingTop: 'lg' }, tablet: { paddingTop: 'md', hidden: true }, mobile: { paddingTop: 'sm', textSize: 'sm' } }, []);
    st('every colour name', { base: { background: 'gradient', textColor: 'onPrimary', borderColor: 'default' }, tablet: { background: 'dark', textColor: 'light' }, mobile: { background: 'muted', textColor: 'dark' } }, []);
    st('a palette colour', { base: { background: 'palette:brand-2', textColor: 'palette:a', borderColor: 'palette:z9' } }, []);
    st('a style that is not an object', 'big', [e('blocks[0].style', 'invalid_type')]);
    st('a style that is a list', [], [e('blocks[0].style', 'invalid_type')]);
    st('a number', 5, [e('blocks[0].style', 'invalid_type')]);
    st('an unknown breakpoint', { desktop: { hidden: true } }, [e('blocks[0].style.desktop', 'unknown_style')]);
    st('a set that is not an object', { base: 'x', mobile: [] }, [e('blocks[0].style.base', 'invalid_type'), e('blocks[0].style.mobile', 'invalid_type')]);
    st('a null set is absent', { base: null }, []);
    st('an unknown key', { base: { colour: 'red' } }, [e('blocks[0].style.base.colour', 'unknown_style')]);
    st('free css is an unknown key', { base: { 'padding-top': '3px', css: 'color:red' } }, [e('blocks[0].style.base.css', 'unknown_style'), e('blocks[0].style.base.padding-top', 'unknown_style')]);
    st('an unknown key in a narrower set', { tablet: { zIndex: 5 } }, [e('blocks[0].style.tablet.zIndex', 'unknown_style')]);
    st('a value that is not in the list', { base: { paddingTop: 'huge' } }, [e('blocks[0].style.base.paddingTop', 'invalid_style')]);
    st('a value of another type', { base: { paddingTop: 3, hidden: 'yes', width: true } }, [e('blocks[0].style.base.hidden', 'invalid_style'), e('blocks[0].style.base.paddingTop', 'invalid_style'), e('blocks[0].style.base.width', 'invalid_style')]);
    st('a css length is not a value', { base: { paddingTop: '12px', minHeight: '100vh' } }, [e('blocks[0].style.base.minHeight', 'invalid_style'), e('blocks[0].style.base.paddingTop', 'invalid_style')]);
    st('a raw colour is not a value', { base: { background: '#ff0000', textColor: 'red' } }, [e('blocks[0].style.base.background', 'invalid_style'), e('blocks[0].style.base.textColor', 'invalid_style')]);
    st('a palette reference with a bad id', { base: { background: 'palette:', textColor: 'palette:A', borderColor: 'palette:a b' } }, [e('blocks[0].style.base.background', 'invalid_style'), e('blocks[0].style.base.borderColor', 'invalid_style'), e('blocks[0].style.base.textColor', 'invalid_style')]);
    st('a palette reference where only names make sense (border width)', { base: { border: 'palette:a' } }, [e('blocks[0].style.base.border', 'invalid_style')]);
    st('the empty string and null are absent', { base: { paddingTop: '', gap: null } }, []);
    st('keys of a set are checked sorted by code point, not in the order of the object', { base: { width: 'x', nope: 1, hidden: 'x' } }, [e('blocks[0].style.base.hidden', 'invalid_style'), e('blocks[0].style.base.nope', 'unknown_style'), e('blocks[0].style.base.width', 'invalid_style')]);
    st('base, tablet and mobile are checked in that order, not in the order of the object', { mobile: { hidden: 1 }, base: { hidden: 2 }, tablet: { hidden: 3 } }, [e('blocks[0].style.base.hidden', 'invalid_style'), e('blocks[0].style.tablet.hidden', 'invalid_style'), e('blocks[0].style.mobile.hidden', 'invalid_style')]);
    st('unknown breakpoints come after the known ones, sorted by code point', { zeta: {}, mobile: { hidden: 1 }, 2: {}, alpha: {}, 10: {}, base: { hidden: 2 } }, [e('blocks[0].style.base.hidden', 'invalid_style'), e('blocks[0].style.mobile.hidden', 'invalid_style'), e('blocks[0].style.10', 'unknown_style'), e('blocks[0].style.2', 'unknown_style'), e('blocks[0].style.alpha', 'unknown_style'), e('blocks[0].style.zeta', 'unknown_style')]);
    st('integer-like keys in a set sort as text: "10" before "2"', { base: { 2: 'x', 10: 'x', b: 1, a: 1 } }, [e('blocks[0].style.base.10', 'unknown_style'), e('blocks[0].style.base.2', 'unknown_style'), e('blocks[0].style.base.a', 'unknown_style'), e('blocks[0].style.base.b', 'unknown_style')]);
    st('keys sort by code point, not by UTF-16 unit: U+FFFD before U+1F600', { base: { '\u{1F600}': 1, '\uFFFD': 1 } }, [e('blocks[0].style.base.\uFFFD', 'unknown_style'), e('blocks[0].style.base.\u{1F600}', 'unknown_style')]);
    st('a background image of 64 code points (astral characters count once) is a value', { base: { backgroundImage: '\u{1F600}'.repeat(64) } }, []);
    st('a background image of 65 code points is not', { base: { backgroundImage: '\u{1F600}'.repeat(65) } }, [e('blocks[0].style.base.backgroundImage', 'invalid_style')]);
    st('a background image of 40 astral characters (80 UTF-16 units) is a value', { base: { backgroundImage: '\u{1F600}'.repeat(40) } }, []);
    // every value of every key, generated from the catalogue's style specification
    for (const [key, spec] of Object.entries(STYLE_SPEC)) {
        if (spec.kind === 'enum' || spec.kind === 'color') {
            for (const value of spec.values) {
                st(`every value: ${key} = ${value}`, { base: { [key]: value } }, []);
            }
            st(`every value: ${key} refuses an unlisted word`, { tablet: { [key]: 'zz' } }, [e(`blocks[0].style.tablet.${key}`, 'invalid_style')]);
        } else if (spec.kind === 'boolean') {
            st(`every value: ${key} = true and false`, { base: { [key]: true }, mobile: { [key]: false } }, []);
        }
    }
    st('a background image at the base', { base: { backgroundImage: 'M1', overlay: 'light' } }, [], { refs: ALL_BLOCKS_REFS });
    st('a background image that does not exist', { base: { backgroundImage: 'M99' } }, [e('blocks[0].style.base.backgroundImage', 'unknown_media')], { refs: ALL_BLOCKS_REFS });
    st('a background image without refs is not checked', { base: { backgroundImage: 'M99' } }, []);
    st('a background image in tablet is refused', { tablet: { backgroundImage: 'M1' } }, [e('blocks[0].style.tablet.backgroundImage', 'invalid_style')], { refs: ALL_BLOCKS_REFS });
    st('a background image that is not text', { base: { backgroundImage: 5 } }, [e('blocks[0].style.base.backgroundImage', 'invalid_style')]);
    st('a background image longer than 64 characters', { base: { backgroundImage: rep('m', 65) } }, [e('blocks[0].style.base.backgroundImage', 'invalid_style')]);
    st('a palette colour the theme has', { base: { background: 'palette:brand' } }, [], { refs: { ...ALL_BLOCKS_REFS, paletteIds: ['brand'] } });
    st('a palette colour the theme does not have', { base: { background: 'palette:other' } }, [e('blocks[0].style.base.background', 'invalid_style')], { refs: { ...ALL_BLOCKS_REFS, paletteIds: ['brand'] } });
    st('palette ids are not checked without paletteIds', { base: { background: 'palette:other' } }, [], { refs: ALL_BLOCKS_REFS });
    add({ name: 'style: gap belongs to containers only', document: doc(styled(block('a', 'hero', { title: 'T' }), { base: { gap: 'md' } })), errors: [e('blocks[0].style.base.gap', 'unknown_style')] });
    add({ name: 'style: gap on a columns block', document: doc(styled(block('a', 'columns'), { base: { gap: 'lg' } })), errors: [] });
    add({ name: 'style: a spacer takes margins and hidden only', document: doc(styled(block('a', 'spacer'), { base: { marginTop: 'lg', hidden: true, paddingTop: 'lg', background: 'primary' } })), errors: [e('blocks[0].style.base.background', 'unknown_style'), e('blocks[0].style.base.paddingTop', 'unknown_style')] });
    add({ name: 'style: a style on a nested block', document: doc(block('a', 'section', {}, [styled(block('b', 'richText', { body: 'x' }), { mobile: { textSize: 'huge' } })])), errors: [e('blocks[0].children[0].style.mobile.textSize', 'invalid_style')] });
    add({ name: 'style: comes after hideOn and before settings', document: doc(hide(styled(block('a', 'hero', { title: rep('x', 201) }), { base: { gap: 'md' } }), ['phone'])), errors: [e('blocks[0].hideOn[0]', 'invalid_option'), e('blocks[0].style.base.gap', 'unknown_style'), e('blocks[0].settings.title', 'too_long')] });
    add({ name: 'style: not checked on a block of unknown type', document: doc(styled(block('a', 'nope'), { base: { zzz: 1 } })), errors: [e('blocks[0].type', 'unknown_block')] });

    // ---- menu and part references, shared blocks
    const mrefs = { ...ALL_BLOCKS_REFS };
    const mk = (type: string, settings: Record<string, unknown>) => doc(block('a', type, settings));
    add({ name: 'menu: a menu of the site', document: mk('menu', { menu: 'MENU1' }), refs: mrefs, errors: [] });
    add({ name: 'menu: without refs the menu is not checked', document: mk('menu', { menu: 'NOPE' }), errors: [] });
    add({ name: 'menu: unknown', document: mk('menu', { menu: 'NOPE' }), refs: mrefs, errors: [e('blocks[0].settings.menu', 'unknown_menu')] });
    add({ name: 'menu: an accessible name', document: mk('menu', { menu: 'MENU1', label: 'Sidebar' }), refs: mrefs, errors: [] });
    add({ name: 'menu: the accessible name is at most 60 characters', document: mk('menu', { menu: 'MENU1', label: 'x'.repeat(61) }), refs: mrefs, errors: [e('blocks[0].settings.label', 'too_long')] });
    add({ name: 'menu: the accessible name is text', document: mk('menu', { menu: 'MENU1', label: 5 }), refs: mrefs, errors: [e('blocks[0].settings.label', 'invalid_type')] });
    add({ name: 'menu: required', document: mk('menu', {}), errors: [e('blocks[0].settings.menu', 'required')] });
    add({ name: 'menu: not text', document: mk('menu', { menu: 5 }), errors: [e('blocks[0].settings.menu', 'invalid_type')] });
    add({ name: 'menu: longer than 64 characters', document: mk('menu', { menu: rep('m', 65) }), errors: [e('blocks[0].settings.menu', 'too_long')] });
    add({ name: 'menu: options', document: mk('menu', { menu: 'MENU1', layout: 'tabs', align: 'middle' }), refs: mrefs, errors: [e('blocks[0].settings.layout', 'invalid_option'), e('blocks[0].settings.align', 'invalid_option')] });
    add({ name: 'logo: the defaults', document: mk('logo', {}), refs: mrefs, errors: [] });
    add({ name: 'logo: an image and a size', document: mk('logo', { image: 'M1', text: 'Acme', size: 'large' }), refs: mrefs, errors: [] });
    add({ name: 'logo: unknown image, bad size', document: mk('logo', { image: 'M99', size: 'huge' }), refs: mrefs, errors: [e('blocks[0].settings.image', 'unknown_media'), e('blocks[0].settings.size', 'invalid_option')] });
    add({ name: 'shared: a shared part', document: mk('shared', { part: 'SH1' }), refs: mrefs, errors: [] });
    add({ name: 'shared: without refs the part is not checked', document: mk('shared', { part: 'NOPE' }), errors: [] });
    add({ name: 'shared: unknown part', document: mk('shared', { part: 'NOPE' }), refs: mrefs, errors: [e('blocks[0].settings.part', 'unknown_part')] });
    add({ name: 'shared: a header is the wrong kind', document: mk('shared', { part: 'HD1' }), refs: mrefs, errors: [e('blocks[0].settings.part', 'wrong_part_kind')] });
    add({ name: 'shared: a footer is the wrong kind', document: mk('shared', { part: 'FT1' }), refs: mrefs, errors: [e('blocks[0].settings.part', 'wrong_part_kind')] });
    add({ name: 'shared: required, text, length', document: doc(block('a', 'shared', {}), block('b', 'shared', { part: 3 }), block('c', 'shared', { part: rep('p', 65) })), errors: [e('blocks[0].settings.part', 'required'), e('blocks[1].settings.part', 'invalid_type'), e('blocks[2].settings.part', 'too_long')] });
    add({ name: 'shared: in a header part', document: mk('shared', { part: 'SH1' }), refs: mrefs, page: { part: 'header' }, errors: [e('blocks[0].type', 'shared_in_part')] });
    add({ name: 'shared: in a footer part', document: mk('shared', { part: 'SH1' }), refs: mrefs, page: { part: 'footer' }, errors: [e('blocks[0].type', 'shared_in_part')] });
    add({ name: 'shared: in a shared part', document: mk('shared', { part: 'SH1' }), page: { part: 'shared' }, errors: [e('blocks[0].type', 'shared_in_part')] });
    add({ name: 'shared: nested in a container of a part, the error comes before the settings', document: doc(block('c', 'container', {}, [block('a', 'shared', {})])), page: { part: 'header' }, errors: [e('blocks[0].children[0].type', 'shared_in_part'), e('blocks[0].children[0].settings.part', 'required')] });
    add({ name: 'part document: menu, logo and the other blocks are fine in a header', document: doc(block('c', 'container', { direction: 'row' }, [block('l', 'logo', {}), block('m', 'menu', { menu: 'MENU1' })])), refs: mrefs, page: { part: 'header' }, errors: [] });
    add({ name: 'part document: an item block is still an item block', document: mk('data-text', { field: 'body' }), page: { part: 'footer' }, errors: [e('blocks[0].type', 'item_block_outside_item_page')] });

    // custom catalogue: number, required lists, maxLength, allowedChildren
    const c = (name: string, document: unknown, errors: ValidationCase['errors']) =>
        add({ name: `catalog: ${name}`, document, catalog: custom, errors });
    c('a block of a catalogue without `styles` allows no style key at all', doc({ ...leaf('a', { n: 5 }), style: { base: { marginTop: 'lg' } } } as never), [e('blocks[0].style.base.marginTop', 'unknown_style')]);
    c('number in range', doc(leaf('a', { n: 5 })), []);
    c('number at the limits', doc(leaf('a', { n: 1 }), leaf('b', { n: 10 })), []);
    c('number below min', doc(leaf('a', { n: 0 })), [e('blocks[0].settings.n', 'out_of_range')]);
    c('number above max', doc(leaf('a', { n: 11 })), [e('blocks[0].settings.n', 'out_of_range')]);
    c('number given text', doc(leaf('a', { n: '5' })), [e('blocks[0].settings.n', 'invalid_type')]);
    c('number given a boolean', doc(leaf('a', { n: true })), [e('blocks[0].settings.n', 'invalid_type')]);
    c('number given a numeric string is invalid_type', doc(leaf('a', { n: '5' }), leaf('b', { free: '1' })), [e('blocks[0].settings.n', 'invalid_type'), e('blocks[1].settings.free', 'invalid_type')]);
    c('number has no integer rule: 2.5 is valid', doc(leaf('a', { n: 2.5 })), []);
    c('number: a huge finite value is out_of_range (max 10)', doc(leaf('a', { n: 1e300 })), [e('blocks[0].settings.n', 'out_of_range')]);
    c('number: a huge finite value is valid without a max', doc(leaf('a', { free: 1e300 })), []);
    c('number: the empty string is absent', doc(leaf('a', { n: '' })), []);
    c('number zero is a value, not absent', doc(leaf('a', { free: 0 })), []);
    c('required number missing', doc(block('a', 'leaf', { rows: [{ name: 'a' }] })), [e('blocks[0].settings.free', 'required')]);
    c('required list missing', doc(block('a', 'leaf', { free: 1 })), [e('blocks[0].settings.rows', 'required')]);
    c('required list empty', doc(block('a', 'leaf', { free: 1, rows: [] })), [e('blocks[0].settings.rows', 'required')]);
    c('list over its maxItems', doc(leaf('a', { rows: [{ name: 'a' }, { name: 'b' }, { name: 'c' }] })), [e('blocks[0].settings.rows', 'too_many_items')]);
    c('list item number out of range', doc(leaf('a', { rows: [{ name: 'a', qty: -1 }] })), [e('blocks[0].settings.rows[0].qty', 'out_of_range')]);
    c('string over a custom maxLength', doc(leaf('a', { short: 'abcdef' })), [e('blocks[0].settings.short', 'too_long')]);
    c('string at a custom maxLength', doc(leaf('a', { short: 'abcde' })), []);
    c('text over a custom maxLength', doc(leaf('a', { note: 'abcdefghijk' })), [e('blocks[0].settings.note', 'too_long')]);
    c('boolean given a number', doc(leaf('a', { flag: 1 })), [e('blocks[0].settings.flag', 'invalid_type')]);
    c('allowedChildren: an allowed child', doc(block('a', 'box', {}, [leaf('b', {})])), []);
    c('allowedChildren: a child that is not listed', doc(block('a', 'box', {}, [block('b', 'other')])), [e('blocks[0].children[0].type', 'child_not_allowed')]);
    c('a leaf cannot have children', doc(leaf('a', {}), { ...leaf('b', {}), children: [block('c', 'other')] }), [e('blocks[1].children', 'not_container')]);

    return cases;
}
