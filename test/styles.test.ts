import { describe, expect, it } from 'vitest';
import { block, doc, makeBundle, makePage, MEDIA } from '../scripts/fixtures';
import { buildSite, catalog, normalizeDocument, renderPreview } from '../src';
import type { BlockNode, SiteBundle } from '../src';
import { STYLE_KEYS, styleClasses } from '../src/styles';
import { assertSafeHtml } from './helpers';

const styled = (b: BlockNode, style: unknown): BlockNode => ({ ...b, style } as BlockNode);
const one = (n: BlockNode, extra: Partial<SiteBundle> = {}): SiteBundle => makeBundle({}, [makePage('P1', '/', 'Home', doc(n))], { media: { ...MEDIA }, ...extra });
const page = (b: SiteBundle): string => buildSite(b).files[0].content;
const css = (b: SiteBundle): string => buildSite(b).files.find((f) => f.contentType === 'text/css')!.content;

describe('style classes', () => {
    it('are classes only: no style attribute, no extra stylesheet', () => {
        const b = one(styled(block('a', 'richText', { body: 'x' }), { base: { paddingTop: 'lg', background: 'surface', textSize: 'lg' } }));
        const html = page(b);
        expect(html).toMatch(/class="qs-b qs-rich-text [^"]*qs-pt-lg qs-bg-surface qs-ts-lg/);
        expect(html).not.toMatch(/\sstyle=/);
        expect(buildSite(b).files.filter((f) => f.contentType === 'text/css')).toHaveLength(1);
        assertSafeHtml(html);
    });

    it('write the rules of the classes in use, and only those', () => {
        const sheet = css(one(styled(block('a', 'richText', { body: 'x' }), { base: { paddingTop: 'lg' }, tablet: { paddingTop: 'md' }, mobile: { marginBottom: 'xs', background: 'primary' } })));
        expect(sheet).toContain('.qs-b.qs-pt-lg{padding-top:var(--qs-s-lg)}');
        expect(sheet).toMatch(/@media\(max-width:1024px\)\{\n\.qs-b\.qs-t\\:pt-md\{padding-top:var\(--qs-s-md\)\}\n\}/);
        expect(sheet).toMatch(/@media\(max-width:640px\)\{[^}]*\.qs-b\.qs-m\\:mb-xs\{margin-bottom:var\(--qs-s-xs\)\}/);
        expect(sheet).toContain('.qs-b.qs-m\\:bg-primary{background:var(--qs-brand);color:var(--qs-primary-text);--qs-text:var(--qs-primary-text);');
        expect(sheet).not.toContain('.qs-pb-');
        expect(sheet).not.toContain('qs-sh-');
        expect(sheet.indexOf('.qs-b.qs-pt-lg')).toBeLessThan(sheet.indexOf('max-width:1024px){\n.qs-b.qs-t'));
    });

    it('skip invalid values, unknown keys and keys the block does not take', () => {
        const html = page(one(styled(block('a', 'hero', { title: 'T' }), { base: { paddingTop: '12px', gap: 'md', zzz: 'a', background: 'palette:Bad' } })));
        expect(html).not.toMatch(/qs-gp-|qs-pt-12|zzz|palette/);
    });

    it('turn hidden into range classes after the cascade', () => {
        const classes = (style: unknown, hideOn?: unknown) => styleClasses({ ...styled(block('a', 'spacer'), style), ...(hideOn ? { hideOn } : {}) } as BlockNode, STYLE_KEYS).classes.filter((c) => c.startsWith('qs-hide'));
        expect(classes({ mobile: { hidden: true } })).toEqual(['qs-hide-mobile']);
        expect(classes({ base: { hidden: true } })).toEqual(['qs-hide-desktop', 'qs-hide-tablet', 'qs-hide-mobile']);
        expect(classes({ base: { hidden: true }, tablet: { hidden: false } })).toEqual(['qs-hide-desktop']);
        expect(classes({ base: { hidden: true }, tablet: { hidden: false }, mobile: { hidden: true } })).toEqual(['qs-hide-desktop', 'qs-hide-mobile']);
        expect(classes({ tablet: { hidden: true }, mobile: { hidden: false } })).toEqual(['qs-hide-tablet']);
        expect(classes({}, ['tablet'])).toEqual(['qs-hide-tablet']);
        expect(classes({ mobile: { hidden: false } }, ['mobile'])).toEqual([]);
    });

    it('hideOn and its normalized style render the same', () => {
        for (const hideOn of [['mobile'], ['tablet'], ['desktop'], ['mobile', 'tablet'], ['tablet', 'desktop'], ['mobile', 'desktop'], ['mobile', 'tablet', 'desktop']]) {
            const old = doc({ ...block('a', 'spacer'), hideOn } as BlockNode);
            const b = (d: typeof old) => makeBundle({}, [makePage('P1', '/', 'Home', d)]);
            expect(page(b(normalizeDocument(old, catalog)))).toBe(page(b(old)));
        }
    });

    it('write a background image as a class with the media address in the stylesheet', () => {
        const b = one(styled(block('a', 'richText', { body: 'x' }), { base: { backgroundImage: 'M1', overlay: 'dark' } }));
        const html = page(b);
        const name = /qs-bgi-[0-9a-f]{10}/.exec(html)![0];
        const sheet = css(b);
        expect(sheet).toContain(`.qs-b.${name}{background-image:url("${MEDIA.M1.url}")`);
        expect(sheet).toContain('.qs-b.qs-ov-dark::before');
        expect(html).not.toContain(MEDIA.M1.url);
        // a media id the bundle does not have makes no rule
        expect(css(one(styled(block('a', 'richText', { body: 'x' }), { base: { backgroundImage: 'M99' } })))).not.toContain('background-image');
    });

    it('write palette colours as classes that read the theme variables', () => {
        const b = one(styled(block('a', 'richText', { body: 'x' }), { base: { background: 'palette:brand-2', textColor: 'palette:ink' } }));
        expect(page(b)).toContain('qs-bg-palette-brand-2');
        expect(css(b)).toContain('.qs-b.qs-bg-palette-brand-2{background:var(--qs-pal-brand-2);color:var(--qs-pal-brand-2-on);--qs-text:var(--qs-pal-brand-2-on);');
        expect(css(b)).toContain('.qs-b.qs-tc-palette-ink{color:var(--qs-pal-ink)}');
    });

    it('top-level and nested blocks get their own width and padding rules', () => {
        const sheet = css(one(styled(block('a', 'richText', { body: 'x' }), { base: { width: 'narrow', paddingX: 'lg' } })));
        expect(sheet).toContain('.qs-top.qs-sw-narrow{--qs-container:46rem}');
        expect(sheet).toContain('.qs-nested.qs-sw-narrow{max-width:46rem;margin-inline:auto}');
        expect(sheet).toMatch(/\.qs-top\.qs-px-lg\{padding-inline:calc\(max\(/);
    });

    it('style the blocks inside a container and in the preview too', () => {
        const b = one(block('s', 'section', {}, [styled(block('t', 'richText', { body: 'x' }), { mobile: { hidden: true } })]));
        expect(page(b)).toContain('qs-hide-mobile');
        expect(renderPreview(b, 'P1')).toContain('qs-hide-mobile');
    });

    it('are the same keys in the catalogue as in the validator, and every block lists them', () => {
        for (const def of catalog.blocks) {
            expect(def.styles, def.type).toBeDefined();
            expect(def.styles!.every((k) => STYLE_KEYS.includes(k)), def.type).toBe(true);
            expect(def.styles!.includes('gap'), def.type).toBe(!!def.container);
        }
        expect(catalog.blocks.find((b) => b.type === 'spacer')!.styles).toEqual(['marginTop', 'marginBottom', 'hidden']);
    });
});

describe('one set of breakpoints', () => {
    it('every media-query width of the generated stylesheet is 640, 641, 1024 or 1025', async () => {
        const { buildSite } = await import('../src');
        const { renderBundles } = await import('../scripts/fixtures');
        for (const [name, bundle] of Object.entries(renderBundles())) {
            const css = buildSite(bundle).files.find((f) => f.path.endsWith('.css'))!.content;
            const widths = [...css.matchAll(/\((?:min|max)-width:\s*([0-9.]+)px\)/g)].map((m) => m[1]);
            for (const w of widths) {
                expect(['640', '641', '1024', '1025'], `${name}: ${w}`).toContain(w);
            }
            expect(css).not.toMatch(/\((?:min|max)-width:\s*[0-9.]+(?!px)[a-z]+\)/);
        }
    });
});
