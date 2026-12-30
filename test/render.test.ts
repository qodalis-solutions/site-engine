import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { allBlocksDocument, block, doc, FORM, makeBundle, makePage, MEDIA, page, renderBundles, url } from '../scripts/fixtures';
import { renderVectorFiles } from '../scripts/vector-files';
import { buildSite, catalog, renderPreview, sha256Hex } from '../src';
import type { BlockNode, SiteBundle } from '../src';
import { assertSafeHtml } from './helpers';

const vectorDir = join(__dirname, '..', 'vectors', 'render');
const byPath = (b: SiteBundle) => Object.fromEntries(buildSite(b).files.map((f) => [f.path, f]));
const mainOf = (html: string) => /<main[^>]*>([\s\S]*)<\/main>/.exec(html)![1];

function singlePage(blocks: BlockNode[], over: Partial<SiteBundle['site']> = {}, extra: Partial<SiteBundle> = {}): SiteBundle {
    return makeBundle(over, [makePage('P1', '/', 'Home', doc(...blocks))], { media: MEDIA, forms: [FORM], ...extra });
}

describe('render vectors', () => {
    const files = readdirSync(vectorDir).filter((f) => f.endsWith('.json'));

    it('has at least four bundles and is up to date (run `npm run vectors`)', () => {
        expect(files.length).toBeGreaterThanOrEqual(4);
        const expected = renderVectorFiles();
        expect(Object.keys(expected).sort()).toEqual(files.map((f) => `render/${f}`).sort());
        for (const f of files) {
            expect(readFileSync(join(vectorDir, f), 'utf8')).toBe(expected[`render/${f}`]);
        }
    });

    for (const f of files) {
        it(`${f}: every file hashes as pinned`, () => {
            const v = JSON.parse(readFileSync(join(vectorDir, f), 'utf8')) as { bundle: SiteBundle; files: Record<string, string> };
            const out = Object.fromEntries(buildSite(v.bundle).files.map((x) => [x.path, sha256Hex(x.content)]));
            expect(out).toEqual(v.files);
        });
    }
});

describe('determinism', () => {
    const shuffle = (v: unknown): unknown => {
        if (Array.isArray(v)) return v.map(shuffle);
        if (v && typeof v === 'object') {
            return Object.fromEntries(Object.entries(v as object).reverse().map(([k, x]) => [k, shuffle(x)]));
        }
        return v;
    };
    for (const [name, bundle] of Object.entries(renderBundles())) {
        it(`${name}: same bundle, same bytes; key order does not matter`, () => {
            const a = buildSite(bundle);
            expect(buildSite(JSON.parse(JSON.stringify(bundle)))).toEqual(a);
            expect(buildSite(shuffle(bundle) as SiteBundle)).toEqual(a);
        });
    }
});

