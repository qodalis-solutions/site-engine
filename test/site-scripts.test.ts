import { describe, expect, it } from 'vitest';
import { validateSiteScripts, siteScriptPresets } from '../src';
import { presetHosts, renderPreset } from '../src/site-script-presets';
import { prepareBundle } from '../src/bundle';
import { block, doc, makeBundle, makePage } from '../scripts/fixtures';
import type { SiteScript } from '../src/types';

const base = { enabled: true, placement: 'head', pages: 'all', consent: 'none' } as const;
const ext = (over: Partial<SiteScript> = {}): SiteScript => ({ id: 'e1', name: 'Widget', kind: 'external', src: 'https://widget.example.com/w.js', ...base, ...over }) as SiteScript;
const codes = (list: unknown, ctx?: { pageIds?: string[] }): string[] => validateSiteScripts(list, ctx).map((e) => e.code);

describe('site scripts: the model and its validation', () => {
    it('accepts the three kinds', () => {
        expect(codes([
            ext(),
            { id: 'c1', name: 'Mine', kind: 'code', code: 'console.log(1)', ...base },
            { id: 'p1', name: 'GA', kind: 'preset', preset: 'ga4', values: { measurementId: 'G-ABC123DEF4' }, ...base, consent: 'analytics' },
        ])).toEqual([]);
        expect(codes(undefined)).toEqual([]);
        expect(codes([])).toEqual([]);
    });
    it('at most 20 scripts, unique ids', () => {
        expect(codes(Array.from({ length: 21 }, (_, i) => ext({ id: `e${i}` })))).toContain('too_many_scripts');
        expect(codes(Array.from({ length: 20 }, (_, i) => ext({ id: `e${i}` })))).toEqual([]);
        expect(codes([ext(), ext()])).toContain('duplicate_script_id');
        expect(codes('x')).toEqual(['invalid_type']);
        expect(codes([1])).toEqual(['invalid_script']);
    });
    it('external: an absolute https address only', () => {
        for (const src of ['http://a.example.com/x.js', '//a.example.com/x.js', '/x.js', 'https://user:pw@a.example.com/x.js', 'https://localhost/x.js', 'javascript:alert(1)', 'data:text/javascript,1', 'https://a.example.com/x js', 'https://a.example.com/"x', 'https://a.example.com/<x', '', 'https://a.example.com/x.js\n']) {
            expect(codes([ext({ src })]), src).toContain('invalid_src');
        }
        expect(codes([ext({ src: 'https://a.example.com:8443/x.js?id=1#a' })])).toEqual([]);
    });
    it('external: a port is 1 to 65535 in plain digits, and agrees with new URL', () => {
        for (const p of ['1', '443', '65535']) {
            expect(codes([ext({ src: `https://a.example.com:${p}/x.js` })]), p).toEqual([]);
            expect(new URL(`https://a.example.com:${p}/x.js`).hostname).toBe('a.example.com');
        }
        for (const p of ['0', '65536', '99999', '100000', '', '+80', '08080', ' 80']) {
            expect(codes([ext({ src: `https://a.example.com:${p}/x.js` })]), p).toContain('invalid_src');
        }
        expect(codes([ext({ src: 'https://[::1]:8443/x.js' })])).toContain('invalid_src');
        const umami = (scriptUrl: string) => codes([{ id: 'p1', name: 'u', kind: 'preset', preset: 'umami', values: { websiteId: '9f3b1c2e-1a2b-4c3d-8e9f-0a1b2c3d4e5f', scriptUrl }, enabled: true, placement: 'head', pages: 'all', consent: 'none' }]);
        expect(umami('https://u.example.org:65535/script.js')).toEqual([]);
        expect(umami('https://u.example.org:65536/script.js')).toEqual(['invalid_preset_value']);
    });
    it('external: the attributes are an allow-list', () => {
        expect(codes([ext({ attributes: { async: true, defer: true, type: 'module', crossorigin: 'anonymous', integrity: 'sha384-' + 'A'.repeat(64), 'data-site': 'x' } })])).toEqual([]);
        for (const attributes of [{ onload: 'x()' }, { src: 'https://x.example.com/' }, { type: 'text/javascript' }, { crossorigin: 'x' }, { 'data-qs-consent': 'x' }, { async: 'yes' }, { nonce: 'a' }, { integrity: 'md5-abc' }, { 'data-x': 'a\nb' }, { 'data-x': 'a'.repeat(501) }]) {
            expect(codes([ext({ attributes: attributes as never })]).length, JSON.stringify(attributes)).toBeGreaterThan(0);
        }
        expect(codes([ext({ attributes: { integrity: 'md5-abc' } })])).toContain('invalid_integrity');
    });
    it('code: at most 64 KB, text', () => {
        const code = (c: unknown): string[] => codes([{ id: 'c', name: 'C', kind: 'code', code: c, ...base }]);
        expect(code('a'.repeat(64 * 1024))).toEqual([]);
        expect(code('a'.repeat(64 * 1024 + 1))).toContain('code_too_large');
        expect(code('é'.repeat(33 * 1024))).toContain('code_too_large');
        expect(code(5)).toContain('invalid_code');
        expect(code('  ')).toContain('invalid_code');
    });
    it('placement, pages, consent, kind and fields of another kind', () => {
        expect(codes([ext({ placement: 'top' as never })])).toContain('invalid_placement');
        expect(codes([ext({ consent: 'ads' as never })])).toContain('invalid_consent');
        expect(codes([ext({ kind: 'x' as never })])).toContain('invalid_kind');
        expect(codes([ext({ pages: { only: ['P1'] } })], { pageIds: ['P1'] })).toEqual([]);
        expect(codes([ext({ pages: { except: ['P1', 'P9'] } })], { pageIds: ['P1'] })).toEqual(['unknown_page']);
        expect(codes([ext({ pages: { only: ['P 1'] } })])).toContain('invalid_pages');
        expect(codes([ext({ pages: { only: [], except: [] } as never })])).toContain('invalid_pages');
        expect(codes([ext({ code: 'x' })])).toContain('unexpected_field');
        expect(codes([{ ...ext(), enabled: 1 }])).toContain('invalid_type');
        expect(codes([ext({ name: '' })])).toContain('invalid_script_name');
        expect(codes([ext({ id: 'a b' })])).toContain('invalid_script_id');
    });
    it('the build uses the valid entries and says why it skipped the others', () => {
        const b = makeBundle({ homePageId: 'P1' }, [makePage('P1', '/', 'Home', doc(block('h', 'hero', { title: 'Hi' })))]);
        (b.site as { scripts?: unknown }).scripts = [ext(), { id: 'bad', name: 'x', kind: 'external', src: 'http://x.example.com/', ...base }];
        const { bundle, warnings } = prepareBundle(b);
        expect(bundle.site.scripts?.map((s) => s.id)).toEqual(['e1']);
        expect(warnings.join('|')).toContain('site_script_invalid: scripts[1] is skipped (invalid_src)');
    });
});

