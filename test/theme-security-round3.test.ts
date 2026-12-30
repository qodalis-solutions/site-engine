import { describe, expect, it } from 'vitest';
import { compileTemplate } from '../src/block-template';
import { checkBlockMarkup, checkBuiltScripts } from '../src/script-forms';
import type { BlockNode, BlockPack, Field, SiteBundle } from '../src/types';
import { renderBundles, SAMPLE_ROWS } from '../scripts/fixtures';
import { buildSite, previewCsp, processCss, renderPreviewDocument } from '../src';
import { MAX_PAGE_NODES, MAX_SITE_BYTES, MAX_SITE_NODES, RESERVED_DOM_NAMES } from '../src/block-template';
import { block, doc, makeBundle, makePage } from '../scripts/fixtures';
import { blockMarkupCases } from '../scripts/site-theme-security-cases';
import { catalog } from '../src/catalog';

// The inputs of the review of 2026-12-31 (engine-review-3), one describe per finding.
const fields: Field[] = [
    { name: 'x', label: 'X', type: 'string' },
    { name: 'body', label: 'Body', type: 'markdown' },
];
const codes = (src: string, container = true): string[] => [...new Set(compileTemplate(src, { fields, container }).errors.map((e) => e.code))];

describe('N1: children and roots follow the content model of the HTML parser', () => {
    it('the reviewer input: ul > li > {{children}} with a child that is an li', () => {
        expect(codes('<ul class="o"><li>{{children}}</li></ul>')).toEqual([]);
        expect(codes('<li>x</li>', false)).toContain('root_needs_parent');
    });
    it('{{children}} is refused inside an element whose content model restricts children', () => {
        for (const parent of ['ul', 'ol', 'menu', 'table', 'thead', 'tbody', 'tr', 'select', 'optgroup', 'datalist', 'dl', 'p', 'button', 'a', 'label', 'h1', 'h2', 'h6', 'summary', 'option', 'textarea', 'title']) {
            const src = `<${parent}>{{children}}</${parent}>`;
            expect(codes(src), parent).toContain(parent === 'textarea' || parent === 'title' ? 'html_tag_outside_content' : 'children_in_restricted_element');
        }
    });
    it('{{children}} directly in a flow container is fine, also from a branch', () => {
        for (const parent of ['div', 'section', 'article', 'li', 'td', 'figure', 'main', 'aside', 'header', 'footer', 'nav', 'form', 'fieldset', 'details', 'blockquote']) {
            if (parent === 'form') {
                continue; // form is not an element a template may use
            }
            const inner = parent === 'td' ? '<table><tbody><tr><td>{{children}}</td></tr></tbody></table>' : parent === 'li' ? '<ul><li>{{children}}</li></ul>' : `<${parent}>{{children}}</${parent}>`;
            expect(codes(inner), parent).toEqual([]);
        }
        expect(codes('<div>{{#if x}}{{children}}{{/if}}</div>')).toEqual([]);
        expect(codes('<ul>{{#if x}}{{children}}{{/if}}</ul>')).toContain('children_in_restricted_element');
        expect(codes('<ul><li>{{#each x}}{{/each}}</li></ul>{{children}}'.replace('{{#each x}}{{/each}}', ''))).toEqual([]);
    });
    it('a root element that needs its own parent is refused', () => {
        for (const root of ['li', 'tr', 'td', 'th', 'option', 'dt', 'dd', 'thead', 'tbody', 'tfoot', 'optgroup', 'caption', 'colgroup']) {
            expect(codes(`<${root}>x</${root}>`, false), root).toContain('root_needs_parent');
        }
        expect(codes('{{#if x}}<li>a</li>{{else}}<div>b</div>{{/if}}', false)).toContain('root_needs_parent');
        expect(codes('<div><ul><li>a</li></ul></div>', false)).toEqual([]);
        expect(codes('<ul><li>a</li></ul>', false)).toEqual([]);
    });
    it('markdown inside an element that closes or reshapes block content is refused', () => {
        expect(codes('<p>{{md body}}</p>', false)).toContain('markdown_in_restricted_element');
        expect(codes('<ul>{{md body}}</ul>', false)).toContain('markdown_in_restricted_element');
        expect(codes('<div>{{md body}}</div>', false)).toEqual([]);
        expect(codes('<span>{{md body}}</span>', false)).toEqual([]);
    });
});

