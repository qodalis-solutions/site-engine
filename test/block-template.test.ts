import { describe, expect, it } from 'vitest';
import { compileTemplate, parseTemplate, renderTemplate } from '../src/block-template';
import type { TemplateEnv } from '../src/block-template';
import { Reader } from '../src/context';
import type { Field } from '../src/types';

const fields: Field[] = [
    { name: 'title', label: 'Title', type: 'string' },
    { name: 'body', label: 'Body', type: 'markdown' },
    { name: 'note', label: 'Note', type: 'text' },
    { name: 'cta', label: 'Link', type: 'link' },
    { name: 'image', label: 'Image', type: 'media' },
    { name: 'count', label: 'Count', type: 'number' },
    { name: 'on', label: 'On', type: 'boolean' },
    { name: 'tone', label: 'Tone', type: 'select', options: [{ value: 'a', label: 'A' }, { value: 'b', label: 'B' }], default: 'a' },
    { name: 'form', label: 'Form', type: 'form' },
    { name: 'items', label: 'Items', type: 'list', itemFields: [{ name: 'label', label: 'Label', type: 'string' }, { name: 'href', label: 'Href', type: 'link' }] },
];
const codes = (src: string, container = false): string[] => compileTemplate(src, { fields, container }).errors.map((e) => e.code);
const env: TemplateEnv = {
    link: (v) => (v && v.type === 'url' ? v.url : null),
    media: (id) => (id === 'm1' ? { url: '/img/a.png', alt: 'An "alt" <b>' } : null),
    markdown: (t) => `<p>${t}</p>`,
    asset: (p) => (p === 'assets/x.svg' ? '/assets/theme.abc.svg' : null),
    children: () => '<i>kids</i>',
};
function render(src: string, settings: Record<string, unknown>, preview = false): string {
    const c = compileTemplate(src, { fields, container: true });
    expect(c.errors).toEqual([]);
    return renderTemplate(c.template!, new Reader(settings, fields, '', preview), env);
}

describe('parser', () => {
    it('parses every construct', () => {
        const p = parseTemplate('a{{title}}{{md body}}{{link cta}}{{media image}}{{media image "alt"}}{{asset "assets/x.svg"}}{{children}}{{#if on}}y{{else}}n{{/if}}{{#each items}}{{@index}}{{label}}{{/each}}');
        expect(p.errors).toEqual([]);
        expect(p.nodes.map((n) => n.t)).toEqual(['text', 'var', 'var', 'var', 'var', 'var', 'asset', 'children', 'if', 'each']);
    });
    it('refuses what is not in the language', () => {
        for (const src of ['{{{title}}}', '{{ title | upper }}', '{{title.x}}', '{{#unless on}}x{{/unless}}', '{{> part}}', '{{!comment}}', '{{raw title}}', '{{asset assets/x.svg}}', '{{asset "../x.svg"}}', '{{asset "/assets/x.svg"}}', '{{asset "https://x.y/z"}}', '{{}}', '{{title', '{{#if}}x{{/if}}', '{{#each items}}{{/if}}', '{{/if}}', '{{else}}', '{{#if on}}x', '{{#if on}}{{else}}{{else}}{{/if}}']) {
            expect(parseTemplate(src).errors.length, src).toBeGreaterThan(0);
        }
    });
    it('nests at most so deep', () => {
        expect(parseTemplate('{{#if on}}'.repeat(8) + '{{/if}}'.repeat(8)).errors.map((e) => e.code)).toContain('template_too_deep');
    });
    it('reports lines', () => {
        const e = parseTemplate('a\nb\n{{#if on}}\n{{oops oops}}').errors;
        expect(e[0].line).toBe(4);
    });
});

