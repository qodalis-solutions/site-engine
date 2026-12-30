import { describe, expect, it } from 'vitest';
import { engineScripts, siteScriptFiles, siteBuiltPlan, buildSite, checkBuiltScripts, renderPreview, renderPreviewBlock, renderPreviewDocument } from '../src';
import { sha256Hex } from '../src/sha256';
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
        expect(checkBuiltScripts(html, [html.match(/\/assets\/theme\.[0-9a-f]{20}\.js/)![0]], siteBuiltPlan(bundle([ext(), code('window.__mine = 1;', { placement: 'bodyEnd' })]), 'P1')).ok).toBe(true);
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
    const plan = (head: string[] = [], bodyEnd: string[] = []) => ({ head, bodyEnd, forms: [] as string[] });
    const inHeadOf = (t: string): string => `<!doctype html><html><head>${t}</head><body></body></html>`;
    it('an absolute address is still refused for a theme or pack script, and accepted only as a planned tag', () => {
        const abs = 'https://widget.example.com/w.js';
        const tag = `<script src="${abs}" defer></script>`;
        const html = page2(tag);
        expect(checkBuiltScripts(html, [abs]).code).toBe('invalid_script_address');
        expect(checkBuiltScripts(html, []).code).toBe('script_not_allowed');
        expect(checkBuiltScripts(inHeadOf(tag), [], plan([tag]))).toMatchObject({ ok: true, scripts: [abs] });
        expect(checkBuiltScripts(page2(`<script src="${S}"></script>`), [], plan([], [`<script src="${S}"></script>`])).ok).toBe(true);
        expect(checkBuiltScripts(page2(`<script src="${S}"></script>`), [S]).code).toBe('invalid_script_address');
    });
    it('only the exact tags of the plan: the attributes, no inline code, nothing between the tags', () => {
        const abs = 'https://widget.example.com/w.js';
        const good = `<script src="${abs}" async defer type="module" crossorigin="anonymous" integrity="sha384-${'A'.repeat(64)}" data-x="y"></script>`;
        expect(checkBuiltScripts(inHeadOf(good), [], plan([good])).ok).toBe(true);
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
            expect(checkBuiltScripts(inHeadOf(bad), [], plan([good])).ok, bad).toBe(false);
        }
        expect(checkBuiltScripts(page2(good), [], plan([good])).ok).toBe(false); // in the body, not in the head
    });
    it('the consent form: type text/plain, a category and data-src, never a src', () => {
        const abs = 'https://widget.example.com/w.js';
        const good = [`<script type="text/plain" data-qs-consent="analytics" data-src="${abs}" async></script>`, `<script type="text/plain" data-qs-consent="marketing" data-src="${S}" data-type="module"></script>`];
        const inHead = (t: string): boolean => checkBuiltScripts(inHeadOf(t), [], plan(good)).ok;
        expect(inHead(good[0])).toBe(true);
        expect(inHead(good[1])).toBe(true);
        for (const bad of [
            `<script type="text/plain" data-qs-consent="ads" data-src="${abs}"></script>`,
            `<script type="text/plain" data-qs-consent="analytics" data-src="https://evil.example/e.js"></script>`,
            `<script type="text/plain" data-qs-consent="analytics" src="${abs}"></script>`,
            `<script type="text/plain" data-qs-consent="analytics" data-src="${abs}">x</script>`,
            `<script type="text/plain" data-src="${abs}"></script>`,
            `<script data-qs-consent="analytics" data-src="${abs}"></script>`,
            `<script type="text/plain" data-qs-consent="analytics" data-src="${abs}" onerror="x()"></script>`,
        ]) {
            expect(inHead(bad), bad).toBe(false);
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
        const consentFile = out.files.find((f) => f.path === engineScripts.consent.address)!;
        expect(tail).toMatch(new RegExp(`^<script src="${consentFile.path}" defer data-qs-site="[^"]*" data-qs-text="[^"]+" data-qs-accept="[^"]+" data-qs-reject="[^"]+"></script>\\n</body>\\n</html>\\n$`));
        expect(checkBuiltScripts(html, [], siteBuiltPlan(bundle(scripts(), {}, false), 'P1')).ok).toBe(true);
    });
    it('the consent file is one fixed file; the texts are attributes of its tag (the site\'s own, else the language default)', () => {
        const mk = (over: Partial<SiteBundle['site']>) => buildSite(bundle(scripts(), over, false));
        const tagOf = (o: ReturnType<typeof buildSite>): string => page(o, '/').match(/<script src="[^"]*" defer data-qs-site[^>]*><\/script>/)![0];
        expect(tagOf(mk({}))).toContain('data-qs-text="This site uses scripts');
        expect(tagOf(mk({ language: 'ro' }))).toContain('Acest site folosește');
        expect(tagOf(mk({ consent: { text: 'We count </script><b>', accept: 'Yes', reject: 'No' } }))).toContain('data-qs-text="We count &lt;/script&gt;&lt;b&gt;" data-qs-accept="Yes" data-qs-reject="No"');
        const a = mk({}).files.find((f) => f.path === engineScripts.consent.address)!;
        const b = mk({ language: 'de' }).files.find((f) => f.path === engineScripts.consent.address)!;
        expect(a.content).toBe(b.content);
        expect(a.content).toBe(engineScripts.consent.body);
        expect(sha256Hex(a.content)).toBe(engineScripts.consent.sha256);
        expect(a.path).toBe(`/assets/site.${engineScripts.consent.sha256.slice(0, 20)}.js`);
        expect(a.content).not.toMatch(/innerHTML|eval\(|document\.write/);
    });
    it('no category: no banner, no consent file, no text/plain script', () => {
        const out = buildSite(bundle([ext(), code('x=1')], {}, false));
        expect(out.files.some((f) => f.path === engineScripts.consent.address)).toBe(false);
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
            expect(html).not.toContain('data-qs-consent');
            expect(html).not.toContain('/assets/site.');
        }
        expect(renderPreviewDocument(b, 'P1').sandbox).toBe('');
    });
});

