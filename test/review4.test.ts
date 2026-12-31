// Round 4 of the security review (2026-12-31): one `describe` per finding.
import { describe, expect, it } from 'vitest';
import { buildSite, checkBuiltScripts, siteBuiltPlan, siteScriptTags } from '../src';
import { block, doc, makeBundle, makePage } from '../scripts/fixtures';
import type { SiteBundle, SiteScript } from '../src/types';

const base = { enabled: true, placement: 'head', pages: 'all', consent: 'none' } as const;
const ext = (over: Record<string, unknown> = {}): SiteScript => ({ id: 'e1', name: 'Widget', kind: 'external', src: 'https://cdn.example.com/widget.js', ...base, ...over }) as SiteScript;
const code = (c: string, over: Record<string, unknown> = {}): SiteScript => ({ id: 'c1', name: 'Mine', kind: 'code', code: c, ...base, ...over }) as SiteScript;
const bundle = (scripts: SiteScript[], over: Record<string, unknown> = {}, extra: Partial<SiteBundle> = {}): SiteBundle =>
    makeBundle(
        { homePageId: 'P1', scripts, ...over } as never,
        [makePage('P1', '/', 'Home', doc(block('h', 'hero', { title: 'Hi' }))), makePage('P2', '/about', 'About', doc(block('t', 'richText', { body: 'About' })))],
        extra,
    );
const pageOf = (out: ReturnType<typeof buildSite>, path: string): string => out.files.find((f) => f.path === path)!.content;
const wrap = (head: string, body = '<p>x</p>'): string => `<!doctype html><html><head><title>x</title>${head}</head><body>${body}</body></html>`;

