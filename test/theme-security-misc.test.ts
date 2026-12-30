import { existsSync, mkdirSync, mkdtempSync, rmSync, symlinkSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { block, doc, makeBundle, makePage } from '../scripts/fixtures';
import { exampleFiles } from '../scripts/site-theme-cases';
import { buildSite, previewCsp, renderPreview, renderPreviewDocument } from '../src';
import { prepareBundle } from '../src/bundle';
import { main } from '../src/cli';
import { ThemeView } from '../src/theme-view';
import type { BundleTheme } from '../src/types';

let tmp = '';
beforeEach(() => {
    tmp = mkdtempSync(join(tmpdir(), 'site-sec-'));
});
afterEach(() => rmSync(tmp, { recursive: true, force: true }));
const cio = () => {
    const out: string[] = [];
    const err: string[] = [];
    return { out, err, io: { out: (l: string) => out.push(l), err: (l: string) => err.push(l), fetch: globalThis.fetch, env: {} as Record<string, string | undefined> } };
};
const copyExample = (dir: string): void => {
    for (const f of exampleFiles()) {
        const p = join(dir, f.path);
        mkdirSync(join(p, '..'), { recursive: true });
        writeFileSync(p, f.base64 !== undefined ? Buffer.from(f.base64, 'base64') : (f.text as string));
    }
};

describe('L10: theme check and pack on a working folder', () => {
    it('skip dot-entries, node_modules and zips, and say so', async () => {
        const dir = join(tmp, 'work');
        copyExample(dir);
        mkdirSync(join(dir, '.git', 'objects'), { recursive: true });
        writeFileSync(join(dir, '.git', 'objects', 'x'), 'x');
        writeFileSync(join(dir, '.DS_Store'), 'x');
        writeFileSync(join(dir, '.gitignore'), 'x');
        mkdirSync(join(dir, 'node_modules', 'a'), { recursive: true });
        writeFileSync(join(dir, 'node_modules', 'a', 'index.js'), 'x');
        writeFileSync(join(dir, 'example-1.0.0.zip'), 'not a zip');
        symlinkSync('/etc', join(dir, '.link'));
        const c = cio();
        expect(await main(['theme', 'check', dir], c.io)).toBe(0);
        const note = c.err.find((l) => l.startsWith('note: skipped'))!;
        expect(note).toContain('.git/');
        expect(note).toContain('.DS_Store');
        expect(note).toContain('node_modules/');
        expect(note).toContain('example-1.0.0.zip');
        const p = cio();
        expect(await main(['theme', 'pack', dir, '--out', join(tmp, 'out')], p.io)).toBe(0);
        expect(existsSync(join(tmp, 'out', 'example-1.0.0.zip'))).toBe(true);
        // a symbolic link that is not hidden is still refused
        symlinkSync('/etc', join(dir, 'assets', 'link'));
        const d = cio();
        expect(await main(['theme', 'check', dir], d.io)).toBe(1);
    });
});

describe('L3 / L4: defence in depth in the bundle and the view', () => {
    const theme = (over: Partial<BundleTheme>): BundleTheme => ({ id: 'one', version: '1.0.0', css: [], js: [], files: [], blocks: [], blockStyles: {}, ...over });
    const bundle = (t: BundleTheme) => makeBundle({ homePageId: 'P1', basePath: '/site' }, [makePage('P1', '/', 'Home', doc(block('h', 'hero', { title: 'Hi' })))], { theme: t });
    it('a script path that is not js/<name>.js is left out with a warning', () => {
        for (const path of ['../../api/x', 'js/../x.js', '/js/a.js', 'js/a.js/', 'x.js', 'js/A.js', 'js/a.txt']) {
            const { bundle: b, warnings } = prepareBundle(bundle(theme({ js: [{ path, content: 'void 0;' }] })));
            expect(b.theme!.js, path).toEqual([]);
            expect(warnings.join('\n'), path).toContain('theme_invalid');
            const preview = renderPreview(bundle(theme({ js: [{ path, content: 'void 0;' }] })), 'P1', { assets: (ref) => `/x/${ref.path}` });
            expect(preview, path).not.toContain('<script');
        }
        const ok = renderPreview(bundle(theme({ js: [{ path: 'js/app.js', content: 'void 0;' }] })), 'P1', { assets: (ref) => `/x/${ref.path}` });
        expect(ok).toContain('<script src="/x/js/app.js" defer></script>');
    });
    it('a font with a weight or style that is not valid never reaches the stylesheet', () => {
        const { bundle: b } = prepareBundle(bundle(theme({ files: [{ path: 'fonts/f.woff2', content: new Uint8Array([0x77, 0x4f, 0x46, 0x32, 0, 0]) }] })));
        const view = new ThemeView({ ...b, theme: { ...b.theme!, fonts: [{ family: 'F', file: 'fonts/f.woff2', weight: '400;}body{display:none', style: 'normal' }, { family: 'G"}', file: 'fonts/f.woff2', weight: '400', style: 'normal' }, { family: 'H', file: 'fonts/f.woff2', weight: '400', style: 'oblique' as 'normal' }, { family: 'Ok', file: 'fonts/f.woff2', weight: '400 700', style: 'italic' }] } }, { kind: 'build' });
        const css = view.themeCss();
        expect(css).not.toContain('display:none');
        expect(css).toContain('font-family:"Ok"');
        expect(css.match(/@font-face/g)!.length).toBe(1);
        expect(view.warnings.filter((w) => w.includes('not valid')).length).toBe(3);
    });
});

describe('the built site of a theme is the same as before for a bundle without one', () => {
    it('builds without a theme', () => {
        expect(buildSite(makeBundle({ homePageId: 'P1' }, [makePage('P1', '/', 'Home', doc(block('h', 'hero', { title: 'Hi' })))])).files.some((f) => f.path.startsWith('/assets/theme.'))).toBe(false);
    });
});

describe('the CSS of a pack only goes to the pages that use it (the contract wins over the review\'s reading of the code)', () => {
    it('a file of its own, linked by the pages that use one of its blocks', () => {
        const pack = { id: 'shop', name: 'Shop', blocks: [{ type: 'shop:grid', name: 'Grid', category: 'Shop', template: 'blocks/grid.html', fields: [{ name: 'title', label: 'Title', type: 'string' as const }] }], css: ['css/shop.css'], files: [{ path: 'blocks/grid.html', content: '<h2>{{title}}</h2>' }, { path: 'css/shop.css', content: '.shop-x{color:red}' }] };
        const b = makeBundle({ homePageId: 'P1', basePath: '/site' }, [makePage('P1', '/', 'Home', doc(block('g', 'shop:grid', { title: 'T' }))), makePage('P2', '/about', 'About', doc(block('h', 'hero', { title: 'Hi' })))], { packs: [pack] });
        const out = buildSite(b);
        const css = out.files.filter((f) => /^\/assets\/pack\.shop\.[0-9a-f]{20}\.css$/.test(f.path));
        expect(css.length).toBe(1);
        expect(css[0].content).toBe('.shop-x{color:red}\n');
        expect(out.files.find((f) => f.path.startsWith('/assets/site.'))!.content).not.toContain('shop-x');
        expect(out.files.find((f) => f.path === '/')!.content).toContain(`href="/site${css[0].path}"`);
        expect(out.files.find((f) => f.path === '/about')!.content).not.toContain('pack.shop');
    });
});

describe('L7: the preview comes with its policy', () => {
    it('renderPreviewDocument gives html and the Content-Security-Policy of the frame', () => {
        const b = makeBundle({ homePageId: 'P1' }, [makePage('P1', '/', 'Home', doc(block('h', 'hero', { title: 'Hi' })))], { theme: { id: 'one', version: '1.0.0', css: [], js: [{ path: 'js/a.js', content: 'void 0;' }], files: [], blocks: [], blockStyles: {} } });
        const withAssets = renderPreviewDocument(b, 'P1', { assets: (ref) => `https://cdn.example/${ref.path}` });
        expect(withAssets.html).toBe(renderPreview(b, 'P1', { assets: (ref) => `https://cdn.example/${ref.path}` }));
        expect(withAssets.csp).toContain("script-src https://cdn.example/js/a.js;");
        expect(withAssets.csp).toContain("default-src 'none'");
        expect(withAssets.csp).toContain("base-uri 'none'");
        expect(withAssets.csp).toContain("connect-src 'none'");
        expect(withAssets.csp).toContain("form-action 'none'");
        expect(renderPreviewDocument(b, 'P1', { assets: (ref) => `/api/x/${ref.path}` }).csp).toContain("script-src 'self';");
        expect(renderPreviewDocument(b, 'P1').csp).toContain("script-src 'none';");
        expect(previewCsp([])).not.toContain('unsafe-eval');
    });
});
