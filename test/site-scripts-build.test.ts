import { describe, expect, it } from 'vitest';
import { buildSite, checkBuiltScripts, renderPreview, renderPreviewBlock, renderPreviewDocument } from '../src';
import { block, doc, makeBundle, makePage } from '../scripts/fixtures';
import type { SiteBundle, SiteScript } from '../src/types';

const base = { enabled: true, placement: 'head', pages: 'all', consent: 'none' } as const;
const THEME_JS = 'document.documentElement.dataset.t = "1";';
const bundle = (scripts: SiteScript[], over: Partial<SiteBundle['site']> = {}, withTheme = true): SiteBundle => {
    const b = makeBundle(
        { homePageId: 'P1', scripts, ...over },
        [makePage('P1', '/', 'Home', doc(block('h', 'hero', { title: 'Hi' }))), makePage('P2', '/about', 'About', doc(block('t', 'richText', { body: 'About' })))],
        withTheme ? { theme: { id: 'one', version: '1.0.0', css: [], js: [{ path: 'js/a.js', content: THEME_JS }], files: [], blocks: [], blockStyles: {} } } : {},
    );
    return b;
};
const page = (out: ReturnType<typeof buildSite>, path: string): string => out.files.find((f) => f.path === path)!.content;
const ext = (over: Partial<SiteScript> = {}): SiteScript => ({ id: 'e1', name: 'Widget', kind: 'external', src: 'https://widget.example.com/w.js', attributes: { async: true, 'data-k': 'a&b' }, ...base, ...over }) as SiteScript;
const code = (c: string, over: Partial<SiteScript> = {}): SiteScript => ({ id: 'c1', name: 'Mine', kind: 'code', code: c, ...base, ...over }) as SiteScript;

describe('site scripts: rendering', () => {
    it('writes external as a script tag and code as a file, never inline; after the theme script, each at its placement', () => {
        const out = buildSite(bundle([ext(), code('window.__mine = 1;', { placement: 'bodyEnd' })]));
        const html = page(out, '/');
        const head = html.slice(0, html.indexOf('</head>'));
        expect(head).toMatch(/<script src="\/assets\/theme\.[0-9a-f]{20}\.js" defer><\/script>\n<script src="https:\/\/widget\.example\.com\/w\.js" async data-k="a&amp;b"><\/script>/);
        const file = out.files.find((f) => /^\/assets\/site\.[0-9a-f]{20}\.js$/.test(f.path))!;
        expect(file.content).toBe('window.__mine = 1;');
        expect(file.contentType).toBe('text/javascript');
        const tail = html.slice(html.indexOf('</main>'));
        expect(tail).toContain(`<script src="${file.path}"></script>\n</body>`);
        expect(html).not.toMatch(/<script(?![^>]*\bsrc=)[^>]*>/);
        expect(html).not.toContain('__mine');
        expect(checkBuiltScripts(html, [html.match(/\/assets\/theme\.[0-9a-f]{20}\.js/)![0]], [file.path, 'https://widget.example.com/w.js']).ok).toBe(true);
    });
    it('a preset writes its external part and its inline part as a file', () => {
        const out = buildSite(bundle([{ id: 'g', name: 'GA', kind: 'preset', preset: 'ga4', values: { measurementId: 'G-ABC123DEF4' }, ...base }], {}, false));
        const html = page(out, '/');
        expect(html).toContain('<script src="https://www.googletagmanager.com/gtag/js?id=G-ABC123DEF4" async></script>');
        const files = out.files.filter((f) => f.path.startsWith('/assets/site.') && f.path.endsWith('.js'));
        expect(files).toHaveLength(1);
        expect(files[0].content).toContain('G-ABC123DEF4');
        expect(html).toContain(`<script src="${files[0].path}"></script>`);
        expect(out.scriptHosts).toEqual(['analytics.google.com', 'region1.google-analytics.com', 'www.google-analytics.com', 'www.googletagmanager.com']);
    });
    it('a base path prefixes the file address', () => {
        const out = buildSite(bundle([code('x=1')], { basePath: '/site' }, false));
        expect(page(out, '/')).toMatch(/<script src="\/site\/assets\/site\.[0-9a-f]{20}\.js"><\/script>/);
    });
    it('disabled scripts and invalid ones are not written; hosts come from enabled scripts only', () => {
        const out = buildSite(bundle([ext({ enabled: false }), ext({ id: 'e2', src: 'https://other.example.org/o.js' })]));
        expect(page(out, '/')).not.toContain('widget.example.com');
        expect(out.scriptHosts).toEqual(['other.example.org']);
        expect(buildSite(bundle([])).scriptHosts).toEqual([]);
        expect(buildSite(bundle([])).files.some((f) => /^\/assets\/site\..*\.js$/.test(f.path))).toBe(false);
    });
    it('the page filter: only, except, all; the 404 page follows the same rule', () => {
        const out = buildSite(bundle([ext({ id: 'a', src: 'https://a.example.com/a.js', pages: { only: ['P2'] } }), ext({ id: 'b', src: 'https://b.example.com/b.js', pages: { except: ['P2'] } }), ext({ id: 'c', src: 'https://c.example.com/c.js' })]));
        expect(page(out, '/')).not.toContain('a.example.com');
        expect(page(out, '/')).toContain('b.example.com');
        expect(page(out, '/about')).toContain('a.example.com');
        expect(page(out, '/about')).not.toContain('b.example.com');
        expect(page(out, '/404')).not.toContain('a.example.com');
        expect(page(out, '/404')).toContain('b.example.com');
        expect(page(out, '/about')).toContain('c.example.com');
    });
    it('the same build twice is byte for byte the same (hashes are stable)', () => {
        const a = buildSite(bundle([ext(), code('x=1')]));
        const b = buildSite(bundle([ext(), code('x=1')]));
        expect(JSON.stringify(a.files)).toBe(JSON.stringify(b.files));
    });
});