describe('N1 (build): the output of a block is read with the rules of the HTML parser', () => {
    for (const c of blockMarkupCases()) {
        it(`${c.ok ? 'accepts' : 'refuses'}: ${c.name}`, () => {
            expect(checkBlockMarkup(c.html) === null).toBe(c.ok);
        });
    }
});

describe('N2: the engine\'s own markup (inline svg, icons) is accepted inside an own container', () => {
    const outerPack = (template: string): BlockPack => ({
        id: 'shop',
        name: 'Shop',
        blocks: [{ type: 'shop:outer', name: 'Outer', category: 'Shop', template: 'blocks/outer.html', container: true, fields: [] }],
        css: [],
        js: [],
        files: [{ path: 'blocks/outer.html', content: template }],
    });
    const flatten = (blocks: BlockNode[]): BlockNode[] => blocks.flatMap((b) => (b.type === 'section' ? flatten(b.children ?? []) : [b]));
    const walk = (blocks: BlockNode[], seen: Set<string>): void => {
        for (const b of blocks) {
            seen.add(b.type);
            walk(b.children ?? [], seen);
        }
    };
    const wrapAll = (bundle: SiteBundle, template: string): SiteBundle => ({
        ...bundle,
        packs: [outerPack(template)],
        pages: bundle.pages.map((p) => ({ ...p, document: doc(block(`o-${p.id}`, 'shop:outer', {}, flatten(p.document.blocks))) })),
    });
    const all = renderBundles();
    for (const template of ['<div class="o">{{children}}</div>', '<section class="o"><ul><li>{{children}}</li></ul></section>', '<article><figure>{{children}}</figure></article>']) {
        it(`builds a site with every block type inside an own container: ${template}`, () => {
            const seen = new Set<string>();
            for (const name of ['all-blocks', 'dynamic', 'dynamic-root', 'designs']) {
                const wrapped = wrapAll(all[name], template);
                for (const p of wrapped.pages) {
                    walk(p.document.blocks, seen);
                }
                const built = buildSite(wrapped);
                expect(built.files.length).toBeGreaterThan(0);
                if (name === 'all-blocks') {
                    expect(built.files.some((f) => typeof f.content === 'string' && f.content.includes('<svg'))).toBe(true);
                }
            }
            for (const b of catalog.blocks) {
                if (b.type !== 'section') {
                    expect(seen.has(b.type), b.type).toBe(true);
                }
            }
        });
    }
});

