import { describe, expect, it } from 'vitest';
import { block, COLLECTIONS, doc, FORM, makeBundle, makePage, MEDIA, page, renderBundles, SAMPLE_ROWS } from '../scripts/fixtures';
import { buildSite, catalog, fillTemplate, newBlock, renderPreview, validateDocument } from '../src';
import type { BlockNode, DataRow, SiteBundle } from '../src';
import { finalizeHtml } from '../src/context';
import type { RenderCtx } from '../src/context';
import { assertSafeHtml } from './helpers';

const dynamic = (): SiteBundle => renderBundles().dynamic;
const byPath = (b: SiteBundle) => Object.fromEntries(buildSite(b).files.map((f) => [f.path, f.content]));
const articles = (blocks: BlockNode[]) =>
    makeBundle(
        {},
        [
            makePage('P1', '/', 'Home', doc(...blocks)),
            makePage('P2', '/blog/post', 'Post', doc(block('t', 'heading', { text: '{{title}}', level: '2' })), { kind: 'item', itemCollection: 'content/articles' }),
        ],
        { collections: COLLECTIONS, media: { ...MEDIA } },
    );
const list = (settings: Record<string, unknown> = {}): BlockNode => block('l', 'data-list', { collection: 'content/articles', titleField: 'title', ...settings });

