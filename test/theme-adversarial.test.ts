import { mkdtempSync, rmSync, writeFileSync, mkdirSync, symlinkSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { block, doc, makeBundle, makePage } from '../scripts/fixtures';
import { buildSite, checkBlockPack, checkBuiltScripts, readThemePackage, renderPreview } from '../src';
import { main } from '../src/cli';
import { crc32, readZip, writeZip } from '../src/zip';
import type { BlockPack } from '../src/types';

let tmp = '';
beforeEach(() => {
    tmp = mkdtempSync(join(tmpdir(), 'site-adv-'));
});
afterEach(() => rmSync(tmp, { recursive: true, force: true }));
const cio = () => {
    const out: string[] = [];
    const err: string[] = [];
    return { out, err, io: { out: (l: string) => out.push(l), err: (l: string) => err.push(l), fetch: globalThis.fetch, env: {} as Record<string, string | undefined> } };
};

const shop = (over: Partial<BlockPack> = {}): BlockPack => ({
    id: 'shop',
    name: 'Shop',
    blocks: [{ type: 'shop:grid', name: 'Grid', category: 'Shop', template: 'blocks/grid.html', fields: [{ name: 'title', label: 'Title', type: 'string' }] }],
    css: ['css/shop.css'],
    js: ['js/shop.js'],
    files: [
        { path: 'blocks/grid.html', content: '<section class="grid"><h2>{{title}}</h2></section>' },
        { path: 'css/shop.css', content: '.grid{display:grid}' },
        { path: 'js/shop.js', content: 'void 0;' },
    ],
    ...over,
});

describe('block packs', () => {
    it('are checked like a theme', () => {
        expect(checkBlockPack(shop()).errors).toEqual([]);
        const bad = shop({ files: [{ path: 'blocks/grid.html', content: '<script>x</script>' }, { path: 'css/shop.css', content: '@import "x";' }, { path: 'js/shop.js', content: '' }] });
        const codes = checkBlockPack(bad).errors.map((e) => e.code);
        expect(codes).toContain('forbidden_element');
        expect(codes).toContain('css_import');
        expect(checkBlockPack(shop({ id: 'Shop!' })).errors[0].code).toBe('invalid_id');
        expect(checkBlockPack(shop({ files: [{ path: '../x.css', content: '' }] })).errors.some((e) => e.code === 'invalid_path')).toBe(true);
        const other = shop();
        other.blocks[0].type = 'other:grid';
        expect(checkBlockPack(other).errors.map((e) => e.code)).toContain('invalid_block_type');
    });

    it('build: the CSS and script of a pack only where a page uses it', () => {
        const pages = [
            makePage('P1', '/', 'Home', doc(block('a', 'shop:grid', { title: 'Shelf' }))),
            makePage('P2', '/two', 'Two', doc(block('b', 'hero', { title: 'Two' }))),
        ];
        const bundle = makeBundle({ homePageId: 'P1' }, pages, { packs: [shop()] });
        const out = buildSite(bundle);
        expect(out.warnings).toEqual([]);
        const js = out.files.filter((f) => f.path.startsWith('/assets/pack.shop.') && f.path.endsWith('.js'));
        expect(js).toHaveLength(1);
        expect(out.files.find((f) => f.path === '/')!.content).toContain(`<script src="${js[0].path}" defer></script>`);
        expect(out.files.find((f) => f.path === '/')!.content).toContain('<h2>Shelf</h2>');
        expect(out.files.find((f) => f.path === '/two')!.content).not.toContain('<script');
        expect(out.files.find((f) => f.path === '/404')!.content).not.toContain('<script');
        const packCss = out.files.find((f) => /^\/assets\/pack\.shop\.[0-9a-f]{20}\.css$/.test(f.path))!;
        expect(packCss.content).toContain('.grid{display:grid}');
        expect(out.files.find((f) => f.path.startsWith('/assets/site.'))!.content).not.toContain('.grid');
        expect(out.files.find((f) => f.path === '/')!.content).toContain(`href="${packCss.path}"`);
        expect(out.files.find((f) => f.path === '/two')!.content).not.toContain('pack.shop');
        expect(checkBuiltScripts(out.files.find((f) => f.path === '/')!.content, [js[0].path]).ok).toBe(true);
        // no page uses it: nothing of the pack is emitted
        const unused = buildSite(makeBundle({ homePageId: 'P2' }, [pages[1]], { packs: [shop()] }));
        expect(unused.files.some((f) => f.path.includes('pack.shop'))).toBe(false);
        expect(unused.files.find((f) => f.path.startsWith('/assets/site.'))!.content).not.toContain('.grid');
        // preview of the same page
        expect(renderPreview(bundle, 'P1')).toContain('data-block-id="a"');
    });

    it('a pack that is invalid or has the id of another pack is dropped with a warning', () => {
        const out = buildSite(makeBundle({ homePageId: 'P1' }, [makePage('P1', '/', 'Home', doc())], { packs: [shop(), shop(), { id: 'Bad Id' } as unknown as BlockPack] }));
        expect(out.warnings.filter((w) => w.startsWith('pack_invalid')).length).toBe(2);
    });
});

describe('theme package reader: attacks', () => {
    const base = (): Array<{ path: string; content: string | Uint8Array }> => [];
    it('an empty package, files that are not objects and huge counts do not crash it', () => {
        expect(readThemePackage(base()).errors.length).toBeGreaterThan(0);
        expect(() => readThemePackage([null, 3, { path: 5 }] as never)).not.toThrow();
        const many = Array.from({ length: 401 }, (_, i) => ({ path: `assets/f${i}.svg`, content: '<svg xmlns="http://www.w3.org/2000/svg"/>' }));
        expect(readThemePackage(many).errors.some((e) => e.code === 'too_many_files')).toBe(true);
        const big = [{ path: 'assets/big.svg', content: 'a'.repeat(5 * 1024 * 1024 + 1) }];
        expect(readThemePackage(big).errors.some((e) => e.code === 'file_too_large')).toBe(true);
        expect(readThemePackage([], { packedSize: 21 * 1024 * 1024 }).errors.some((e) => e.code === 'package_too_large')).toBe(true);
    });
    it('names that look like paths of other systems are refused', () => {
        for (const path of ['C:/x.svg', 'assets/x.svg ', 'assets/x.svg\u0000', 'ASSETS/x.svg', 'assets/ünï.svg', '~/x.svg', 'assets/../../etc/passwd', './assets/x.svg', 'assets/x.svg/']) {
            const r = readThemePackage([{ path, content: '<svg/>' }]);
            expect(r.errors.some((e) => e.code === 'invalid_path'), JSON.stringify(path)).toBe(true);
        }
    });
});

describe('zip: attacks', () => {
    it('refuses a symbolic link, a path with .. in the reader of the package, and a lying size', () => {
        const z = writeZip([{ path: 'a.txt', content: 'hello' }]);
        // mark the entry as a symbolic link (unix mode 0120777 in the external attributes)
        const link = z.slice();
        const dv = new DataView(link.buffer);
        let p = -1;
        for (let i = 0; i < link.length - 4; i++) {
            if (dv.getUint32(i, true) === 0x02014b50) p = i;
        }
        dv.setUint32(p + 38, (0o120777 << 16) >>> 0, true);
        expect(() => readZip(link)).toThrow(/symbolic link/);
        // an entry that says it is smaller than it is (zip bomb shape)
        const bomb = writeZip([{ path: 'a.txt', content: 'hello world' }]);
        const bv = new DataView(bomb.buffer);
        for (let i = 0; i < bomb.length - 4; i++) {
            if (bv.getUint32(i, true) === 0x02014b50) bv.setUint32(i + 24, 3, true);
        }
        expect(() => readZip(bomb)).toThrow();
        // a path with .. goes through to the package reader, which refuses it
        const dots = readZip(writeZip([{ path: '../evil.svg', content: '<svg/>' }]));
        expect(readThemePackage(dots.files).errors.some((e) => e.code === 'invalid_path')).toBe(true);
        expect(crc32(new TextEncoder().encode('123456789'))).toBe(0xcbf43926);
    });
});

describe('command line', () => {
    it('theme check fails on a broken package and on a link; theme pack refuses a broken one', async () => {
        const dir = join(tmp, 'bad');
        mkdirSync(join(dir, 'assets'), { recursive: true });
        writeFileSync(join(dir, 'theme.json'), '{');
        const a = cio();
        expect(await main(['theme', 'check', dir], a.io)).toBe(1);
        expect(a.err.join('\n')).toContain('invalid_json');
        const b = cio();
        expect(await main(['theme', 'pack', dir, '--out', tmp], b.io)).toBe(1);
        symlinkSync('/etc/passwd', join(dir, 'assets', 'x.svg'));
        const c = cio();
        expect(await main(['theme', 'check', dir], c.io)).toBe(1);
        expect(c.err.join('\n')).toContain('symbolic link');
        const d = cio();
        expect(await main(['theme', 'check', join(tmp, 'nope')], d.io)).toBe(1);
        const e = cio();
        expect(await main(['theme', 'check'], e.io)).toBe(1);
        const f = cio();
        writeFileSync(join(tmp, 'x.zip'), 'not a zip');
        expect(await main(['theme', 'check', join(tmp, 'x.zip')], f.io)).toBe(1);
    });
});