describe('N3: attributes that carry an address are checked, and an attribute the engine does not know is refused', () => {
    it('the reviewer inputs: attributionsrc on an img and on an a', () => {
        expect(codes('<div><img src="/a.png" alt="" attributionsrc="https://evil.example/x"></div>', false).length).toBeGreaterThan(0);
        expect(codes('<div><a href="/x" attributionsrc="https://evil.example/t">x</a></div>', false).length).toBeGreaterThan(0);
        expect(codes('<div><a href="/x" attributionsrc>x</a></div>', false)).toContain('unknown_attribute');
        expect(codes('<div><img src="/a.png" alt="" attributionsrc="/local"></div>', false)).toContain('unknown_attribute');
    });
    it('every address-carrying name refuses an outside address', () => {
        const names = ['attributionsrc', 'ping', 'imagesrcset', 'srcset', 'src', 'href', 'xlink:href', 'action', 'formaction', 'poster', 'data', 'background', 'cite', 'longdesc', 'manifest', 'icon', 'profile', 'usemap', 'codebase', 'archive', 'classid'];
        for (const el of ['a', 'img', 'source', 'video', 'audio', 'track', 'blockquote', 'q', 'div', 'span', 'table', 'td', 'area', 'del', 'ins', 'button', 'input']) {
            for (const name of names) {
                const c = codes(`<div><${el} ${name}="https://evil.example/x">x</${el}></div>`, false);
                // an `a href` to another site is the one allowed form
                if (el === 'a' && name === 'href') {
                    expect(c, `${el} ${name}`).toEqual([]);
                } else {
                    expect(c.length, `${el} ${name}`).toBeGreaterThan(0);
                }
            }
        }
    });
    it('itemtype and itemid are addresses that are not fetched: allowed', () => {
        expect(codes('<div itemscope itemtype="https://schema.org/Product" itemid="https://example.org/p"><span itemprop="name">x</span></div>', false)).toEqual([]);
    });
    it('an attribute the engine does not know is refused, global and per-element ones are kept', () => {
        expect(codes('<div foo="1">x</div>', false)).toContain('unknown_attribute');
        expect(codes('<div class="a" id="b" title="t" lang="en" dir="ltr" role="note" tabindex="0" hidden aria-label="x" data-x="1">x</div>', false)).toEqual([]);
        expect(codes('<div><img src="/a.png" alt="" width="1" height="1" loading="lazy" decoding="async" srcset="/a.png 1x" sizes="1px"></div>', false)).toEqual([]);
        expect(codes('<div><a href="/x" rel="nofollow" hreflang="en" download>x</a></div>', false)).toEqual([]);
        expect(codes('<div><img src="/a.png" alt="" colspan="2"></div>', false)).toContain('unknown_attribute');
        expect(codes('<div><table><tbody><tr><th id="a">y</th><th colspan="2" rowspan="1" headers="a" scope="col">x</th></tr></tbody></table></div>', false)).toEqual([]);
    });
    it('referrerpolicy and crossorigin may not widen what the engine sends', () => {
        for (const v of ['unsafe-url', 'no-referrer-when-downgrade', 'origin', 'origin-when-cross-origin', '{{x}}']) {
            expect(codes(`<div><a href="/x" referrerpolicy="${v}">x</a></div>`, false), v).toContain('unsafe_attribute_value');
        }
        for (const v of ['no-referrer', 'same-origin', 'strict-origin', 'strict-origin-when-cross-origin']) {
            expect(codes(`<div><a href="/x" referrerpolicy="${v}">x</a></div>`, false), v).toEqual([]);
        }
        expect(codes('<div><img src="/a.png" alt="" crossorigin="use-credentials"></div>', false)).toContain('unsafe_attribute_value');
        expect(codes('<div><img src="/a.png" alt="" crossorigin="anonymous"></div>', false)).toEqual([]);
        expect(codes('<div><img src="/a.png" alt="" crossorigin></div>', false)).toEqual([]);
    });
    it('the built page is scanned for the same names', () => {
        const page = (a: string): string => `<!doctype html><html><head><title>x</title></head><body>${a}</body></html>`;
        for (const a of ['<img src="/a.png" attributionsrc="https://evil.example/x">', '<a href="/x" attributionsrc>x</a>', '<a href="/x" ping="https://evil.example/p">x</a>', '<link rel="preload" as="image" imagesrcset="https://evil.example/a.png 1x">', '<a href="/x" referrerpolicy="unsafe-url">x</a>', '<img src="/a.png" crossorigin="use-credentials">']) {
            expect(checkBuiltScripts(page(a), []).ok, a).toBe(false);
        }
        expect(checkBuiltScripts(page('<a href="/x" referrerpolicy="no-referrer" rel="noopener">x</a><img src="/a.png" crossorigin="anonymous" alt="">'), []).ok).toBe(true);
    });
});

describe('N4: a stylesheet ends at the top level, after a rule or an at-rule statement', () => {
    const run = (css: string) => processCss(css, { baseDir: 'css', resolve: () => null });
    it('the reviewer inputs end in a prelude', () => {
        for (const css of ['a{b:c}\nhtml body;', 'a{b:c}\nb;', 'a{b:c} a{b:c}x;', 'a;', ';', 'a{b:c};x;', 'a{b:c};', 'a{b:c} .x, .y;']) {
            const r = run(css);
            expect(r.errors.map((e) => e.code), css).toContain('css_unfinished');
            expect(r.css, css).toBe('');
        }
    });
    it('a trailing prelude of any kind is unfinished', () => {
        for (const css of ['a{b:c} .x', 'a{b:c} @media print', 'a{b:c} @media print and (min-width:1px)', 'a{b:c}\n.x /* c */']) {
            expect(run(css).errors.map((e) => e.code), css).toContain('css_unfinished');
        }
    });
    it('rules, at-rule statements, comments and empty files are finished', () => {
        for (const css of ['', '/* only a comment */', 'a{b:c}', 'a{b:c}\n', 'a{b:c} /* end */', '@media print{a{b:c}}', '@charset "utf-8";', '@font-face{font-family:x;src:local(x)}', '@layer base;', 'a{b:c}\n@layer x;\n/* c */']) {
            expect(run(css).errors.map((e) => e.code), css).not.toContain('css_unfinished');
        }
    });
});