describe('buildSite', () => {
    it('returns the files of a two-page site', () => {
        const b = makeBundle({}, [makePage('P1', '/', 'Home', doc()), makePage('P2', '/about', 'About', doc())]);
        const r = buildSite(b);
        expect(r.files.map((f) => f.path)).toEqual([
            '/', '/about', '/404', '/sitemap.xml', '/robots.txt', expect.stringMatching(/^\/assets\/site\.[0-9a-f]{12}\.css$/),
        ]);
        expect(r.files.map((f) => f.contentType)).toEqual(['text/html', 'text/html', 'text/html', 'application/xml', 'text/plain', 'text/css']);
        expect(r.files.map((f) => f.status)).toEqual([undefined, undefined, 404, undefined, undefined, undefined]);
        expect(r.routes).toEqual([{ pageId: 'P1', path: '/' }, { pageId: 'P2', path: '/about' }]);
        expect(r.warnings).toEqual([]);
    });

    it('names the stylesheet by the first 12 hex of its SHA-256 and links it', () => {
        const r = buildSite(renderBundles().minimal);
        const css = r.files.find((f) => f.contentType === 'text/css')!;
        expect(css.path).toBe(`/assets/site.${sha256Hex(css.content).slice(0, 12)}.css`);
        for (const f of r.files.filter((x) => x.contentType === 'text/html')) {
            expect(f.content).toContain(`<link rel="stylesheet" href="${css.path}">`);
        }
    });

    it('puts the stylesheet under the base path', () => {
        const r = buildSite(renderBundles().prefixed);
        const css = r.files.find((f) => f.contentType === 'text/css')!;
        expect(r.files[0].content).toContain(`href="/site${css.path}"`);
    });

    it('includes only the styles of the block types the site uses', () => {
        const min = buildSite(renderBundles().minimal).files.find((f) => f.contentType === 'text/css')!.content;
        const all = buildSite(renderBundles()['all-blocks']).files.find((f) => f.contentType === 'text/css')!.content;
        expect(min).toContain('.qs-rich-text');
        expect(min).not.toContain('.qs-pricing');
        expect(min).toContain('--qs-primary:');
        for (const sel of ['.qs-hero', '.qs-plan', '.qs-faq-item', '.qs-card', '.qs-stat', '.qs-form-el', '.qs-columns', '.qs-section']) {
            expect(all).toContain(sel);
        }
        expect(all).toContain('prefers-reduced-motion');
        expect(all).toContain(':focus-visible');
    });

    it('never emits a script, a style attribute or an inline style, and is safe markup', () => {
        for (const bundle of Object.values(renderBundles())) {
            for (const f of buildSite(bundle).files.filter((x) => x.contentType === 'text/html')) {
                expect(f.content).not.toMatch(/<script/i);
                expect(f.content).not.toMatch(/\sstyle\s*=/i);
                expect(f.content).not.toMatch(/<style/i);
                expect(f.content).not.toContain('data-block-id');
                assertSafeHtml(f.content);
            }
        }
    });

    it('rejects a bundle of another engine', () => {
        expect(() => buildSite({ ...renderBundles().minimal, engine: 2 as never })).toThrow(/engine/);
    });

    it('warns about a page that cannot be served and keeps going', () => {
        const b = makeBundle({}, [
            makePage('P1', '/', 'Home', doc()),
            makePage('P2', '/Bad Path', 'x', doc()),
            makePage('P3', '/404', 'x', doc()),
            makePage('P4', '/assets/x', 'x', doc()),
            makePage('P5', '/', 'dup', doc()),
        ]);
        const r = buildSite(b);
        expect(r.routes).toEqual([{ pageId: 'P1', path: '/' }]);
        expect(r.warnings).toHaveLength(4);
    });

    it('warns about invalid documents but still renders', () => {
        const r = buildSite(singlePage([block('h', 'hero', {}), block('x', 'nope')]));
        expect(r.warnings.some((w) => w.includes('settings.title') && w.includes('required'))).toBe(true);
        expect(r.warnings.some((w) => w.includes('unknown block type "nope"'))).toBe(true);
    });
});

describe('sitemap, robots and the 404 page', () => {
    it('lists pages in the sitemap with absolute URLs, not the ones with inSitemap false or noindex', () => {
        const f = byPath(renderBundles()['all-blocks']);
        expect(f['/sitemap.xml'].content).toBe(
            '<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n' +
                '<url><loc>https://example.com/</loc><lastmod>2026-12-30T10:00:00Z</lastmod></url>\n' +
                '<url><loc>https://example.com/about</loc><lastmod>2026-12-30T10:00:00Z</lastmod></url>\n</urlset>\n',
        );
        const b = singlePage([], {}, {});
        b.pages[0].seo.noindex = true;
        expect(byPath(b)['/sitemap.xml'].content).not.toContain('<loc>');
    });

    it('uses the prefix in sitemap and robots', () => {
        const f = byPath(renderBundles().prefixed);
        expect(f['/sitemap.xml'].content).toContain('<loc>https://example.com/site</loc>');
        expect(f['/sitemap.xml'].content).toContain('<loc>https://example.com/site/about/team</loc>');
        expect(f['/robots.txt'].content).toBe('User-agent: *\nAllow: /\nSitemap: https://example.com/site/sitemap.xml\n');
    });

    it('disallows everything when the site is not indexable, and omits the sitemap without baseUrl', () => {
        const r = buildSite(renderBundles()['non-indexable']);
        expect(r.files.map((f) => f.path)).not.toContain('/sitemap.xml');
        expect(r.files.find((f) => f.path === '/robots.txt')!.content).toBe('User-agent: *\nDisallow: /\n');
        const indexableNoBase = buildSite(makeBundle({ baseUrl: '' }, [makePage('P1', '/', 'Home', doc())]));
        expect(indexableNoBase.files.map((f) => f.path)).not.toContain('/sitemap.xml');
        expect(indexableNoBase.warnings.some((w) => w.includes('sitemap'))).toBe(true);
    });

    it('builds a 404 page with the header, the footer and the 404 status', () => {
        const f = byPath(renderBundles()['all-blocks'])['/404'];
        expect(f.status).toBe(404);
        expect(f.content).toContain('<h1>Page not found</h1>');
        expect(f.content).toContain('class="qs-header"');
        expect(f.content).toContain('class="qs-footer"');
        expect(f.content).toContain('<meta name="robots" content="noindex">');
    });
});

