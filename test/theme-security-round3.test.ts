import { describe, expect, it } from 'vitest';
import { compileTemplate } from '../src/block-template';
import { checkBlockMarkup } from '../src/script-forms';
import type { BlockNode, BlockPack, Field, SiteBundle } from '../src/types';
import { block, doc, renderBundles } from '../scripts/fixtures';
import { buildSite } from '../src';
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