describe('site scripts: the check of a built page', () => {
    const T = '/assets/theme.0123456789abcdef0123.js';
    const S = '/assets/site.0123456789abcdef0123.js';
    const page2 = (body: string): string => `<!doctype html><html><head><title>x</title></head><body>${body}</body></html>`;
    it('an absolute address is still refused for a theme or pack script, and accepted only from the site list', () => {
        const abs = 'https://widget.example.com/w.js';
        const html = page2(`<script src="${abs}" defer></script>`);
        expect(checkBuiltScripts(html, [abs]).code).toBe('invalid_script_address');
        expect(checkBuiltScripts(html, []).code).toBe('script_not_allowed');
        expect(checkBuiltScripts(html, [], [abs])).toMatchObject({ ok: true, scripts: [abs] });
        expect(checkBuiltScripts(page2(`<script src="${S}"></script>`), [], [S]).ok).toBe(true);
        expect(checkBuiltScripts(page2(`<script src="${S}"></script>`), [S]).code).toBe('invalid_script_address');
    });
    it('the site list may not smuggle an address that is not a script address', () => {
        for (const a of ['http://x.example.com/a.js', 'javascript:alert(1)', '/assets/theme.0123456789abcdef0123.js', '/x.js', 'https://x.example.com/"x']) {
            expect(checkBuiltScripts(page2(''), [], [a]).code, a).toBe('invalid_script_address');
        }
    });
    it('only the exact forms: the attributes, no inline code, nothing between the tags', () => {
        const abs = 'https://widget.example.com/w.js';
        const ok = (body: string): boolean => checkBuiltScripts(page2(body), [], [abs, S]).ok;
        expect(ok(`<script src="${abs}" async defer type="module" crossorigin="anonymous" integrity="sha384-${'A'.repeat(64)}" data-x="y"></script>`)).toBe(true);
        for (const bad of [
            `<script src="${abs}">alert(1)</script>`,
            `<script src="${abs}" onload="x()"></script>`,
            `<script src="${abs}" nonce="a"></script>`,
            `<script src="${abs}" type="text/javascript"></script>`,
            `<script src="${abs}" src="${S}"></script>`,
            `<script src="${abs}" data-qs-x="1"></script>`,
            `<script src="https://evil.example/e.js"></script>`,
            `<script src="${abs}"/>`,
            `<script src="${abs}"></script >x<script>alert(1)</script>`,
            `<script src="${abs}" async async></script>`,
            `<script>${abs}</script>`,
        ]) {
            expect(ok(bad), bad).toBe(false);
        }
    });
    it('the consent form: type text/plain, a category and data-src, never a src', () => {
        const abs = 'https://widget.example.com/w.js';
        const ok = (body: string): boolean => checkBuiltScripts(page2(body), [], [abs, S]).ok;
        expect(ok(`<script type="text/plain" data-qs-consent="analytics" data-src="${abs}" async></script>`)).toBe(true);
        expect(ok(`<script type="text/plain" data-qs-consent="marketing" data-src="${S}" data-type="module"></script>`)).toBe(true);
        for (const bad of [
            `<script type="text/plain" data-qs-consent="ads" data-src="${abs}"></script>`,
            `<script type="text/plain" data-qs-consent="analytics" data-src="https://evil.example/e.js"></script>`,
            `<script type="text/plain" data-qs-consent="analytics" src="${abs}"></script>`,
            `<script type="text/plain" data-qs-consent="analytics" data-src="${abs}">x</script>`,
            `<script type="text/plain" data-src="${abs}"></script>`,
            `<script data-qs-consent="analytics" data-src="${abs}"></script>`,
            `<script type="text/plain" data-qs-consent="analytics" data-src="${abs}" onerror="x()"></script>`,
        ]) {
            expect(ok(bad), bad).toBe(false);
        }
    });
});

