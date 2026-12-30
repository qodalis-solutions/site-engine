import { describe, expect, it } from 'vitest';
import { compileTemplate, renderTemplate, TemplateLimitError } from '../src/block-template';
import type { TemplateEnv } from '../src/block-template';
import { Reader } from '../src/context';
import type { Field } from '../src/types';

// The inputs of the review of 2026-12-30 (engine-themes-review), one test per finding.
const fields: Field[] = [
    { name: 'x', label: 'X', type: 'string' },
    { name: 'body', label: 'Body', type: 'markdown' },
    { name: 'on', label: 'On', type: 'boolean' },
    { name: 'cta', label: 'Link', type: 'link' },
    { name: 'items', label: 'Items', type: 'list', itemFields: [{ name: 'label', label: 'Label', type: 'string' }] },
];
const codes = (src: string, container = false): string[] => [...new Set(compileTemplate(src, { fields, container }).errors.map((e) => e.code))];
const env: TemplateEnv = { link: (v) => (v && v.type === 'url' ? v.url : null), media: () => null, markdown: (t) => `<p>${t}</p>`, asset: () => null, children: () => '<i>kids</i>' };
const render = (src: string, settings: Record<string, unknown>, container = true, e: TemplateEnv = env): string => {
    const c = compileTemplate(src, { fields, container });
    expect(c.errors).toEqual([]);
    return renderTemplate(c.template!, new Reader(settings, fields, '', false), e);
};

describe('C1: control blocks only in element content, each branch balanced', () => {
    it('A: a block inside attribute values (the reviewer\'s input)', () => {
        expect(codes(`<div title="{{#if x}}" b='{{/if}}" onclick=alert(1) '>hi</div>`)).toContain('control_tag_outside_content');
    });
    it('B: a branch that opens <textarea> (the reviewer\'s input)', () => {
        const c = codes('{{#if x}}<textarea>{{/if}}<img src=x onerror=alert(1)></textarea>');
        expect(c.length).toBeGreaterThan(0);
        expect(c).toContain('unbalanced_element');
    });
    it('a block in a tag, in an attribute name, between attributes, in the text of <title>/<textarea>', () => {
        for (const src of ['<div {{#if on}}hidden{{/if}}>x</div>', '<div data-{{#if on}}a{{/if}}="1">x</div>', '<div class="a"{{#if on}} id="b"{{/if}}>x</div>', '<textarea>{{#if on}}a{{/if}}</textarea>', '<title>{{#each items}}{{label}}{{/each}}</title>', '<a href="{{#if on}}/a{{/if}}">x</a>', '<{{#if on}}b{{/if}}>x</div>']) {
            expect(codes(src), src).toContain('control_tag_outside_content');
        }
    });
    it('every branch must be balanced on its own', () => {
        expect(codes('{{#if on}}<div>{{else}}<div class="b">{{/if}}x</div>')).toContain('unbalanced_element');
        expect(codes('<div>{{#if on}}</div><div>{{/if}}</div>')).toContain('unbalanced_element');
        expect(codes('{{#each items}}<li>{{label}}</ul>{{/each}}')).toContain('unbalanced_element');
        expect(codes('<ul>{{#each items}}<li>{{label}}</li>{{/each}}</ul>{{#if on}}<b>a</b>{{else}}<i>b</i>{{/if}}')).toEqual([]);
        // optional end tags may stay open, as in html
        expect(codes('<ul>{{#each items}}<li>{{label}}{{/each}}</ul>')).toEqual([]);
    });
    it('a block whose branch leaves a quote open', () => {
        expect(codes('<a title="{{#if on}}x{{else}}y" class=" {{/if}}">z</a>')).toContain('control_tag_outside_content');
    });
});

describe('C2: {{children}} and {{md}} only in element content', () => {
    it('children in an attribute (the reviewer\'s input)', () => {
        expect(codes(`<div title='{{children}}'></div>`, true)).toContain('html_tag_outside_content');
        expect(codes(`<div title={{children}}></div>`, true)).toContain('template_tag_in_markup');
    });
    it('md in an attribute (the reviewer\'s input)', () => {
        expect(codes('<div title="{{md body}}"></div>')).toContain('html_tag_outside_content');
        expect(codes('<a href="/x/{{md body}}">x</a>')).toContain('html_tag_outside_content');
    });
    it('never inside <textarea> or <title>', () => {
        expect(codes('<textarea>{{md body}}</textarea>')).toContain('html_tag_outside_content');
        expect(codes('<title>{{children}}</title>', true)).toContain('html_tag_outside_content');
        expect(codes('<textarea>{{x}}</textarea><title>{{x}}</title>')).toEqual([]);
        expect(codes('<div>{{md body}}{{children}}</div>', true)).toEqual([]);
    });
});