describe('page structure', () => {
    it('has the head the design lists', () => {
        const html = byPath(renderBundles()['all-blocks'])['/'].content;
        expect(html).toContain('<html lang="en">');
        expect(html).toContain('<meta name="viewport" content="width=device-width, initial-scale=1">');
        expect(html).toContain('<title>Acme: everything</title>');
        expect(html).toContain('<meta name="description" content="The home page.">');
        expect(html).toContain('<link rel="canonical" href="https://example.com/">');
        expect(html).toContain('<meta property="og:title" content="Acme: everything">');
        expect(html).toContain('<meta property="og:type" content="website">');
        expect(html).toContain('<meta property="og:url" content="https://example.com/">');
        expect(html).toContain('<meta property="og:image" content="https://example.com/api/qd/site/public/media/M1/hero.jpg">');
        expect(html).toContain('<link rel="icon" href="/api/qd/site/public/media/M5/fav.png">');
        expect(html).not.toContain('name="robots"');
    });

    it('builds the title from the page and the site, and from the seo title', () => {
        const f = byPath(renderBundles()['all-blocks']);
        expect(f['/about'].content).toContain('<title>About · Acme Inc.</title>');
        expect(f['/'].content).toContain('<title>Acme: everything</title>');
        expect(byPath(renderBundles().minimal)['/'].content).toContain('<title>Acme Inc.</title>');
    });

    it('asks for noindex when the page or the site says so', () => {
        const f = byPath(renderBundles()['non-indexable']);
        expect(f['/'].content).toContain('<meta name="robots" content="noindex">');
        expect(f['/info'].content).toContain('<meta name="robots" content="noindex">');
        expect(f['/'].content).not.toContain('rel="canonical"');
    });

    it('uses the seo canonical URL when given', () => {
        const b = singlePage([]);
        b.pages[0].seo.canonicalUrl = 'https://other.example/home';
        expect(byPath(b)['/'].content).toContain('<link rel="canonical" href="https://other.example/home">');
    });

    it('has a skip link, landmarks and exactly one h1', () => {
        for (const bundle of Object.values(renderBundles())) {
            for (const f of buildSite(bundle).files.filter((x) => x.contentType === 'text/html')) {
                expect(f.content.match(/<h1[ >]/g)).toHaveLength(1);
                expect(f.content).toContain('<a class="qs-skip" href="#main">');
                expect(f.content).toContain('<main id="main"');
            }
        }
        const f = byPath(renderBundles()['all-blocks']);
        expect(f['/'].content).toContain('<h1 class="qs-hero-title">Everything in one page</h1>');
        expect(f['/'].content.match(/<h2 class="qs-hero-title">/g)).toHaveLength(1);
        expect(f['/about'].content).toContain('<h1 class="qs-sr">About</h1>');
    });

    it('has header and footer on default and narrow pages, neither on landing pages', () => {
        const f = byPath(renderBundles().prefixed);
        expect(f['/'].content).toContain('<header');
        expect(f['/'].content).toContain('<footer');
        expect(f['/promo'].content).not.toContain('<header');
        expect(f['/promo'].content).not.toContain('<footer');
        const narrow = byPath(renderBundles()['all-blocks'])['/about'].content;
        expect(narrow).toContain('qs-main qs-main-narrow');
    });

    it('marks the current menu item with aria-current and renders the phone menu with details', () => {
        const f = byPath(renderBundles()['all-blocks']);
        expect(f['/'].content).toContain('<a href="/" aria-current="page">Home</a>');
        expect(f['/about'].content).toContain('<a href="/about" aria-current="page">About</a>');
        expect(f['/about'].content).not.toContain('<a href="/" aria-current="page">');
        expect(f['/'].content).toContain('<details class="qs-mobile">');
        expect(f['/'].content).toContain('<a href="https://docs.example.org" target="_blank" rel="noopener">Docs</a>');
    });

    it('leaves out a menu item whose page is not in the bundle', () => {
        const r = buildSite(renderBundles()['all-blocks']);
        expect(r.files[0].content).not.toContain('Gone');
        expect(r.warnings.some((w) => w.includes('"Gone"'))).toBe(true);
    });

    it('puts the base path in front of page links and root-relative links', () => {
        const f = byPath(renderBundles().prefixed);
        const home = f['/'].content;
        expect(home).toContain('<a class="qs-brand" href="/site">');
        expect(home).toContain('<a href="/site/about" aria-current="false">'.replace(' aria-current="false"', ''));
        expect(home).toContain('<a href="/site/blog">Blog</a>');
        expect(home).toContain('<a href="/site/privacy">Privacy</a>');
        expect(home).toContain('<a href="/site/about/team">Team</a>');
        expect(f['/about'].content).toContain('<a href="/site/privacy">root link</a>');
        expect(f['/about'].content).toContain('<a href="#top">a page</a>');
    });

    it('sets the language and writes the footer text escaped with line breaks', () => {
        expect(byPath(renderBundles().prefixed)['/'].content).toContain('<html lang="ro">');
        expect(byPath(renderBundles()['all-blocks'])['/'].content).toMatch(/<footer class="qs-footer"[^>]*>.*<p>Copyright Acme\.<br>\s*All rights reserved\.<\/p>/s);
    });
});