describe('site scripts: every file is verifiable without rendering', () => {
    it('siteScriptFiles lists one file per entry with inline code, the body is the code or the filled template', () => {
        const scripts = [
            code('window.__a = 1;'),
            { id: 'g', name: 'GA', kind: 'preset', preset: 'ga4', values: { measurementId: 'G-ABC123DEF4' }, ...base, consent: 'analytics' } as SiteScript,
            { id: 'pl', name: 'P', kind: 'preset', preset: 'plausible', values: { domain: 'example.com' }, ...base } as SiteScript,
            ext({ id: 'x' }),
            code('off', { id: 'o', enabled: false }),
        ];
        const files = siteScriptFiles({ scripts });
        expect(files.map((f) => f.entryId)).toEqual(['c1', 'g', 'qs-consent']);
        expect(files[0]).toEqual({ address: `/assets/site.${sha256Hex('window.__a = 1;').slice(0, 20)}.js`, body: 'window.__a = 1;', entryId: 'c1' });
        expect(files[1].body).toContain("gtag('config','G-ABC123DEF4')");
        expect(files[1].body).not.toContain('{{');
        const out = buildSite(bundle(scripts, {}, false));
        expect(out.files.filter((f) => /^\/assets\/site\..*\.js$/.test(f.path)).map((f) => [f.path, f.content])).toEqual(files.map((f) => [f.address, f.body]).sort((a, b) => (a[0] < b[0] ? -1 : 1)));
    });
    it('the catalogue carries the presets with templates and the engine scripts', async () => {
        const { catalog } = await import('../src');
        expect((catalog.siteScriptPresets as Array<{ id: string; inline?: string }>).find((p) => p.id === 'ga4')!.inline).toContain('{{measurementId}}');
        expect(catalog.engineScripts!.consent.body).toBe(engineScripts.consent.body);
    });
});