describe('dynamic pages in a build', () => {
    it('builds without warnings, with the item file at <path>/[key] and none at the item page path', () => {
        const r = buildSite(dynamic());
        expect(r.warnings).toEqual([]);
        expect(r.files.map((f) => f.path)).toEqual(['/', '/blog', '/blog/[key]', '/people', '/404', '/sitemap.xml', '/robots.txt', expect.stringMatching(/^\/assets\/site\.[0-9a-f]{12}\.css$/)]);
        expect(r.routes).toEqual([{ pageId: 'P1', path: '/' }, { pageId: 'P4', path: '/blog' }, { pageId: 'P2', path: '/blog/[key]' }, { pageId: 'P3', path: '/people' }]);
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
        expect(f['/sitemap.xml']).not.toContain('/blog/post');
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

describe('item pages are addressed under their parent', () => {
    it('the file, the route, the links, the canonical and the sitemap use <parent>/[key]; the page slug is in no address', () => {
        const r = buildSite(dynamic());
        const f = byPath(dynamic());
        expect(f['/blog/[key]']).toBeDefined();
        expect(f['/blog/post/[key]']).toBeUndefined();
        expect(f['/blog']).toContain('href="/site/blog/{{slug|seg}}"');
        expect(f['/blog/[key]']).toContain('<link rel="canonical" href="https://example.com/site/blog/{{slug|seg}}">');
        expect(f['/blog/[key]']).toContain('<meta property="og:url" content="https://example.com/site/blog/{{slug|seg}}">');
        expect(f['/sitemap.xml']).toContain('<loc>https://example.com/site/blog/{{slug|seg}}</loc>');
        expect(f['/sitemap.xml']).not.toContain('/blog/post');
        expect(r.routes.find((x) => x.pageId === 'P2')!.path).toBe('/blog/[key]');
        expect(Object.values(f).join('')).not.toContain('/blog/post');
    });

    it('an item page at the top of the site is /[key], and its links have no double slash', () => {
        const b = renderBundles()['dynamic-root'];
        const r = buildSite(b);
        const f = byPath(b);
        expect(r.warnings).toEqual([]);
        expect(r.routes).toEqual([{ pageId: 'P1', path: '/' }, { pageId: 'P2', path: '/[key]' }]);
        expect(f['/[key]']).toBeDefined();
        expect(f['/']).toContain('href="/{{slug|seg}}"');
        expect(f['/[key]']).toContain('<link rel="canonical" href="https://example.com/{{slug|seg}}">');
        expect(f['/sitemap.xml']).toContain('<loc>https://example.com/{{slug|seg}}</loc>');
        expect(Object.values(f).join('')).not.toMatch(/\/\/\{\{|com\/\/|href="\/\/|\/article(?!s)/);
        const prefixed = { ...b, site: { ...b.site, basePath: '/s', baseUrl: 'https://example.com/s' } };
        expect(byPath(prefixed)['/']).toContain('href="/s/{{slug|seg}}"');
        expect(byPath(prefixed)['/sitemap.xml']).toContain('<loc>https://example.com/s/{{slug|seg}}</loc>');
    });

    it('two item pages with the same parent make the build throw', () => {
        const b = renderBundles()['dynamic-root'];
        b.pages.push(makePage('P3', '/other', 'Other', doc(), { kind: 'item', itemCollection: 'content/articles' }));
        expect(() => buildSite(b)).toThrow(/same parent/);
        const c = renderBundles().dynamic;
        c.pages.push(makePage('P9', '/blog/another', 'x', doc(), { kind: 'item', itemCollection: 'content/articles' }));
        expect(() => buildSite(c)).toThrow(/same parent \/blog/);
    });

    it('the preview of an item page paginates and links under the parent', () => {
        const h = renderPreview(dynamic(), 'P2', { data: SAMPLE_ROWS });
        expect(h).toContain('href="/site/blog/hello-world"');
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
        expect(h).toContain('id="article-title" data-block-id="t" data-qs-field="text">Hello &lt;World&gt;</h2>');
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
            'collection', 'layout', 'titleField', 'textField', 'imageField', 'dateField', 'columns', 'linkTo', 'itemPage', 'linkField', 'filters', 'sortField', 'sortDir', 'size', 'paged', 'heading', 'emptyText', 'rowActionLabel', 'rowAction',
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

describe('tokens never reach an address', () => {
    const ITEM = (blocks: BlockNode[], seo?: Record<string, unknown>) =>
        makeBundle({}, [makePage('P1', '/', 'Home', doc()), makePage('P2', '/blog/post', 'Post', doc(...blocks), { kind: 'item', itemCollection: 'content/articles', ...(seo ? { seo: seo as never } : {}) })], {
            collections: COLLECTIONS,
            media: { ...MEDIA },
            forms: [FORM],
        });
    const ADDRESS_ATTRIBUTE = /\s(?:href|src|action|srcset|poster)="[^"]*\{\{title/;

    it('walks the catalogue: no string, text or markdown field that can tokenize reaches an href, src or action', () => {
        const checked: string[] = [];
        for (const def of catalog.blocks) {
            const fieldsOf = (fields: typeof def.fields, path: string[]): Array<{ path: string[]; tokenizable: boolean }> =>
                fields.flatMap((f) => [
                    ...(f.type === 'string' || f.type === 'text' || f.type === 'markdown' ? [{ path: [...path, f.name], tokenizable: f.tokens !== false }] : []),
                    ...(f.type === 'list' && f.itemFields ? fieldsOf(f.itemFields, [...path, f.name]) : []),
                ]);
            for (const target of fieldsOf(def.fields, [])) {
                const node = newBlock(def.type);
                for (const f of def.fields) {
                    if (f.required && (f.type === 'string' || f.type === 'markdown' || f.type === 'text')) node.settings[f.name] = 'x';
                    if (f.required && f.type === 'media') node.settings[f.name] = 'M1';
                    if (f.required && f.type === 'form') node.settings[f.name] = 'F1';
                    if (f.required && f.type === 'collection') node.settings[f.name] = 'content/articles';
                    if ((f.required || f.requiredWhen) && f.type === 'datafield') node.settings[f.name] = 'title';
                    if (f.type === 'list' && f.itemFields) {
                        const row: Record<string, unknown> = {};
                        for (const g of f.itemFields) {
                            if (g.type === 'string' || g.type === 'markdown' || g.type === 'text') row[g.name] = 'x';
                            if (g.type === 'media') row[g.name] = 'M1';
                            if (g.type === 'datafield') row[g.name] = 'title';
                            if (g.type === 'link') row[g.name] = { type: 'url', url: 'https://example.org' };
                        }
                        node.settings[f.name] = [row];
                    }
                }
                const value = 'https://www.youtube.com/watch?v=abc{{title}} https://x.example/{{title}}';
                const [first, second] = target.path;
                if (second) {
                    (node.settings[first] as Array<Record<string, unknown>>)[0][second] = value;
                } else {
                    node.settings[first] = value;
                }
                if (def.type === 'video' && first === 'url') {
                    expect(target.tokenizable, 'video url').toBe(false);
                    node.settings.url = 'https://www.youtube.com/watch?v=abc{{title}}';
                }
                const children = def.container ? [newBlock('spacer')] : undefined;
                if (children) node.children = children;
                const html = byPath(ITEM([node]))['/blog/[key]'];
                expect(html, `${def.type}.${target.path.join('.')}`).not.toMatch(ADDRESS_ATTRIBUTE);
                checked.push(`${def.type}.${target.path.join('.')}`);
            }
        }
        expect(checked.length).toBeGreaterThan(40);
        expect(checked).toContain('video.url');
    });

    it('a video address with a token is the literal text, never a token', () => {
        const html = byPath(ITEM([block('v', 'video', { url: 'https://example.com{{title}}', title: 'T' })]))['/blog/[key]'];
        expect(html).not.toContain('{{title}}');
        const preview = renderPreview(ITEM([block('v', 'video', { url: 'https://example.com{{title}}', title: 'T' })]), 'P2', { data: { 'content/articles': [{ title: '@evil.com/x' }] } });
        expect(preview).not.toContain('evil.com');
    });

    it('the marked fields are the address and data-list ones, and the rest of the catalogue can tokenize', () => {
        const off: string[] = [];
        for (const def of catalog.blocks) {
            for (const f of def.fields) {
                if (f.tokens === false) off.push(`${def.type}.${f.name}`);
                for (const g of f.itemFields ?? []) if (g.tokens === false) off.push(`${def.type}.${f.name}.${g.name}`);
            }
        }
        expect(off.sort()).toEqual(['data-list.columns.label', 'data-list.emptyText', 'data-list.filters.value', 'data-list.heading', 'data-list.rowActionLabel', 'video.url']);
    });

    it('data-list settings are literal text on an item page: no placeholder in the marker, the empty text is not a token', () => {
        const node = block('l', 'data-list', {
            collection: 'content/articles', layout: 'table', columns: [{ field: 'title', label: 'About {{title}}' }], heading: 'More {{title}}', emptyText: 'No more like {{title}}',
            filters: [{ field: 'slug', op: 'ne', value: '{{slug}}' }],
        });
        const html = byPath(ITEM([node]))['/blog/[key]'];
        expect(html).not.toMatch(/[\uE000\uE001]/);
        expect(html).toContain('"value":"{{slug}}"');
        expect(html).toContain('About &#123;&#123;title}}');
        expect(html).toContain('More &#123;&#123;title}}');
        expect(html).toContain('No more like &#123;&#123;title}}');
    });

    it('a token in the address of a markdown link or image is literal text; the label and the rest are tokens', () => {
        const body = 'See [{{title}}](/p/{{slug}}) and [x](https://a.com{{title}}) and ![i](/i/{{slug}}.png) <https://a.com/{{slug}}>\n\n[ref]: /r/{{slug}}\n\nAfter {{title}}.';
        const file = byPath(ITEM([block('r', 'richText', { body })]))['/blog/[key]'];
        const html = /<main[\s\S]*<\/main>/.exec(file)![0];
        expect(file).not.toMatch(/[\uE000\uE001]/);
        expect(html).not.toMatch(/%EE%80/);
        expect(html).toContain('>{{title}}</a>');
        expect(html).toContain('After {{title}}.');
        expect(html).not.toMatch(/href="[^"]*\{\{/);
        expect(html).not.toMatch(/\{\{slug/);
        expect(html).toContain('href="/p/%7B%7Bslug%7D%7D"');
    });

    it('the canonical address of an item page is the key address, whatever the author wrote', () => {
        const bundle = (base: string) => ({ ...ITEM([], { title: '', description: '', ogImageMediaId: null, canonicalUrl: 'https://evil.example/one', noindex: false }), site: { ...ITEM([]).site, baseUrl: base } });
        const html = byPath(bundle('https://example.com'))['/blog/[key]'];
        expect(html).toContain('<link rel="canonical" href="https://example.com/blog/{{slug|seg}}">');
        expect(html).not.toContain('evil.example');
        const none = byPath(bundle(''))['/blog/[key]'];
        expect(none).not.toContain('rel="canonical"');
        expect(none).not.toContain('evil.example');
    });

    it('an internal placeholder that survives makes the build fail loudly', () => {
        const ctx = { raws: ['x'], page: { path: '/p' } } as unknown as RenderCtx;
        expect(finalizeHtml('a \uE0000\uE001 b', ctx)).toBe('a x b');
        expect(() => finalizeHtml('a \uE000 b', ctx)).toThrow(/placeholder/);
        expect(() => finalizeHtml('a \uE001 b', ctx)).toThrow(/placeholder/);
        // The cleaner removes them from the bundle first, so a bundle cannot make a build fail with them.
        const b = makeBundle({}, [makePage('P1', '/', 'Home', doc(block('h', 'heading', { text: 'a\uE0000\uE001b', level: '2' })))]);
        expect(byPath(b)['/']).not.toMatch(/[\uE000\uE001]/);
    });
});
