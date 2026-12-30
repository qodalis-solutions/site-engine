import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { validationCases } from '../scripts/validation-cases';
import { normalizeVectorFile, validationVectorFile } from '../scripts/vector-files';
import { allBlocksDocument, ALL_BLOCKS_REFS, block, doc } from '../scripts/fixtures';
import { catalog, normalizeDocument, templates, validateDocument } from '../src';
import type { Catalog } from '../src';

const vectorPath = join(__dirname, '..', 'vectors', 'validation.json');
const vectors = JSON.parse(readFileSync(vectorPath, 'utf8')) as ReturnType<typeof validationCases>;

describe('vectors/validation.json', () => {
    it('is up to date (run `npm run vectors`)', () => {
        expect(readFileSync(vectorPath, 'utf8')).toBe(validationVectorFile());
    });

    it('has at least 60 cases with unique names', () => {
        expect(vectors.length).toBeGreaterThanOrEqual(60);
        expect(new Set(vectors.map((v) => v.name)).size).toBe(vectors.length);
    });

    it('covers every error code except the size limit', () => {
        const codes = new Set(vectors.flatMap((v) => v.errors.map((e) => e.code)));
        for (const code of [
            'invalid_document', 'unknown_block', 'duplicate_id', 'invalid_id', 'not_container', 'child_not_allowed',
            'too_deep', 'too_many_blocks', 'required', 'invalid_type', 'too_long', 'out_of_range', 'invalid_option',
            'invalid_link', 'too_many_items', 'unknown_media', 'unknown_form', 'unknown_page', 'invalid_anchor', 'duplicate_anchor', 'unknown_collection', 'unknown_field', 'multiple_paged_lists', 'item_block_outside_item_page', 'not_an_item_collection',
        ]) {
            expect(codes.has(code), code).toBe(true);
        }
    });

    it('covers every field type', () => {
        const used = new Set<string>();
        const visit = (c: Catalog) => c.blocks.forEach((b) => b.fields.forEach(function walk(f): void {
            used.add(f.type);
            f.itemFields?.forEach(walk);
        }));
        visit(catalog);
        vectors.forEach((v) => v.catalog && visit(v.catalog));
        expect([...used].sort()).toEqual(['anchor', 'boolean', 'collection', 'datafield', 'form', 'link', 'list', 'markdown', 'media', 'menu', 'number', 'part', 'select', 'string', 'text']);
    });

    it('has a valid case for each template', () => {
        for (const t of templates) {
            expect(vectors.find((v) => v.name === `valid: template ${t.id}`)?.errors).toEqual([]);
        }
    });

    for (const v of vectors) {
        it(v.name, () => {
            const errors = validateDocument(v.document, v.catalog ?? catalog, v.refs, v.page).map((e) => ({ path: e.path, code: e.code }));
            expect(errors).toEqual(v.errors);
        });
    }
});

describe('validateDocument', () => {
    it('sets blockId and a message on every block error', () => {
        const errors = validateDocument(doc(block('abc', 'hero', {})), catalog);
        expect(errors).toHaveLength(1);
        expect(errors[0].blockId).toBe('abc');
        expect(errors[0].message).toBeTruthy();
    });

    it('accepts refs as sets or arrays', () => {
        const d = doc(block('a', 'image', { image: 'M9' }));
        const refs = { mediaIds: new Set(['M1']), formIds: [], pageIds: [] };
        expect(validateDocument(d, catalog, refs).map((e) => e.code)).toEqual(['unknown_media']);
    });

    it('reports a document over 512 KB as too_long', () => {
        const big = doc(block('a', 'richText', { body: 'x'.repeat(20000) }));
        const many = doc(...Array.from({ length: 25 }, (_, i) => block(`b${i}`, 'richText', { body: 'x'.repeat(20000) })));
        expect(validateDocument(big, catalog)).toEqual([]);
        expect(validateDocument(many, catalog)).toEqual([]);
        const huge = doc(...Array.from({ length: 14 }, (_, i) => block(`b${i}`, 'richText', { body: 'é'.repeat(20000) })));
        expect(validateDocument(huge, catalog).map((e) => e.code)).toEqual(['too_long']);
    });

    it('the all-blocks document uses every block type', () => {
        const types = new Set<string>();
        const walk = (bs: Array<{ type: string; children?: unknown[] }>): void =>
            bs.forEach((b) => {
                types.add(b.type);
                walk((b.children ?? []) as never);
            });
        walk(allBlocksDocument().blocks);
        expect([...types].sort()).toEqual(catalog.blocks.map((b) => b.type).filter((t) => !t.startsWith('data-')).sort());
        expect(validateDocument(allBlocksDocument(), catalog, ALL_BLOCKS_REFS)).toEqual([]);
    });
});

describe('normalizeDocument', () => {
    it('drops unknown settings keys, also in list rows, and removes NUL characters', () => {
        const input = doc(
            block('a\u0000b', 'cards', {
                title: 'Hi\u0000there',
                bogus: 1,
                items: [{ title: 'x\u0000', evil: true, link: { type: 'url', url: '/a\u0000b' } }],
            }),
        );
        const out = normalizeDocument(input, catalog);
        expect(out).toEqual(
            doc(block('ab', 'cards', { title: 'Hithere', items: [{ title: 'x', link: { type: 'url', url: '/ab' } }] })),
        );
        expect(JSON.stringify(input)).toContain('bogus');
    });

    it('keeps children and unknown block types, moves hideOn into style, and applies nothing else', () => {
        const input = {
            version: 1 as const,
            blocks: [
                { id: 'a', type: 'section', settings: { zzz: 1, padding: 'huge' }, hideOn: ['mobile' as const], children: [block('b', 'spacer', { q: 1, size: 'small' })] },
                { id: 'c', type: 'nope', settings: { x: 'a\u0000' } },
            ],
        };
        const out = normalizeDocument(input, catalog);
        expect(out.blocks[0]).toEqual({ id: 'a', type: 'section', settings: { padding: 'huge' }, style: { mobile: { hidden: true } }, children: [block('b', 'spacer', { size: 'small' })] });
        expect(out.blocks[1]).toEqual({ id: 'c', type: 'nope', settings: { x: 'a' } });
    });

    it('does not change a valid document', () => {
        const d = allBlocksDocument();
        expect(normalizeDocument(d, catalog)).toEqual(d);
    });
});

describe('vectors/normalize.json', () => {
    const file = join(__dirname, '..', 'vectors', 'normalize.json');
    const cases = JSON.parse(readFileSync(file, 'utf8')) as Array<{ name: string; document: never; normalized: unknown; errors: Array<{ path: string; code: string }> }>;

    it('is up to date (run `npm run vectors`)', () => {
        expect(readFileSync(file, 'utf8')).toBe(normalizeVectorFile());
        expect(cases.length).toBeGreaterThanOrEqual(10);
    });

    for (const c of cases) {
        it(c.name, () => {
            const out = normalizeDocument(c.document, catalog);
            expect(out).toStrictEqual(c.normalized);
            expect(validateDocument(out, catalog).map((e) => ({ path: e.path, code: e.code }))).toEqual(c.errors);
            expect(({} as Record<string, unknown>).polluted).toBeUndefined();
        });
    }
});