describe('links, images and video', () => {
    it('renders a link to a page that is not in the bundle as plain text, with a warning', () => {
        const b = singlePage([block('c', 'cta', { title: 'T', primaryLabel: 'Go', primaryLink: page('P404') })]);
        const r = buildSite(b);
        const html = r.files[0].content;
        expect(html).toContain('<span class="qs-btn qs-btn-primary">Go</span>');
        expect(html).not.toContain('P404');
        expect(r.warnings.some((w) => w.includes('page that is not in the site'))).toBe(true);
    });

    it('adds rel=noopener to external links only', () => {
        const b = singlePage([block('c', 'cta', { title: 'T', primaryLabel: 'A', primaryLink: url('https://example.org'), secondaryLabel: 'B', secondaryLink: url('mailto:a@b.c') })]);
        const html = buildSite(b).files[0].content;
        expect(html).toContain('<a class="qs-btn qs-btn-primary" href="https://example.org" rel="noopener">A</a>');
        expect(html).toContain('<a class="qs-btn qs-btn-secondary" href="mailto:a@b.c">B</a>');
    });

    it('adds rel=noopener to external markdown links, drops images and raw HTML', () => {
        const b = singlePage([block('t', 'richText', { body: '[x](https://example.org) ![img](/a.png) <b>raw</b> [bad](javascript:alert(1)) [rel](/a) [rel2](a)' })]);
        const html = buildSite(b).files[0].content;
        expect(html).toContain('<a href="https://example.org" rel="noopener">x</a>');
        expect(html).not.toContain('<img');
        expect(html).not.toContain('<b>');
        expect(html).toContain('&lt;b&gt;raw&lt;/b&gt;');
        expect(html).not.toContain('href="javascript');
        expect(html).toContain('<a href="/a">rel</a>');
        expect(html).not.toContain('href="a"');
    });

    it('shifts markdown headings below the page title', () => {
        const html = buildSite(singlePage([block('t', 'richText', { body: '# One\n\n## Two\n\n###### Six' })])).files[0].content;
        expect(html).toContain('<h2>One</h2>');
        expect(html).toContain('<h3>Two</h3>');
        expect(html).toContain('<h6>Six</h6>');
        expect(html.match(/<h1[ >]/g)).toHaveLength(1);
    });

    it('renders images with size, lazy loading, and the first one eager with high priority', () => {
        const b = singlePage([
            block('i1', 'image', { image: 'M1' }),
            block('i2', 'image', { image: 'M6', caption: 'Cap' }),
        ]);
        const html = buildSite(b).files[0].content;
        expect(html).toContain('<img src="/api/qd/site/public/media/M1/hero.jpg" alt="A bright office" width="1600" height="900" loading="eager" fetchpriority="high" decoding="async">');
        expect(html).toContain('<img src="/api/qd/site/public/media/M6/nosize.gif" alt="No size known" loading="lazy" decoding="async">');
        expect(html.match(/fetchpriority/g)).toHaveLength(1);
    });

    it('renders nothing for a missing media id and adds a warning', () => {
        const r = buildSite(singlePage([block('i', 'image', { image: 'NOPE' })]));
        expect(r.files[0].content).not.toContain('<figure');
        expect(r.warnings.some((w) => w.includes('media NOPE'))).toBe(true);
    });

    it('embeds only YouTube (nocookie) and Vimeo, and links anything else', () => {
        const v = (u: string) => buildSite(singlePage([block('v', 'video', { url: u, title: 'T "q"' })])).files[0].content;
        expect(v('https://www.youtube.com/watch?v=dQw4w9WgXcQ')).toContain('<iframe src="https://www.youtube-nocookie.com/embed/dQw4w9WgXcQ" title="T &quot;q&quot;" loading="lazy"');
        expect(v('https://youtu.be/dQw4w9WgXcQ')).toContain('youtube-nocookie.com/embed/dQw4w9WgXcQ');
        expect(v('https://vimeo.com/76979871')).toContain('<iframe src="https://player.vimeo.com/video/76979871"');
        for (const other of ['https://example.org/v.mp4', 'https://evil.example/watch?v=dQw4w9WgXcQ', 'https://www.youtube.com.evil.example/watch?v=dQw4w9WgXcQ', 'https://vimeo.com/abc']) {
            const html = v(other);
            expect(html).not.toContain('<iframe');
            expect(html).toContain(`<a href="${other}" rel="noopener">`);
        }
        expect(v('javascript:alert(1)')).not.toContain('href="javascript');
    });
});

