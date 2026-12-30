import { describe, expect, it } from 'vitest';
import { FORM, makeBundle, makePage, MEDIA } from '../scripts/fixtures';
import { buildSite, catalog, renderPreview, renderPreviewBlock } from '../src';
import type { BlockNode, Field, SiteBundle } from '../src';
import { assertSafeHtml } from './helpers';

const TEXT_PAYLOADS = [
    '<script>alert(1)</script>',
    '"><img src=x onerror=alert(1)>',
    "'><svg onload=alert(1)>",
    '</title><script>alert(2)</script>',
    '&lt;script&gt;alert(3)&lt;/script&gt;',
];
const MARKDOWN_PAYLOAD = [
    '<script>alert(1)</script>',
    '<img src=x onerror=alert(1)>',
    '[click](javascript:alert(1))',
    '[click](JaVaScRiPt:alert(1))',
    '[click](data:text/html;base64,PHNjcmlwdD4=)',
    '![x](javascript:alert(1))',
    '![x](x "onerror=alert(1)")',
    '<javascript:alert(1)>',
    '[ref][r]\n\n[r]: javascript:alert(1)',
    '"><svg onload=alert(1)>',
    '<a href="javascript:alert(1)" onclick="alert(1)">x</a>',
    '`<script>`',
].join('\n\n');

const BAD_LINKS: Array<Record<string, string>> = [
    { type: 'url', url: 'javascript:alert(1)' },
    { type: 'url', url: '"><img src=x onerror=alert(1)>' },
    { type: 'url', url: 'https://x.example/"><img/src=x/onerror=alert(1)>' },
    { type: 'url', url: '/"onmouseover="alert(1)' },
    { type: 'url', url: "https://x.example/'onfocus='alert(1)" },
    { type: 'page', pageId: '"><script>alert(1)</script>' },
];

function fieldValue(f: Field, n: number): unknown {
    switch (f.type) {
        case 'string':
            return TEXT_PAYLOADS[n % TEXT_PAYLOADS.length];
        case 'anchor':
            return n % 2 ? 'a"><script>' : 'ok-' + n;
        case 'text':
            return TEXT_PAYLOADS.join('\n\n');
        case 'markdown':
            return MARKDOWN_PAYLOAD;
        case 'link':
            return BAD_LINKS[n % BAD_LINKS.length];
        case 'media':
            return n % 2 ? 'M1' : 'M2';
        case 'form':
            return 'F1';
        case 'boolean':
            return true;
        case 'select':
            return f.options![n % f.options!.length].value;
        case 'number':
            return 3;
        case 'list':
            return Array.from({ length: 3 }, (_, i) =>
                Object.fromEntries((f.itemFields ?? []).map((g) => [g.name, fieldValue(g, n + i)])),
            );
    }
}

function injected(n: number): { blocks: BlockNode[]; id: string }[] {
    return catalog.blocks.map((def, i) => {
        const settings = Object.fromEntries(def.fields.map((f) => [f.name, fieldValue(f, n + i)]));
        const node: BlockNode = { id: `b${i}`, type: def.type, settings };
        if (def.container) {
            node.children = [{ id: `c${i}`, type: 'richText', settings: { body: MARKDOWN_PAYLOAD } }];
        }
        return { blocks: [node], id: node.id };
    });
}

function hostileBundle(blocks: BlockNode[], n: number): SiteBundle {
    const p = TEXT_PAYLOADS[n % TEXT_PAYLOADS.length];
    const media = Object.fromEntries(
        Object.entries(MEDIA).map(([k, m]) => [k, { ...m, alt: p, url: k === 'M2' ? 'javascript:alert(1)' : m.url + '?"><script>alert(1)</script>' }]),
    );
    const form = {
        ...FORM,
        action: `/x"><script>alert(1)</script>`,
        submitLabel: p,
        successMessage: p,
        errorMessage: p,
        consentLabel: p,
        fields: FORM.fields.map((f) => ({ ...f, name: f.name, label: p, placeholder: p, options: f.options?.map(() => p) })),
    };
    const menuItems = BAD_LINKS.map((link, i) => ({
        label: TEXT_PAYLOADS[i % TEXT_PAYLOADS.length],
        link: link as unknown as { type: 'url'; url: string },
        newTab: i % 2 === 0,
        children: [{ label: p, link: BAD_LINKS[(i + 1) % BAD_LINKS.length] as unknown as { type: 'url'; url: string } }],
    }));
    menuItems.push({ label: p, link: { type: 'url', url: '/safe' }, newTab: false, children: [] } as never);
    return makeBundle(
        {
            title: p,
            name: p,
            description: p,
            footerText: TEXT_PAYLOADS.join('\n'),
            language: '"><script>alert(1)</script>',
            baseUrl: 'https://example.com',
            logoMediaId: 'M3',
            faviconMediaId: 'M2',
            headerMenuId: 'MH',
            footerMenuId: 'MF',
        },
        [
            makePage('P1', '/', p, { version: 1, blocks }, {
                seo: { title: p, description: p, ogImageMediaId: 'M2', canonicalUrl: 'javascript:alert(1)', noindex: false },
                updatedAt: p,
            }),
            makePage('P2', '/two', p, { version: 1, blocks: [] }, { seo: { title: '', description: '', ogImageMediaId: null, canonicalUrl: '"><script>', noindex: false } }),
        ],
        { media, forms: [form], menus: [{ id: 'MH', items: menuItems }, { id: 'MF', items: menuItems }] },
    );
}

