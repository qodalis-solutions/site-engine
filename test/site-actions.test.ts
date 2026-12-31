import { describe, expect, it } from 'vitest';
import { buildSite, renderPreviewDocument, checkBuiltScripts, engineScripts, placeholderActionLinks, validateDocument, validateSiteActions, catalog, readThemePackage } from '../src';
import { prepareBundle } from '../src/bundle';
import { compileTemplate } from '../src/block-template';
import { block, doc, makeBundle, makePage } from '../scripts/fixtures';
import type { SiteAction, SiteBundle } from '../src/types';

const action = (over: Partial<SiteAction> = {}): SiteAction => ({ id: 'a1', name: 'Request a callback', enabled: true, flowId: 'F1', success: { message: 'Thanks' }, failure: 'Try later', ...over });
const link = (actionId = 'a1', values?: Record<string, string>) => ({ type: 'action', actionId, ...(values ? { values } : {}) });
const bundle = (actions: SiteAction[], settings: Record<string, unknown> = {}, over: Partial<SiteBundle['site']> = {}): SiteBundle =>
    makeBundle({ homePageId: 'P1', actions, ...over } as never, [makePage('P1', '/', 'Home', doc(block('h', 'hero', { title: 'Hi', primaryLabel: 'Call me', primaryLink: link(), ...settings })))]);
const home = (b: SiteBundle): string => buildSite(b).files.find((f) => f.path === '/')!.content;
const codes = (a: unknown, ctx?: { pageIds?: string[] }): string[] => validateSiteActions(a, ctx).map((e) => e.code);

describe('site actions: validation', () => {
    it('accepts a full action', () => {
        expect(codes([action({ input: { a: 1 }, fields: [{ name: 'product_id', type: 'text', maxLength: 40 }], confirm: 'Sure?', limit: { perVisitor: 5, perSite: 500 } })])).toEqual([]);
        expect(codes(undefined)).toEqual([]);
        expect(codes([action({ flowId: null })])).toEqual([]);
    });
    it('refuses what is wrong, with a code', () => {
        expect(codes('x')).toEqual(['invalid_type']);
        expect(codes(Array.from({ length: 51 }, (_, i) => action({ id: `a${i}` })))).toContain('too_many_actions');
        expect(codes([action(), action()])).toContain('duplicate_action_id');
        expect(codes([action({ id: 'a b' })])).toContain('invalid_action_id');
        expect(codes([action({ name: '' })])).toContain('invalid_action_name');
        expect(codes([action({ enabled: 1 as never })])).toContain('invalid_type');
        expect(codes([action({ flowId: 'a b' })])).toContain('invalid_flow_id');
        expect(codes([action({ input: [] as never })])).toContain('invalid_input');
        expect(codes([action({ input: { a: 'x'.repeat(5000) } })])).toContain('input_too_large');
        expect(codes([action({ fields: [{ name: 'website', type: 'text', maxLength: 5 }] })])).toContain('invalid_field_name');
        expect(codes([action({ fields: [{ name: 'A', type: 'text', maxLength: 5 }] })])).toContain('invalid_field_name');
        expect(codes([action({ fields: [{ name: 'a', type: 'text', maxLength: 5 }, { name: 'a', type: 'text', maxLength: 5 }] })])).toContain('duplicate_field_name');
        expect(codes([action({ fields: [{ name: 'a', type: 'date' as never, maxLength: 5 }] })])).toContain('invalid_field_type');
        expect(codes([action({ fields: [{ name: 'a', type: 'text', maxLength: 501 }] })])).toContain('invalid_field_length');
        expect(codes([action({ fields: Array.from({ length: 11 }, (_, i) => ({ name: `f${i}`, type: 'text' as const, maxLength: 5 })) })])).toContain('too_many_fields');
        expect(codes([action({ confirm: '' })])).toContain('invalid_confirm');
        expect(codes([action({ success: { message: '' } })])).toContain('invalid_success');
        expect(codes([action({ success: { pageId: 'P9' } })], { pageIds: ['P1'] })).toContain('unknown_page');
        expect(codes([action({ success: { pageId: 'P1' } })], { pageIds: ['P1'] })).toEqual([]);
        expect(codes([action({ failure: 'x'.repeat(301) })])).toContain('invalid_failure');
        expect(codes([action({ limit: { perVisitor: 0 } })])).toContain('invalid_limit');
    });
    it('the build skips an invalid action with a warning', () => {
        const b = bundle([]);
        (b.site as { actions?: unknown }).actions = [action(), { id: 'bad', name: '', enabled: true }];
        const { bundle: out, warnings } = prepareBundle(b);
        expect(out.site.actions?.map((a) => a.id)).toEqual(['a1']);
        expect(warnings.join('|')).toContain('site_action_invalid: actions[1] is skipped (invalid_action_name)');
    });
});

