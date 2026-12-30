import { describe, expect, it } from 'vitest';
import { processCss } from '../src/css-check';

const files = new Set(['assets/x.svg', 'assets/a b.png', 'fonts/f.woff2', 'assets/img/y.png']);
const resolve = (p: string): string | null => (files.has(p) ? `/built/${p}` : null);
const run = (css: string, baseDir = 'css') => processCss(css, { baseDir, resolve });
const codes = (css: string): string[] => run(css).errors.map((e) => e.code);

describe('processCss: accepted', () => {
    it('rewrites package urls and keeps plain css', () => {
        const r = run('.a{background:url(../assets/x.svg) no-repeat;color:#fff;margin:-1.5rem 0}');
        expect(r.errors).toEqual([]);
        expect(r.css).toBe('.a{background:url("/built/assets/x.svg") no-repeat;color:#fff;margin:-1.5rem 0}');
    });
    it('accepts quoted urls, fragments, data images and font files', () => {
        expect(run('.a{background:url( "../assets/img/y.png" )}').css).toContain('url("/built/assets/img/y.png")');
        expect(run('.a{filter:url(#blur)}').css).toContain('url("#blur")');
        expect(run('.a{background:url(../assets/x.svg#top)}').css).toContain('url("/built/assets/x.svg#top")');
        expect(run('@font-face{font-family:"F";src:url(../fonts/f.woff2) format("woff2")}').errors).toEqual([]);
        const d = run('.a{background:url("data:image/svg+xml,<svg xmlns=\'http://www.w3.org/2000/svg\'></svg>")}');
        expect(d.errors).toEqual([]);
        expect(d.css).not.toContain('<');
        expect(run('.a{background:url(data:image/png;base64,AAAA)}').errors).toEqual([]);
    });
    it('keeps selectors with escapes and attribute selectors working', () => {
        const r = run('.md\\:flex>a[href^="https"]:hover::before{content:"\\201C";--x:1}@media (max-width:600px){.a{width:calc(100% - 2px)}}');
        expect(r.errors).toEqual([]);
        expect(r.css).toContain('.md\\3a flex>a[href^="https"]:hover::before');
        expect(r.css).toContain('--x:1');
    });
    it('output never holds < (it can sit in a style element)', () => {
        const r = run('/* </style> <!-- */ .a::after{content:"</style><script>"}');
        expect(r.errors).toEqual([]);
        expect(r.css).not.toContain('<');
    });
    it('is deterministic', () => {
        const css = '.a{background:url(../assets/x.svg)}';
        expect(run(css).css).toBe(run(css).css);
    });
});

