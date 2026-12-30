import { describe, expect, it } from 'vitest';
import { block, COLLECTIONS, doc, makeBundle, makePage, MEDIA, page, renderBundles, SAMPLE_ROWS } from '../scripts/fixtures';
import { buildSite, catalog, fillTemplate, renderPreview, validateDocument } from '../src';
import type { BlockNode, DataRow, SiteBundle } from '../src';
import { assertSafeHtml } from './helpers';

const dynamic = (): SiteBundle => renderBundles().dynamic;
const byPath = (b: SiteBundle) => Object.fromEntries(buildSite(b).files.map((f) => [f.path, f.content]));
const articles = (blocks: BlockNode[]) =>
    makeBundle(
        {},
        [
            makePage('P1', '/', 'Home', doc(...blocks)),
            makePage('P2', '/blog', 'Post', doc(block('t', 'heading', { text: '{{title}}', level: '2' })), { kind: 'item', itemCollection: 'content/articles' }),
        ],
        { collections: COLLECTIONS, media: { ...MEDIA } },
    );
const list = (settings: Record<string, unknown> = {}): BlockNode => block('l', 'data-list', { collection: 'content/articles', titleField: 'title', ...settings });

describe('dynamic pages in a build', () => {
    it('builds without warnings, with the item file at <path>/[key] and none at the item page path', () => {
        const r = buildSite(dynamic());
        expect(r.warnings).toEqual([]);
        expect(r.files.map((f) => f.path)).toEqual(['/', '/blog/[key]', '/people', '/404', '/sitemap.xml', '/robots.txt', expect.stringMatching(/^\/assets\/site\.[0-9a-f]{12}\.css$/)]);
        expect(r.routes).toEqual([{ pageId: 'P1', path: '/' }, { pageId: 'P2', path: '/blog/[key]' }, { pageId: 'P3', path: '/people' }]);
    });

    it('is deterministic', () => {
        expect(buildSite(dynamic())).toEqual(buildSite(dynamic()));
    });

    it('the item file starts with its marker, and the sitemap has one list region for it', () => {
        const f = byPath(dynamic());
        expect(f['/blog/[key]'].startsWith('<!--qs:item {"collection":"content/articles","months":["ianuarie"')).toBe(true);
        expect(f['/blog/[key]']).toContain('<link rel="canonical" href="https://example.com/site/blog/{{slug|seg}}">');
        expect(f['/sitemap.xml']).toContain('<!--qs:list {"collection":"content/articles","filters":[],"sort":null,"size":1000,');
        expect(f['/sitemap.xml']).toContain('<loc>https://example.com/site/blog/{{slug|seg}}</loc>');
        expect(f['/sitemap.xml']).not.toContain('<loc>https://example.com/site/blog</loc>');
    });

    it('a data list is a region with its each, empty and pager parts', () => {
        const home = byPath(dynamic())['/'];
        expect(home).toContain('<!--qs:list {"collection":"content/articles","filters":[{"field":"views","op":"gt","value":"\\u002d1"}]');
        for (const m of ['<!--qs:each-->', '<!--/qs:each-->', '<!--qs:empty-->', '<!--/qs:empty-->', '<!--qs:pager-->', '<!--/qs:pager-->', '<!--/qs:list-->']) {
            expect(home).toContain(m);
        }
        expect(home).toContain('href="/site/blog/{{slug|seg}}"');
        expect(home).toContain('{{publishedAt|date}}');
        expect(home).toContain('<img src="{{cover|url}}"');
    });

    it('every page is safe markup (the only comments are region markers) with no script and no style', () => {
        for (const f of buildSite(dynamic()).files.filter((x) => x.contentType === 'text/html')) {
            assertSafeHtml(f.content);
            expect(f.content).not.toMatch(/\sstyle\s*=/i);
        }
    });

    it('the three layouts', () => {
        const f = byPath(dynamic());
        expect(f['/']).toContain('class="qs-dl qs-dl-cards"');
        expect(f['/people']).toContain('class="qs-dl qs-dl-table"');
        expect(f['/people']).toContain('class="qs-dl qs-dl-list"');
        expect(f['/people']).toContain('<th scope="col">Name</th>');
    });

    it('a link to a url field uses |url, a link to an item page uses |seg', () => {
        const f = byPath(dynamic());
        expect(f['/people']).toContain('<a class="qs-dl-link" href="{{site|url}}">');
        expect(f['/']).toContain('<a class="qs-dl-link" href="/site/blog/{{slug|seg}}">');
    });

    it('the css is in the stylesheet only when a data block is used', () => {
        const css = (b: SiteBundle) => buildSite(b).files.find((x) => x.contentType === 'text/css')!.content;
        expect(css(dynamic())).toContain('.qs-dl-cards');
        expect(css(renderBundles().minimal)).not.toContain('.qs-dl-cards');
    });

    it('a collection that is not in the bundle gives a warning and nothing (a placeholder in the preview)', () => {
        const b = articles([list({ collection: 'content/nope' })]);
        const r = buildSite(b);
        expect(r.files[0].content).not.toContain('qs:list');
        expect(r.warnings.some((w) => w.includes('content/nope'))).toBe(true);
        expect(renderPreview(b, 'P1')).toContain('Data list: the collection content/nope is not one of the site');
        expect(renderPreview(b, 'P1')).toContain('data-block-id="l"');
    });

    it('an item page of a collection without a key field, or as the home page, is skipped with a warning', () => {
        const noKey = makeBundle({}, [makePage('P1', '/', 'Home', doc()), makePage('P2', '/p', 'P', doc(), { kind: 'item', itemCollection: 'datasets/people' })], { collections: COLLECTIONS });
        expect(buildSite(noKey).routes).toEqual([{ pageId: 'P1', path: '/' }]);
        expect(buildSite(noKey).warnings).toHaveLength(1);
        const home = makeBundle({}, [makePage('P1', '/', 'Home', doc(), { kind: 'item', itemCollection: 'content/articles' })], { collections: COLLECTIONS });
        expect(buildSite(home).routes).toEqual([]);
        expect(buildSite(home).warnings.length).toBeGreaterThan(0);
    });

    it('data blocks that need an item page warn on an ordinary page', () => {
        const b = articles([block('x', 'data-text', { field: 'body' }), block('y', 'data-image', { field: 'cover' })]);
        const r = buildSite(b);
        expect(r.files[0].content).not.toContain('{{');
        expect(r.warnings.some((w) => w.includes('item page'))).toBe(true);
        expect(renderPreview(b, 'P1')).toContain('data-block-id="x"');
    });

    it('a list that links to a page that is not an item page of its collection is not linked', () => {
        const r = buildSite(articles([list({ linkTo: 'item', itemPage: page('P1') })]));
        expect(r.files[0].content).not.toContain('qs-dl-link');
        expect(r.warnings.some((w) => w.includes('not an item page'))).toBe(true);
    });

    it('size is clamped to 1..50', () => {
        const home = (size: unknown) => byPath(articles([list({ size })]))['/'];
        expect(home(500)).toContain('"size":50');
        expect(home(0)).toContain('"size":1');
        expect(home(undefined)).toContain('"size":10');
        expect(home(7.9)).toContain('"size":7');
    });
});

