import { describe, expect, it } from 'vitest';
import { renderBundles, SAMPLE_ROWS, allBlocksDocument, block, doc, makeBundle, makePage, MEDIA, url } from '../scripts/fixtures';
import { buildSite, renderPreview, renderPreviewBlock } from '../src';
import type { BlockNode, SiteBundle } from '../src';

const VOID = new Set(['img', 'hr', 'input', 'br', 'meta', 'link', 'source', 'area', 'base', 'col', 'embed', 'wbr']);

/** The element whose opening tag holds `data-block-id="<id>"` (the first one in the page), cut out of it. */
function cutOut(html: string, id: string): string {
    const at = html.indexOf(` data-block-id="${id}"`);
    if (at < 0) {
        throw new Error(`no block ${id}`);
    }
    const start = html.lastIndexOf('<', at);
    const tagEnd = html.indexOf('>', at);
    const tag = html.slice(start, tagEnd + 1);
    const name = /^<([a-z0-9]+)/.exec(tag)![1];
    if (VOID.has(name)) {
        return tag;
    }
    let depth = 1;
    const re = new RegExp(`<(/?)${name}(?=[\\s>/])[^>]*>`, 'g');
    re.lastIndex = tagEnd + 1;
    let m: RegExpExecArray | null;
    while ((m = re.exec(html))) {
        depth += m[1] ? -1 : 1;
        if (depth === 0) {
            return html.slice(start, m.index + m[0].length);
        }
    }
    throw new Error('unbalanced');
}

const ids = (bs: BlockNode[]): string[] => bs.flatMap((b) => [b.id, ...ids(b.children ?? [])]);

describe('data-qs-field and data-qs-media', () => {
    const preview = (blocks: BlockNode[], extra: Partial<SiteBundle> = {}): string =>
        renderPreview(makeBundle({}, [makePage('P1', '/', 'Home', doc(...blocks))], { media: MEDIA, ...extra }), 'P1');

    it('mark the text elements with the path of their setting', () => {
        const html = preview([
            block('h', 'hero', { eyebrow: 'E', title: 'T', primaryLabel: 'Go', primaryLink: url('/go'), image: 'M1', variant: 'image-right' }),
            block('c', 'cards', { title: 'Cards', items: [{ title: 'A', text: 'x' }, { title: 'B', text: 'y', linkLabel: 'Open', link: url('/b'), image: 'M2' }] }),
        ]);
        expect(html).toMatch(/<p class="qs-eyebrow" data-qs-field="eyebrow">E<\/p>/);
        expect(html).toMatch(/class="qs-hero-title" data-qs-field="title">T</);
        expect(html).toMatch(/class="qs-btn qs-btn-primary"[^>]* data-qs-field="primaryLabel">Go</);
        expect(html).toContain('data-qs-media="image"');
        expect(html).toMatch(/class="qs-sec-title" data-qs-field="title">Cards</);
        expect(html).toMatch(/class="qs-card-title" data-qs-field="items\.0\.title">A</);
        expect(html).toMatch(/class="qs-card-text" data-qs-field="items\.1\.text">(?:<p>)?y</);
        expect(html).toMatch(/<a[^>]* data-qs-field="items\.1\.linkLabel">Open</);
        expect(html).toContain('data-qs-media="items.1.image"');
    });

    it('count list items by their place in the stored list, also when one of them is not an object', () => {
        const html = preview([block('f', 'features', { items: [null, { title: 'Second' }, 5, { title: 'Fourth' }] as unknown as Array<Record<string, unknown>> })]);
        expect(html).toMatch(/data-qs-field="items\.1\.title">Second</);
        expect(html).toMatch(/data-qs-field="items\.3\.title">Fourth</);
    });

    it('mark headings, stats, faq, buttons, banners and quotes', () => {
        const html = preview([
            block('a', 'heading', { text: 'Head', level: '2' }),
            block('b', 'stats', { items: [{ value: '1', label: 'One' }] }),
            block('c', 'faq', { items: [{ question: 'Q?', answer: 'A' }] }),
            block('d', 'buttons', { items: [{ label: 'Go', link: url('/g'), style: 'primary' }] }),
            block('e', 'banner', { text: 'Hi', linkLabel: 'More', link: url('/m') }),
            block('f', 'quote', { text: 'Q', author: 'Me', role: 'R' }),
        ]);
        for (const m of ['data-qs-field="text">Head', 'data-qs-field="items.0.value">1', 'data-qs-field="items.0.label">One', 'data-qs-field="items.0.question">Q?', 'data-qs-field="items.0.label">Go', 'data-qs-field="linkLabel">More', 'data-qs-field="author">Me', 'data-qs-field="role">R']) {
            expect(html, m).toContain(m);
        }
    });

    it('are not put on markdown, and not on the built-in header or footer', () => {
        const html = preview([block('t', 'richText', { body: 'Some **text**' })], {});
        expect(html).not.toMatch(/qs-prose[^>]*data-qs-field/);
        expect(html).not.toMatch(/qs-brand[^>]*data-qs-field/);
    });

    it('are in none of the real build files, nor is data-block-id or data-qs-part', () => {
        for (const [name, bundle] of Object.entries(renderBundles())) {
            for (const f of buildSite(bundle).files) {
                expect(f.content, `${name} ${f.path}`).not.toMatch(/data-qs-|data-block-id/);
            }
        }
    });
});