describe('N5: the checker and the build agree on a < inside an attribute value', () => {
    it('the reviewer input: a data: svg image whose value holds a <', () => {
        const src = '<div><img src="data:image/svg+xml,<svg xmlns=%22http://www.w3.org/2000/svg%22/>" alt=""></div>';
        expect(codes(src, false)).toContain('less_than_in_attribute');
    });
    it('any attribute, quoted either way, is refused; &lt; is the way to write it', () => {
        expect(codes('<div title="a < b">x</div>', false)).toContain('less_than_in_attribute');
        expect(codes("<div title='a <b'>x</div>", false)).toContain('less_than_in_attribute');
        expect(codes('<div title="{{x}} < b">x</div>', false)).toContain('less_than_in_attribute');
        expect(codes('<div title="a &lt; b">x</div>', false)).toEqual([]);
        expect(codes('<div><img src="data:image/svg+xml,%3Csvg xmlns=%22http://www.w3.org/2000/svg%22/%3E" alt=""></div>', false)).toEqual([]);
    });
});

describe('N6: the render budget bounds the work of a hostile theme to seconds', () => {
    const hostile = (copies: number, pages: number): SiteBundle => {
        // the reviewer input: 24 rows, 1990 empty {{#if}} per row, one own block copied `copies` times per page
        const tpl = '<div>{{#each l}}' + '{{#if y}}{{/if}}'.repeat(1990) + '{{/each}}</div>';
        const rows = Array.from({ length: 24 }, () => ({ y: 'a' }));
        return makeBundle(
            { homePageId: 'P0' },
            Array.from({ length: pages }, (_, i) => makePage(`P${i}`, i === 0 ? '/' : `/p${i}`, `P${i}`, doc(...Array.from({ length: copies }, (_, k) => block(`b${i}-${k}`, 'shop:y', { l: rows }))))),
            { packs: [{ id: 'shop', name: 'Shop', blocks: [{ type: 'shop:y', name: 'Y', category: 'Shop', template: 'blocks/y.html', fields: [{ name: 'l', label: 'L', type: 'list', itemFields: [{ name: 'y', label: 'Y', type: 'string' }] }] }], css: [], js: [], files: [{ path: 'blocks/y.html', content: tpl }] }] },
        );
    };
    it('the limits are what a real page needs, not what a build can survive', () => {
        expect(MAX_PAGE_NODES).toBeLessThanOrEqual(200_000);
        expect(MAX_SITE_NODES).toBeLessThanOrEqual(50_000_000);
        expect(MAX_SITE_BYTES).toBeLessThanOrEqual(1024 * 1024 * 1024);
    });
    it('the reviewer input (41 copies of 47,760 parts on one page, 1.96 million parts) is refused on the first page', () => {
        expect(() => buildSite(hostile(41, 20))).toThrow(/site_render_limit.*one page visited more than 200000 parts/);
    });
    it('a page of a size a real theme reaches still builds (about 48,000 parts)', () => {
        expect(() => buildSite(hostile(1, 1))).not.toThrow();
    });
});

