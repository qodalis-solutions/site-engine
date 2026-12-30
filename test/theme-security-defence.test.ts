import { describe, expect, it, vi } from 'vitest';

// Defence in depth (R1c): the template checker is bypassed here on purpose, as if it had a hole the day after; the build and the
// previews must still refuse the page that results.
vi.mock('../src/block-template', async (importOriginal) => {
    const real = await importOriginal<typeof import('../src/block-template')>();
    return {
        ...real,
        compileTemplate: (source: string) => {
            const parsed = real.parseTemplate(source);
            return { template: { nodes: parsed.nodes, usesChildren: false, assets: [] }, errors: [], warnings: [] };
        },
    };
});

import { block, doc, makeBundle, makePage } from '../scripts/fixtures';
import { buildSite, renderPreview, renderPreviewBlock, renderPreviewDocument } from '../src';
import type { BlockPack } from '../src/types';

const pack = (template: string): BlockPack => ({
    id: 'shop',
    name: 'Shop',
    blocks: [{ type: 'shop:grid', name: 'Grid', category: 'Shop', template: 'blocks/grid.html', fields: [{ name: 'x', label: 'X', type: 'string' }] }],
    css: [],
    js: [],
    files: [{ path: 'blocks/grid.html', content: template }],
});
const bundle = (template: string) => makeBundle({ homePageId: 'P1' }, [makePage('P1', '/', 'Home', doc(block('b1', 'shop:grid', {})))], { packs: [pack(template)] });

const HOSTILE = [
    ['an event handler built from the two branches', '<div>{{#if x}}a{{else}}<{{/if}}img src=x onerror=alert(1)></div>'],
    ['a script element', '<div>{{#if x}}a{{else}}<{{/if}}script src="/qd/admin/x.js">{{#if x}}a{{else}}<{{/if}}/script></div>'],
    ['a base element', '<div>{{#if x}}a{{else}}<{{/if}}base href="https://evil.example/"></div>'],
    ['a refresh', '<div>{{#if x}}a{{else}}<{{/if}}meta http-equiv="refresh" content="0;url=https://evil.example/"></div>'],
    ['a comment that eats the page', '<div>{{#if x}}a{{else}}<{{/if}}!--</div>'],
    ['a closed wrapper', '<p>{{#if x}}a{{else}}<{{/if}}/div></p>'],
    ['an extra element after the wrapper', '<b>x</b></div><div>y'],
] as const;

describe('R1(c): the build and the previews refuse a page that holds what the checker should have stopped', () => {
    for (const [name, template] of HOSTILE) {
        it(`${name}: buildSite throws and names the block and the page`, () => {
            expect(() => buildSite(bundle(template))).toThrow(/block_output_unsafe.*shop:grid.*b1.*page \//s);
        });
        it(`${name}: the previews throw`, () => {
            const b = bundle(template);
            expect(() => renderPreview(b, 'P1')).toThrow(/block_output_unsafe/);
            expect(() => renderPreviewDocument(b, 'P1')).toThrow(/block_output_unsafe/);
            expect(() => renderPreviewBlock(b, 'P1', 'b1')).toThrow(/block_output_unsafe/);
        });
    }
    it('a good template still builds and previews', () => {
        const b = bundle('<section><h2>{{x}}</h2>{{#if x}}<b>y</b>{{/if}}</section>');
        expect(() => buildSite(b)).not.toThrow();
        expect(renderPreview(b, 'P1')).toContain('<section>');
    });
});
