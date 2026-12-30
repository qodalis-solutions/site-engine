import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { partsCases } from '../scripts/parts-cases';
import { partsVectorFile } from '../scripts/vector-files';
import { block, doc, makeBundle, makePage, MEDIA, url } from '../scripts/fixtures';
import { buildSite, catalog, renderPreview, renderPreviewBlock, validateChrome, validateDocument, validateParts } from '../src';
import type { BundlePart, SiteBundle } from '../src';
import { assertSafeHtml } from './helpers';

describe('vectors/parts.json', () => {
    const file = join(__dirname, '..', 'vectors', 'parts.json');
    const cases = JSON.parse(readFileSync(file, 'utf8')) as ReturnType<typeof partsCases>;
    it('is up to date (run `npm run vectors`)', () => {
        expect(readFileSync(file, 'utf8')).toBe(partsVectorFile());
        expect(cases.length).toBeGreaterThanOrEqual(25);
    });
    for (const c of cases) {
        it(c.name, () => {
            const errors =
                c.fn === 'parts'
                    ? validateParts(c.input)
                    : validateChrome(c.input as { header?: unknown; footer?: unknown }, c.parts, { site: c.fn === 'site' });
            expect(errors.map((e) => ({ path: e.path, code: e.code }))).toEqual(c.errors);
        });
    }
});

const header: BundlePart = {
    id: 'HD1',
    kind: 'header',
    document: doc(block('hd', 'container', { direction: 'row', justify: 'between' }, [block('hd-l', 'logo', { text: 'Custom brand' }), block('hd-m', 'menu', { menu: 'MENU1', layout: 'bar' })])),
};
const footer: BundlePart = { id: 'FT1', kind: 'footer', document: doc(block('ft', 'richText', { body: 'Custom footer' }), block('ft-s', 'social', { items: [{ network: 'github', link: url('https://github.com/x') }] })) };
const shared: BundlePart = { id: 'SH1', kind: 'shared', document: doc(block('sh-t', 'tabs', { items: [{ label: 'A', body: 'a' }, { label: 'B', body: 'b' }] })) };
const menus = [{ id: 'MENU1', items: [{ label: 'About', link: { type: 'page' as const, pageId: 'P2' } }] }];

const withParts = (pages: SiteBundle['pages'], site: Partial<SiteBundle['site']> = {}, parts = [header, footer, shared]): SiteBundle =>
    makeBundle({ headerMenuId: 'MENU1', footerText: 'Built-in footer', ...site }, pages, { menus, media: MEDIA, parts });
const at = (b: SiteBundle, path: string): string => buildSite(b).files.find((f) => f.path === path)!.content;

