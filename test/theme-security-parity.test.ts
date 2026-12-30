import { existsSync, mkdirSync, mkdtempSync, readFileSync, readdirSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { exampleFiles } from '../scripts/site-theme-cases';
import { checkBlockPack, readThemePackage } from '../src';
import { main } from '../src/cli';
import { readZip } from '../src/zip';
import type { BlockPack, PackageFile } from '../src/types';

// M4 and L10 of the first review were "not verified" by the re-review: these tests prove them.

const THEME_BASE: PackageFile[] = exampleFiles().map((f) => ({ path: f.path, content: f.base64 !== undefined ? new Uint8Array(Buffer.from(f.base64, 'base64')) : (f.text as string) }));
const SVG = '<svg xmlns="http://www.w3.org/2000/svg"/>';
const bytes = (n: number): Uint8Array => new Uint8Array(Array.from({ length: n }, (_, i) => i + 1));

/** The same hostile file in a theme package and in a block pack: both must say the same thing. */
const hostile: Array<{ name: string; path: string; content: string | Uint8Array; code: string; ref?: 'asset' | 'css' | 'js' }> = [
    { name: 'an SVG with a script', path: 'assets/h.svg', content: '<svg xmlns="http://www.w3.org/2000/svg"><script>1</script></svg>', code: 'unsafe_svg' },
    { name: 'an SVG with a prefixed element', path: 'assets/h.svg', content: '<svg xmlns="http://www.w3.org/2000/svg" xmlns:x="http://www.w3.org/2000/svg"><x:script/></svg>', code: 'unsafe_svg' },
    { name: 'an SVG with a use chain', path: 'assets/h.svg', content: `<svg xmlns="http://www.w3.org/2000/svg"><defs><g id="a"/><g id="b"><use href="#a"/></g></defs><use href="#b"/></svg>`, code: 'unsafe_svg' },
    { name: 'a png that is not a png', path: 'assets/h.png', content: bytes(30), code: 'invalid_file' },
    { name: 'a font that is not a font', path: 'fonts/h.woff2', content: bytes(10), code: 'invalid_file' },
    { name: 'a script with a control character', path: 'js/h.js', content: 'a\u0000b', code: 'invalid_character', ref: 'js' },
    { name: 'a stylesheet with a control character', path: 'css/h.css', content: 'a{b:c}\u0001', code: 'invalid_character', ref: 'css' },
    { name: 'a stylesheet with @import', path: 'css/h.css', content: '@import "x";', code: 'css_import', ref: 'css' },
    { name: 'a stylesheet that is not balanced', path: 'css/h.css', content: 'a{b:c', code: 'css_unbalanced', ref: 'css' },
    { name: 'a stylesheet that ends in a prelude', path: 'css/h.css', content: 'a{b:c}@media print', code: 'css_unfinished', ref: 'css' },
    { name: 'a file with a path that climbs', path: '../h.css', content: 'a{}', code: 'invalid_path' },
    { name: 'a hidden file', path: 'assets/.h.svg', content: SVG, code: 'invalid_path' },
    { name: 'a file of a kind the package does not take', path: 'assets/h.exe', content: 'x', code: 'unknown_file' },
];

describe('M4: a block pack gets the checks of a theme package', () => {
    const themeCodes = (h: (typeof hostile)[number]): string[] => {
        // a stylesheet or script of a theme is the one the manifest names
        const path = h.ref === 'css' ? 'css/theme.css' : h.ref === 'js' ? 'js/theme.js' : h.path;
        const files = THEME_BASE.filter((f) => f.path !== path).concat({ path, content: h.content });
        return readThemePackage(files).errors.map((e) => e.code);
    };
    const packCodes = (h: (typeof hostile)[number]): string[] => {
        const pack: BlockPack = {
            id: 'shop',
            name: 'Shop',
            blocks: [{ type: 'shop:grid', name: 'Grid', category: 'Shop', template: 'blocks/grid.html', fields: [{ name: 'title', label: 'Title', type: 'string' }] }],
            css: h.ref === 'css' ? [h.path] : [],
            js: h.ref === 'js' ? [h.path] : [],
            files: [{ path: 'blocks/grid.html', content: '<h2>{{title}}</h2>' }, { path: h.path, content: h.content }],
        };
        return checkBlockPack(pack).errors.map((e) => e.code);
    };
    for (const h of hostile) {
        it(`${h.name}: both refuse it with ${h.code}`, () => {
            expect(themeCodes(h), 'theme').toContain(h.code);
            expect(packCodes(h), 'pack').toContain(h.code);
        });
    }
    it('the same good files pass in both', () => {
        const good = [{ path: 'assets/g.svg', content: SVG }];
        expect(readThemePackage(THEME_BASE.concat(good)).errors).toEqual([]);
        expect(
            checkBlockPack({
                id: 'shop',
                name: 'Shop',
                blocks: [{ type: 'shop:grid', name: 'Grid', category: 'Shop', template: 'blocks/grid.html', fields: [{ name: 'title', label: 'Title', type: 'string' }] }],
                files: [{ path: 'blocks/grid.html', content: '<h2>{{title}}</h2><img src="{{asset "assets/g.svg"}}" alt="">' }, ...good],
            }).errors,
        ).toEqual([]);
    });
});

describe('L10: theme check and theme pack skip dot-entries, node_modules and zips', () => {
    let tmp = '';
    beforeEach(() => {
        tmp = mkdtempSync(join(tmpdir(), 'site-par-'));
    });
    afterEach(() => rmSync(tmp, { recursive: true, force: true }));
    const cio = () => {
        const out: string[] = [];
        const err: string[] = [];
        return { out, err, io: { out: (l: string) => out.push(l), err: (l: string) => err.push(l), fetch: globalThis.fetch, env: {} as Record<string, string | undefined> } };
    };
    it('a folder with each kind of leftover: check passes and the packed zip holds none of them', async () => {
        const dir = join(tmp, 'work');
        for (const f of exampleFiles()) {
            const p = join(dir, f.path);
            mkdirSync(join(p, '..'), { recursive: true });
            writeFileSync(p, f.base64 !== undefined ? Buffer.from(f.base64, 'base64') : (f.text as string));
        }
        const leftovers = ['.git/config', '.DS_Store', '.env', 'assets/.hidden.svg', 'node_modules/x/index.js', 'assets/node_modules/y.js', 'old.zip', 'css/backup.zip'];
        for (const l of leftovers) {
            mkdirSync(join(dir, l, '..'), { recursive: true });
            writeFileSync(join(dir, l), 'leftover');
        }
        const c = cio();
        expect(await main(['theme', 'check', dir], c.io)).toBe(0);
        expect(c.err.join('\n')).toContain('note: skipped');
        const p = cio();
        expect(await main(['theme', 'pack', dir, '--out', join(tmp, 'out')], p.io)).toBe(0);
        const zip = readdirSync(join(tmp, 'out')).find((n) => n.endsWith('.zip'))!;
        const paths = readZip(new Uint8Array(readFileSync(join(tmp, 'out', zip)))).files.map((f) => f.path);
        for (const l of leftovers) {
            expect(paths, l).not.toContain(l);
        }
        expect(paths.some((x) => x.includes('node_modules') || x.split('/').some((s) => s.startsWith('.')) || x.endsWith('.zip'))).toBe(false);
        expect(paths).toContain('theme.json');
        expect(existsSync(join(tmp, 'out', zip))).toBe(true);
    });
});
