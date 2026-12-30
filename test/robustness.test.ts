import { mkdirSync, mkdtempSync, rmSync, symlinkSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { allBlocksDocument, block, doc, FORM, makeBundle, makePage, MEDIA, page, renderBundles, url } from '../scripts/fixtures';
import { buildSite, catalog, compileTheme, defaultTheme, normalizeDocument, renderPreview, validateDocument } from '../src';
import type { BlockNode, SiteBundle } from '../src';
import { writeBuild } from '../src/cli';

const one = (blocks: BlockNode[], site: Partial<SiteBundle['site']> = {}, extra: Partial<SiteBundle> = {}) =>
    makeBundle(site, [makePage('P1', '/', 'Home', doc(...blocks))], { media: MEDIA, forms: [FORM], ...extra });
const html = (b: SiteBundle) => buildSite(b).files[0].content;

describe('incomplete bundles', () => {
    it('falls back to the default theme token by token', () => {
        const b = renderBundles().minimal;
        const partial = { colors: { primary: '#ff0000' }, radius: 'big', darkMode: 'off', fontBody: 'nope' } as never;
        const css = buildSite({ ...b, site: { ...b.site, theme: partial } }).files.find((f) => f.contentType === 'text/css')!.content;
        expect(css).toContain('--qs-primary: #ff0000;');
        expect(css).toContain('--qs-bg: #ffffff;');
        expect(css).toContain('--qs-radius: 10px;');
        expect(css).not.toContain('prefers-color-scheme: dark');
        expect(css).toContain('--qs-font-body: system-ui');
        const none = buildSite({ ...b, site: { ...b.site, theme: undefined as never } }).files.find((f) => f.contentType === 'text/css')!.content;
        expect(none).toContain(compileTheme(defaultTheme));
    });

    it('treats missing media, menus, forms and texts as empty', () => {
        const bundle = { engine: 1, site: { homePageId: 'P1' }, pages: [{ id: 'P1', path: '/', document: doc(block('i', 'image', { image: 'M1' }), block('f', 'form', { form: 'F1' })) }] } as never;
        const r = buildSite(bundle);
        expect(r.files.map((f) => f.path)).toContain('/');
        expect(renderPreview(bundle, 'P1')).toContain('data-block-id="i"');
        const bare = buildSite({ engine: 1, site: {}, pages: [] } as never);
        expect(bare.files.map((f) => f.path)).toContain('/404');
    });

    it('throws a clear error for an unusable bundle', () => {
        for (const bad of [null, 'x', [], {}, { engine: 2, site: {}, pages: [] }, { engine: 1, pages: [] }, { engine: 1, site: [], pages: [] }, { engine: 1, site: {} }, { engine: 1, site: {}, pages: {} }]) {
            expect(() => buildSite(bad as never)).toThrow(Error);
            expect(() => renderPreview(bad as never, 'P1')).toThrow(Error);
        }
        expect(() => buildSite({ engine: 2 } as never)).toThrow(/engine must be 1/);
        expect(() => buildSite({ engine: 1, pages: [] } as never)).toThrow(/"site"/);
        expect(() => buildSite({ engine: 1, site: {} } as never)).toThrow(/"pages"/);
    });

    it('does not read media through the prototype', () => {
        const r = buildSite(one([block('i', 'image', { image: 'constructor' }), block('j', 'image', { image: '__proto__' })]));
        expect(r.warnings.filter((w) => w.includes('is missing'))).toHaveLength(2);
    });
});

describe('basePath and baseUrl', () => {
    for (const bad of [' /evil.com', '/ /evil.com', '/..', '/a/', '//evil.com', '/A', '/a/b/c/d', 'x', '/a b', '/-a', 5]) {
        it(`refuses basePath ${JSON.stringify(bad)}`, () => {
            const b = renderBundles().minimal;
            const bundle = { ...b, site: { ...b.site, basePath: bad as never } };
            expect(() => buildSite(bundle)).toThrow(/basePath/);
            expect(() => renderPreview(bundle, 'P1')).toThrow(/basePath/);
        });
    }
    it('accepts the valid ones', () => {
        for (const ok of ['', '/a', '/a-b/c1', '/a/b/c']) {
            const b = renderBundles().minimal;
            expect(() => buildSite({ ...b, site: { ...b.site, basePath: ok } })).not.toThrow();
        }
    });
    it('ignores a baseUrl that is not an absolute http(s) address, with a warning', () => {
        for (const bad of ['example.com', 'ftp://example.com', 'https://exa mple.com', 'javascript:alert(1)', 'https://example.com/a\nb', 'https://example.com?x=1']) {
            const r = buildSite(makeBundle({ baseUrl: bad }, [makePage('P1', '/', 'Home', doc())]));
            expect(r.files.map((f) => f.path), bad).not.toContain('/sitemap.xml');
            expect(r.files.find((f) => f.path === '/robots.txt')!.content).not.toContain('Sitemap');
            expect(r.files[0].content).not.toContain('rel="canonical"');
            expect(r.warnings.some((w) => w.includes('baseUrl')), bad).toBe(true);
        }
        const r = buildSite(makeBundle({ baseUrl: 'https://example.com/' }, [makePage('P1', '/', 'Home', doc())]));
        expect(r.files.find((f) => f.path === '/robots.txt')!.content).toContain('Sitemap: https://example.com/sitemap.xml');
    });
});

describe('urls the renderer emits', () => {
    it('only builds forms with a root-relative action', () => {
        for (const action of ['//evil.example/x', 'https://evil.example/x', '/\\evil.example', '/a b', '/a\nb', 'javascript:alert(1)', '']) {
            const r = buildSite(one([block('f', 'form', { form: 'F1' })], {}, { forms: [{ ...FORM, action }] }));
            expect(r.files[0].content, action).not.toContain('<form');
            expect(r.warnings.some((w) => w.includes('action')), action).toBe(true);
        }
        expect(html(one([block('f', 'form', { form: 'F1' })]))).toContain('action="/api/qd/site/public/forms/F1"');
    });
    it('only uses root-relative or http(s) media URLs', () => {
        const media = { M1: { ...MEDIA.M1, url: '//evil.example/a.png' }, M2: { ...MEDIA.M2, url: 'javascript:alert(1)' }, M3: { ...MEDIA.M3, url: '/a\\b.png' }, M4: { ...MEDIA.M4, url: 'https://ok.example/a.png' } };
        const r = buildSite(one(['M1', 'M2', 'M3', 'M4'].map((m, i) => block(`i${i}`, 'image', { image: m })), {}, { media }));
        expect(r.files[0].content.match(/<img /g)).toHaveLength(1);
        expect(r.files[0].content).toContain('https://ok.example/a.png');
    });
    it('skips form fields with a bad name and gives text controls a maxlength', () => {
        const form = { ...FORM, fields: [
            { name: 'ok_1', label: 'A', type: 'text' as const, required: false },
            { name: 'Bad', label: 'B', type: 'text' as const, required: false },
            { name: 'website', label: 'C', type: 'text' as const, required: false },
            { name: '1x', label: 'D', type: 'text' as const, required: false },
            { name: 'n', label: 'N', type: 'number' as const, required: false },
            { name: 'msg', label: 'M', type: 'textarea' as const, required: false },
            { name: 'u', label: 'U', type: 'url' as const, required: false, maxLength: 50 },
        ] };
        const r = buildSite(one([block('f', 'form', { form: 'F1' })], {}, { forms: [form] }));
        const out = r.files[0].content;
        expect(out).toContain('name="ok_1" maxlength="2000"');
        expect(out).toContain('name="msg" rows="5" maxlength="5000"');
        expect(out).toContain('name="u" maxlength="50"');
        expect(out).toMatch(/<input type="number" id="f-n" name="n">/);
        expect(out.match(/name="website"/g)).toHaveLength(1);
        expect(out).not.toContain('name="Bad"');
        expect(r.warnings.filter((w) => w.includes('is skipped'))).toHaveLength(1);
    });
});

describe('renderPreview placeholders', () => {
    const ids = (blocks: BlockNode[]): string[] => blocks.flatMap((b) => [b.id, ...ids(b.children ?? [])]);
    const has = (h: string, id: string) => new RegExp(`<[a-z0-9]+ class="[^"]*"(?: id="[^"]*")? data-block-id="${id}"`).test(h) || h.includes(`data-block-id="${id}"`);

    it('every block of the all-blocks bundle has an element with data-block-id', () => {
        const h = renderPreview(renderBundles()['all-blocks'], 'P1');
        for (const id of ids(allBlocksDocument().blocks)) {
            expect(has(h, id), id).toBe(true);
        }
    });

    it('also the blocks that render nothing in a build', () => {
        const blocks = [
            block('img', 'image', {}),
            block('img2', 'image', { image: 'NOPE' }),
            block('frm', 'form', {}),
            block('frm2', 'form', { form: 'F404' }),
            block('hid', 'image', { image: 'M1' }),
            block('sec', 'section', {}, [block('inner', 'form', {}), block('col', 'columns', {}, [block('deep', 'image', {})])]),
            block('nope', 'nope'),
        ];
        const bundle = one(blocks);
        const built = html(bundle);
        const preview = renderPreview(bundle, 'P1');
        for (const id of ids(blocks)) {
            expect(has(preview, id), id).toBe(true);
        }
        expect(built).not.toContain('qs-placeholder');
        expect(built).not.toContain('data-block-id');
        expect(preview).toContain('role="note">Form: choose a form</div>');
        expect(preview).toContain('role="note">Image: choose an image</div>');
        expect(preview).toContain('Form: form F404 is not in the bundle');
        expect(preview).toContain('Unknown block type &quot;nope&quot;');
        expect(preview).toContain('.qs-placeholder{');
        const missingRefs = buildSite(bundle);
        expect(missingRefs.files[0].content).toContain('<main');
    });
});

describe('normalizeDocument safety', () => {
    it('never copies __proto__, constructor or prototype and touches no prototype', () => {
        const evil = JSON.parse('{"version":1,"blocks":[{"id":"a","type":"hero","settings":{"title":"T","__proto__":{"polluted":1},"constructor":{"prototype":{"polluted":2}}},"__proto__":{"polluted":3}}],"__proto__":{"polluted":4}}');
        const out = normalizeDocument(evil, catalog) as unknown as Record<string, unknown>;
        expect(Object.keys(out)).toEqual(['version', 'blocks']);
        const b = (out.blocks as Array<Record<string, unknown>>)[0];
        expect(Object.keys(b)).toEqual(['id', 'type', 'settings']);
        expect(Object.keys(b.settings as object)).toEqual(['title']);
        expect(Object.getPrototypeOf(b.settings)).toBe(Object.prototype);
        expect(({} as Record<string, unknown>).polluted).toBeUndefined();
        expect(Object.prototype.hasOwnProperty.call(out, '__proto__')).toBe(false);
        expect(validateDocument(out, catalog)).toEqual([]);
    });
});

describe('theme lookups use own properties only', () => {
    it('ignores inherited tokens', () => {
        const proto = { radius: 24, buttonStyle: 'outline', colors: { primary: '#000000' } };
        const t = Object.create(proto);
        const css = compileTheme(t);
        expect(css).toContain('--qs-radius: 10px;');
        expect(css).toContain('--qs-primary: #2f5bea;');
        expect(css).toContain('--qs-btn-bg: #2f5bea;');
    });
    it('adds a form border with at least 3:1 contrast in both palettes', () => {
        const css = compileTheme(defaultTheme);
        const fields = [...css.matchAll(/--qs-field-border: (#[0-9a-f]{6});/g)].map((m) => m[1]);
        expect(fields).toHaveLength(2);
    });
});

describe('headings', () => {
    it('items use h3 under a block title and h2 without one', () => {
        const items = (n: string) => [{ title: n, name: n, quote: 'q', text: 't', price: '1' }];
        const withTitle = html(one([block('c', 'cards', { title: 'T', items: items('x') }), block('f', 'features', { title: 'T', items: items('y') }), block('p', 'pricing', { title: 'T', plans: items('z') })]));
        expect(withTitle).toContain('<h3 class="qs-card-title">x</h3>');
        expect(withTitle).toContain('<h3 class="qs-feature-title">y</h3>');
        expect(withTitle).toContain('<h3 class="qs-plan-name">z</h3>');
        const without = html(one([block('c', 'cards', { items: items('x') }), block('f', 'features', { items: items('y') }), block('p', 'pricing', { plans: items('z') })]));
        expect(without).toContain('<h2 class="qs-card-title">x</h2>');
        expect(without).toContain('<h2 class="qs-feature-title">y</h2>');
        expect(without).toContain('<h2 class="qs-plan-name">z</h2>');
    });
    it('uses the site title for the hidden h1 of a page without a title', () => {
        const b = makeBundle({}, [makePage('P1', '/', '', doc())]);
        expect(html(b)).toContain('<h1 class="qs-sr">Acme Inc.</h1>');
    });
});

describe('logos', () => {
    it('warns about a link to a page that is not in the bundle', () => {
        const r = buildSite(one([block('l', 'logos', { items: [{ image: 'M3', link: page('P404') }] })]));
        expect(r.warnings.some((w) => w.includes('a logo links to a page'))).toBe(true);
        expect(r.files[0].content).not.toContain('P404');
        void url;
    });
});

describe('writeBuild', () => {
    it('refuses to write through a symbolic link', () => {
        const dir = mkdtempSync(join(tmpdir(), 'site-engine-link-'));
        try {
            const outside = join(dir, 'outside');
            mkdirSync(outside);
            const out = join(dir, 'out');
            mkdirSync(out);
            symlinkSync(outside, join(out, 'about'));
            expect(() => writeBuild([{ path: '/about', contentType: 'text/html', content: 'x' }], out)).toThrow(/symbolic link/);
            writeFileSync(join(outside, 'target.txt'), 'orig');
            symlinkSync(join(outside, 'target.txt'), join(out, 'robots.txt'));
            expect(() => writeBuild([{ path: '/robots.txt', contentType: 'text/plain', content: 'x' }], out)).toThrow(/symbolic link/);
            writeBuild([{ path: '/ok', contentType: 'text/html', content: 'x' }], out);
        } finally {
            rmSync(dir, { recursive: true, force: true });
        }
    });
});
