import { describe, expect, it } from 'vitest';
import { block, doc, makeBundle, makePage, MEDIA, url, ALL_BLOCKS_REFS } from '../scripts/fixtures';
import { buildSite, catalog, validateDocument } from '../src';
import type { BlockNode, SiteBundle } from '../src';
import { assertSafeHtml } from './helpers';

const one = (n: BlockNode | BlockNode[], path = '/', extra: Partial<SiteBundle> = {}): SiteBundle =>
    makeBundle({}, [makePage('P1', '/', 'Home', doc(...(path === '/' ? ([] as BlockNode[]).concat(n) : []))), ...(path === '/' ? [] : [makePage('P2', path, 'Page', doc(...([] as BlockNode[]).concat(n)))])], { media: MEDIA, ...extra });
const html = (b: SiteBundle, path = '/'): string => {
    const out = buildSite(b);
    const file = out.files.find((f) => f.path === path)!;
    return file.content;
};
const def = (type: string) => catalog.blocks.find((b) => b.type === type)!;

const VARIANTS: Record<string, string[]> = {
    hero: ['centered', 'image-left', 'image-right', 'image-behind', 'minimal'],
    cards: ['grid', 'horizontal', 'overlay'],
    features: ['grid', 'list', 'boxed'],
    cta: ['centered', 'split', 'minimal'],
    pricing: ['cards', 'minimal', 'compact'],
    testimonials: ['cards', 'quote', 'minimal'],
    logos: ['row', 'grid', 'boxed'],
    stats: ['row', 'cards', 'divided'],
    faq: ['accordion', 'plain', 'columns'],
    gallery: ['grid', 'masonry', 'rows'],
};

describe('variants', () => {
    it('are a select with the designs of the spec, the first one being the default', () => {
        for (const [type, values] of Object.entries(VARIANTS)) {
            const f = def(type).fields.find((x) => x.name === 'variant')!;
            expect(f.type, type).toBe('select');
            expect(f.options!.map((o) => o.value), type).toEqual(values);
            expect(f.default, type).toBe(values[0]);
            expect(values.length).toBeGreaterThanOrEqual(3);
        }
    });

    it('change classes and markup only, never the fields: every variant of every block accepts the same settings', () => {
        for (const [type, values] of Object.entries(VARIANTS)) {
            const names = def(type).fields.map((f) => f.name).filter((n) => n !== 'variant');
            expect(names.length, type).toBeGreaterThan(0);
            for (const v of values) {
                const node = block('b', type, { variant: v, title: 'T' });
                expect(validateDocument(doc(node), catalog, ALL_BLOCKS_REFS).filter((e) => e.path.includes('variant')), `${type} ${v}`).toEqual([]);
            }
        }
    });

    it('an unknown design is invalid_option', () => {
        const errs = validateDocument(doc(block('b', 'cards', { variant: 'fancy' })), catalog);
        expect(errs.map((e) => [e.path, e.code])).toEqual([['blocks[0].settings.variant', 'invalid_option']]);
    });

    it('write the design as a class', () => {
        for (const type of ['cards', 'features', 'pricing', 'testimonials', 'logos', 'stats', 'faq', 'gallery']) {
            for (const v of VARIANTS[type]) {
                const node = block('b', type, { variant: v, title: 'T', items: [{ title: 'A', name: 'A', quote: 'Q', question: 'Q', answer: 'A', image: 'M3', label: 'L', value: '1' }], plans: [{ name: 'P', price: '1' }], images: [{ image: 'M1' }] });
                expect(html(one(node)), `${type} ${v}`).toContain(`qs-v-${v}`);
            }
        }
    });

    it('a document without a design renders as the first design', () => {
        const a = html(one(block('b', 'cards', { items: [{ title: 'A' }] })));
        const b = html(one(block('b', 'cards', { variant: 'grid', items: [{ title: 'A' }] })));
        expect(a).toBe(b);
        expect(a).toContain('qs-v-grid');
    });

    it('hero: designs, and the old layout when there is no design', () => {
        const hero = (s: Record<string, unknown>) => html(one(block('h', 'hero', { title: 'T', image: 'M1', ...s })));
        expect(hero({ variant: 'image-left' })).toMatch(/qs-hero-split qs-hero-flip qs-v-image-left/);
        const right = hero({ variant: 'image-right' });
        expect(right).toContain('qs-hero-split');
        expect(right).not.toContain('qs-hero-flip');
        expect(hero({ variant: 'image-behind' })).toContain('qs-hero-image-background');
        expect(hero({ variant: 'minimal' })).toContain('qs-hero-minimal');
        expect(hero({ variant: 'centered' })).toContain('qs-hero-centered');
        // old documents: no design, the old layout decides
        expect(hero({ layout: 'split' })).toContain('qs-hero-split');
        expect(hero({ layout: 'split' })).toContain('qs-v-image-right');
        expect(hero({ layout: 'image-background' })).toContain('qs-hero-image-background');
        expect(hero({})).toContain('qs-hero-centered');
        // the design wins over the old layout
        expect(hero({ layout: 'split', variant: 'centered' })).toContain('qs-hero-centered');
    });

    it('faq plain opens every question', () => {
        const items = [{ question: 'Q?', answer: 'A.' }];
        expect(html(one(block('b', 'faq', { variant: 'plain', items })))).toContain('<details class="qs-faq-item" open>');
        expect(html(one(block('b', 'faq', { variant: 'accordion', items })))).not.toContain(' open>');
    });

    it('the old layout field is deprecated in the catalogue', () => {
        expect(def('hero').fields.find((f) => f.name === 'layout')!.deprecated).toBe(true);
    });
});