describe('injected markup never reaches the output', () => {
    const cases = injected(0);
    cases.forEach(({ blocks }, i) => {
        const type = blocks[0].type;
        for (const mode of ['build', 'preview'] as const) {
            it(`${type} (${mode})`, () => {
                const bundle = hostileBundle(blocks, i);
                const html =
                    mode === 'build'
                        ? buildSite(bundle).files.filter((f) => f.contentType === 'text/html').map((f) => f.content)
                        : [renderPreview(bundle, 'P1')];
                for (const h of html) {
                    assertSafeHtml(h, { allowStyleElement: mode === 'preview' });
                    expect(h).not.toContain('<script>alert');
                    expect(h).not.toContain('"><img src=x onerror');
                    expect(h).not.toContain("'><svg onload");
                    expect(h).not.toContain('onerror=alert(1)>');
                    expect(h).not.toMatch(/href="javascript/i);
                    expect(h).not.toMatch(/src="javascript/i);
                }
            });
        }
    });

    it('all blocks at once, with every payload', () => {
        for (let n = 0; n < TEXT_PAYLOADS.length; n++) {
            const all = injected(n).flatMap((x) => x.blocks);
            const bundle = hostileBundle(all, n);
            for (const f of buildSite(bundle).files.filter((x) => x.contentType === 'text/html')) {
                assertSafeHtml(f.content);
            }
            assertSafeHtml(renderPreview(bundle, 'P1'), { allowStyleElement: true });
        }
    });

    it('escapes the injected text instead of dropping it', () => {
        const bundle = hostileBundle(
            [{ id: 'h', type: 'heading', settings: { text: '<script>alert(1)</script>', level: '2' } }],
            0,
        );
        const html = buildSite(bundle).files[0].content;
        expect(html).toContain('&lt;script&gt;alert(1)&lt;/script&gt;');
    });

    it('built files never contain <script, in any file', () => {
        const bundle = hostileBundle(injected(0).flatMap((x) => x.blocks), 0);
        for (const f of buildSite(bundle).files) {
            expect(f.content).not.toMatch(/<script/i);
        }
    });
});

describe('hostile addresses and tokens never leave the stylesheet or the markup', () => {
    const URLS = [
        '/x</style><svg/onload=alert`1`>',
        '/x"};</style><script>alert(1)</script>',
        "/x');}</style><img src=x onerror=alert(1)>",
        '/x\\22 );}body{display:none}',
        '/a b/<>`"\'\\(){}.png',
        '/\u202e\u2028\u2029</STYLE ><b>',
    ];
    const bundleWith = (url: string, extra: Partial<SiteBundle> = {}): SiteBundle => {
        const media = { ...MEDIA, M1: { ...MEDIA.M1, url }, F1: { url, alt: '', width: null, height: null, contentType: 'font/woff2' } };
        const b = makeBundle(
            { theme: { ...JSON.parse(JSON.stringify(makeBundle({}, []).site.theme)), fonts: { custom: [{ id: 'f1', family: 'Evil', media: 'F1', weight: 400 }] }, fontBody: 'custom:f1' }, headerMenuId: null },
            [makePage('P1', '/', 'Home', { version: 1, blocks: [{ id: 'a', type: 'richText', settings: { body: 'x' }, style: { base: { backgroundImage: 'M1', background: 'palette:p1' } } }] })],
            { media, ...extra },
        );
        return b;
    };
    URLS.forEach((url, i) => {
        it(`media address ${i} is encoded inside CSS (build, preview, preview block)`, () => {
            const b = bundleWith(url);
            const css = buildSite(b).files.find((f) => f.path.endsWith('.css'))!.content;
            if (!/[\s\u2028\u2029\u202e]/.test(url)) {
                expect(css).toContain('background-image:url("');
                expect(css).toContain('@font-face');
            }
            for (const m of css.matchAll(/url\("([^"]*)"\)/g)) {
                expect(m[1]).toMatch(/^[A-Za-z0-9\-._~/?#[\]@!$&*+,;=:%]*$/);
            }
            // the address is refused as a whole when it holds white space or control characters; either way no markup character gets out
            for (const html of [renderPreview(b, 'P1'), renderPreviewBlockHtml(b)]) {
                assertSafeHtml(html, { allowStyleElement: true });
                const style = /<style>([\s\S]*?)<\/style>/.exec(html);
                if (style) {
                    expect(style[1]).not.toContain('<');
                }
                expect(html).not.toMatch(/<svg|<img src=x|<script/);
            }
        });
    });
    it('hostile palette, font and part ids and names are refused or escaped', () => {
        const evil = '"></style><script>alert(1)</script>';
        const theme = {
            ...makeBundle({}, []).site.theme,
            palette: [{ id: evil, name: evil, light: '#fff', dark: '#000' }],
            fonts: { custom: [{ id: evil, family: evil, media: evil }] },
            fontBody: `custom:${evil}`,
        };
        const b = makeBundle({ theme: theme as never, header: evil, footer: evil }, [
            makePage('P1', '/', evil, { version: 1, blocks: [{ id: evil, type: 'shared', settings: { part: evil }, style: { base: { background: `palette:${evil}` } } }] }, { header: evil, footer: evil }),
        ], { parts: [{ id: evil, kind: 'shared', name: evil, document: { version: 1, blocks: [{ id: 'x', type: 'richText', settings: { body: evil } }] } }] });
        for (const html of [...buildSite(b).files.map((f) => f.content), renderPreview(b, 'P1')]) {
            expect(html).not.toContain('<script>alert');
            expect(html).not.toContain('</style><script');
        }
    });
});

function renderPreviewBlockHtml(b: SiteBundle): string {
    return renderPreviewBlock(b, 'P1', 'a');
}