describe('checker (fields)', () => {
    it('unknown field, wrong type, outside each', () => {
        expect(codes('{{nope}}')).toContain('unknown_field');
        expect(codes('{{#if nope}}x{{/if}}')).toContain('unknown_field');
        expect(codes('{{link title}}')).toContain('wrong_field_type');
        expect(codes('{{media title}}')).toContain('wrong_field_type');
        expect(codes('{{media title "alt"}}')).toContain('wrong_field_type');
        expect(codes('{{md cta}}')).toContain('wrong_field_type');
        expect(codes('{{cta}}')).toContain('wrong_field_type');
        expect(codes('{{items}}')).toContain('wrong_field_type');
        expect(codes('{{form}}')).toContain('wrong_field_type');
        expect(codes('{{on}}')).toContain('wrong_field_type');
        expect(codes('{{#each title}}x{{/each}}')).toContain('wrong_field_type');
        expect(codes('{{@index}}')).toContain('index_outside_each');
        expect(codes('{{#each items}}{{title}}{{/each}}')).toContain('unknown_field');
        expect(codes('{{#each items}}{{children}}{{/each}}', true)).toContain('children_in_each');
        expect(codes('{{children}}', false)).toContain('children_not_allowed');
        expect(codes('{{asset "assets/x.svg"}}')).toEqual([]);
        expect(compileTemplate('{{asset "assets/x.svg"}}', { fields, container: false, hasFile: () => false }).errors.map((e) => e.code)).toContain('missing_file');
    });
    it('accepts the right helpers', () => {
        expect(codes('{{title}}{{note}}{{count}}{{tone}}{{md body}}{{md note}}{{link cta}}{{media image}}{{media image "alt"}}{{#if form}}x{{/if}}{{#each items}}{{@index}}{{label}}{{link href}}{{/each}}')).toEqual([]);
    });
    it('warns when a container never shows its children', () => {
        const c = compileTemplate('<div></div>', { fields, container: true });
        expect(c.warnings.map((w) => w.code)).toContain('children_unused');
    });
});

