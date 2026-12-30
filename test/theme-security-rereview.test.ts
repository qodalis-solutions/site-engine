import { describe, expect, it } from 'vitest';
import { compileTemplate, renderTemplate } from '../src/block-template';
import type { TemplateEnv } from '../src/block-template';
import { Reader } from '../src/context';
import type { Field } from '../src/types';

// The inputs of the re-review of 2026-12-30 (engine-themes-rereview), one test per finding.
const fields: Field[] = [
    { name: 'x', label: 'X', type: 'string' },
    { name: 'f', label: 'F', type: 'string' },
    { name: 'g', label: 'G', type: 'string' },
];
const codes = (src: string): string[] => [...new Set(compileTemplate(src, { fields, container: false }).errors.map((e) => e.code))];
const env: TemplateEnv = { link: () => null, media: () => null, markdown: (t) => t, asset: () => null, children: () => '' };
const render = (src: string, settings: Record<string, unknown>): string => {
    const c = compileTemplate(src, { fields, container: false });
    expect(c.errors).toEqual([]);
    return renderTemplate(c.template!, new Reader(settings, fields, '', false), env);
};

describe('R1: a bare < is refused; no run joins the text around it', () => {
    const inputs = [
        '<div>{{#if x}}a{{else}}<{{/if}}img src=x onerror=alert(1)></div>',
        '<div>{{#if x}}a{{else}}<{{/if}}script src="/qd/admin/x.js">{{#if x}}a{{else}}<{{/if}}/script></div>',
        '<div>{{#if x}}a{{else}}<{{/if}}base href="https://evil.example/"></div>',
        '<div>{{#if x}}a{{else}}<{{/if}}meta http-equiv="refresh" content="0;url=https://evil.example/"></div>',
        '<div>{{#if x}}a{{else}}<{{/if}}!--</div>',
        '<p>{{#if x}}a{{else}}<{{/if}}/div></p>',
        '<div>{{#if x}}<{{/if}}{{f}}></div>',
    ];
    for (const src of inputs) {
        it(`refuses ${src}`, () => {
            expect(codes(src)).toContain('bare_less_than');
        });
    }
    it('refuses a < that is not a complete tag anywhere in text', () => {
        for (const src of ['<p>a < b</p>', '<p>1<2</p>', '<p><</p>', '<p>a <', '<p>x<3</p>', '<p>< b</p>', '<p>a <= b</p>']) {
            expect(codes(src), src).toContain('bare_less_than');
        }
    });
    it('a literal < is written &lt;, a > needs no rule', () => {
        expect(codes('<p>a &lt; b &gt; c > d</p>')).toEqual([]);
        expect(codes('{{#if x}}<b>1</b>{{else}}a > b{{/if}}')).toEqual([]);
    });
    it('a run may not end inside an entity next to a tag', () => {
        expect(codes('<p>{{#if x}}&#{{/if}}60;</p>')).toContain('entity_split');
        expect(codes('<p>&{{f}}</p>')).toContain('entity_split');
        expect(codes('<p>a &amp; {{f}}</p>')).toEqual([]);
    });
    it('the field-value input of the reviewer cannot build a tag any more', () => {
        const c = compileTemplate('<div>{{#if x}}<{{/if}}{{f}}></div>', { fields, container: false });
        expect(c.template).toBeNull();
        // and no placeholder supplies a tag or attribute name in the forms that still compile
        for (const src of ['<{{f}}>x</div>', '<div {{f}}>x</div>', '<div a{{f}}="1">x</div>', '<div a="1"{{f}}>x</div>', '<div{{f}}>x</div>', '</div{{f}}>']) {
            expect(codes(src).length, src).toBeGreaterThan(0);
        }
        expect(render('<div>{{f}}</div>', { f: 'img src=x onerror=alert(1)' })).toBe('<div>img src=x onerror=alert(1)</div>');
    });
});