describe('headers and footers from parts', () => {
    it('a site without parts gets the built-in header and footer, with the content of the fixed ones', () => {
        const html = at(makeBundle({ headerMenuId: 'MENU1', footerMenuId: 'MENU1', footerText: 'Line one\nLine *two*', logoMediaId: 'M3', title: 'Acme Inc.' }, [makePage('P1', '/', 'Home', doc()), makePage('P2', '/about', 'About', doc())], { menus, media: MEDIA }), '/');
        expect(html).toMatch(/<header class="qs-header"><div class="qs-b qs-container-block qs-dir-row [^"]*qs-top">/);
        expect(html).toContain('<a class="qs-brand" href="/"><img');
        expect(html).toContain('<nav class="qs-nav-desktop" aria-label="Main"><ul class="qs-menu"><li><a href="/about">About</a></li></ul></nav>');
        expect(html).toContain('<details class="qs-mobile">');
        expect(html).toContain('<nav aria-label="Footer"><ul class="qs-footer-menu"><li><a href="/about">About</a></li></ul></nav>');
        expect(html).toMatch(/<p>Line one<br>\s*Line \*two\*<\/p>/);
        expect(html).not.toContain('<em>');
    });

    it('the built-in header has no menu when there is none, and no footer when there is nothing to show', () => {
        const html = at(makeBundle({}, [makePage('P1', '/', 'Home', doc())]), '/');
        expect(html).toContain('<header class="qs-header">');
        expect(html).not.toContain('qs-nav-desktop');
        expect(html).not.toContain('<footer');
    });

    it('the site header and footer parts replace the built-in ones on every page', () => {
        const b = withParts([makePage('P1', '/', 'Home', doc()), makePage('P2', '/about', 'About', doc())], { header: 'HD1', footer: 'FT1' });
        for (const path of ['/', '/about', '/404']) {
            const html = at(b, path);
            expect(html, path).toContain('Custom brand');
            expect(html, path).toContain('Custom footer');
            expect(html, path).not.toContain('Built-in footer');
            expect(html, path).toContain('aria-label="GitHub"');
        }
    });

    it('a page chooses none, default or a part', () => {
        const b = withParts(
            [
                makePage('P1', '/', 'Home', doc()),
                makePage('P2', '/about', 'About', doc(), { header: 'none', footer: 'none' }),
                makePage('P3', '/own', 'Own', doc(), { header: 'HD1', footer: 'default' }),
                makePage('P4', '/promo', 'Promo', doc(), { layout: 'landing', header: 'HD1' }),
            ],
        );
        expect(at(b, '/')).toContain('qs-nav-desktop');
        expect(at(b, '/')).toContain('Built-in footer');
        const none = at(b, '/about');
        expect(none).not.toContain('<header');
        expect(none).not.toContain('<footer');
        expect(at(b, '/own')).toContain('Custom brand');
        expect(at(b, '/own')).toContain('Built-in footer');
        const landing = at(b, '/promo');
        expect(landing).not.toContain('<header');
        expect(landing).not.toContain('<footer');
    });

    it('an unknown part or one of the wrong kind falls back to the built-in one, with a warning', () => {
        const b = withParts([makePage('P1', '/', 'Home', doc(), { header: 'NOPE', footer: 'HD1' }), makePage('P2', '/about', 'About', doc())]);
        const out = buildSite(b);
        const html = out.files.find((f) => f.path === '/')!.content;
        expect(html).toContain('qs-nav-desktop');
        expect(html).toContain('Built-in footer');
        expect(out.warnings.join('\n')).toContain('"NOPE" is not a header part');
        expect(out.warnings.join('\n')).toContain('"HD1" is not a footer part');
    });

    it('a part that is invalid is rendered as far as possible, with warnings once', () => {
        const bad: BundlePart = { id: 'HD1', kind: 'header', document: doc(block('x', 'shared', { part: 'SH1' }), block('y', 'richText', { body: 'Kept' })) };
        const b = withParts([makePage('P1', '/', 'Home', doc()), makePage('P2', '/a', 'A', doc())], { header: 'HD1' }, [bad, shared]);
        const out = buildSite(b);
        expect(out.files.find((f) => f.path === '/')!.content).toContain('Kept');
        expect(out.warnings.filter((w) => w.includes('shared_in_part'))).toHaveLength(1);
    });

    it('parts are normalized: unknown kinds and repeated ids are skipped with a warning', () => {
        const b = withParts([makePage('P1', '/', 'Home', doc())], {}, [header, { ...header, kind: 'footer' }, { id: 'X', kind: 'nope' } as unknown as BundlePart]);
        const out = buildSite(b);
        expect(out.warnings.join('\n')).toMatch(/listed twice/);
        expect(out.warnings.join('\n')).toMatch(/unknown kind/);
    });
});

describe('the shared block', () => {
    it('renders the blocks of a shared part where it stands', () => {
        const b = withParts([makePage('P1', '/', 'Home', doc(block('s', 'shared', { part: 'SH1' })))]);
        const html = at(b, '/');
        expect(html).toMatch(/<div class="qs-b qs-shared qs-top">/);
        expect(html).toContain('qs-tab-label');
    });

    it('two uses on a page never repeat an id', () => {
        const b = withParts([makePage('P1', '/', 'Home', doc(block('s1', 'shared', { part: 'SH1' }), block('s2', 'shared', { part: 'SH1' })))]);
        const html = at(b, '/');
        const ids = [...html.matchAll(/ id="([^"]+)"/g)].map((m) => m[1]);
        expect(new Set(ids).size).toBe(ids.length);
        expect(html).toContain('id="qs_t_s1_sh-t_0"');
        expect(html).toContain('id="qs_t_s2_sh-t_0"');
    });

    it('an unknown part, or one of another kind, shows nothing (a placeholder in the preview) and warns', () => {
        const b = withParts([makePage('P1', '/', 'Home', doc(block('s', 'shared', { part: 'HD1' }), block('t', 'shared', { part: 'NOPE' })))]);
        const out = buildSite(b);
        expect(out.files.find((f) => f.path === '/')!.content).not.toContain('qs-shared');
        expect(out.warnings.join('\n')).toContain('the shared part HD1');
        expect(renderPreview(b, 'P1')).toContain('qs-placeholder');
    });
});

