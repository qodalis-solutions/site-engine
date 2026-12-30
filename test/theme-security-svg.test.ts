import { describe, expect, it } from 'vitest';
import { exampleFiles } from '../scripts/site-theme-cases';
import { svgCases } from '../scripts/site-theme-security-cases';
import { checkBlockPack, readThemePackage } from '../src';
import { svgProblem } from '../src/svg-check';
import type { BlockPack, PackageFile } from '../src/types';

describe('H1: the SVG allow-list', () => {
    it('every case (the reviewer\'s inputs and 30+ more hostile files)', () => {
        const cases = svgCases();
        expect(cases.filter((c) => !c.ok).length).toBeGreaterThanOrEqual(30);
        for (const c of cases) {
            expect(svgProblem(c.svg) === null, `${c.name}: ${svgProblem(c.svg)}`).toBe(c.ok);
        }
    });
    it('M2: a 5 MB file of <!doctype is refused at once', () => {
        const t = Date.now();
        expect(svgProblem('<svg>' + '<!doctype'.repeat(600000))).not.toBeNull();
        // under the size limit: still linear
        expect(svgProblem('<svg xmlns="http://www.w3.org/2000/svg">' + '<!doctype'.repeat(50000))).not.toBeNull();
        expect(svgProblem('<svg xmlns="http://www.w3.org/2000/svg">' + '<g/>'.repeat(120000) + '</svg>')).toBeNull();
        expect(svgProblem('<svg xmlns="http://www.w3.org/2000/svg"><text>' + '&amp;'.repeat(90000) + '</text></svg>')).toBeNull();
        expect(svgProblem('<svg xmlns="http://www.w3.org/2000/svg"><text>' + '&a'.repeat(200000) + '</text></svg>')).not.toBeNull();
        expect(Date.now() - t).toBeLessThan(1000);
    });
    it('ASCII-only case folding: on* in any ASCII case is an event handler, U+0130 is not a letter of a name', () => {
        expect(svgProblem('<svg xmlns="http://www.w3.org/2000/svg" ONLOAD="x"/>')).toContain('event handler');
        expect(svgProblem('<svg xmlns="http://www.w3.org/2000/svg" \u0130d="x"/>')).not.toBeNull();
    });
});

describe('M4: a block pack gets the checks of a theme package', () => {
    const pack = (files: Array<{ path: string; content: string | Uint8Array }>, extra: Partial<BlockPack> = {}): BlockPack => ({
        id: 'shop',
        name: 'Shop',
        blocks: [{ type: 'shop:grid', name: 'Grid', category: 'Shop', template: 'blocks/grid.html', fields: [{ name: 'title', label: 'Title', type: 'string' }] }],
        files: [{ path: 'blocks/grid.html', content: '<h2>{{title}}</h2><img src="{{asset "assets/a.svg"}}" alt="">' }, ...files],
        ...extra,
    });
    const codes = (p: BlockPack): string[] => checkBlockPack(p).errors.map((e) => e.code);
    it('a good pack', () => {
        expect(codes(pack([{ path: 'assets/a.svg', content: '<svg xmlns="http://www.w3.org/2000/svg"/>' }]))).toEqual([]);
    });
    it('an SVG with a script', () => {
        expect(codes(pack([{ path: 'assets/a.svg', content: '<svg xmlns="http://www.w3.org/2000/svg"><script>x</script></svg>' }]))).toContain('unsafe_svg');
        expect(codes(pack([{ path: 'assets/a.svg', content: '<svg xmlns="http://www.w3.org/2000/svg" xmlns:x="http://www.w3.org/2000/svg"><x:script/></svg>' }]))).toContain('unsafe_svg');
    });
    it('an image that is not an image, a font that is not a font', () => {
        const svg = { path: 'assets/a.svg', content: '<svg xmlns="http://www.w3.org/2000/svg"/>' };
        expect(codes(pack([svg, { path: 'assets/x.png', content: new Uint8Array([1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12, 13, 14, 15, 16, 17, 18, 19, 20, 21, 22, 23, 24, 25]) }]))).toContain('invalid_file');
        expect(codes(pack([svg, { path: 'fonts/f.woff2', content: new Uint8Array([0, 1, 2, 3, 4, 5]) }]))).toContain('invalid_file');
    });
    it('a control character in a template, a script or a stylesheet', () => {
        expect(codes(pack([{ path: 'assets/a.svg', content: '<svg xmlns="http://www.w3.org/2000/svg"/>' }, { path: 'js/a.js', content: 'a\u0000b' }], { js: ['js/a.js'] }))).toContain('invalid_character');
        expect(codes(pack([{ path: 'assets/a.svg', content: '<svg xmlns="http://www.w3.org/2000/svg"/>' }, { path: 'css/a.css', content: 'a{b:c}\u0001' }], { css: ['css/a.css'] }))).toContain('invalid_character');
    });
    it('needsStorage and publicRoutes are checked', () => {
        const base = pack([{ path: 'assets/a.svg', content: '<svg xmlns="http://www.w3.org/2000/svg"/>' }]);
        expect(codes({ ...base, blocks: [{ ...base.blocks[0], needsStorage: 'yes' as unknown as boolean }] })).toContain('invalid_block');
        expect(codes({ ...base, publicRoutes: ['https://evil.example/'] })).toContain('invalid_route');
        expect(codes({ ...base, publicRoutes: ['/api/v1/qd/site/public/shop'] })).toEqual([]);
    });
});

describe('README, LICENSE and licenses/*.txt travel with a package', () => {
    const base = (): PackageFile[] => exampleFiles().map((f) => ({ path: f.path, content: f.base64 !== undefined ? new Uint8Array(Buffer.from(f.base64, 'base64')) : (f.text as string) }));
    it('are accepted and never built', () => {
        const files = [...base(), { path: 'README.md', content: '# Example' }, { path: 'LICENSE', content: 'MIT' }, { path: 'LICENSE.md', content: 'MIT' }, { path: 'licenses/OFL.txt', content: 'SIL Open Font License 1.1' }];
        const r = readThemePackage(files);
        expect(r.errors).toEqual([]);
        expect(r.theme!.files.some((f) => /readme|license|ofl/i.test(f.path))).toBe(false);
    });
    it('are text, 64 KB at most, and only these names', () => {
        const codes = (extra: PackageFile[]): string[] => readThemePackage([...base(), ...extra]).errors.map((e) => e.code);
        expect(codes([{ path: 'README.md', content: 'x'.repeat(65 * 1024) }])).toContain('file_too_large');
        expect(codes([{ path: 'README.md', content: new Uint8Array([0xff, 0xfe, 0xfd]) }])).toContain('invalid_encoding');
        expect(codes([{ path: 'README.md', content: 'a\u0000b' }])).toContain('invalid_character');
        expect(codes([{ path: 'licenses/OFL.md', content: 'x' }])).toContain('invalid_path');
        expect(codes([{ path: 'licenses/sub/OFL.txt', content: 'x' }])).toContain('invalid_path');
        expect(codes([{ path: 'readme.md', content: 'x' }])).toContain('unknown_file');
        expect(codes([{ path: 'COPYING', content: 'x' }])).toContain('invalid_path');
    });
});