describe('C3: foreign content', () => {
    it('<svg> and <math> in any case or prefix are refused (the reviewer\'s inputs)', () => {
        for (const src of ['<svg><title><img src=x onerror=alert(1)></title></svg>', '<svg><textarea><script>alert(1)</script></textarea></svg>', '<SVG></SVG>', '<svg:svg></svg:svg>', '<x:svg></x:svg>', '<math><mi>x</mi></math>', '<MATH></MATH>']) {
            expect(codes(src), src).toContain('forbidden_element');
        }
    });
    it('<title> and <textarea> hold no < at all', () => {
        for (const src of ['<textarea><img src=x onerror=alert(1)></textarea>', '<title><b>x</b></title>', '<textarea><!-- qs:list --></textarea>', '<textarea>a < b</textarea>']) {
            expect(codes(src), src).toContain('rcdata_markup');
        }
        expect(codes('<textarea>a &lt; b</textarea><title>T</title>')).toEqual([]);
    });
});

describe('H2 / M3: render cost', () => {
    it('{{children}} at most once', () => {
        expect(codes('<div>{{children}}</div><p>{{children}}</p>', true)).toContain('children_repeated');
        expect(codes('{{#if on}}{{children}}{{else}}{{children}}{{/if}}', true)).toContain('children_repeated');
        expect(codes('{{children}}'.repeat(2000), true)).toContain('children_repeated');
    });
    it('a template over its own output limit throws instead of cutting', () => {
        const c = compileTemplate('{{#each items}}{{label}}{{label}}{{label}}{{label}}{{label}}{{label}}{{/each}}', { fields, container: false });
        const items = Array.from({ length: 100 }, () => ({ label: 'x'.repeat(5000) }));
        let error: unknown;
        try {
            renderTemplate(c.template!, new Reader({ items }, fields), env);
        } catch (e) {
            error = e;
        }
        expect(error).toBeInstanceOf(TemplateLimitError);
        expect((error as TemplateLimitError).code).toBe('template_output_limit');
    });
    it('children bytes do not count against the parent\'s own limit', () => {
        const big: TemplateEnv = { ...env, children: () => '<i>' + 'k'.repeat(400 * 1024) + '</i>' };
        expect(render('<div>{{children}}</div>', {}, true, big).length).toBeGreaterThan(400 * 1024);
    });
    it('the site-wide budget stops a build with an error', () => {
        const c = compileTemplate('{{#each items}}{{label}}{{/each}}', { fields, container: false });
        const items = [{ label: 'x' }];
        const budget = { nodes: 1_999_999, bytes: 0 };
        expect(() => renderTemplate(c.template!, new Reader({ items }, fields), env, budget)).toThrow(TemplateLimitError);
    });
});

describe('L2: structure', () => {
    it('a template cannot close the wrapper or leave an element open', () => {
        expect(codes('</div><div class="x">y</div><div>')).toContain('unbalanced_element');
        expect(codes('<select><option>a</select><table>')).toContain('unbalanced_element');
    });
    it('elements nest at most 64 deep', () => {
        expect(codes('<div>'.repeat(70) + '</div>'.repeat(70))).toContain('template_too_deep');
    });
});

describe('L6: an address built from fields', () => {
    it('//host after a fixed / is replaced by # with a warning', () => {
        const warnings: string[] = [];
        const e: TemplateEnv = { ...env, warn: (m) => warnings.push(m) };
        expect(render('<a href="/{{x}}">a</a><img src="/{{x}}" alt="">', { x: '/evil.example/x.png' }, false, e)).toBe('<a href="#">a</a><img src="#" alt="">');
        expect(warnings.length).toBe(2);
        expect(render('<a href="/{{x}}">a</a>', { x: '\\evil.example/x' }, false, e)).toBe('<a href="#">a</a>');
        expect(render('<a href="/p/{{x}}" class="c {{x}}">a</a>', { x: 'a b' }, false, e)).toBe('<a href="/p/a b" class="c a b">a</a>');
        expect(render('<a href="mailto:{{x}}">a</a>', { x: 'a@b.c' }, false, e)).toBe('<a href="mailto:a@b.c">a</a>');
    });
    it('a result with a scheme that is not allowed is replaced', () => {
        // the check refuses a start that is only a field; with a fixed start the scheme cannot change, so this guards the runtime only
        expect(codes('<a href="{{x}}">a</a>')).toContain('unsafe_url_template');
    });
    it('markers and the url rewrite agree on the text around them', () => {
        const c = compileTemplate('<h2 class="a" >{{x}}</h2><a href="/{{x}}" title="t">{{x}}</a>', { fields, container: false });
        expect(c.errors).toEqual([]);
        const out = renderTemplate(c.template!, new Reader({ x: 'v' }, fields, '', true), env);
        expect(out).toBe('<h2 class="a"  data-qs-field="x">v</h2><a href="/v" title="t" data-qs-field="x">v</a>');
    });
});