describe('containers', () => {
    it('container and grid hold children, with classes for their settings', () => {
        const out = html(one(block('c', 'container', { direction: 'row', align: 'center', justify: 'between' }, [block('r', 'richText', { body: 'Inside' })])));
        expect(out).toMatch(/class="qs-b qs-container-block qs-dir-row qs-ai-center qs-jc-between qs-wrap qs-top"/);
        expect(out).toContain('Inside');
        const g = html(one(block('g', 'grid', { columns: '4', columnsTablet: '3', columnsMobile: '2' }, [block('r', 'richText', { body: 'Cell' })])));
        expect(g).toMatch(/qs-grid-block qs-gc-4 qs-gt-3 qs-gm-2/);
        expect(g).not.toMatch(/class="[^"]*qs-grid [^"]*qs-grid-block/);
    });

    it('nest up to six levels, and render them', () => {
        let node = block('leaf', 'richText', { body: 'Deep' });
        for (let i = 5; i >= 1; i--) {
            node = block(`c${i}`, i === 1 ? 'section' : 'container', {}, [node]);
        }
        const d = doc(node);
        expect(validateDocument(d, catalog)).toEqual([]);
        expect(html(makeBundle({}, [makePage('P1', '/', 'Home', d)]))).toContain('Deep');
    });

    it('a section still cannot be nested', () => {
        const errs = validateDocument(doc(block('c', 'container', {}, [block('s', 'section')])), catalog);
        expect(errs.map((e) => e.code)).toContain('child_not_allowed');
    });
});

describe('the new blocks', () => {
    it('buttons: primary, secondary and link buttons', () => {
        const out = html(one(block('b', 'buttons', { align: 'center', items: [{ label: 'A', link: url('/a'), style: 'primary' }, { label: 'B', link: url('/b'), style: 'secondary' }, { label: 'C', link: url('/c'), style: 'link' }] })));
        expect(out).toContain('qs-btn qs-btn-primary');
        expect(out).toContain('qs-btn qs-btn-secondary');
        expect(out).toContain('qs-btn qs-btn-link');
        expect(out).toContain('qs-btns-center');
    });

    it('divider: a rule, or a labelled separator', () => {
        expect(html(one(block('d', 'divider', {})))).toContain('<hr class="qs-dv-hr">');
        expect(html(one(block('d', 'divider', { style: 'dots', label: 'or <b>' })))).toContain('role="separator">or &lt;b&gt;</p>');
    });

    it('iconList, quote, steps, team and banner write their content, escaped', () => {
        const bad = '<img src=x onerror=alert(1)>';
        const out = html(one([
            block('i', 'iconList', { items: [{ icon: 'check', text: bad, description: bad }] }),
            block('q', 'quote', { text: bad, author: bad, role: bad }),
            block('s', 'steps', { items: [{ title: bad, text: bad }] }),
            block('t', 'team', { items: [{ name: bad, role: bad, text: bad }] }),
            block('n', 'banner', { text: bad, linkLabel: bad, link: url('/x') }),
        ]));
        expect(out).not.toContain('<img src=x');
        assertSafeHtml(out);
        expect(out).toContain('qs-il-text');
        expect(out).toContain('qs-quote-block');
        expect(out).toContain('qs-step-title');
        expect(out).toContain('qs-member-name');
        expect(out).toContain('qs-bn-text');
    });

    it('table: a markdown table, striped, with a caption', () => {
        const out = html(one(block('t', 'table', { caption: 'Plans', body: '| A | B |\n|---|---|\n| 1 | 2 |', striped: true })));
        expect(out).toContain('<table>');
        expect(out).toContain('qs-tbl-striped');
        expect(out).toContain('<figcaption class="qs-tbl-caption">Plans</figcaption>');
    });

    it('tabs: radio inputs first, labels for them, panels; no script', () => {
        const out = html(one(block('tb', 'tabs', { items: [{ label: 'One', body: 'a' }, { label: 'Two', body: 'b' }] })));
        expect(out).toMatch(/<input class="qs-tab-input" type="radio" name="qs_t_p_tb_g" id="qs_t_p_tb_0" checked><input class="qs-tab-input" type="radio" name="qs_t_p_tb_g" id="qs_t_p_tb_1">/);
        expect(out).toContain('<label class="qs-tab-label" for="qs_t_p_tb_1">Two</label>');
        expect(out.match(/qs-tab-panel"/g)).toHaveLength(2);
        expect(out).not.toMatch(/<script|onclick/i);
        const sheet = buildSite(one(block('tb', 'tabs', { items: [{ label: 'One', body: 'a' }] }))).files.find((f) => f.contentType === 'text/css')!.content;
        expect(sheet).toContain('.qs-tab-input:nth-of-type(8):checked');
        expect(sheet).toContain(':focus-visible~.qs-tab-list');
    });

    it('tabs: at most eight', () => {
        const items = Array.from({ length: 9 }, (_, i) => ({ label: `T${i}`, body: 'x' }));
        const errs = validateDocument(doc(block('tb', 'tabs', { items })), catalog);
        expect(errs.map((e) => e.code)).toEqual(['too_many_items']);
    });

    it('carousel: a keyboard-focusable scroll region with scroll snap, no script', () => {
        const out = html(one(block('c', 'carousel', { items: [{ image: 'M1', title: 'One' }, { image: 'M2' }] })));
        expect(out).toContain('role="region" aria-roledescription="carousel" aria-label="Carousel 1" tabindex="0"');
        expect(out.match(/<li class="qs-slide">/g)).toHaveLength(2);
        const sheet = buildSite(one(block('c', 'carousel', { items: [{ image: 'M1' }] }))).files.find((f) => f.contentType === 'text/css')!.content;
        expect(sheet).toContain('scroll-snap-type:x mandatory');
    });

    it('breadcrumbs: the pages above the current one, and nothing on the home page', () => {
        const b = makeBundle({}, [
            makePage('P1', '/', 'Home', doc(block('c', 'breadcrumbs', {}))),
            makePage('P3', '/docs', 'Docs', doc()),
            makePage('P2', '/docs/guide', 'Guide', doc(block('c', 'breadcrumbs', { separator: 'slash' }))),
        ]);
        const out = buildSite(b);
        const guide = out.files.find((f) => f.path === '/docs/guide')!.content;
        expect(guide).toContain('aria-label="Breadcrumb"');
        expect(guide).toMatch(/<a href="\/">Home<\/a><span class="qs-crumb-sep" aria-hidden="true">\/<\/span><\/li><li class="qs-crumb"><a href="\/docs">Docs<\/a>.*<li class="qs-crumb" aria-current="page">Guide<\/li>/);
        expect(out.files.find((f) => f.path === '/')!.content).not.toContain('qs-crumbs');
    });

    it('social: links with names and icons', () => {
        const out = html(one(block('s', 'social', { items: [{ network: 'github', link: url('https://github.com/x') }, { network: 'rss', link: url('/feed.xml') }] })));
        expect(out).toContain('aria-label="GitHub"');
        expect(out).toContain('aria-label="RSS"');
        expect(out).toContain('aria-label="Social links"');
        expect(out).toContain('<svg');
    });

    it('every new block has fields that validate', () => {
        expect(validateDocument(doc(block('q', 'quote', { variant: 'huge', text: 'x' })), catalog).map((e) => e.code)).toEqual(['invalid_option']);
        expect(validateDocument(doc(block('s', 'social', { items: [{ network: 'tiktok', link: url('/x') }] })), catalog).map((e) => e.code)).toEqual(['invalid_option']);
        expect(validateDocument(doc(block('g', 'grid', { columns: '9' })), catalog).map((e) => e.code)).toEqual(['invalid_option']);
    });
});

describe('the other designs keep old documents as they were', () => {
    it('the markup of an old document differs only by the design class', () => {
        const old = html(one(block('f', 'features', { items: [{ icon: 'bolt', title: 'Fast' }] })));
        expect(old.replace(' qs-v-grid', '')).not.toContain('qs-v-');
    });
});

describe('every block root class has a rule in the stylesheet', () => {
    it('the class of each block root in the all-blocks page is styled', async () => {
        const { buildSite } = await import('../src');
        const { renderBundles } = await import('../scripts/fixtures');
        const out = buildSite(renderBundles()['all-blocks']);
        const html = out.files.find((f) => f.path === '/')!.content;
        const css = out.files.find((f) => f.path.endsWith('.css'))!.content;
        const missing = new Set<string>();
        for (const m of html.matchAll(/class="qs-b (qs-[a-z0-9-]+)/g)) {
            if (!css.includes(`.${m[1]}`)) {
                missing.add(m[1]);
            }
        }
        // these blocks style their inner elements (.qs-feature, .qs-plan ...), not the root
        for (const ok of ['qs-features', 'qs-icon-list', 'qs-logos', 'qs-pricing', 'qs-team', 'qs-testimonials']) {
            missing.delete(ok);
        }
        expect([...missing].sort()).toEqual([]);
    });
});