describe('site scripts: the presets', () => {
    it('are the ten of the design, each with a pattern for every value and its hosts', () => {
        expect(siteScriptPresets.map((p) => p.id)).toEqual(['ga4', 'gtm', 'plausible', 'matomo', 'umami', 'fathom', 'clarity', 'meta-pixel', 'hotjar', 'cloudflare']);
        for (const p of siteScriptPresets) {
            expect(p.values.length).toBeGreaterThan(0);
            for (const v of p.values) {
                expect(new RegExp(v.pattern).test(v.example), `${p.id}.${v.name}`).toBe(true);
            }
            expect(p.hosts.length > 0 || p.hostFrom !== undefined, p.id).toBe(true);
        }
    });
    const good: Record<string, Record<string, string>> = {
        ga4: { measurementId: 'G-ABC123DEF4' },
        gtm: { containerId: 'GTM-ABC1234' },
        plausible: { domain: 'example.com' },
        matomo: { url: 'https://stats.example.com', siteId: '3' },
        umami: { websiteId: '9f3b1c2e-1a2b-4c3d-8e9f-0a1b2c3d4e5f' },
        fathom: { siteId: 'ABCDEFGH' },
        clarity: { projectId: 'abcdefghij' },
        'meta-pixel': { pixelId: '123456789012345' },
        hotjar: { siteId: '1234567' },
        cloudflare: { token: '0123456789abcdef0123456789abcdef' },
    };
    for (const [id, values] of Object.entries(good)) {
        it(`${id}: valid values render, hostile values are refused`, () => {
            const script = (v: Record<string, string>) => [{ id: 'p', name: id, kind: 'preset', preset: id, values: v, ...base }];
            expect(codes(script(values))).toEqual([]);
            const parts = renderPreset(id, values);
            expect(parts.length).toBeGreaterThan(0);
            for (const k of Object.keys(values)) {
                for (const evil of ["x');alert(1);('", '"; alert(1)//', '</script><script>x</script>', 'a b']) {
                    expect(codes(script({ ...values, [k]: evil })), `${id}.${k} ${evil}`).toContain('invalid_preset_value');
                }
            }
            for (const part of parts) {
                if (part.kind === 'external') {
                    expect(part.src).toMatch(/^https:\/\//);
                }
            }
            expect(presetHosts(id, values).length).toBeGreaterThan(0);
        });
    }
    it('the values land in the snippets', () => {
        expect(renderPreset('ga4', good.ga4)).toEqual([
            { kind: 'external', src: 'https://www.googletagmanager.com/gtag/js?id=G-ABC123DEF4', attributes: { async: true } },
            { kind: 'code', code: expect.stringContaining("gtag('config','G-ABC123DEF4')") },
        ]);
        expect(presetHosts('matomo', good.matomo)).toEqual(['stats.example.com']);
        expect(presetHosts('umami', good.umami)).toEqual(['cloud.umami.is']);
        expect(presetHosts('umami', { ...good.umami, scriptUrl: 'https://u.example.org/script.js' })).toEqual(['u.example.org']);
        expect(codes([{ id: 'p', name: 'x', kind: 'preset', preset: 'nope', ...base }])).toContain('unknown_preset');
        expect(codes([{ id: 'p', name: 'x', kind: 'preset', preset: 'ga4', ...base }])).toContain('missing_preset_value');
        expect(codes([{ id: 'p', name: 'x', kind: 'preset', preset: 'ga4', values: { measurementId: 'G-ABC123DEF4', x: 'y' }, ...base }])).toContain('unknown_preset_value');
    });
});