describe('{{ in a built page', () => {
    it('is written escaped outside item pages, in every place', () => {
        const b = makeBundle({ title: 'A {{title}} B', footerText: '{{x}}' }, [
            makePage('P1', '/', 'Home {{title}}', doc(block('h', 'heading', { text: '{{title}} and {{', level: '2' }), block('r', 'richText', { body: '{{body|md}} [x]({{slug}})' })), {
                seo: { title: '{{title}}', description: '{{{{', ogImageMediaId: null, canonicalUrl: '', noindex: false },
            }),
        ]);
        const f = byPath(b);
        for (const [path, file] of Object.entries(f)) {
            if (!path.endsWith('.css')) {
                expect(file, path).not.toContain('{{');
            }
        }
        expect(f['/']).toContain('&#123;&#123;title}} and &#123;&#123;');
    });

    it('on an item page only the fields of its collection become tokens, other names are literal text', () => {
        const f = byPath(dynamic())['/blog/[key]'];
        expect(f).toContain('{{publishedAt|date}}');
        expect(f).toContain('{{tags}}');
        expect(f).toContain('{{views}}');
        expect(f).toContain('literal &#123;&#123;nope}} and &#123;&#123;');
        expect(f).not.toContain('{{nope}}');
    });

    it('tokens work in string, text and markdown settings, list items and the SEO fields', () => {
        const b = articles([]);
        b.pages[1].document = doc(
            block('c', 'cards', { title: 'T {{title}}', items: [{ title: '{{title}}', text: 'x {{excerpt}}' }] }),
            block('r', 'richText', { body: '**{{title}}**' }),
            block('f', 'faq', { items: [{ question: '{{title}}?', answer: '{{body}}' }] }),
        );
        b.pages[1].seo = { ...b.pages[1].seo, title: '{{title}} | S', description: '{{excerpt}}' };
        const f = byPath(b)['/blog/[key]'];
        expect(f).toContain('<title>{{title}} | S</title>');
        expect(f).toContain('<meta name="description" content="{{excerpt}}">');
        expect(f).toContain('<strong>{{title}}</strong>');
        expect(f).toContain('x {{excerpt}}');
        expect(f).toContain('{{title}}?');
    });

    it('a name with a modifier or spaces is never a token in a setting', () => {
        const b = articles([]);
        b.pages[1].document = doc(block('t', 'heading', { text: '{{title|md}} {{ title }} {{title}}', level: '2' }));
        const f = byPath(b)['/blog/[key]'];
        expect(f).toContain('&#123;&#123;title|md}} &#123;&#123; title }} {{title}}');
    });

    it('the private marker characters in a bundle cannot forge a token', () => {
        const b = articles([block('i', 'image', { image: 'M1' })]);
        b.media.M1 = { ...b.media.M1, alt: '\uE0000\uE001' };
        b.pages[1].document = doc(block('h', 'heading', { text: 'a\uE0000\uE001b', level: '2' }), block('t', 'heading', { text: '{{title}}', level: '2' }));
        const f = byPath(b);
        expect(f['/']).toContain('alt="0"');
        expect(f['/']).not.toMatch(/[\uE000\uE001]/);
        expect(f['/blog/[key]']).toContain('>a0b</h2>');
        expect(f['/blog/[key]']).not.toMatch(/[\uE000\uE001]/);
    });
});