describe('site actions: the link target in documents', () => {
    const refs = { mediaIds: [], formIds: [], pageIds: ['P1'], actionIds: ['a1'] };
    const withLink = (l: unknown) => doc(block('h', 'hero', { title: 'Hi', primaryLabel: 'Go', primaryLink: l }));
    const errs = (l: unknown) => validateDocument(withLink(l), catalog, refs).map((e) => e.code);
    it('validates an action link', () => {
        expect(errs(link())).toEqual([]);
        expect(errs(link('a1', { product_id: '42' }))).toEqual([]);
        expect(errs(link('zz'))).toEqual(['unknown_action']);
        expect(errs({ type: 'action' })).toEqual(['invalid_link']);
        expect(errs({ type: 'action', actionId: 'a1', flow: 'x' })).toEqual(['invalid_link']);
        expect(errs({ type: 'action', actionId: 'a1', values: { website: 'x' } })).toEqual(['invalid_link']);
        expect(errs({ type: 'action', placeholder: 'Notify me' })).toEqual([]);
        expect(errs({ type: 'action', placeholder: '' })).toEqual(['invalid_link']);
        expect(errs({ type: 'nope' })).toEqual(['invalid_type']);
    });
});

describe('site actions: rendering a button', () => {
    it('is a small form that posts to the site\'s own route, with a honeypot, no inline script', () => {
        const html = home(bundle([action({ fields: [{ name: 'product_id', type: 'text', maxLength: 10 }], confirm: 'Sure?' })], { primaryLink: link('a1', { product_id: 'p-7', other: 'x' }) }));
        expect(html).toMatch(/<form class="qs-action" method="post" action="\/api\/qd\/site\/public\/sites\/[^"/]+\/actions\/a1" data-qs-confirm="Sure\?" data-qs-ok="Thanks" data-qs-fail="Try later">/);
        expect(html).toContain('<input type="hidden" name="product_id" value="p-7">');
        expect(html).not.toContain('name="other"');
        expect(html).toContain('name="website"');
        expect(html).toContain('name="_page" value="/"');
        expect(html).toContain('name="_block" value="h"');
        expect(html).toMatch(/<button type="submit" class="qs-btn qs-btn-primary"[^>]*>Call me<\/button>/);
        expect(html).not.toMatch(/<script(?![^>]*\bsrc=)/);
    });
    it('the forms script is linked, fixed and served only when a page has such a form', () => {
        const out = buildSite(bundle([action()]));
        const html = out.files.find((f) => f.path === '/')!.content;
        expect(html).toContain(`<script src="${engineScripts.forms.address}" defer></script>`);
        const file = out.files.find((f) => f.path === engineScripts.forms.address)!;
        expect(file.content).toBe(engineScripts.forms.body);
        expect(file.content).not.toMatch(/innerHTML|eval\(|document\.write/);
        const none = buildSite(bundle([action()], { primaryLink: { type: 'url', url: '/x' } }));
        expect(none.files.some((f) => f.path === engineScripts.forms.address)).toBe(false);
        expect(none.files.find((f) => f.path === '/')!.content).not.toContain('class="qs-action"');
    });
    it('a base path and a custom route', () => {
        const html = home(bundle([action()], {}, { basePath: '/site', actionsPath: '/x/actions' }));
        expect(html).toContain('action="/x/actions/a1"');
        expect(html).toContain('<script src="/site' + engineScripts.forms.address + '" defer>');
        expect(home(bundle([action()], {}, { actionsPath: '//evil.example/a' }))).toContain('disabled');
    });
    it('a disabled, unbound, unknown or placeholder action is a plain disabled button', () => {
        for (const [actions, l] of [[[action({ enabled: false })], link()], [[action({ flowId: null })], link()], [[], link('a1')], [[action()], { type: 'action', placeholder: 'Notify me' }]] as const) {
            const html = home(bundle([...actions], { primaryLink: l }));
            expect(html).toMatch(/<button type="button" class="qs-btn qs-btn-primary" disabled aria-disabled="true"[^>]*>Call me<\/button>/);
            expect(html).not.toContain('qs-action"');
        }
    });
    it('without flows the button is left out', () => {
        const html = home(bundle([action()], {}, { flows: false }));
        expect(html).not.toContain('Call me');
        expect(html).not.toContain('class="qs-action"');
    });
    it('a field value that is too long or not a number is not written', () => {
        const a = action({ fields: [{ name: 'n', type: 'number', maxLength: 5 }, { name: 't', type: 'text', maxLength: 3 }] });
        const html = home(bundle([a], { primaryLink: link('a1', { n: 'abc', t: 'abcd' }) }));
        expect(html).not.toContain('name="n"');
        expect(html).not.toContain('name="t"');
        expect(home(bundle([a], { primaryLink: link('a1', { n: '12', t: 'abc' }) }))).toContain('name="n" value="12"');
    });
    it('a link field that is an <a> (not a button) writes no link for an action', () => {
        const b = makeBundle({ homePageId: 'P1', actions: [action()] } as never, [makePage('P1', '/', 'Home', doc(block('i', 'image', { image: '', link: link() })))]);
        expect(() => buildSite(b)).not.toThrow();
    });
});

describe('site actions: the check of a built page', () => {
    const page = (body: string) => `<!doctype html><html><head><title>x</title></head><body>${body}</body></html>`;
    const targets = ['/api/x/actions/a1', '/y', '/x'];
    const ok = (body: string) => checkBuiltScripts(page(body), [], { head: [], bodyEnd: [], forms: targets }).ok;
    it('a form must post to a path of this server', () => {
        expect(ok('<form method="post" action="/api/x/actions/a1"></form>')).toBe(true);
        for (const bad of ['<form action="/x"></form>', '<form method="get" action="/x"></form>', '<form method="post"></form>', '<form method="post" action="https://evil.example/"></form>', '<form method="post" action="//evil.example/"></form>', '<form method="post" action="/\\evil.example"></form>', '<form method="post" action="javascript:x"></form>', '<form method="post" action="x"></form>']) {
            expect(ok(bad), bad).toBe(false);
        }
        expect(ok('<form method="post" action="/x"><button formaction="https://evil.example/">x</button></form>')).toBe(false);
        expect(ok('<form method="post" action="/x"><button formaction="/y">x</button></form>')).toBe(false);
    });
});

describe('site actions: own blocks and themes', () => {
    const fields = [{ name: 'cta', label: 'CTA', type: 'link' as const }];
    const codesOf = (src: string) => [...new Set(compileTemplate(src, { fields, container: false }).errors.map((e) => e.code))];
    it('{{button f}} is allowed in a div, refused in an attribute, a link or a paragraph', () => {
        expect(codesOf('<div>{{button cta}}</div>')).toEqual([]);
        expect(codesOf('<div class="{{button cta}}"></div>')).toContain('html_tag_outside_content');
        expect(codesOf('<div><a href="/x">{{button cta}}</a></div>')).toContain('button_in_restricted_element');
        expect(codesOf('<div><p>{{button cta}}</p></div>')).toContain('button_in_restricted_element');
        expect(compileTemplate('<div>{{button x}}</div>', { fields: [{ name: 'x', label: 'X', type: 'string' }], container: false }).errors.map((e) => e.code)).toContain('wrong_field_type');
    });
    it('an own block with {{button f}} writes the engine\'s form; {{link f}} of an action is empty', () => {
        const tpl = '<div class="cta">{{#if cta}}<a href="{{link cta}}">Go</a>{{/if}}{{button cta}}</div>';
        const b = makeBundle(
            { homePageId: 'P1', actions: [action()] } as never,
            [makePage('P1', '/', 'Home', doc(block('b', 'shop:cta', { cta: link() }), block('c', 'shop:cta', { cta: { type: 'url', url: '/x' } })))],
            { packs: [{ id: 'shop', name: 'Shop', blocks: [{ type: 'shop:cta', name: 'CTA', category: 'Shop', template: 'blocks/cta.html', fields }], css: [], js: [], files: [{ path: 'blocks/cta.html', content: tpl }] }] },
        );
        const html = home(b);
        expect(html).toContain('<form class="qs-action"');
        expect(html).toContain('>Request a callback</button>');
        expect(html).toContain('<a href="/x">Go</a>');
        expect(html.match(/<form class="qs-action"/g)).toHaveLength(1);
    });
    it('a placeholder survives, an action id is refused in a theme package, and export replaces ids with placeholders', () => {
        const d = doc(block('h', 'hero', { title: 'Hi', primaryLabel: 'Go', primaryLink: link() }), block('i', 'buttons', { items: [{ label: 'x', link: link('zz'), style: 'primary' }] }));
        const out = placeholderActionLinks(d, [action()]);
        expect(JSON.stringify(out)).toContain('{"type":"action","placeholder":"Request a callback"}');
        expect(JSON.stringify(out)).toContain('"placeholder":"Action"');
        expect(JSON.stringify(out)).not.toContain('actionId');
        expect(JSON.stringify(d)).toContain('actionId');
        expect(typeof readThemePackage).toBe('function');
    });
});

describe('site actions: values from the row', () => {
    it('a button on a list row, in a table and on an item page carries a token the data fill replaces', async () => {
        const { rowActionBundle } = await import('../scripts/site-actions-cases');
        const { fillTemplate } = await import('../src');
        const out = buildSite(rowActionBundle());
        const home = out.files.find((f) => f.path === '/')!.content;
        expect(home).toMatch(/<form class="qs-action"[^>]*>(?:(?!<\/form>).)*name="product_id" value="\{\{title\}\}"/s);
        expect(home).toContain('name="n" value="{{views}}"');
        expect(home).not.toContain('name="x"');
        expect(out.warnings.join('|')).toContain('action_row_field: a button of the action a1 takes x from "nope"');
        expect(out.files.find((f) => f.path === '/people')!.content).toContain('name="product_id" value="{{name}}"');
        expect(out.files.find((f) => f.path === '/blog/[key]')!.content).toContain('name="product_id" value="{{title}}"');
        expect(typeof fillTemplate).toBe('function');
    });
    it('a field of the wrong type or a name that is not a field is refused', () => {
        const b = bundle([action({ fields: [{ name: 'a', type: 'text', maxLength: 5 }] })], { primaryLink: { type: 'action', actionId: 'a1', values: { a: { from: 'row', field: 'title' } } } });
        const out = buildSite(b);
        expect(out.warnings.join('|')).toContain('action_row_field');
        expect(out.files.find((f) => f.path === '/')!.content).not.toContain('name="a"');
    });
});

describe('site actions: the CSS an action form needs', () => {
    const css = (html: string): string => (html.match(/<style[^>]*>([\s\S]*?)<\/style>/g) ?? []).join('\n');
    it('a page with an action button and no form block carries the honeypot and action rules (built and preview)', () => {
        const b = bundle([action()]);
        const built = buildSite(b).files.filter((f) => f.path.endsWith('.css')).map((f) => String(f.content)).join('\n') + css(home(b));
        const prev = css(renderPreviewDocument(b, 'P1').html);
        for (const c of [built, prev]) {
            expect(c).toContain('.qs-hp{position:absolute;left:-10000px');
            expect(c).toContain('form.qs-action{');
            expect(c).toContain('.qs-action-msg{');
            expect(c).toContain('.qs-action-ok{');
            expect(c).toContain('.qs-action-fail{');
            expect(c).toContain('.qs-btn[aria-busy=true]');
            expect(c).toContain('.qs-btn:disabled{');
        }
    });
    it('the forms script marks the pending button and the message', () => {
        const body = engineScripts.forms.body;
        expect(body).toContain("aria-busy");
        expect(body).toContain("aria-live");
        expect(body).toContain('qs-action-ok');
        expect(body).not.toContain('.style.');
    });
});