describe('processCss: refused', () => {
    it('@import in every spelling', () => {
        for (const css of ['@import "a.css";', '@import url(a.css);', '@IMPORT "a";', '@\\69mport "a";', '@\\000069mport "a";', '@i\\6d port "a";', '@-webkit-import "a";', '@\\69 mport "a";']) {
            expect(codes(css), css).toContain('css_import');
        }
    });
    it('external, absolute and scheme urls', () => {
        for (const css of [
            '.a{background:url(https://evil.example/x.png)}',
            '.a{background:url("//evil.example/x.png")}',
            '.a{background:url(/assets/x.svg)}',
            '.a{background:url(javascript:alert(1))}',
            '.a{background:url("javascript:alert(1)")}',
            '.a{background:url( "  javascript:alert(1)" )}',
            '.a{background:url(jav\tascript:alert(1))}',
            '.a{background:url("jav\\a ascript:alert(1)")}',
            '.a{background:url(\\6a avascript:alert(1))}',
            '.a{background:url(data:text/html;base64,AAAA)}',
            '.a{background:url(data:image/svg+xml;base64,AAAA) , url(//x.y/z)}',
            '.a{background:url(../../outside.png)}',
            '.a{background:url(../assets/x.svg?v=1)}',
            '.a{background:url(../assets/x.svg#a%20b)}',
            '.a{background:url(../css/other.css)}',
            '.a{background:url(../js/app.js)}',
            '.a{background:url(vbscript:x)}',
            '.a{background:url()}',
            '.a{background:url("")}',
            '.a{background:url(#)}',
        ]) {
            expect(codes(css).length, css).toBeGreaterThan(0);
        }
        expect(codes('.a{background:url(../assets/missing.png)}')).toContain('css_url_missing');
    });
    it('url written with escapes, case and comments', () => {
        for (const css of [
            '.a{background:U\\52L(https://evil.example/x)}',
            '.a{background:u\\72l(https://evil.example/x)}',
            '.a{background:\\75rl(https://evil.example/x)}',
            '.a{background:URL(https://evil.example/x)}',
            '.a{background:url (https://evil.example/x)}x{background:url(https://e.x/a)}',
            '.a{background:url(/* c */https://evil.example/x)}',
            '.a{background:url(/*c*/ "https://evil.example/x")}',
            '.a{background:url("https://evil.example/x"/**/)}',
            '.a{background:url(\n\t"https://evil.example/x"\n)}',
            '.a{background:url("../assets/x.svg" "y")}',
            '.a{background:url(a"b)}',
            '.a{background:url(a(b)}',
            '.a{background:url(a b)}',
        ]) {
            expect(codes(css).length, css).toBeGreaterThan(0);
        }
    });
    it('comments and strings cannot hide or fake a url', () => {
        // a url inside a comment is not a url: nothing to refuse, and the comment is gone
        const ok = run('/* url(https://evil.example/x) */ .a{color:red}');
        expect(ok.errors).toEqual([]);
        expect(ok.css).not.toContain('evil');
        // a url inside a string is text
        expect(run('.a::after{content:"url(https://evil.example/x)"}').errors).toEqual([]);
        // a comment-looking text inside a string does not hide the real url after it
        expect(codes('.a{content:"/*";background:url(https://evil.example/x);content:"*/"}')).toContain('css_url_external');
        // a string that never ends
        expect(codes('.a{content:"abc;background:url(https://evil.example/x)}')).toContain('css_unterminated_string');
        expect(codes(".a{content:'abc\n;background:url(https://evil.example/x)}")).toContain('css_unterminated_string');
        expect(codes('.a{content:"abc')).toContain('css_unterminated_string');
        // a comment that never ends
        expect(codes('.a{color:red} /* @import "x"; ')).toContain('css_unterminated_comment');
        // an escaped quote does not end the string
        expect(codes('.a{content:"a\\"b";background:url(https://evil.example/x)}')).toContain('css_url_external');
    });
    it('expression, behavior and binding', () => {
        for (const css of ['.a{width:expression(alert(1))}', '.a{width:EXPRESSION(alert(1))}', '.a{width:expr\\65 ssion(alert(1))}', '.a{width:-ms-expression(alert(1))}', '.a{width:exp/**/ression(1)}x{width:expression (1)}']) {
            const c = codes(css);
            expect(c.length, css).toBeGreaterThan(0);
        }
        expect(codes('.a{behavior:url(x.htc)}')).toEqual(expect.arrayContaining(['css_behavior']));
        expect(codes('.a{BEHAVIOR : url(x.htc)}')).toEqual(expect.arrayContaining(['css_behavior']));
        expect(codes('.a{-moz-binding:url(x.xml#y)}')).toEqual(expect.arrayContaining(['css_behavior']));
        expect(codes('.a{-ms-behavior:url(x.htc)}')).toEqual(expect.arrayContaining(['css_behavior']));
        expect(codes('.a{filter:progid:DXImageTransform.Microsoft.AlphaImageLoader(src="x.png")}').length).toBeGreaterThan(0);
        expect(codes('.a{b\\65 havior:url(x.htc)}')).toEqual(expect.arrayContaining(['css_behavior']));
    });
    it('functions that load an address without url()', () => {
        for (const css of ['.a{background:image-set("https://evil.example/x.png" 1x)}', '.a{background:-webkit-image-set("x.png" 1x)}', '.a{background:src("https://evil.example/x")}', '.a{background:image("https://evil.example/x")}', '.a{background:cross-fade("x.png", "y.png")}', '.a{content:attr(data-x url)}', '.a{content:attr(data-x \\75rl)}', '.a{content:attr(data-x, url(y))}']) {
            expect(codes(css).length, css).toBeGreaterThan(0);
        }
        expect(run('.a{content:attr(data-x)}').errors).toEqual([]);
    });
    it('markup characters outside strings, stray backslashes and control characters', () => {
        expect(codes('.a<b{color:red}')).toContain('css_invalid_character');
        expect(codes('<!-- .a{color:red} -->')).toContain('css_invalid_character');
        expect(codes('.a{color:red}\\\n')).toContain('css_invalid_character');
        expect(codes('.a{color:re\u0000d}')).toContain('css_invalid_character');
    });
    it('reports the line of an error', () => {
        const r = run('.a{color:red}\n\n.b{background:url(https://evil.example/x)}');
        expect(r.errors[0].line).toBe(3);
    });
    it('stops at 50 errors and stays fast on hostile input', () => {
        const css = '@import "a";'.repeat(500);
        expect(run(css).errors.length).toBeLessThanOrEqual(50);
        const big = 'a{b:url(('.repeat(20000) + '"' + '\\'.repeat(100000);
        const t = Date.now();
        run(big);
        expect(Date.now() - t).toBeLessThan(3000);
    });
});