describe('site scripts: consent', () => {
    const scripts = (): SiteScript[] => [ext({ consent: 'analytics' }), code('window.__m=1;', { consent: 'marketing', placement: 'bodyEnd' }), ext({ id: 'free', src: 'https://free.example.com/f.js' })];
    it('a script with a category is written as text/plain with data-src, and the consent file is linked last', () => {
        const out = buildSite(bundle(scripts(), {}, false));
        const html = page(out, '/');
        expect(html).toContain('<script type="text/plain" data-qs-consent="analytics" data-src="https://widget.example.com/w.js" async data-k="a&amp;b"></script>');
        expect(html).toMatch(/<script type="text\/plain" data-qs-consent="marketing" data-src="\/assets\/site\.[0-9a-f]{20}\.js"><\/script>/);
        expect(html).toContain('<script src="https://free.example.com/f.js" async data-k="a&amp;b"></script>');
        expect(html).not.toMatch(/<script src="https:\/\/widget/);
        const tail = html.slice(html.lastIndexOf('<script'));
        const consentFile = out.files.find((f) => f.content.includes("'qs-consent'"))!;
        expect(tail).toBe(`<script src="${consentFile.path}" defer></script>\n</body>\n</html>\n`);
        const site = [...html.matchAll(/(?:src|data-src)="([^"]+)"/g)].map((m) => m[1]).filter((a) => a.startsWith('/assets/site.') || /^https:\/\/(?:widget|free)/.test(a));
        expect(checkBuiltScripts(html, [], site).ok).toBe(true);
    });
    it('the consent file reads the site\'s texts, else the default of its language, and uses no innerHTML', () => {
        const mk = (over: Partial<SiteBundle['site']>) => buildSite(bundle(scripts(), over, false)).files.find((f) => f.content.includes("'qs-consent'"))!.content;
        expect(mk({})).toContain('This site uses scripts');
        expect(mk({ language: 'ro' })).toContain('Acest site folosește');
        expect(mk({ consent: { text: 'We count visits </script><b>', accept: 'Yes', reject: 'No' } })).toContain('"t":"We count visits </script><b>"');
        const js = mk({});
        expect(js).not.toMatch(/innerHTML|eval\(|document\.write/);
        expect(js).toContain('"c":["analytics","marketing"]');
    });
    it('no category: no banner, no consent file, no text/plain script', () => {
        const out = buildSite(bundle([ext(), code('x=1')], {}, false));
        expect(out.files.some((f) => f.content.includes("'qs-consent'"))).toBe(false);
        expect(page(out, '/')).not.toContain('text/plain');
    });
    it('the consent file is linked only on the pages that have a categorised script', () => {
        const out = buildSite(bundle([ext({ consent: 'analytics', pages: { only: ['P2'] } })], {}, false));
        expect(page(out, '/')).not.toContain('qs-consent');
        expect(page(out, '/')).not.toContain('text/plain');
        expect(page(out, '/about')).toContain('data-qs-consent="analytics"');
    });
});

describe('site scripts: never in a preview', () => {
    it('renderPreview, renderPreviewDocument and renderPreviewBlock leave them out', () => {
        const b = bundle([ext(), code('window.__mine=1;'), ext({ id: 'cc', consent: 'analytics', src: 'https://cc.example.com/c.js' })]);
        for (const html of [renderPreview(b, 'P1'), renderPreviewDocument(b, 'P1', { assets: (r) => `https://cdn.example/${r.path}` }).html, renderPreviewBlock(b, 'P1', 'h')]) {
            expect(html).not.toContain('widget.example.com');
            expect(html).not.toContain('cc.example.com');
            expect(html).not.toContain('qs-consent');
            expect(html).not.toContain('/assets/site.');
        }
        expect(renderPreviewDocument(b, 'P1').sandbox).toBe('');
    });
});
