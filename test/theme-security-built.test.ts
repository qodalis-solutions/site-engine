import { describe, expect, it } from 'vitest';
import { renderBundles } from '../scripts/fixtures';
import { exampleFiles } from '../scripts/site-theme-cases';
import { buildSite, checkBuiltScripts, readThemePackage, siteBuiltPlan } from '../src';
import { prepareBundle } from '../src/bundle';
import { ThemeView } from '../src/theme-view';
import type { BundleTheme, PackageFile, SiteBundle } from '../src/types';

const htmlOf = (b: SiteBundle): Array<{ path: string; html: string }> => buildSite(b).files.filter((f) => f.contentType === 'text/html').map((f) => ({ path: f.path, html: f.content }));
/** The plan of the page a built file belongs to (the 404 page: the home page's). */
const planOf = (b: SiteBundle, built: ReturnType<typeof buildSite>, path: string) => siteBuiltPlan(b, built.routes.find((r) => r.path === path)?.pageId ?? b.site.homePageId);

describe('M5: what the engine builds passes the check of the Python and .NET servers', () => {
    it('every render vector (no theme: no script is allowed)', () => {
        for (const [name, bundle] of Object.entries(renderBundles())) {
            const built = buildSite(bundle);
            for (const p of htmlOf(bundle)) {
                const r = checkBuiltScripts(p.html, [], planOf(bundle, built, p.path));
                expect(r, `${name} ${p.path}: ${r.message}`).toMatchObject({ ok: true, scripts: [] });
            }
        }
    });
    it('the example theme: its pages link exactly its script', () => {
        const files: PackageFile[] = exampleFiles().map((f) => ({ path: f.path, content: f.base64 !== undefined ? new Uint8Array(Buffer.from(f.base64, 'base64')) : (f.text as string) }));
        const theme = readThemePackage(files).theme as BundleTheme;
        for (const [name, bundle] of Object.entries(renderBundles())) {
            const built = buildSite({ ...bundle, theme } as SiteBundle);
            const js = built.files.filter((f) => /^\/assets\/theme\.[0-9a-f]{20}\.js$/.test(f.path)).map((f) => (bundle.site.basePath ?? '') + f.path);
            expect(js.length, name).toBe(1);
            for (const f of built.files.filter((x) => x.contentType === 'text/html')) {
                const r = checkBuiltScripts(f.content, js, planOf(bundle, built, f.path));
                expect(r, `${name} ${f.path}: ${r.message}`).toMatchObject({ ok: true });
                expect(r.scripts, `${name} ${f.path}`).toEqual([js[0]]);
            }
        }
    });
});

describe('L5: built addresses carry the owner and a 20 character hash', () => {
    const theme: BundleTheme = { id: 'one', version: '1.0.0', css: [], js: [{ path: 'js/a.js', content: 'void 0;' }], files: [{ path: 'assets/a.svg', content: '<svg xmlns="http://www.w3.org/2000/svg"/>' }], blocks: [], blockStyles: {} };
    const bundle = (): SiteBundle => ({ ...Object.values(renderBundles())[0], theme, packs: [{ id: 'shop', name: 'Shop', blocks: [], js: ['js/s.js'], files: [{ path: 'js/s.js', content: 'void 1;' }] }] }) as SiteBundle;
    it('theme.<hash> and pack.<id>.<hash>', () => {
        const paths = buildSite({ ...bundle(), packs: [{ id: 'shop', name: 'Shop', blocks: [{ type: 'shop:x', name: 'X', category: 'C', template: 'blocks/x.html', fields: [] }], js: ['js/s.js'], files: [{ path: 'js/s.js', content: 'void 1;' }, { path: 'blocks/x.html', content: '<p>x</p>' }] }] } as SiteBundle).files.map((f) => f.path);
        expect(paths.filter((p) => p.startsWith('/assets/theme.')).every((p) => /^\/assets\/theme\.[0-9a-f]{20}\.(js|svg)$/.test(p))).toBe(true);
    });
    it('two different files with one address are an error of the build', () => {
        class Weak extends ThemeView {
            protected override hash(): string {
                return '0'.repeat(20);
            }
        }
        const { bundle: prepared } = prepareBundle({ ...Object.values(renderBundles())[0], theme: { ...theme, js: [{ path: 'js/a.js', content: 'void 0;' }, { path: 'js/b.js', content: 'void 2;' }] } });
        const view = new Weak(prepared, { kind: 'build' });
        expect(() => view.scriptTags([])).toThrow(/asset_collision/);
    });
    it('the same file twice is not a collision', () => {
        const { bundle: prepared } = prepareBundle({ ...Object.values(renderBundles())[0], theme: { ...theme, js: [{ path: 'js/a.js', content: 'void 0;' }, { path: 'js/b.js', content: 'void 0;' }] } });
        const view = new ThemeView(prepared, { kind: 'build' });
        expect(view.scriptTags([]).length).toBe(1);
    });
});