describe('renderPreviewBlock', () => {
    const bundle = renderBundles()['all-blocks'];

    it('is the element renderPreview has, for every block of the page', () => {
        const page = renderPreview(bundle, 'P1');
        for (const id of ids(allBlocksDocument().blocks)) {
            expect(renderPreviewBlock(bundle, 'P1', id), id).toBe(cutOut(page, id));
        }
    });

    it('is the same for the blocks of a shared part (partId) and of the page parts', () => {
        const page = renderPreview(bundle, 'P1');
        expect(renderPreviewBlock(bundle, 'P1', 'sh-t', { partId: 'SH1' })).toBe(cutOut(page, 'sh-t'));
        expect(renderPreviewBlock(bundle, 'P1', 'shared1')).toBe(cutOut(page, 'shared1'));
        expect(() => renderPreviewBlock(bundle, 'P1', 'sh-t')).toThrow(/no block sh-t/);
    });

    it('is the same inside a header part', () => {
        const header = { id: 'HD1', kind: 'header' as const, document: doc(block('hd', 'container', {}, [block('hd-l', 'logo', { text: 'Brand' })])) };
        const b = makeBundle({ header: 'HD1' }, [makePage('P1', '/', 'Home', doc(block('x', 'heading', { text: 'X' })))], { parts: [header], media: MEDIA });
        const page = renderPreview(b, 'P1');
        expect(renderPreviewBlock(b, 'P1', 'hd-l', { partId: 'HD1' })).toBe(cutOut(page, 'hd-l'));
        expect(renderPreviewBlock(b, 'P1', 'hd-l', { partId: 'HD1' })).toContain('data-qs-field="text"');
    });

    it('keeps the first image of the page eager, like the whole page does', () => {
        const b = makeBundle({}, [makePage('P1', '/', 'Home', doc(block('i1', 'image', { image: 'M1' }), block('i2', 'image', { image: 'M2' })))], { media: MEDIA });
        expect(renderPreviewBlock(b, 'P1', 'i1')).toContain('loading="eager" fetchpriority="high"');
        expect(renderPreviewBlock(b, 'P1', 'i2')).toContain('loading="lazy"');
    });

    it('fills the data regions with the same rows as the preview', () => {
        const dynamic = renderBundles().dynamic;
        const opts = { data: SAMPLE_ROWS };
        const page = renderPreview(dynamic, 'P1', opts);
        expect(renderPreviewBlock(dynamic, 'P1', 'news', opts)).toBe(cutOut(page, 'news'));
        expect(renderPreviewBlock(dynamic, 'P1', 'news', opts)).toContain('Hello &lt;World&gt;');
        const item = renderPreview(dynamic, 'P2', opts);
        expect(renderPreviewBlock(dynamic, 'P2', 't', opts)).toBe(cutOut(item, 't'));
        expect(renderPreviewBlock(dynamic, 'P2', 'meta', opts)).toBe(cutOut(item, 'meta'));
    });

    it('is a placeholder for a block that renders nothing, as in the page', () => {
        const b = makeBundle({}, [makePage('P1', '/', 'Home', doc(block('i', 'image', { image: 'NOPE' })))], { media: MEDIA });
        expect(renderPreviewBlock(b, 'P1', 'i')).toContain('qs-placeholder');
        expect(renderPreviewBlock(b, 'P1', 'i')).toBe(cutOut(renderPreview(b, 'P1'), 'i'));
    });

    it('throws for an unknown page or block', () => {
        expect(() => renderPreviewBlock(bundle, 'NOPE', 'hero1')).toThrow(/NOPE/);
        expect(() => renderPreviewBlock(bundle, 'P1', 'nope')).toThrow(/no block nope/);
    });
});