describe('hideOn, anchors and gallery', () => {
    it('adds a hide class per device', () => {
        const b = singlePage([{ ...block('a', 'spacer'), hideOn: ['mobile', 'desktop'] } as BlockNode]);
        expect(buildSite(b).files[0].content).toMatch(/class="qs-b qs-spacer qs-sp-medium qs-top qs-hide-desktop qs-hide-mobile"/);
    });
    it('writes valid anchors as ids and ignores the others', () => {
        const ok = buildSite(singlePage([block('a', 'heading', { text: 'T', anchor: 'my-id' })])).files[0].content;
        expect(ok).toContain('id="my-id"');
        const bad = buildSite(singlePage([block('a', 'heading', { text: 'T', anchor: 'x" onclick="y' })])).files[0].content;
        expect(bad).not.toContain('onclick');
    });
});

describe('the form block', () => {
    it('emits a plain post form with honeypot, hidden page and block, and :target messages', () => {
        const b = makeBundle({}, [makePage('P2', '/contact', 'Contact', doc(block('form1', 'form', { form: 'F1', title: 'Write', text: 'Hi' })))], { forms: [FORM], media: MEDIA });
        const html = buildSite(b).files[0].content;
        const form = /<form[\s\S]*<\/form>/.exec(html)![0];
        expect(form).toContain('<form class="qs-form-el" method="post" action="/api/qd/site/public/forms/F1">');
        expect(form).toContain('<label for="form1-name">Your name<span class="qs-req" aria-hidden="true"> *</span></label><input type="text" id="form1-name" name="name" maxlength="100" placeholder="Ana Pop" required>');
        expect(form).toContain('<input type="email" id="form1-email" name="email" maxlength="2000" autocomplete="email" required>');
        expect(form).toContain('<input type="tel" id="form1-phone" name="phone" maxlength="2000" autocomplete="tel">');
        expect(form).toContain('<select id="form1-topic" name="topic" required><option value="">Choose one</option><option value="Sales">Sales</option>');
        expect(form).toContain('<textarea id="form1-message" name="message" rows="5" maxlength="2000" required></textarea>');
        expect(form).toContain('<input type="checkbox" id="form1-newsletter" name="newsletter" value="1">');
        expect(form).toContain('<input type="text" name="website" tabindex="-1" autocomplete="off">');
        expect(form).toContain('<input type="hidden" name="_page" value="/contact">');
        expect(form).toContain('<input type="hidden" name="_block" value="form1">');
        expect(form).toContain('name="_consent" value="1" required>');
        expect(form).toContain('<button type="submit" class="qs-btn qs-btn-primary">Send</button>');
        expect(html).toContain('<p id="form1-sent" class="qs-msg qs-msg-ok" role="status">Thank you, we will answer soon.</p>');
        expect(html).toContain('<p id="form1-error" class="qs-msg qs-msg-error" role="alert">Something went wrong. Please try again.</p>');
        const css = buildSite(b).files.find((f) => f.contentType === 'text/css')!.content;
        expect(css).toContain('.qs-msg:target{display:block}');
    });

    it('renders nothing, with a warning, for a form that is not in the bundle; no consent box without a label', () => {
        const r = buildSite(singlePage([block('f', 'form', { form: 'F9' })]));
        expect(r.files[0].content).not.toContain('<form');
        expect(r.warnings.some((w) => w.includes('form F9'))).toBe(true);
        const b = singlePage([block('f', 'form', { form: 'F1' })], {}, { forms: [{ ...FORM, consentLabel: null }] });
        expect(buildSite(b).files[0].content).not.toContain('_consent');
    });
});