describe('N7: id and name cannot clobber the names scripts read from document and window', () => {
    it('the reviewer input: a name on an img (refused as an attribute the engine does not know) and an id from a field', () => {
        expect(codes('<div><img name="getElementById" src="/a.png" alt=""></div>', false).length).toBeGreaterThan(0);
        expect(codes('<div id="{{x}}">x</div>', false)).toContain('dom_name_needs_prefix');
        expect(codes('<div id="{{x}}-box">x</div>', false)).toContain('dom_name_needs_prefix');
    });
    it('an id built from a field needs a fixed prefix that ends in - or _', () => {
        expect(codes('<div id="item-{{x}}">x</div>', false)).toEqual([]);
        expect(codes('<div id="item_{{x}}">x</div>', false)).toEqual([]);
        expect(codes('<div id="item{{x}}">x</div>', false)).toContain('dom_name_needs_prefix');
        expect(codes('<div id="-{{x}}">x</div>', false)).toContain('dom_name_needs_prefix');
        expect(codes('<button name="{{x}}">x</button>', false)).toContain('dom_name_needs_prefix');
        expect(codes('<button name="b-{{x}}">x</button>', false)).toEqual([]);
    });
    it('a fixed id or name that a script reads is refused, in any case', () => {
        for (const name of ['getElementById', 'querySelector', 'cookie', 'body', 'forms', 'location', 'document', 'window', 'top', 'parent', 'name', 'fetch', 'localStorage', 'dataLayer', 'GETELEMENTBYID']) {
            expect(codes(`<div id="${name}">x</div>`, false), name).toContain('reserved_dom_name');
        }
        expect(codes('<div><button name="cookie">x</button></div>', false)).toContain('reserved_dom_name');
        expect(codes('<div id="qs-menu">x</div>', false)).toContain('reserved_dom_name');
        expect(codes('<div id="shop-grid">x</div>', false)).toEqual([]);
        expect(RESERVED_DOM_NAMES.has('getelementbyid')).toBe(true);
    });
});

describe('N8: the preview frame gets no way to leave, and the document holds only what the page draws', () => {
    const themed = makeBundle({ homePageId: 'P1' }, [makePage('P1', '/', 'Home', doc(block('h', 'hero', { title: 'Hi' })))], { theme: { id: 'one', version: '1.0.0', css: [], js: [{ path: 'js/a.js', content: 'void 0;' }], files: [], blocks: [], blockStyles: {} } });
    it('sandbox is exactly "allow-scripts" or "": never top navigation, popups, forms, modals or the same origin', () => {
        const r = renderPreviewDocument(themed, 'P1', { assets: (ref) => `https://cdn.example/${ref.path}` });
        expect(r.sandbox).toBe('allow-scripts');
        for (const token of ['allow-top-navigation', 'allow-popups', 'allow-forms', 'allow-modals', 'allow-same-origin', 'allow-top-navigation-by-user-activation', 'allow-popups-to-escape-sandbox']) {
            expect(r.sandbox.split(' ')).not.toContain(token);
        }
        expect(renderPreviewDocument(themed, 'P1').sandbox).toBe('');
    });
    it('a host that does not trust the theme gets a preview with no script: an assets resolver that gives none', () => {
        const r = renderPreviewDocument(themed, 'P1', { assets: (ref) => (ref.kind === 'script' ? null : `https://cdn.example/${ref.path}`) });
        expect(r.sandbox).toBe('');
        expect(r.html).not.toContain('<script');
        expect(r.csp).toContain("script-src 'none'");
    });
    it('the policy has form-action and base-uri none, with or without scripts', () => {
        for (const csp of [renderPreviewDocument(themed, 'P1', { assets: (ref) => `https://cdn.example/${ref.path}` }).csp, renderPreviewDocument(themed, 'P1').csp, previewCsp(['https://cdn.example'])]) {
            expect(csp).toContain("form-action 'none'");
            expect(csp).toContain("base-uri 'none'");
            expect(csp).toContain("connect-src 'none'");
        }
    });
    it('the document holds the page as drawn and no other field of the sample rows, no token, no comment', () => {
        const b = renderBundles().dynamic;
        const rows = JSON.parse(JSON.stringify(SAMPLE_ROWS));
        rows['content/articles'][0].secret = 'TOPSECRET-FIELD';
        rows['content/articles'][0].views = 987654;
        const { html } = renderPreviewDocument(b, 'P1', { data: rows });
        expect(html).not.toContain('TOPSECRET');
        expect(html).not.toContain('987654');
        expect(html).not.toMatch(/<!--/);
        expect(html).not.toMatch(/token|secret|password|authorization/i);
    });
});