describe('hostile settings in a list region', () => {
    it('cannot break out of the marker comment', () => {
        const nasty = '--> <script>alert(1)</script> <!-- {{title}} "x" \\ \u2028';
        const b = articles([list({ heading: nasty, emptyText: nasty, filters: [{ field: 'title', op: 'eq', value: nasty }] })]);
        const home = byPath(b)['/'];
        const marker = /<!--qs:list (.*?)-->/s.exec(home)![1];
        expect(marker).not.toMatch(/-->|<|>/);
        const spec = JSON.parse(marker);
        expect(spec.filters[0].value).toBe(nasty);
        assertSafeHtml(home);
        expect(home).not.toContain('<script');
    });

    it('a filter on a field that is not in the collection is kept as written (it matches nothing at fill time), a sort on one is dropped', () => {
        const home = byPath(articles([list({ filters: [{ field: 'secret', op: 'eq', value: 'x' }], sortField: 'secret' })]))['/'];
        expect(home).toContain('"field":"secret"');
        expect(home).toContain('"sort":null');
    });
});

describe('renderPreview with data', () => {
    it('fills lists with sample rows, links items, formats dates in the site language', () => {
        const h = renderPreview(dynamic(), 'P1', { data: SAMPLE_ROWS });
        expect(h).toContain('30 decembrie 2026');
        expect(h).toContain('Hello &lt;World&gt;');
        expect(h).toContain('href="/site/blog/second%20post"');
        expect(h).not.toContain('<!--qs:');
        expect(h).not.toContain('{{');
        assertSafeHtml(h, { allowStyleElement: true });
    });

    it('an item page shows the first row', () => {
        const h = renderPreview(dynamic(), 'P2', { data: SAMPLE_ROWS });
        expect(h).toContain('id="article-title" data-block-id="t">Hello &lt;World&gt;</h2>');
        expect(h).toContain('<title>Hello &lt;World&gt; · Blog</title>');
        expect(h).toContain('<strong>bold</strong>');
        expect(h).toContain('literal &#123;&#123;nope}}');
        expect(h).not.toContain('<!--qs:');
    });

    it('without data the lists say the content is not available and an item page is empty', () => {
        const h = renderPreview(dynamic(), 'P1');
        expect(h).toContain('<p class="qs-data-unavailable">Acest conținut nu este disponibil acum.</p>');
        expect(renderPreview(dynamic(), 'P2')).not.toContain('{{');
    });

    it('shows only the public fields of the collection', () => {
        const rows: DataRow[] = [{ name: 'Ana', secret: 'TOP SECRET', role: 'x' }];
        const h = renderPreview(dynamic(), 'P3', { data: { 'datasets/people': rows } });
        expect(h).toContain('Ana');
        expect(h).not.toContain('TOP SECRET');
    });

    it('hostile rows cannot add markup', () => {
        const evil: DataRow = {
            title: '<script>alert(1)</script>',
            slug: '"onmouseover="x',
            excerpt: '<img src=x onerror=1>',
            body: '[a](javascript:alert(1)) <b>x</b> {{title}}',
            cover: 'javascript:alert(1)',
            publishedAt: '<b>',
            tags: ['</title>', '{{x}}'],
            views: 1,
            link: '//evil.example',
        };
        for (const id of ['P1', 'P2']) {
            const h = renderPreview(dynamic(), id, { data: { 'content/articles': [evil, evil] } });
            expect(h).not.toContain('<script');
            expect(h).not.toMatch(/<img[^>]*onerror/i);
            expect(h).not.toMatch(/href="javascript:/i);
            expect(h).not.toMatch(/src="javascript:/i);
            expect(h).not.toContain('{{');
            assertSafeHtml(h, { allowStyleElement: true });
        }
    });
});

describe('fill of a built file', () => {
    const rows = (id: string) => (id === 'content/articles' ? { rows: SAMPLE_ROWS[id], fields: COLLECTIONS[id].fields.map((x) => x.name) } : null);

    it('fills the item file of the dynamic bundle for a row, and leaves a stylesheet as it is', () => {
        const f = byPath(dynamic());
        const out = fillTemplate(f['/blog/[key]'], { row: SAMPLE_ROWS['content/articles'][0], rows });
        expect(out).toContain('<title>Hello &lt;World&gt; · Blog</title>');
        expect(out).toContain('href="https://example.com/site/blog/hello-world"');
        expect(out).toContain('<a class="qs-dl-link" href="/site/blog/second%20post">Second post</a>');
        expect(out).not.toContain('<!--qs:');
        expect(out).not.toContain('{{');
        const css = Object.entries(f).find(([p]) => p.endsWith('.css'))![1];
        expect(fillTemplate(css)).toBe(css);
    });

    it('fills the sitemap with one url per row', () => {
        const sm = byPath(dynamic())['/sitemap.xml'];
        const out = fillTemplate(sm, { rows: () => ({ rows: SAMPLE_ROWS['content/articles'], fields: ['slug'] }) });
        expect(out).toContain('<loc>https://example.com/site/blog/hello-world</loc>');
        expect(out).toContain('<loc>https://example.com/site/blog/second%20post</loc>');
        expect(out).not.toContain('<!--qs:');
        expect(fillTemplate(sm, { rows: () => null })).not.toContain('{{');
    });
});

describe('the catalogue and validation of data blocks', () => {
    it('has the three data blocks, two of them for item pages only', () => {
        expect(catalog.blocks.filter((b) => b.itemPageOnly).map((b) => b.type)).toEqual(['data-text', 'data-image']);
        expect(catalog.blocks.find((b) => b.type === 'data-list')!.fields.map((f) => f.name)).toEqual([
            'collection', 'layout', 'titleField', 'textField', 'imageField', 'dateField', 'columns', 'linkTo', 'itemPage', 'linkField', 'filters', 'sortField', 'sortDir', 'size', 'paged', 'heading', 'emptyText',
        ]);
    });

    it('the documents of the dynamic bundle are valid with its collections as refs', () => {
        const b = dynamic();
        const refs = { mediaIds: Object.keys(MEDIA), formIds: [], pageIds: b.pages.map((p) => p.id), collections: COLLECTIONS, itemPages: { P2: 'content/articles' } };
        for (const p of b.pages) {
            expect(validateDocument(p.document, catalog, refs, { kind: p.kind, itemCollection: p.itemCollection }), p.id).toEqual([]);
        }
    });
});