describe('HTML rules', () => {
    it('refuses the elements of the list, in every spelling', () => {
        for (const el of ['script', 'SCRIPT', 'ScRiPt', 'style', 'iframe', 'object', 'embed', 'base', 'meta', 'link', 'form', 'noscript', 'template', 'xmp', 'plaintext', 'math', 'html', 'body', 'svg:script', 'animate', 'set', 'foreignObject', 'portal', 'frameset']) {
            expect(codes(`<div></div><${el}>x</${el}>`), el).toContain('forbidden_element');
        }
        expect(codes('<script src="x"/>')).toContain('forbidden_element');
        expect(codes('<script\n>1</script>')).toContain('forbidden_element');
        expect(codes('<script/x>1</script>')).toContain('forbidden_element');
        expect(codes('<scr{{title}}ipt>')).toContain('template_tag_in_markup');
        expect(codes('<{{title}}>')).toContain('template_tag_in_markup');
        expect(codes('<{{title}}script>')).toContain('template_tag_in_markup');
    });
    it('refuses event handlers, style and srcdoc in every spelling', () => {
        for (const a of ['onclick="x()"', 'ONCLICK="x()"', "onclick='x()'", 'onclick=x()', 'onerror=x', 'onmouseover = "x"', 'style="color:red"', 'STYLE=x', 'srcdoc="<b>"', 'formaction="x"', 'onload', 'on-click="x"'.replace('-', '')]) {
            const c = codes(`<div ${a}>x</div>`);
            expect(c.length, a).toBeGreaterThan(0);
        }
        expect(codes('<img src="a.png"/onerror=alert(1)>')).toContain('event_handler_attribute');
        expect(codes('<img src="a.png"onerror=alert(1)>')).toContain('event_handler_attribute');
        expect(codes('<img src=a.png onerror=alert(1)>')).toContain('event_handler_attribute');
        expect(codes('<img src="a.png"\nonerror\n=\nalert(1)>')).toContain('event_handler_attribute');
        expect(codes('<div "onclick"=x>')).toContain('invalid_attribute');
        expect(codes('<div =onclick=x>')).toContain('invalid_attribute');
        expect(codes('<div class="a" / onclick=x>')).toContain('event_handler_attribute');
    });
    it('refuses markup declarations and comments (which could hold the engine\'s region markers)', () => {
        for (const x of ['<!-- x -->', '<!--qs:list {}-->', '<!doctype html>', '<![CDATA[x]]>', '<?php x ?>', '</ x>', '</>', '<!>']) {
            expect(codes(`<p>a</p>${x}`), x).toContain('template_markup_declaration');
        }
    });
    it('a template tag only goes in text or in a quoted attribute value', () => {
        expect(codes('<p>{{title}}</p><a title="{{title}}" class="x {{title}}">z</a>{{#if on}}<b>y</b>{{/if}}')).toEqual([]);
        expect(codes('<a class="x {{#if on}}y{{/if}}">z</a>')).toContain('control_tag_outside_content');
        expect(codes('<a title={{title}}>x</a>')).toContain('template_tag_in_markup');
        expect(codes('<a {{title}}>x</a>')).toContain('template_tag_in_markup');
        expect(codes('<a data-{{title}}="x">x</a>')).toContain('template_tag_in_markup');
        expect(codes('<a title="x" {{#if on}}hidden{{/if}}>x</a>')).toContain('control_tag_outside_content');
        expect(codes('<a title="x"{{title}}>x</a>')).toContain('template_tag_in_markup');
        expect(codes('< {{title}}>')).toContain('bare_less_than');
        expect(codes('<{{title}}')).toContain('template_tag_in_markup');
        expect(codes('<textarea><{{title}}</textarea>')).toContain('rcdata_markup');
        expect(codes('<a title="{{title}}>x</a>')).toContain('unterminated_tag');
        expect(codes('<a title="x')).toContain('unterminated_tag');
        expect(codes('<textarea>x')).toContain('unclosed_element');
        expect(codes('<title>x')).toContain('unclosed_element');
    });
    it('refuses javascript: and data: addresses in every spelling, and unsafe mixes', () => {
        const bad = [
            'href="javascript:alert(1)"', 'href="JavaScript:alert(1)"', 'href=" javascript:alert(1)"', 'href="java\tscript:alert(1)"', 'href="java&#9;script:alert(1)"', 'href="java&Tab;script:alert(1)"',
            'href="&#106;avascript:alert(1)"', 'href="&#x6A;avascript:alert(1)"', 'href="&#106avascript:alert(1)"', 'href="javascript&colon;alert(1)"', 'href="javascript&#58;alert(1)"', 'href="&#0000106avascript:alert(1)"',
            'href="vbscript:x"', 'href="data:text/html,<b>"', 'href="data:image/png;base64,AAAA"', 'src="data:text/html,<b>"', 'href="blob:https://x"', 'href="file:///etc/passwd"',
            'xlink:href="javascript:alert(1)"', 'action="javascript:alert(1)"', 'poster="javascript:x"', 'href="&bogus;javascript:x"', 'href="&#x01;javascript:x"', 'href="\u0001javascript:x"'.replace('\u0001', ' '),
        ];
        for (const a of bad) {
            expect(codes(`<a ${a}>x</a>`).length, a).toBeGreaterThan(0);
        }
        expect(codes('<img src="data:image/png;base64,AAAA" alt="">')).toEqual([]);
        expect(codes('<img src="data:image/svg+xml,%3Csvg%3E" alt="">')).toEqual([]);
        expect(codes('<svg><a href="javascript:alert(1)"><text>x</text></a></svg>')).toContain('forbidden_element');
        expect(codes('<img srcset="a.png 1x, javascript:x 2x" alt="">')).toContain('unsafe_url');
        expect(codes('<img srcset="{{title}}" alt="">')).toContain('unsafe_url_template');
        // plain values cannot be an address, helpers and fixed starts can
        expect(codes('<a href="{{title}}">x</a>')).toContain('unsafe_url_template');
        expect(codes('<a href="{{md body}}">x</a>')).toContain('html_tag_outside_content');
        expect(codes('<a href="{{title}}/x">x</a>')).toContain('unsafe_url_template');
        expect(codes('<a href="ja{{title}}">x</a>')).toContain('unsafe_url_template');
        expect(codes('<a href="{{#if on}}/a{{/if}}">x</a>')).toContain('control_tag_outside_content');
        expect(codes('<a href="{{children}}">x</a>', true)).toContain('html_tag_outside_content');
        expect(codes('<a href="{{link cta}}">x</a><img src="{{media image}}" alt="{{media image "alt"}}"><img src="{{asset "assets/x.svg"}}" alt=""><a href="/p/{{title}}">x</a><a href="#{{title}}">x</a><a href="?q={{title}}">x</a><a href="https://x.y/{{title}}">x</a><a href="mailto:{{title}}">x</a>')).toEqual([]);
        expect(codes('<a href="//{{title}}">x</a>')).toContain('unsafe_url');
        expect(codes('<a href="/{{title}}">x</a>')).toEqual([]);
    });
    it('reserved attributes and odd names', () => {
        expect(codes('<div data-block-id="x"></div>')).toContain('reserved_attribute');
        expect(codes('<div DATA-QS-FIELD="x"></div>')).toContain('reserved_attribute');
        expect(codes('<div data-qs-media="x"></div>')).toContain('reserved_attribute');
        expect(codes('<div data-tab="x" aria-label="y" role="tab" class="c" id="i"></div>')).toEqual([]);
        expect(codes('<d\u0000iv>')).toContain('invalid_character');
        expect(codes('<div \uE100></div>')).toContain('invalid_character');
    });
    it('end tags carry no attributes, names are plain', () => {
        expect(codes('<p>a</p onclick="x">')).toContain('invalid_end_tag');
        expect(codes('<p>a</p x>')).toContain('invalid_end_tag');
        expect(codes('<a$b>')).toContain('invalid_element');
    });
    it('unbalanced elements are errors; optional end tags are fine', () => {
        expect(codes('<div><span>a</div></p>')).toContain('unbalanced_element');
        expect(codes('</div>')).toContain('unbalanced_element');
        expect(codes('<div>')).toContain('unbalanced_element');
        expect(codes('<div/>')).toContain('unbalanced_element');
        expect(codes('<b><i>x</b></i>')).toContain('unbalanced_element');
        expect(codes('<br></br>')).toContain('unbalanced_element');
        // an end tag that may be left out is fine where the HTML parser keeps the tree as written: at the end of the parent
        expect(codes('<ul><li>a</li><li>b</ul><br><img src="a.png" alt="">')).toEqual([]);
        // ... and not where it would close the open element (the build refuses that output): a second <li> in an open <li>
        expect(codes('<ul><li>a<li>b</ul><br><img src="a.png" alt="">')).toEqual(['html_content_model']);
    });
    it('size limits', () => {
        expect(codes('a'.repeat(70 * 1024))).toContain('template_too_large');
        expect(codes('{{title}}'.repeat(2500))).toContain('template_too_complex');
    });
    it('reports the line in the template, also after template tags', () => {
        const c = compileTemplate('<p>{{title}}</p>\n{{#if on}}\n<div onclick="x"></div>\n{{/if}}', { fields, container: false });
        expect(c.errors[0]).toMatchObject({ code: 'event_handler_attribute', line: 3 });
    });
});