describe('renderPreview', () => {
    it('is one document with the stylesheet inline and data-block-id on every block root', () => {
        const bundle = renderBundles()['all-blocks'];
        const html = renderPreview(bundle, 'P1');
        expect(html.match(/<style>/g)).toHaveLength(1);
        expect(html).not.toContain('rel="stylesheet"');
        expect(html).toContain('--qs-primary: #2f5bea;');
        const count = (bs: BlockNode[]): number => bs.reduce((n, b) => n + 1 + count(b.children ?? []), 0);
        // the shared part of the bundle adds two blocks (shared1 renders sh-t and sh-b)
        const expected = count(allBlocksDocument().blocks) + 2;
        expect(html.match(/ data-block-id="/g)).toHaveLength(expected);
        for (const id of ['hero1', 'intro-s', 'intro-c', 'intro-t', 'form1', 'stats1']) {
            expect(html).toMatch(new RegExp(`<[a-z0-9]+ class="qs-b [^"]*"(?: id="[^"]*")? data-block-id="${id}">`));
        }
        assertSafeHtml(html, { allowStyleElement: true });
        expect(html).not.toMatch(/<script/i);
    });

    it('throws for an unknown page', () => {
        expect(() => renderPreview(renderBundles().minimal, 'NOPE')).toThrow(/NOPE/);
    });
});

describe('a snapshot per block', () => {
    const seen = new Map<string, BlockNode>();
    const walk = (bs: BlockNode[]): void =>
        bs.forEach((b) => {
            if (!seen.has(b.type)) seen.set(b.type, b);
            walk(b.children ?? []);
        });
    walk(allBlocksDocument().blocks);

    for (const def of catalog.blocks.filter((b) => !b.type.startsWith('data-'))) {
        it(def.type, () => {
            const node = seen.get(def.type)!;
            const bundle = makeBundle({}, [makePage('P1', '/', 'Home', doc(JSON.parse(JSON.stringify(node)))), makePage('P2', '/about', 'About', doc())], { media: MEDIA, forms: [FORM] });
            expect(mainOf(byPath(bundle)['/'].content)).toMatchSnapshot();
        });
    }
});