describe('M1: a built page carries the site script tags exactly as the engine writes them', () => {
    const scripts = (): SiteScript[] => [
        ext({ id: 'm', consent: 'marketing', attributes: { integrity: 'sha384-' + 'A'.repeat(64), crossorigin: 'anonymous' } }),
        code('window.__a=1;', { id: 'c', pages: { only: ['P2'] }, placement: 'bodyEnd' }),
        ext({ id: 'f', src: 'https://free.example.com/f.js', pages: { except: ['P2'] }, attributes: { async: true } }),
    ];
    it('siteScriptTags gives, per page, the tags the build writes, per placement', () => {
        const b = bundle(scripts());
        const out = buildSite(b);
        for (const [id, path] of [['P1', '/'], ['P2', '/about']] as const) {
            const html = pageOf(out, path);
            const t = siteScriptTags(b.site, id);
            for (const tag of [...t.head, ...t.bodyEnd.slice(1)]) {
                expect(html, tag).toContain(tag);
            }
        }
        const p1 = siteScriptTags(b.site, 'P1');
        expect(p1.head).toEqual(['<script type="text/plain" data-qs-consent="marketing" data-src="https://cdn.example.com/widget.js" integrity="sha384-' + 'A'.repeat(64) + '" crossorigin="anonymous"></script>', '<script src="https://free.example.com/f.js" async></script>']);
        expect(p1.bodyEnd.some((t) => t.startsWith('<script src="/assets/site.') && t.includes('data-qs-text='))).toBe(true);
        const p2 = siteScriptTags(b.site, 'P2');
        expect(p2.head).toHaveLength(1);
        expect(p2.bodyEnd.some((t) => t.includes('data-qs-text='))).toBe(true);
        expect(p2.bodyEnd.some((t) => /^<script src="\/assets\/site\.[0-9a-f]{20}\.js"><\/script>$/.test(t))).toBe(true);
    });
    it('the pages the build writes pass the check with their own plan', () => {
        const b = bundle(scripts());
        const out = buildSite(b);
        for (const [id, path] of [['P1', '/'], ['P2', '/about'], ['P1', '/404']] as const) {
            const r = checkBuiltScripts(pageOf(out, path), [], siteBuiltPlan(b, id));
            expect(r.ok, `${path}: ${r.message}`).toBe(true);
        }
    });
    describe('the uploader cannot change how the owner\'s scripts run', () => {
        const b = bundle(scripts());
        const plan = siteBuiltPlan(b, 'P1');
        const planned = (i: number): string => plan.head[i];
        const consentTag = plan.bodyEnd.find((t) => t.includes('data-qs-text='))!;
        const fileTag = siteBuiltPlan(b, 'P2').bodyEnd.find((t) => /^<script src="\/assets\/site\.[0-9a-f]{20}\.js"><\/script>$/.test(t))!;
        const check = (head: string, body = '', p = plan) => checkBuiltScripts(wrap(head, body), [], p);
        it('accepts the planned tags, in the placement', () => {
            expect(check(planned(0) + planned(1)).ok).toBe(true);
            expect(check(planned(1), consentTag).ok).toBe(true);
            expect(check('', planned(0) + planned(1) + consentTag).ok).toBe(false);
        });
        it('refuses the consent-gated script as a plain script (no consent, no integrity)', () => {
            expect(check('<script src="https://cdn.example.com/widget.js"></script>').code).toBe('script_not_allowed');
            expect(check('<script src="https://cdn.example.com/widget.js" crossorigin="anonymous"></script>').ok).toBe(false);
        });
        it('refuses another category, another attribute, a changed banner text', () => {
            expect(check(planned(0).replace('marketing', 'analytics')).ok).toBe(false);
            expect(check(planned(0).replace(/ integrity="[^"]*"/, '')).ok).toBe(false);
            expect(check('', consentTag.replace(/data-qs-text="[^"]*"/, 'data-qs-text="We use no cookies"')).ok).toBe(false);
        });
        it('refuses a tag planned only for another page, and a tag in the wrong placement', () => {
            expect(check('', fileTag).code).toBe('script_not_allowed');
            expect(checkBuiltScripts(wrap(''), [], siteBuiltPlan(b, 'P2')).ok).toBe(true);
            expect(check(fileTag, '', siteBuiltPlan(b, 'P2')).ok).toBe(false);
            expect(check('', fileTag, siteBuiltPlan(b, 'P2')).ok).toBe(true);
            expect(check('', planned(1)).ok).toBe(false);
        });
        it('refuses a planned tag twice', () => {
            expect(check(planned(1) + planned(1)).ok).toBe(false);
            expect(check(planned(1), planned(1)).ok).toBe(false);
        });
        it('refuses a tag that differs by one byte (capitals, quotes, attribute order, a space, the end tag)', () => {
            const t = planned(1);
            for (const bad of [t.toUpperCase(), t.replace(/"/g, "'"), t.replace('<script src="https://free.example.com/f.js" async>', '<script async src="https://free.example.com/f.js">'), t.replace('<script ', '<script  '), t.replace('</script>', '</SCRIPT>'), t.replace('async>', 'async >')]) {
                expect(check(bad).ok, bad).toBe(false);
            }
        });
        it('without a plan no site script is accepted', () => {
            expect(checkBuiltScripts(wrap(planned(1)), []).ok).toBe(false);
            expect(checkBuiltScripts(wrap(''), []).ok).toBe(true);
        });
        it('the theme and pack scripts keep their own rule', () => {
            const T = '/assets/theme.0123456789abcdef0123.js';
            expect(checkBuiltScripts(wrap(`<script src="${T}" defer></script>` + planned(1)), [T], plan)).toMatchObject({ ok: true, scripts: [T, 'https://free.example.com/f.js'] });
        });
        it('the engine\'s forms script is a planned tag too, at most once, at the end of the body', () => {
            const forms = plan.bodyEnd.find((t) => t.includes('defer></script>') && !t.includes('data-qs-text'))!;
            expect(forms).toMatch(/^<script src="\/assets\/site\.[0-9a-f]{20}\.js" defer><\/script>$/);
            expect(check('', forms).ok).toBe(true);
            expect(check('', forms + forms).ok).toBe(false);
        });
    });
});

describe('M2: a form of a built page posts only to the site\'s own form or action route', () => {
    const action = { id: 'a1', name: 'Call', enabled: true, flowId: 'f1', success: { message: 'ok' } };
    const b = bundle([], { id: 'S1', actions: [action, { ...action, id: 'off', enabled: false }, { ...action, id: 'noflow', flowId: undefined }] });
    b.forms = [{ id: 'f', action: '/api/qd/site/public/sites/S1/forms/f', fields: [], submitLabel: 'Send', successMessage: 'ok', errorMessage: 'no', consentLabel: null }];
    const plan = siteBuiltPlan(b, 'P1');
    const check = (body: string) => checkBuiltScripts(wrap('', body), [], plan);
    it('the plan holds the site\'s form actions and the route of each action that starts a flow', () => {
        expect(plan.forms).toEqual(['/api/qd/site/public/sites/S1/actions/a1', '/api/qd/site/public/sites/S1/forms/f']);
        expect(siteBuiltPlan(bundle([], { id: 'S1', actionsPath: '/x/acts', actions: [action] }), 'P1').forms).toEqual(['/x/acts/a1']);
        expect(siteBuiltPlan(bundle([], { id: 'S1', flows: false, actions: [action] }), 'P1').forms).toEqual([]);
    });
    it('accepts the two routes with method post', () => {
        expect(check('<form class="qs-action" method="post" action="/api/qd/site/public/sites/S1/actions/a1"></form>').ok).toBe(true);
        expect(check('<form class="qs-form-el" method="post" action="/api/qd/site/public/sites/S1/forms/f"></form>').ok).toBe(true);
    });
    it('refuses any other path, another site\'s action, an action that is off', () => {
        for (const bad of ['/api/v1/qd/tokens', '/x', '/api/qd/site/public/sites/OTHER/actions/a1', '/api/qd/site/public/sites/S1/actions/off', '/api/qd/site/public/sites/S1/actions/a9', '/api/qd/site/public/sites/S1/actions/a1/', '/api/qd/site/public/sites/S1/actions/a1?x=1']) {
            expect(check(`<form method="post" action="${bad}"></form>`).code, bad).toBe('markup_not_allowed');
        }
    });
    it('refuses a method that is not exactly post', () => {
        for (const m of ['POST', 'Post', 'get', 'dialog', '']) {
            expect(check(`<form method="${m}" action="/api/qd/site/public/sites/S1/actions/a1"></form>`).ok, m).toBe(false);
        }
    });
    it('refuses enctype and target on a form, and formaction, formenctype, formmethod, formtarget, formnovalidate anywhere', () => {
        const f = 'method="post" action="/api/qd/site/public/sites/S1/actions/a1"';
        for (const extra of ['enctype="text/plain"', 'enctype="application/x-www-form-urlencoded"', 'target="_blank"', 'target="x"']) {
            expect(check(`<form ${f} ${extra}></form>`).code, extra).toBe('markup_not_allowed');
        }
        for (const a of ['formaction="/api/qd/site/public/sites/S1/actions/a1"', 'formenctype="text/plain"', 'formmethod="get"', 'formtarget="_blank"', 'formnovalidate']) {
            expect(check(`<form ${f}><button ${a}>x</button></form>`).code, a).toBe('markup_not_allowed');
            expect(check(`<input type="image" ${a}>`).code, a).toBe('markup_not_allowed');
        }
        expect(check('<a href="/x" target="_blank" rel="noopener">x</a>').ok).toBe(true);
    });
    it('what the engine builds passes: forms, actions and links with target=_blank', () => {
        const home = bundle([], { id: 'S1', actions: [action] });
        home.forms = b.forms;
        home.pages[0].document = doc(block('f1', 'form', { form: 'f' }), block('h', 'hero', { title: 'Hi', primaryLink: { type: 'action', actionId: 'a1' }, primaryLabel: 'Go' }));
        const out = buildSite(home);
        const html = pageOf(out, '/');
        expect(html).toContain('<form class="qs-form-el"');
        expect(checkBuiltScripts(html, [], siteBuiltPlan(home, 'P1'))).toMatchObject({ ok: true });
        expect(checkBuiltScripts(html, []).code).toBe('markup_not_allowed');
    });
    it('a template may not write enctype or formnovalidate either', async () => {
        const { compileTemplate } = await import('../src');
        for (const a of ['enctype="text/plain"', 'formnovalidate', 'formtarget="_blank"', 'formenctype="text/plain"']) {
            const codes = compileTemplate(`<div><button ${a}>x</button></div>`, { fields: [], container: false }).errors.map((e) => e.code);
            expect(codes.length, a).toBeGreaterThan(0);
        }
    });
});

/** Runs the engine's forms script against a fake page: returns what `location.assign` and `fetch` got after one submit. */
async function pressWith(answer: unknown, opts: { origin?: string; actionAttr?: string; shadowAction?: boolean } = {}): Promise<{ assigned: string[]; fetched: string[]; message: string }> {
    const { FORMS_SCRIPT_BODY } = await import('../src/site-scripts');
    const origin = opts.origin ?? 'https://site.example';
    const assigned: string[] = [];
    const fetched: string[] = [];
    let handler: ((e: unknown) => void) | undefined;
    let message = '';
    const form: Record<string, unknown> = {
        classList: { contains: (c: string) => c === 'qs-action' },
        getAttribute: (n: string) => (n === 'action' ? (opts.actionAttr ?? '/api/qd/site/public/sites/S1/actions/a1') : null),
        querySelector: () => ({ disabled: false, setAttribute: () => {}, removeAttribute: () => {} }),
        nextSibling: null,
        parentNode: { insertBefore: (el: { textContent: string }) => { message = el.textContent; } },
    };
    // a control named `action` takes over `form.action` in a browser
    form.action = opts.shadowAction ? { tagName: 'INPUT' } : opts.actionAttr ?? '/api/qd/site/public/sites/S1/actions/a1';
    const document = { addEventListener: (_t: string, h: (e: unknown) => void) => { handler = h; }, createElement: () => ({ style: {}, setAttribute: () => {} }) };
    const fetchFn = (url: unknown): Promise<unknown> => {
        fetched.push(String(url));
        return Promise.resolve({ ok: true, json: () => Promise.resolve(answer) });
    };
    const location = { origin, assign: (u: string) => assigned.push(u) };
    new Function('document', 'window', 'location', 'fetch', 'FormData', 'URL', 'Date', FORMS_SCRIPT_BODY)(document, { confirm: () => true, fetch: fetchFn, FormData: class {} }, location, fetchFn, class {}, URL, Date);
    handler!({ target: form, preventDefault: () => {} });
    await new Promise((r) => setTimeout(r, 5));
    return { assigned, fetched, message };
}

describe('L1: the redirect of the forms script stays on this origin', () => {
    it('follows a path of the site', async () => {
        expect((await pressWith({ ok: true, redirect: '/thanks' })).assigned).toEqual(['https://site.example/thanks']);
        expect((await pressWith({ ok: true, redirect: '/a/b?x=1#y' })).assigned).toEqual(['https://site.example/a/b?x=1#y']);
        expect((await pressWith({ ok: true, redirect: '/' })).assigned).toEqual(['https://site.example/']);
    });
    it('refuses what a URL parser turns into another origin, and anything with a control character', async () => {
        for (const bad of ['/\t/evil.example', '/\n/evil.example', '/\r\\evil.example', '//evil.example', '/\\evil.example', '/ /evil.example', '/\u00a0/evil.example', '/a\tb', '/a\u0000b', '/a\u007fb', 'https://evil.example/', 'javascript:alert(1)', 'x', '', 5, null]) {
            const r = await pressWith({ ok: true, redirect: bad, message: 'shown' });
            expect(r.assigned, JSON.stringify(bad)).toEqual([]);
            expect(r.message, JSON.stringify(bad)).toBe('shown');
        }
    });
});

describe('the engine scripts are valid JavaScript', () => {
    it('the consent file and the forms file parse (the forms file had a regular expression that the template string had broken)', async () => {
        const { engineScripts } = await import('../src');
        for (const [name, s] of Object.entries(engineScripts)) {
            expect(() => new Function(s.body), name).not.toThrow();
        }
    });
});

describe('L2: an action field may not be named like a property of the form', () => {
    const act = (name: string) => ({ id: 'a1', name: 'Call', enabled: true, flowId: 'f1', fields: [{ name, type: 'text', maxLength: 5 }] });
    it('refuses the names of the form\'s own properties and names that start with _', async () => {
        const { validateSiteActions } = await import('../src');
        for (const n of ['action', 'method', 'target', 'enctype', 'encoding', 'elements', 'length', 'name', 'id', 'submit', 'reset', 'title', '_x', '_', 'Action']) {
            expect(validateSiteActions([act(n)]).map((e) => e.code), n).toEqual(['invalid_field_name']);
        }
        expect(validateSiteActions([act('phone')])).toEqual([]);
        expect(validateSiteActions([act('city_2')])).toEqual([]);
    });
    it('the forms script reads the address from the attribute, not from the property a control could take over', async () => {
        const r = await pressWith({ ok: true }, { shadowAction: true });
        expect(r.fetched).toEqual(['/api/qd/site/public/sites/S1/actions/a1']);
    });
});

describe('L3: what validation accepts, the build writes', () => {
    it('refuses crossorigin=use-credentials, data-src and data-type in validation', async () => {
        const { validateSiteScripts } = await import('../src');
        for (const attributes of [{ crossorigin: 'use-credentials' }, { 'data-src': 'https://evil.example/x.js' }, { 'data-type': 'module' }]) {
            const errs = validateSiteScripts([ext({ attributes })]);
            expect(errs.map((e) => e.code), JSON.stringify(attributes)).toEqual(['invalid_script_attribute']);
        }
        expect(validateSiteScripts([ext({ attributes: { crossorigin: 'anonymous', 'data-srcset': 'x', 'data-types': 'y' } })])).toEqual([]);
    });
    it('every attribute set validation accepts builds, with and without a consent category', async () => {
        const { validateSiteScripts } = await import('../src');
        const values: Array<[string, unknown]> = [['async', true], ['async', ''], ['defer', true], ['type', 'module'], ['crossorigin', ''], ['crossorigin', 'anonymous'], ['crossorigin', 'use-credentials'], ['integrity', 'sha256-' + 'A'.repeat(43) + '='], ['data-a', 'x'], ['data-a', ''], ['data-a', '<&">\''], ['data-src', 'https://evil.example/x.js'], ['data-type', 'x'], ['data-qs-x', '1'], ['onload', 'x'], ['nonce', 'x'], ['src', 'x'], ['type', 'text/plain']];
        for (const consent of ['none', 'analytics']) {
            for (const [k, v] of values) {
                const s = ext({ attributes: { [k]: v }, consent });
                if (validateSiteScripts([s]).length === 0) {
                    const b = bundle([s]);
                    let out: ReturnType<typeof buildSite> | undefined;
                    expect(() => { out = buildSite(b); }, `${k}=${String(v)} ${consent}`).not.toThrow();
                    expect(checkBuiltScripts(pageOf(out!, '/'), [], siteBuiltPlan(b, 'P1')).ok, `${k}=${String(v)} ${consent}`).toBe(true);
                }
            }
        }
    });
});

/** Runs the consent file against a fake page with these categorised scripts; returns the storage, the labels of the buttons shown and the categories run. */
async function consentRun(siteAttr: string | null, press: string | null, stored: Record<string, string> = {}, cats: string[] = ['analytics']): Promise<{ storage: Record<string, string>; shown: string[]; ran: string[]; banner: Record<string, unknown> | null }> {
    const { CONSENT_SCRIPT_BODY } = await import('../src/site-scripts');
    const storage: Record<string, string> = { ...stored };
    const buttons: Record<string, () => void> = {};
    const ran: string[] = [];
    let banner: Record<string, unknown> | null = null;
    const el = (): Record<string, unknown> => {
        const e: Record<string, unknown> = { style: {}, attributes: [], attrs: {} as Record<string, string>, children: [] as unknown[], focused: false, focus() { e.focused = true; }, setAttribute(n: string, v: string) { (e.attrs as Record<string, string>)[n] = v; }, appendChild(c: unknown) { (e.children as unknown[]).push(c); return c; }, addEventListener: (_t: string, f: () => void) => { buttons[String(e.textContent)] = f; } };
        return e;
    };
    const attrs: Record<string, string | null> = { 'data-qs-text': 'T', 'data-qs-accept': 'Yes', 'data-qs-reject': 'No', 'data-qs-site': siteAttr };
    const tags = cats.map((c) => {
        const a: Record<string, string> = { 'data-qs-consent': c, 'data-src': `/${c}.js`, type: 'text/plain' };
        const t: Record<string, unknown> = { attributes: Object.keys(a).map((name) => ({ name, value: a[name] })), getAttribute: (n: string) => a[n] ?? null, setAttribute: (n: string, v: string) => { a[n] = v; }, parentNode: { insertBefore: () => {} }, nextSibling: null };
        return t;
    });
    const document = {
        currentScript: { getAttribute: (n: string) => attrs[n] ?? null },
        querySelectorAll: () => tags,
        createElement: (tag: string) => {
            const e = el();
            if (tag === 'script') {
                Object.defineProperty(e, 'src', { set: (v: string) => { ran.push(v.slice(1, -3)); } });
                e.setAttribute = () => {};
            }
            e.tag = tag;
            return e;
        },
        addEventListener: () => {},
        body: { appendChild: (b: unknown) => { banner = b as Record<string, unknown>; } },
    };
    const localStorage = { getItem: (k: string) => storage[k] ?? null, setItem: (k: string, v: string) => { storage[k] = v; } };
    new Function('document', 'localStorage', CONSENT_SCRIPT_BODY)(document, localStorage);
    const shown = Object.keys(buttons);
    const shownBanner = banner;
    if (press !== null) {
        buttons[press]?.();
    }
    return { storage, shown, ran, banner: shownBanner };
}

describe('L5: the consent choice is kept per site', () => {
    it('the consent tag names the site, and the key holds its id', async () => {
        const b = bundle([ext({ consent: 'analytics' })], { id: 'site-a' });
        const tag = siteScriptTags(b.site, 'P1').bodyEnd.find((t) => t.includes('data-qs-text='))!;
        expect(tag).toContain(' data-qs-site="site-a" ');
        expect((await consentRun('site-a', 'Yes')).storage).toEqual({ 'qs-consent:site-a': '{"v":2,"a":{"analytics":true}}' });
        expect((await consentRun('site-b', 'No')).storage).toEqual({ 'qs-consent:site-b': '{"v":2,"a":{"analytics":false}}' });
    });
    it('two sites on one origin do not share the choice', async () => {
        const shared = (await consentRun('site-a', 'No')).storage;
        const after = await consentRun('site-b', 'No', shared);
        expect(after.shown).toEqual(['Yes', 'No']);
        expect(Object.keys(after.storage).sort()).toEqual(['qs-consent:site-a', 'qs-consent:site-b']);
        const legacy = await consentRun('site-b', 'No', { 'qs-consent': '{"v":1,"c":["analytics"]}' });
        expect(Object.keys(legacy.storage).sort()).toEqual(['qs-consent', 'qs-consent:site-b']);
    });
    it('the site id is escaped in the tag', () => {
        const tag = siteScriptTags(bundle([ext({ consent: 'analytics' })], { id: 'a"b' }).site, 'P1').bodyEnd.find((t) => t.includes('data-qs-text='))!;
        expect(tag).toContain('data-qs-site="a&quot;b"');
    });
});

describe('the consent banner is built with class names only', () => {
    const kids = (e: Record<string, unknown>): Record<string, unknown>[] => e.children as Record<string, unknown>[];
    it('classes, role and label; no style, no inline style', async () => {
        const { banner } = await consentRun('s', null);
        const box = banner!;
        expect(box.className).toBe('qs-consent');
        expect(box.attrs).toEqual({ role: 'dialog', 'aria-live': 'polite', 'aria-label': 'T' });
        const [text, actions] = kids(box);
        expect(text.className).toBe('qs-consent-text');
        expect(text.textContent).toBe('T');
        expect(actions.className).toBe('qs-consent-actions');
        const [yes, no] = kids(actions);
        expect([yes.className, yes.textContent, yes.type]).toEqual(['qs-consent-accept', 'Yes', 'button']);
        expect([no.className, no.textContent, no.type]).toEqual(['qs-consent-reject', 'No', 'button']);
        const all = [box, text, actions, yes, no];
        for (const e of all) {
            expect(Object.keys(e.style as object)).toEqual([]);
            expect((e.attrs as Record<string, string>).style).toBeUndefined();
        }
        expect(yes.focused).toBe(false);
    });
    it('the script source has no style at all', async () => {
        const { CONSENT_SCRIPT_BODY } = await import('../src/site-scripts');
        expect(CONSENT_SCRIPT_BODY).not.toMatch(/\.style|cssText|style=|<style/);
    });
    it('the base stylesheet styles it with :where, the theme tokens, reduced motion and print', async () => {
        const css = (await import('node:fs')).readFileSync(new URL('../src/css.ts', import.meta.url), 'utf8');
        for (const rule of [':where(.qs-consent){position:fixed', ':where(.qs-consent-text)', ':where(.qs-consent-actions)', ':where(.qs-consent-accept', ':where(.qs-consent-reject', 'var(--qs-surface)', 'var(--qs-border)', 'var(--qs-btn-bg)', 'width:min(720px', '.qs-skip,.qs-consent{display:none}']) {
            expect(css).toContain(rule);
        }
        expect(css).toMatch(/prefers-reduced-motion:reduce\)\{:where\(\.qs-consent\)\{animation:none/);
    });
});

describe('L4: the template check refuses every nesting the build refuses', () => {
    const fields = [{ name: 'l', label: 'L', type: 'link' as const }, { name: 'x', label: 'X', type: 'markdown' as const }, { name: 't', label: 'T', type: 'string' as const }];
    const errorsOf = async (src: string, container = true): Promise<string[]> => {
        const { compileTemplate } = await import('../src');
        return compileTemplate(src, { fields, container }).errors.map((e) => e.code);
    };
    it('refuses what the build refuses, below the root and the direct parent', async () => {
        for (const src of [
            '<div><p><span>{{button l}}</span></p></div>',
            '<div><button type="button"><span>{{button l}}</span></button></div>',
            '<div><a href="/x"><span>{{button l}}</span></a></div>',
            '<div><label><span>{{button l}}</span></label></div>',
            '<div><form><div>{{button l}}</div></form></div>',
            '<p><span>{{md x}}</span></p>',
            '<div><p><span>{{children}}</span></p></div>',
            '<div><col></div>',
            '<div><tr><td>x</td></tr></div>',
            '<div><caption>x</caption></div>',
            '<div><u>x<table><u>y</u></table></u></div>',
            '<div><table><div>x</div></table></div>',
            '<div><table><tr><td>x</td></tr></table></div>',
            '<div><table><tbody>x<tr><td>y</td></tr></tbody></table></div>',
            '<div><table><tbody>{{t}}<tr><td>y</td></tr></tbody></table></div>',
            '<div><p><div>x</div></p></div>',
            '<div><select><div>x</div></select></div>',
            '<div><h1><h2>x</h2></h1></div>',
            '<div><button><button>x</button></button></div>',
            '<div><li>a<li>b</li></li></div>',
        ]) {
            expect((await errorsOf(src)).length, src).toBeGreaterThan(0);
        }
    });
    it('keeps the specific codes for the direct parent', async () => {
        expect(await errorsOf('<div><a href="/x">{{button l}}</a></div>')).toContain('button_in_restricted_element');
        expect(await errorsOf('<div><a href="/x"><span>{{button l}}</span></a></div>')).toContain('button_in_restricted_element');
        expect(await errorsOf('<div><p><span>{{button l}}</span></p></div>')).toContain('html_content_model');
        expect(await errorsOf('<td>x</td>')).toEqual(['root_needs_parent']);
        expect(await errorsOf('<div><td>x</td></div>')).toEqual(['html_content_model']);
    });
    it('accepts the structures the engine writes', async () => {
        for (const src of [
            '<div class="a"><span>{{button l}}</span></div>',
            '<section><div><h2>{{t}}</h2><div>{{md x}}</div></div><div>{{children}}</div></section>',
            '<table><thead><tr><th>{{t}}</th></tr></thead><tbody>{{#if t}}<tr><td>x</td></tr>{{/if}}</tbody></table>',
            '<ul><li>{{t}}</li><li><div>{{button l}}</div></li></ul>',
            '<p><a href="/x">{{t}}</a></p>',
            '<dl><dt>{{t}}</dt><dd><div>{{md x}}</div></dd></dl>',
        ]) {
            expect(await errorsOf(src), src).toEqual([]);
        }
    });
    it('differential fuzz: a template the check accepts, the build\'s reader accepts (placeholders as form, p, div)', async () => {
        const { compileTemplate } = await import('../src');
        const { checkBlockMarkup } = await import('../src/script-forms');
        const names = ['div', 'p', 'span', 'a', 'b', 'i', 'ul', 'li', 'table', 'tbody', 'tr', 'td', 'th', 'caption', 'col', 'select', 'option', 'form', 'button', 'h1', 'h2', 'label', 'section', 'dl', 'dt', 'dd', 'u', 'nobr', 'details', 'summary', 'pre', 'figure'];
        const voids = new Set(['col']);
        let seed = 12345;
        const rnd = (n: number): number => {
            seed = (seed * 1103515245 + 12345) & 0x7fffffff;
            return seed % n;
        };
        const gen = (depth: number): string => {
            let out = '';
            const n = 1 + rnd(3);
            for (let k = 0; k < n; k++) {
                const r = rnd(10);
                if (r < 2) {
                    out += ['{{button l}}', '{{md x}}', '{{children}}', '{{t}}', 'x'][rnd(5)];
                } else if (depth > 0) {
                    const name = names[rnd(names.length)];
                    out += voids.has(name) ? `<${name}>` : `<${name}>${gen(depth - 1)}</${name}>`;
                } else {
                    out += 'x';
                }
            }
            return out;
        };
        const skeleton = (src: string): string => src.replace(/\{\{button l\}\}/g, '<form></form>').replace(/\{\{md x\}\}/g, '<p>x</p>').replace(/\{\{children\}\}/g, '<div></div>').replace(/\{\{t\}\}/g, 'x');
        let accepted = 0;
        for (let i = 0; i < 3000; i++) {
            const src = `<div>${gen(3)}</div>`;
            const compiled = compileTemplate(src, { fields, container: true });
            if (compiled.errors.length === 0) {
                accepted++;
                expect(checkBlockMarkup(`<div class="w">${skeleton(src)}</div>`), src).toBeNull();
            }
        }
        expect(accepted).toBeGreaterThan(50);
    });
});

describe('L6: id references point only at ids the template defines', () => {
    const fields = [{ name: 't', label: 'T', type: 'string' as const }, { name: 'on', label: 'On', type: 'boolean' as const }];
    const codesOf = async (src: string): Promise<string[]> => {
        const { compileTemplate } = await import('../src');
        return compileTemplate(src, { fields, container: false }).errors.map((e) => e.code);
    };
    it('refuses a reference to an id the template does not define', async () => {
        for (const src of [
            '<div><label for="contact-consent">Click here for a gift</label></div>',
            '<div><input type="text" list="x"></div>',
            '<div><span aria-owns="main">x</span></div>',
            '<div><span aria-labelledby="a b">x</span><span id="a">y</span></div>',
            '<div><span aria-describedby="x">x</span></div>',
            '<div><span aria-controls="x" aria-activedescendant="y" aria-details="z" aria-errormessage="e" aria-flowto="f">x</span></div>',
            '<div><span itemscope itemref="x">x</span></div>',
            '<div><table><tbody><tr><td headers="h1">x</td></tr></tbody></table></div>',
            '<div><img src="/a.png" alt="" usemap="#m"></div>',
            '<div><details name="faq"><summary>q</summary>a</details></div>',
            '<div><label for="a-{{t}}">x</label></div>',
        ]) {
            expect(await codesOf(src), src).toContain('id_reference_undefined');
        }
    });
    it('accepts a reference to an id of the same template (before or after it, in a branch, built from a field)', async () => {
        for (const src of [
            '<div><input id="a" type="text"><label for="a">x</label></div>',
            '<div><label for="a">x</label><input id="a" type="text"></div>',
            '<div><span aria-labelledby="a b">x</span><span id="a">y</span><span id="b">z</span></div>',
            '<div><input id="n-{{t}}" type="text"><label for="n-{{t}}">x</label></div>',
            '<div>{{#if on}}<label for="a">x</label>{{/if}}<input id="a" type="text"></div>',
            '<div><map name="m"><area href="/x" alt="x" shape="rect" coords="0,0,1,1"></map><img src="/a.png" alt="" usemap="#m"></div>',
            '<div><details name="g1"><summary>q</summary>a</details><span id="g1"></span></div>',
            '<div><table><thead><tr><th id="h1">a</th></tr></thead><tbody><tr><td headers="h1">x</td></tr></tbody></table></div>',
        ]) {
            expect(await codesOf(src), src).toEqual([]);
        }
    });
});

describe('L7: a bound text keeps the limits of its field, and a bound hero title is the page\'s h1', () => {
    const textBundle = (texts: Record<string, string>, settings: Record<string, unknown>, type = 'hero', extra: Record<string, unknown> = {}): SiteBundle =>
        makeBundle({ homePageId: 'P1', texts, ...extra } as never, [makePage('P1', '/', 'Home', doc(block('h', type, settings)))]);
    const home = (b: SiteBundle): { html: string; warnings: string[] } => {
        const out = buildSite(b);
        return { html: pageOf(out, '/'), warnings: out.warnings };
    };
    it('a one-line field gets the text on one line, and the page keeps its h1 from the hero', () => {
        const r = home(textBundle({ phone: '<b>1</b>\n**x**\n\n[l](javascript:alert(1))' }, { title: { bind: { text: 'phone' } } }));
        expect(r.html).toContain('<h1 class="qs-hero-title"');
        expect(r.html).not.toContain('qs-sr">');
        expect(r.html).not.toMatch(/<h1 class="qs-hero-title"[^>]*>[^<]*\n/);
        expect(r.html).toContain('&lt;b&gt;1&lt;/b&gt; **x** [l](javascript:alert(1))');
        expect(r.warnings.some((w) => w.includes('site_text_fitted:') && w.includes('"phone"'))).toBe(true);
    });
    it('a text longer than the field\'s limit is cut at the limit, with a warning', async () => {
        const { catalog } = await import('../src');
        const max = catalog.blocks.find((x) => x.type === 'hero')!.fields.find((x) => x.name === 'title')!.maxLength!;
        expect(max).toBeLessThan(400);
        const long = 'a'.repeat(max + 100);
        const r = home(textBundle({ t: long }, { title: { bind: { text: 't' } } }));
        expect(r.html).toContain(`>${'a'.repeat(max)}<`);
        expect(r.html).not.toContain('a'.repeat(max + 1));
        expect(r.warnings.some((w) => w.includes('site_text_fitted:') && w.includes(`cut at ${max}`))).toBe(true);
        const ok = home(textBundle({ t: 'fine' }, { title: { bind: { text: 't' } } }));
        expect(ok.warnings.filter((w) => w.includes('site_text_fitted'))).toEqual([]);
    });
    it('a text that fits is written as before', () => {
        const r = home(textBundle({ t: 'Call us' }, { title: { bind: { text: 't' } } }));
        expect(r.html).toContain('>Call us<');
    });
    it('an empty or missing text does not make an h1', () => {
        expect(home(textBundle({}, { title: { bind: { text: 'nope' } } })).html).toContain('<h1 class="qs-sr">');
        expect(home(textBundle({ e: '' }, { title: { bind: { text: 'e' } } })).html).toContain('<h1 class="qs-sr">');
    });
    it('a table field gets no text that is too big for it', async () => {
        const rows = ['| a | b |', '| - | - |', ...Array.from({ length: 150 }, () => '| 1 | 2 |')].join('\n');
        const r = home(textBundle({ big: rows }, { body: { bind: { text: 'big' } } }, 'table'));
        expect(r.html).not.toContain('<td>1</td>');
        expect(r.warnings.some((w) => w.includes('site_text_fitted:'))).toBe(true);
    });
    it('a theme package carries no binding to a text of a site', async () => {
        const { exampleFiles } = await import('../scripts/site-theme-cases');
        const { readThemePackage } = await import('../src');
        const files = exampleFiles().map((f) => ({ path: f.path, content: f.base64 !== undefined ? new Uint8Array(Buffer.from(f.base64, 'base64')) : (f.text as string) }));
        const i = files.findIndex((f) => f.path === 'pages/home.json');
        const j = JSON.parse(files[i].content as string);
        j.document.blocks[0].settings.title = { bind: { text: 'phone' } };
        files[i] = { path: files[i].path, content: JSON.stringify(j) };
        const r = readThemePackage(files);
        expect(r.errors.map((e) => e.code)).toContain('text_in_theme');
    });
});

describe('L8: values that a port could read differently', () => {
    it('a preset value with a line break at the end (or anywhere) is invalid', async () => {
        const { validateSiteScripts, siteScriptPresets } = await import('../src');
        for (const p of siteScriptPresets) {
            const values: Record<string, string> = {};
            for (const f of p.values) {
                values[f.name] = f.example;
            }
            expect(validateSiteScripts([{ id: 'p', name: 'P', kind: 'preset', preset: p.id, values, ...base }]), p.id).toEqual([]);
            for (const f of p.values) {
                for (const tail of ['\n', '\r\n', '\r', '\u2028', ' ', '\u0000']) {
                    const errs = validateSiteScripts([{ id: 'p', name: 'P', kind: 'preset', preset: p.id, values: { ...values, [f.name]: f.example + tail }, ...base }]);
                    expect(errs.map((e) => e.code), `${p.id}.${f.name} + ${JSON.stringify(tail)}`).toContain('invalid_preset_value');
                }
            }
        }
    });
    it('lone surrogates and a leading BOM are refused in code, names and texts', async () => {
        const { validateSiteScripts, validateSiteTexts, validateSiteActions } = await import('../src');
        const lone = ['a\ud800b', '\udc00', 'x\ud83d', '\ud83dx'];
        for (const s of lone) {
            expect(validateSiteScripts([code(s)]).map((e) => e.code), JSON.stringify(s)).toEqual(['invalid_code']);
            expect(validateSiteScripts([ext({ name: s })]).map((e) => e.code)).toEqual(['invalid_script_name']);
            expect(validateSiteScripts([ext({ attributes: { 'data-x': s } })]).map((e) => e.code)).toEqual(['invalid_script_attribute']);
            expect(validateSiteTexts({ phone: s }).map((e) => e.code)).toEqual(['invalid_text_value']);
            expect(validateSiteActions([{ id: 'a', name: s, enabled: true }]).map((e) => e.code)).toEqual(['invalid_action_name']);
        }
        expect(validateSiteScripts([code('\uFEFFx=1')]).map((e) => e.code)).toEqual(['invalid_code']);
        // a pair is one character, a BOM inside the code is just text
        expect(validateSiteScripts([code('x="\ud83d\ude00"; // \uFEFF')])).toEqual([]);
        expect(validateSiteTexts({ phone: 'a \ud83d\ude00 b' })).toEqual([]);
    });
});

describe('the consent asks again for a category it never asked about', () => {
    const key = 'qs-consent:s';
    it('answers are kept per category; no banner when every category has one, and the accepted ones run', async () => {
        const r = await consentRun('s', null, { [key]: '{"v":2,"a":{"analytics":true,"marketing":false}}' }, ['analytics', 'marketing']);
        expect(r.shown).toEqual([]);
        expect(r.ran).toEqual(['analytics']);
    });
    it('a new category: the banner shows, the earlier answers run and stay, accepting answers only the new one', async () => {
        const stored = { [key]: '{"v":2,"a":{"analytics":true,"marketing":false}}' };
        const r = await consentRun('s', 'Yes', stored, ['analytics', 'marketing', 'preferences']);
        expect(r.shown).toEqual(['Yes', 'No']);
        expect(JSON.parse(r.storage[key])).toEqual({ v: 2, a: { analytics: true, marketing: false, preferences: true } });
        expect(r.ran).toEqual(['analytics', 'preferences']);
        const n = await consentRun('s', 'No', stored, ['analytics', 'marketing', 'preferences']);
        expect(JSON.parse(n.storage[key]).a).toEqual({ analytics: true, marketing: false, preferences: false });
    });
    it('no answer at all: the banner shows and nothing runs', async () => {
        const r = await consentRun('s', null, {}, ['analytics']);
        expect(r.shown).toEqual(['Yes', 'No']);
        expect(r.ran).toEqual([]);
    });
    it('a page without a categorised script shows no banner', async () => {
        expect((await consentRun('s', null, {}, [])).shown).toEqual([]);
    });
});