describe('renderer', () => {
    it('escapes every value', () => {
        const evil = '<script>alert(1)</script>"\'&{{x}}';
        expect(render('<p title="{{title}}">{{title}}{{note}}</p>', { title: evil, note: evil })).toBe(
            '<p title="&lt;script&gt;alert(1)&lt;/script&gt;&quot;&#39;&amp;{{x}}">&lt;script&gt;alert(1)&lt;/script&gt;&quot;&#39;&amp;{{x}}&lt;script&gt;alert(1)&lt;/script&gt;&quot;&#39;&amp;{{x}}</p>',
        );
        expect(render('{{tone}}|{{count}}', { tone: 'b', count: 3 })).toBe('b|3');
        expect(render('{{tone}}|{{count}}', { tone: '<x>', count: NaN })).toBe('a|');
    });
    it('markdown, links, media, assets, children', () => {
        expect(render('{{md body}}', { body: 'hi' })).toBe('<p>hi</p>');
        expect(render('{{md body}}', {})).toBe('');
        expect(render('<a href="{{link cta}}">x</a>', { cta: { type: 'url', url: 'https://a.b/?x="1"&y' } })).toBe('<a href="https://a.b/?x=&quot;1&quot;&amp;y">x</a>');
        expect(render('<a href="{{link cta}}">x</a>', { cta: { type: 'url', url: 'javascript:alert(1)' } })).toBe('<a href="">x</a>');
        expect(render('<img src="{{media image}}" alt="{{media image "alt"}}">', { image: 'm1' })).toBe('<img src="/img/a.png" alt="An &quot;alt&quot; &lt;b&gt;">');
        expect(render('<img src="{{media image}}">', { image: 'missing' })).toBe('<img src="">');
        expect(render('{{asset "assets/x.svg"}}|{{asset "assets/none.svg"}}', {})).toBe('/assets/theme.abc.svg|');
        expect(render('<div>{{children}}</div>', {})).toBe('<div><i>kids</i></div>');
    });
    it('if, else and each with @index', () => {
        const src = '{{#if title}}T{{else}}no{{/if}}{{#if on}}1{{/if}}{{#if cta}}L{{else}}-{{/if}}{{#if image}}I{{else}}-{{/if}}{{#if items}}{{#each items}}[{{@index}}:{{label}}{{#if href}}>{{/if}}]{{/each}}{{/if}}';
        expect(render(src, {})).toBe('no--');
        expect(render(src, { title: 'x', on: true, cta: { type: 'url', url: '/a' }, image: 'm1', items: [{ label: 'a', href: { type: 'url', url: '/x' } }, { label: 'b<' }] })).toBe('T1LI[0:a>][1:b&lt;]');
        expect(render('{{#if title}}x{{/if}}', { title: '   ' })).toBe('');
        expect(render('{{#if count}}n{{/if}}', { count: 0 })).toBe('n');
    });
    it('bounds the work of nested lists and huge values', () => {
        const nested: Field[] = [{ name: 'a', label: 'A', type: 'list', maxItems: 100, itemFields: [{ name: 'b', label: 'B', type: 'list', maxItems: 100, itemFields: [{ name: 'c', label: 'C', type: 'list', maxItems: 100, itemFields: [{ name: 'v', label: 'V', type: 'string' }] }] }] }];
        const row = { b: Array.from({ length: 100 }, () => ({ c: Array.from({ length: 100 }, () => ({ v: 'x'.repeat(200) })) })) };
        const c = compileTemplate('{{#each a}}{{#each b}}{{#each c}}{{v}}{{/each}}{{/each}}{{/each}}', { fields: nested, container: false });
        expect(c.errors).toEqual([]);
        // never cut and never silently empty: a limit is an error
        expect(() => renderTemplate(c.template!, new Reader({ a: Array.from({ length: 100 }, () => row) }, nested), env)).toThrow(/limit|more than/);
    });
    it('adds the editor markers only in the preview, to an element whose only content is one field', () => {
        const src = '<h2>{{title}}</h2><p>{{title}} more</p><p>{{note}}</p><div>{{md body}}</div><p>{{count}}</p><br>{{#each items}}<b>{{label}}</b>{{/each}}<span class="x" >{{title}}</span>';
        expect(render(src, { title: 'T', note: 'N' })).not.toContain('data-qs-field');
        const out = render(src, { title: 'T', note: 'N', items: [{ label: 'a' }] }, true);
        expect(out).toContain('<h2 data-qs-field="title">T</h2>');
        expect(out).toContain('<p data-qs-field="note">N</p>');
        expect(out).toContain('<span class="x"  data-qs-field="title">T</span>');
        expect(out).toContain('<p>T more</p>');
        expect(out).toContain('<div></div><p></p>');
        expect(out.match(/data-qs-field/g)!.length).toBe(3);
    });
});