describe('L7: external addresses', () => {
    it('http(s) only in the href of a link', () => {
        expect(codes('<a href="https://x.y/z">a</a>')).toEqual([]);
        expect(codes('<a href="mailto:a@b.c">a</a><a href="tel:+1">a</a>')).toEqual([]);
        for (const src of ['<img src="https://x.y/a.png" alt="">', '<img srcset="https://x.y/a.png 1x" alt="">', '<video poster="https://x.y/a.png"></video>', '<a href="x" ping="https://x.y/p">a</a>', '<audio src="http://x.y/a.mp3"></audio>', '<blockquote cite="https://x.y/">a</blockquote>', '<img src="//x.y/a.png" alt="">', '<a href="//x.y/a">a</a>', '<a href="ftp://x.y/a">a</a>', '<source src="data:image/png;base64,AAAA">', '<a href="data:image/png;base64,AAAA">a</a>']) {
            expect(codes(src).length, src).toBeGreaterThan(0);
        }
        expect(codes('<img src="https://{{x}}/a.png" alt="">')).toContain('unsafe_url');
        expect(codes('<img src="data:image/png;base64,AAAA" alt="">')).toEqual([]);
    });
    it('target is _blank or _self, and _blank gets rel="noopener noreferrer"', () => {
        for (const t of ['_top', '_parent', 'x', '{{x}}', '_BLANK', '']) {
            expect(codes(`<a href="/a" target="${t}">a</a>`), t).toContain('invalid_target');
        }
        expect(codes('<a href="/a" target="_self">a</a>')).toEqual([]);
        expect(render('<a href="/a" target="_blank" class="c">a</a>', {}, false)).toBe('<a rel="noopener noreferrer" href="/a" target="_blank" class="c">a</a>');
        expect(render('<a href="/a" rel="x" target="_blank">a</a>', {}, false)).toBe('<a rel="noopener noreferrer" href="/a" rel="x" target="_blank">a</a>');
    });
});

describe('L9: form-associated attributes', () => {
    it('are refused', () => {
        for (const a of ['form="f"', 'formaction="/x"', 'formtarget="_blank"', 'formmethod="post"', 'formenctype="text/plain"', 'FORM="f"']) {
            expect(codes(`<button ${a}>x</button>`), a).toContain(a.toLowerCase().startsWith('formaction') ? 'forbidden_attribute' : 'forbidden_attribute');
        }
    });
});

describe('L8: no work that is more than linear', () => {
    const timed = (f: () => unknown): number => {
        const t = Date.now();
        f();
        return Date.now() - t;
    };
    it('many character references in an address', () => {
        expect(timed(() => compileTemplate(`<a href="${'&x;'.repeat(20000)}">a</a>`, { fields, container: false }))).toBeLessThan(500);
        expect(timed(() => compileTemplate(`<a href="${'&#x;&#1;'.repeat(9000)}">a</a>`, { fields, container: false }))).toBeLessThan(500);
    });
    it('many tags, many blocks, deep text', () => {
        expect(timed(() => compileTemplate('<i>a</i>'.repeat(8000), { fields, container: false }))).toBeLessThan(500);
        expect(timed(() => compileTemplate('{{#if on}}a{{/if}}'.repeat(300) + '<b>x</b>'.repeat(5000), { fields, container: false }))).toBeLessThan(500);
        expect(timed(() => compileTemplate('<textarea>' + 'a'.repeat(60000) + '</textarea>', { fields, container: false }))).toBeLessThan(500);
        expect(timed(() => compileTemplate('<textarea>'.repeat(6000), { fields, container: false }))).toBeLessThan(500);
        expect(timed(() => compileTemplate('<a b="'.repeat(10000), { fields, container: false }))).toBeLessThan(500);
        expect(timed(() => compileTemplate('<a href="/{{x}}">'.repeat(3000), { fields, container: false }))).toBeLessThan(800);
    });
});
