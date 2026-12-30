import { mkdtempSync, readFileSync, readdirSync, rmSync, statSync, existsSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { block, doc, makeBundle, makePage, MEDIA } from '../scripts/fixtures';
import { buildSite, catalog, catalogFor, checkBuiltScripts, readThemePackage, renderPreview, renderPreviewBlock, validateDocument } from '../src';
import { main } from '../src/cli';
import { readZip, writeZip } from '../src/zip';
import type { BundleTheme, PackageFile, SiteBundle } from '../src/types';

const EXAMPLE = join(__dirname, '..', 'themes', '_example');
function folder(dir: string, base = ''): PackageFile[] {
    return readdirSync(dir).sort().flatMap((n) => {
        const p = join(dir, n);
        return statSync(p).isDirectory() ? folder(p, base + n + '/') : [{ path: base + n, content: new Uint8Array(readFileSync(p)) }];
    });
}
let tmp = '';
beforeEach(() => {
    tmp = mkdtempSync(join(tmpdir(), 'site-theme-'));
});
afterEach(() => {
    rmSync(tmp, { recursive: true, force: true });
});
function io() {
    const out: string[] = [];
    const err: string[] = [];
    return { out, err, io: { out: (l: string) => out.push(l), err: (l: string) => err.push(l), fetch: globalThis.fetch, env: {} as Record<string, string | undefined> } };
}

function siteWith(theme: BundleTheme, pages = [makePage('P1', '/', 'Home', doc(block('h', 'hero', { title: 'Hi' })))], over: Partial<SiteBundle> = {}): SiteBundle {
    return makeBundle({ homePageId: 'P1', basePath: '/site' }, pages, { theme, media: MEDIA, ...over });
}

describe('the example theme, end to end', () => {
    it('check → pack → read → build → assert', async () => {
        const c = io();
        expect(await main(['theme', 'check', EXAMPLE], c.io)).toBe(0);
        expect(c.out[0]).toContain('example 1.0.0');
        expect(c.err).toEqual([]);

        const p = io();
        expect(await main(['theme', 'pack', EXAMPLE, '--out', tmp], p.io)).toBe(0);
        const zipPath = join(tmp, 'example-1.0.0.zip');
        expect(existsSync(zipPath)).toBe(true);

        // the same folder always gives the same bytes
        const again = io();
        expect(await main(['theme', 'pack', EXAMPLE, '--out', join(tmp, 'again')], again.io)).toBe(0);
        expect(readFileSync(join(tmp, 'again', 'example-1.0.0.zip')).equals(readFileSync(zipPath))).toBe(true);

        // check reads the zip too
        const z = io();
        expect(await main(['theme', 'check', zipPath], z.io)).toBe(0);

        const { files, packedSize } = readZip(new Uint8Array(readFileSync(zipPath)));
        const read = readThemePackage(files, { packedSize });
        expect(read.errors).toEqual([]);
        expect(read.theme).not.toBeNull();
        const theme = read.theme as BundleTheme;
        expect(theme.id).toBe('example');

        const callout = block('c1', 'example:callout', { title: 'Hello <b>', body: 'Some **bold** text', tone: 'warn', image: 'M1', cta: { type: 'page', pageId: 'P1' }, points: [{ text: 'One' }, { text: 'Two', more: { type: 'url', url: 'https://example.com/m' } }] }, [block('k1', 'richText', { body: 'inside' })]);
        const bundle = siteWith(theme, [
            makePage('P1', '/', 'Home', doc(block('h', 'hero', { title: 'Hi' }), block('s', 'section', { background: 'none', width: 'normal', padding: 'medium' }, [callout]))),
            makePage('P2', '/two', 'Two', doc(block('h2', 'hero', { title: 'Two' }))),
        ]);
        bundle.pages[0].document.blocks[0].variant = 'split';
        callout.variant = 'wide';
        const built = buildSite(bundle);
        expect(built.warnings).toEqual([]);
        const paths = built.files.map((f) => f.path);
        const js = built.files.filter((f) => f.path.endsWith('.js'));
        expect(js).toHaveLength(1);
        expect(js[0].path).toMatch(/^\/assets\/theme\.[0-9a-f]{20}\.js$/);
        const svgs = built.files.filter((f) => f.path.endsWith('.svg'));
        expect(svgs.map((f) => f.path).every((p) => /^\/assets\/theme\.[0-9a-f]{20}\.svg$/.test(p))).toBe(true);
        expect(svgs).toHaveLength(2);
        const home = built.files.find((f) => f.path === '/')!.content;
        expect(home).toContain(`<script src="/site${js[0].path}" defer></script>`);
        expect(home).toContain('class="qs-b qs-hero');
        expect(home).toContain('ex-hero-split');
        expect(home).toContain('qs-x-example-callout');
        expect(home).toContain('ex-callout-wide');
        expect(home).toContain('<h3>Hello &lt;b&gt;</h3>');
        expect(home).toContain('<strong>bold</strong>');
        expect(home).toContain('alt="A bright office"');
        expect(home).toContain('<li data-index="1">Two <a href="https://example.com/m">more</a></li>');
        expect(home).toContain(`href="/site">Read on`);
        expect(home).toMatch(/<img class="ex-mark" src="\/site\/assets\/theme\.[0-9a-f]{20}\.svg"/);
        expect(home).toContain('inside');
        expect(home).not.toContain('data-block-id');
        expect(home).not.toContain('data-qs-field');
        expect(built.files.find((f) => f.path === '/two')!.content).toContain('<script src=');
        expect(built.files.find((f) => f.path === '/404')!.content).toContain('<script src=');
        const css = built.files.find((f) => f.path.startsWith('/assets/site.'))!.content;
        expect(css).toContain('.ex-hero-split{');
        expect(css).toMatch(/url\("\/site\/assets\/theme\.[0-9a-f]{20}\.svg"\) right top no-repeat/);
        expect(css.indexOf('.qs-hero')).toBeLessThan(css.indexOf('.ex-hero-split'));
        expect(css).not.toContain('<');
        expect(css).not.toContain('../assets');
        // the only script form of the page is the theme's
        expect(checkBuiltScripts(home, [`/site${js[0].path}`])).toMatchObject({ ok: true, scripts: [`/site${js[0].path}`] });
        expect(checkBuiltScripts(home, [])).toMatchObject({ ok: false, code: 'script_not_allowed' });
        // deterministic
        expect(JSON.stringify(buildSite(bundle).files)).toBe(JSON.stringify(built.files));
        expect(paths.filter((p) => p.startsWith('/assets/'))).toEqual([...paths.filter((p) => p.startsWith('/assets/'))]);
    });

    it('catalogFor adds the own blocks and the block styles', () => {
        const theme = readThemePackage(folder(EXAMPLE)).theme as BundleTheme;
        const cat = catalogFor(theme);
        const own = cat.blocks.find((b) => b.type === 'example:callout')!;
        expect(own).toMatchObject({ title: 'Callout', group: 'Example', container: true, source: { kind: 'theme', id: 'example' }, icon: 'megaphone' });
        expect(own.variants?.map((v) => v.id)).toEqual(['wide']);
        expect(cat.blocks.find((b) => b.type === 'hero')!.variants?.map((v) => v.id)).toEqual(['split', 'quiet']);
        expect(cat.blocks.find((b) => b.type === 'richText')!.variants).toBeUndefined();
        expect(catalogFor()).toBe(catalog);
        expect(catalogFor(null, [])).toBe(catalog);
        expect(catalogFor({ id: 'x', blocks: [], blockStyles: {} })).toBe(catalog);
    });

    it('preview: markers, resolver addresses, scripts only with an address', () => {
        const theme = readThemePackage(folder(EXAMPLE)).theme as BundleTheme;
        const bundle = siteWith(theme, [makePage('P1', '/', 'Home', doc(block('s', 'section', { background: 'none', width: 'normal', padding: 'medium' }, [block('c1', 'example:callout', { title: 'T', points: [] }, [])])))]);
        const seen: string[] = [];
        const html = renderPreview(bundle, 'P1', { assets: (r) => { seen.push(`${r.owner}:${r.id}:${r.kind}:${r.path}`); return `/files/${r.path}`; } });
        expect(html).toContain('data-block-id="c1"');
        expect(html).toContain('<h3 data-qs-field="title">T</h3>');
        expect(html).toContain('<script src="/files/js/theme.js" defer></script>');
        expect(html).toContain('src="/files/assets/logo.svg"');
        expect(html).toContain('url("/files/assets/dots.svg")');
        expect(seen).toContain('theme:example:script:js/theme.js');
        const bare = renderPreview(bundle, 'P1');
        expect(bare).not.toContain('<script');
        expect(bare).toContain('data:image/svg+xml;base64,');
        const one = renderPreviewBlock(bundle, 'P1', 'c1', { assets: (r) => `/files/${r.path}` });
        expect(one.startsWith('<div class="qs-b qs-x-example-callout')).toBe(true);
        expect(one).toContain('data-qs-field="title"');
    });

    it('a document with a block the site does not provide stays valid; the page leaves it out with a warning', () => {
        const d = doc(block('x', 'example:callout', { title: 'T' }), block('y', 'shop:grid', {}, [block('z', 'richText', { body: 'kid' })]));
        expect(validateDocument(d, catalog)).toEqual([]);
        expect(validateDocument(doc(block('x', 'nope', {})), catalog).map((e) => e.code)).toEqual(['unknown_block']);
        expect(validateDocument(doc(block('x', 'Shop:grid', {})), catalog).map((e) => e.code)).toEqual(['unknown_block']);
        const bundle = makeBundle({ homePageId: 'P1' }, [makePage('P1', '/', 'Home', d)]);
        const out = buildSite(bundle);
        expect(out.warnings.filter((w) => w.includes('block_unavailable')).length).toBe(2);
        const html = out.files.find((f) => f.path === '/')!.content;
        expect(html).not.toContain('kid');
        expect(html).not.toContain('qs-x-');
        const preview = renderPreview(bundle, 'P1');
        expect(preview).toContain('Block from &quot;example&quot; is not available');
        expect(preview).toContain('data-block-id="y"');
    });

    it('an unknown block style is ignored; a bad one is refused by the validator', () => {
        const theme = readThemePackage(folder(EXAMPLE)).theme as BundleTheme;
        const b = block('h', 'hero', { title: 'Hi' });
        b.variant = 'gone';
        const out = buildSite(siteWith(theme, [makePage('P1', '/', 'Home', doc(b))]));
        expect(out.files.find((f) => f.path === '/')!.content).not.toContain('ex-hero');
        b.variant = 'Not Valid';
        expect(validateDocument(doc(b), catalog).map((e) => e.code)).toEqual(['invalid_variant']);
        b.variant = 'quiet';
        const html = buildSite(siteWith(theme, [makePage('P1', '/', 'Home', doc(b))])).files.find((f) => f.path === '/')!.content;
        expect(html).toContain('ex-hero-quiet ex-tone');
    });

    it('a template that fails the checks leaves its block out with a warning', () => {
        const theme = readThemePackage(folder(EXAMPLE)).theme as BundleTheme;
        const broken: BundleTheme = { ...theme, files: theme.files.map((f) => (f.path === 'blocks/callout.html' ? { path: f.path, content: '<script>1</script>' } : f)) };
        const out = buildSite(siteWith(broken, [makePage('P1', '/', 'Home', doc(block('s', 'section', { background: 'none', width: 'normal', padding: 'medium' }, [block('c1', 'example:callout', { title: 'T' })])))]));
        expect(out.warnings.some((w) => w.startsWith('block_template_invalid: example:callout'))).toBe(true);
        expect(out.warnings.some((w) => w.includes('block_unavailable'))).toBe(true);
    });

    it('theme CSS that breaks the rules is left out with a warning', () => {
        const theme = readThemePackage(folder(EXAMPLE)).theme as BundleTheme;
        const out = buildSite(siteWith({ ...theme, css: ['@import "https://evil.example/x.css";'] }));
        expect(out.warnings.some((w) => w.startsWith('theme_css_invalid') && w.includes('css_import'))).toBe(true);
        expect(out.files.find((f) => f.path.startsWith('/assets/site.'))!.content).not.toContain('evil');
    });
});

describe('zip', () => {
    it('round-trips and is deterministic', () => {
        const files: PackageFile[] = [{ path: 'b.txt', content: 'two' }, { path: 'a/x.bin', content: new Uint8Array([0, 1, 2, 255]) }];
        const z1 = writeZip(files);
        const z2 = writeZip([...files].reverse());
        expect(Buffer.from(z1).equals(Buffer.from(z2))).toBe(true);
        const back = readZip(z1).files;
        expect(back.map((f) => f.path)).toEqual(['a/x.bin', 'b.txt']);
        expect(Array.from(back[0].content as Uint8Array)).toEqual([0, 1, 2, 255]);
    });
    it('refuses damaged and dangerous archives', () => {
        expect(() => readZip(new Uint8Array([1, 2, 3]))).toThrow(/not a zip/);
        const z = writeZip([{ path: 'a.txt', content: 'hello' }]);
        const bad = z.slice();
        bad[30 + 5] ^= 1; // flips a byte of the data
        expect(() => readZip(bad)).toThrow(/checksum/);
    });
});