describe('preview of parts', () => {
    it('marks the part roots and keeps data-block-id on the blocks of parts, but not on the built-in ones', () => {
        const b = withParts([makePage('P1', '/', 'Home', doc(block('s', 'shared', { part: 'SH1' })))], { header: 'HD1' });
        const html = renderPreview(b, 'P1');
        expect(html).toContain('<header class="qs-header" data-qs-part="HD1">');
        expect(html).toContain('data-block-id="hd-l"');
        expect(html).toMatch(/<footer class="qs-footer" data-qs-part="builtin-footer">/);
        expect(html).not.toContain('data-block-id="builtin-');
        expect(html).toMatch(/qs-shared qs-top" data-block-id="s" data-qs-part="SH1"/);
        expect(html).toContain('data-block-id="sh-t"');
        assertSafeHtml(html, { allowStyleElement: true });
    });

    it('none of it is in a real build', () => {
        const b = withParts([makePage('P1', '/', 'Home', doc(block('s', 'shared', { part: 'SH1' })))], { header: 'HD1' });
        const html = at(b, '/');
        expect(html).not.toContain('data-qs-part');
        expect(html).not.toContain('data-block-id');
    });
});

describe('vectors/warnings.json', () => {
    const file = join(__dirname, '..', 'vectors', 'warnings.json');
    it('is up to date (run `npm run vectors`)', async () => {
        const { warningsVectorFile } = await import('../scripts/vector-files');
        expect(readFileSync(file, 'utf8')).toBe(warningsVectorFile());
    });
    for (const c of JSON.parse(readFileSync(file, 'utf8')) as Array<{ name: string; bundle: SiteBundle; warnings: string[] }>) {
        it(c.name, () => {
            expect(buildSite(c.bundle).warnings).toEqual(c.warnings);
        });
    }
});

describe('parts are validated once per build', () => {
    it('a part with an error warns once however often it is used', () => {
        const bad: BundlePart = { id: 'BAD', kind: 'shared', document: doc(block('x', 'richText', { body: 'ok' }), block('x', 'richText', { body: 'dup' })) };
        const b = withParts([makePage('P1', '/', 'Home', doc(block('s1', 'shared', { part: 'BAD' }), block('s2', 'shared', { part: 'BAD' }))), makePage('P2', '/b', 'B', doc(block('s3', 'shared', { part: 'BAD' })))], {}, [bad]);
        expect(buildSite(b).warnings.filter((w) => w.startsWith('Part BAD:'))).toHaveLength(1);
    });
});

describe('ids and limits (review fixes)', () => {
    const tabs = (id: string) => block(id, 'tabs', { items: [{ label: 'A', body: 'a' }, { label: 'B', body: 'b' }] });
    const idsOf = (html: string) => [...html.matchAll(/ id="([^"]+)"/g)].map((m) => m[1]);

    it('a page block h-t and a header block t never share ids or a radio group', () => {
        const hd: BundlePart = { id: 'HD1', kind: 'header', document: doc(tabs('t')) };
        const sh: BundlePart = { id: 'SH', kind: 'shared', document: doc(block('hh', 'heading', { text: 'X', anchor: 'dup' }), tabs('s1-t')) };
        const b = withParts([makePage('P1', '/', 'Home', doc(tabs('h-t'), block('a', 'heading', { text: 'A', anchor: 'h-t-t1' }), block('u1', 'shared', { part: 'SH' }), block('u2', 'shared', { part: 'SH' }), tabs('s1-t')))], { header: 'HD1' }, [hd, sh]);
        const html = at(b, '/');
        const ids = idsOf(html);
        expect(new Set(ids).size).toBe(ids.length);
        const groups = [...html.matchAll(/name="(qs_t_[^"]+)"/g)].map((m) => m[1]);
        // one radio group per tabs block: 5 tab sets (header, h-t, two shared uses, s1-t of the page)
        expect(new Set(groups).size).toBe(5);
        expect(html.match(/id="dup"/g)).toHaveLength(1);
    });

    it('more than 20 shared blocks is too_many_shared at blocks; 20 are fine', () => {
        const mk = (n: number) => doc(...Array.from({ length: n }, (_, i) => block(`s${i}`, 'shared', { part: 'SH1' })));
        expect(validateDocument(mk(20), catalog).map((e) => e.code)).toEqual([]);
        expect(validateDocument(mk(21), catalog).map((e) => `${e.path}:${e.code}`)).toEqual(['blocks:too_many_shared']);
        const nested = doc(block('c', 'container', {}, Array.from({ length: 21 }, (_, i) => block(`s${i}`, 'shared', { part: 'SH1' }))));
        expect(validateDocument(nested, catalog).map((e) => e.code)).toEqual(['too_many_shared']);
    });

    it('a page renders at most 2000 blocks, parts included, with one page_too_large warning per page', () => {
        const part: BundlePart = { id: 'BIG', kind: 'shared', document: doc(...Array.from({ length: 500 }, (_, i) => block(`h${i}`, 'heading', { text: `H${i}` }))) };
        const pages = [makePage('P1', '/', 'Home', doc(...Array.from({ length: 20 }, (_, i) => block(`s${i}`, 'shared', { part: 'BIG' })))), makePage('P2', '/two', 'Two', doc(...Array.from({ length: 20 }, (_, i) => block(`s${i}`, 'shared', { part: 'BIG' }))))];
        const out = buildSite(withParts(pages, {}, [part]));
        const html = out.files.find((f) => f.path === '/')!.content;
        expect((html.match(/qs-heading/g) ?? []).length).toBeLessThan(2001);
        expect(out.warnings.filter((w) => w.includes('page_too_large'))).toHaveLength(2);
        expect(out.warnings.filter((w) => w.includes('Page /:') && w.includes('page_too_large'))).toHaveLength(1);
    });

    it('a part is its own tree: a depth-6 part renders in full inside nested containers', () => {
        let inner: ReturnType<typeof block> = block('deep', 'heading', { text: 'DEEPEST' });
        for (let i = 5; i >= 1; i--) {
            inner = block(`c${i}`, 'container', {}, [inner]);
        }
        const part: BundlePart = { id: 'DEEP', kind: 'shared', document: doc(inner) };
        const page = doc(block('o1', 'container', {}, [block('o2', 'container', {}, [block('s', 'shared', { part: 'DEEP' })])]));
        const out = buildSite(withParts([makePage('P1', '/', 'Home', page)], {}, [part]));
        expect(out.files.find((f) => f.path === '/')!.content).toContain('DEEPEST');
        expect(out.warnings.filter((w) => !w.startsWith('Menu '))).toEqual([]);
    });

    it('a block left out because it is nested too deep is warned about, not dropped silently', () => {
        let inner: ReturnType<typeof block> = block('deep', 'heading', { text: 'GONE' });
        for (let i = 6; i >= 1; i--) {
            inner = block(`c${i}`, 'container', {}, [inner]);
        }
        const out = buildSite(withParts([makePage('P1', '/', 'Home', doc(inner))], {}, []));
        expect(out.warnings.join('\n')).toContain('nested too deep');
    });
});

describe('the 404 page', () => {
    it('collects the block types and style classes of its header and footer like any page', () => {
        const hd: BundlePart = { id: 'HD', kind: 'header', document: doc({ ...block('soc', 'social', { items: [{ network: 'github', link: url('https://github.com/x') }] }), style: { base: { background: 'dark', paddingTop: 'xl' } } } as never) };
        const b = withParts([makePage('P1', '/', 'Home', doc(), { layout: 'landing' })], { header: 'HD', footer: null }, [hd]);
        const css = buildSite(b).files.find((f) => f.path.endsWith('.css'))!.content;
        expect(css).toContain('.qs-soc');
        expect(css).toContain('.qs-bg-dark');
        expect(css).toContain('.qs-pt-xl');
        expect(buildSite(b).files.find((f) => f.path === '/404')!.content).toContain('qs-social');
    });
    it('the built-in header of a site whose pages are all landing pages is styled on the 404', () => {
        const b = makeBundle({ headerMenuId: 'MENU1' }, [makePage('P1', '/', 'Home', doc(), { layout: 'landing' })], { menus });
        const css = buildSite(b).files.find((f) => f.path.endsWith('.css'))!.content;
        expect(css).toContain('.qs-container-block');
        expect(css).toContain('.qs-menu-block');
    });
});

describe('review fixes: landmarks, tables, reserved ids', () => {
    const labels = (html: string) => [...html.matchAll(/<nav[^>]* aria-label="([^"]+)"/g)].map((m) => m[1]);
    it('repeated navigation landmarks get distinct names; header is Main, footer is Footer', () => {
        const page = doc(block('m1', 'menu', { menu: 'MENU1', layout: 'bar' }), block('m2', 'menu', { menu: 'MENU1', layout: 'bar' }), block('m3', 'menu', { menu: 'MENU1', layout: 'vertical' }), block('c1', 'carousel', { items: [{ image: 'M1' }] }), block('c2', 'carousel', { items: [{ image: 'M1' }] }));
        const b = withParts([makePage('P1', '/', 'Home', page), makePage('P2', '/about', 'About', doc())], { header: null, footer: null, footerMenuId: 'MENU1' });
        const html = at(b, '/');
        const names = labels(html);
        // header: Main (desktop and mobile of the one menu), the page's three menu blocks, the footer
        expect(names.filter((n) => n === 'Main')).toHaveLength(2);
        const distinctPerMenu = [...new Set(names)];
        expect(distinctPerMenu).toEqual(expect.arrayContaining(['Main', 'MENU1', 'MENU1 2', 'MENU1 3', 'Footer']));
        expect(html).toContain('aria-label="Carousel 1"');
        expect(html).toContain('aria-label="Carousel 2"');
    });
    it('a menu is named by its name when it has one', () => {
        const b = makeBundle({}, [makePage('P1', '/', 'Home', doc(block('m', 'menu', { menu: 'MENU1', layout: 'vertical' })))], { menus: [{ ...menus[0], name: 'Quick links' }, { id: 'X', items: [] }] });
        b.menus[0].items = [{ label: 'Home', link: { type: 'page', pageId: 'P1' } }];
        expect(at(b, '/')).toContain('aria-label="Quick links"');
    });
    it('a table over 100 rows or 12 columns is left out of the build with a warning; other lines of the body are ignored', () => {
        const big = '| a | b |\n|---|---|\n' + Array.from({ length: 101 }, (_, i) => `| ${i} | x |`).join('\n');
        const out = buildSite(makeBundle({}, [makePage('P1', '/', 'Home', doc(block('t', 'table', { body: big }), block('u', 'table', { body: '# Heading\n\n| a |\n|---|\n| 1 |\n\n<script>alert(1)</script>' })))]));
        const html = out.files.find((f) => f.path === '/')!.content;
        expect(html.match(/<table/g)).toHaveLength(1);
        expect(html).not.toContain('>Heading<');
        expect(html).not.toContain('<script');
        expect(out.warnings.join('\n')).toContain('left out');
    });
    it('renderPreviewBlock never returns the built-in header or footer for a page block that has a builtin- id', () => {
        const b = makeBundle({ headerMenuId: 'MENU1' }, [makePage('P1', '/', 'Home', doc(block('builtin-header-logo', 'heading', { text: 'Mine', level: '2' })))], { menus });
        expect(renderPreviewBlock(b, 'P1', 'builtin-header-logo')).toContain('Mine');
    });
});

describe('invalid input builds in linear time', () => {
    it('a part with hundreds of errors, used on many pages, is validated once per build', () => {
        const bad: BundlePart = { id: 'BAD', kind: 'shared', document: doc(...Array.from({ length: 500 }, (_, i) => block(`x${i}`, 'richText', {}))) };
        const pages = Array.from({ length: 10 }, (_, p) => makePage(`P${p + 1}`, p === 0 ? '/' : `/p${p}`, 'P', doc(...Array.from({ length: 20 }, (_, k) => block(`s${k}`, 'shared', { part: 'BAD' })))));
        const hd: BundlePart = { id: 'HD', kind: 'header', document: doc(...Array.from({ length: 300 }, (_, i) => block(`h${i}`, 'richText', {}))) };
        const t0 = Date.now();
        const out = buildSite(withParts(pages, { header: 'HD' }, [bad, hd]));
        const ms = Date.now() - t0;
        expect(out.warnings.filter((w) => w.startsWith('Part BAD:'))).toHaveLength(500);
        expect(out.warnings.filter((w) => w.startsWith('Part HD:'))).toHaveLength(300);
        expect(ms).toBeLessThan(5000);
    });
});
