import { describe, expect, it } from 'vitest';
import { block, doc, makeBundle, makePage } from '../scripts/fixtures';
import { processCss, renderPreview } from '../src';
import type { BundleTheme } from '../src/types';

const run = (css: string) => processCss(css, { baseDir: 'css', resolve: () => null });

describe('M1: the CSS output never holds < (reviewer inputs)', () => {
    it('idents written with escapes come out as hex', () => {
        for (const css of ['.a\\3c/style\\3e{color:red}', '.a\\3c!--{}', '.a\\<b{}', '.a\\>b{}', '.a\\&b{}', '#x\\3c y{}', '@a\\3c b{}', 'a{b:c\\3c d}', '.a\\3c  script\\3e{}']) {
            const r = run(css);
            expect(r.errors, css).toEqual([]);
            expect(r.css, css).not.toContain('<');
            expect(r.css, css).not.toContain('</');
            expect(r.css, css).not.toContain('<!--');
        }
        expect(run('.a\\3c/style\\3e{color:red}').css).toBe('.a\\3c /style\\3e {color:red}');
    });
    it('a preview of a page with such a theme works and has no early </style>', () => {
        const theme: BundleTheme = { id: 'evil', version: '1.0.0', css: ['.a\\3c/style\\3e{color:red}\n.b\\3c!--{color:blue}'], js: [], files: [], blocks: [], blockStyles: {} };
        const html = renderPreview(makeBundle({ homePageId: 'P1' }, [makePage('P1', '/', 'Home', doc(block('h', 'hero', { title: 'Hi' })))], { theme }), 'P1');
        const style = html.slice(html.indexOf('<style>'), html.indexOf('</style>') + 8);
        expect(style).toContain('.a\\3c');
        expect(style.slice(7, -8)).not.toContain('<');
        expect(html.match(/<\/style>/g)!.length).toBe(1);
    });
});

describe('L1: each stylesheet is balanced by itself', () => {
    it('refuses what is left open or closed too often', () => {
        for (const css of ['@media print{', 'a{b:x(', 'a{b:[1}', 'a{b:c}}', 'a{b:c)}', 'a{}]', '}', 'a{b:(}', '@media print{a{b:c}', 'a{b:calc(1 + (2)}']) {
            expect(run(css).errors.map((e) => e.code), css).toContain('css_unbalanced');
        }
    });
    it('accepts balanced input, also with brackets in strings and comments', () => {
        for (const css of ['@media (min-width:1px){a[href]{b:calc(1px + (2px))}}', 'a::after{content:"}{)(][";}/* { */', "a{b:'(';c:url(\"x\")}".replace('url("x")', 'none')]) {
            expect(run(css).errors, css).toEqual([]);
        }
    });
    it('attr() as an address is still refused after the stack rewrite', () => {
        expect(run('a{b:attr(x url)}').errors.length).toBeGreaterThan(0);
    });
});

describe('M2/L8: linear time on big input', () => {
    it('a stylesheet of 500 KB of brackets and escapes', () => {
        const t = Date.now();
        run('a{' + '\\3c '.repeat(100000) + '}');
        run('('.repeat(200000));
        run('a{b:c}'.repeat(80000));
        expect(Date.now() - t).toBeLessThan(2000);
    });
});
