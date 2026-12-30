// The cases of vectors/validation.json. The expected errors are written by hand (path and code, in the order
// the README states); the tests check that the engine agrees.
import { templates } from '../src/templates';
import type { BlockNode, Catalog } from '../src/types';
import { ALL_BLOCKS_REFS, allBlocksDocument, block, doc, page, url } from './fixtures';

export interface ValidationCase {
    name: string;
    document: unknown;
    refs?: { mediaIds: string[]; formIds: string[]; pageIds: string[] };
    /** Present only for cases that need fields the standard catalogue does not use (number, required lists...). */
    catalog?: Catalog;
    errors: Array<{ path: string; code: string }>;
}

const e = (path: string, code: string) => ({ path, code });
const rep = (s: string, n: number) => s.repeat(n);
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
    add({ name: 'valid: 300 blocks', document: doc(...Array.from({ length: 300 }, (_, i) => block(`s${i}`, 'spacer'))), errors: [] });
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
    add({
        name: 'too_deep: columns in columns in a section',
        document: doc(block('a', 'section', {}, [block('b', 'columns', {}, [block('c', 'columns', {}, [block('d', 'spacer')])])])),
        errors: [e('blocks[0].children[0].children[0].children', 'too_deep')],
    });
    add({
        name: 'too_many_blocks: 301 blocks',
        document: doc(...Array.from({ length: 301 }, (_, i) => block(`s${i}`, 'spacer'))),
        errors: [e('blocks', 'too_many_blocks')],
    });
    add({
        name: 'too_many_blocks: nested blocks count',
        document: doc(block('s', 'section', {}, Array.from({ length: 300 }, (_, i) => block(`s${i}`, 'spacer')))),
        errors: [e('blocks', 'too_many_blocks')],
    });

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
        name: 'entry: an entry that is not a block counts toward the 300 blocks (300 blocks and a null)',
        document: { version: 1, blocks: [...Array.from({ length: 300 }, (_, i) => block(`s${i}`, 'spacer')), null] },
        errors: [e('blocks', 'too_many_blocks')],
    });
    add({
        name: 'entry: nulls in children count too (a section and 300 nulls)',
        document: doc(block('a', 'section', {}, Array.from({ length: 300 }, () => null) as unknown as BlockNode[])),
        errors: [e('blocks', 'too_many_blocks')],
    });
    add({
        name: 'entry: 299 blocks and one null is exactly 300 and is checked',
        document: { version: 1, blocks: [...Array.from({ length: 299 }, (_, i) => block(`s${i}`, 'spacer')), null] },
        errors: [e('blocks[299]', 'invalid_document')],
    });

    // custom catalogue: number, required lists, maxLength, allowedChildren
    const c = (name: string, document: unknown, errors: ValidationCase['errors']) =>
        add({ name: `catalog: ${name}`, document, catalog: custom, errors });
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
