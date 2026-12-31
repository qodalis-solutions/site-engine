// Cases of "Site scripts" (the scripts a site's owner adds), for the Python and .NET ports. Written by hand; the engine agrees.
import { siteScriptPresets } from '../src/site-script-presets';
import { renderPreset, presetHosts } from '../src/site-script-presets';
import { engineScripts, siteScriptFiles } from '../src/site-scripts';
import { sha256Hex } from '../src/sha256';
import { validateSiteScripts } from '../src/site-scripts';
import { buildSite } from '../src/site';
import { siteBuiltPlan } from '../src/built-plan';
import type { SiteBundle, SiteScript } from '../src/types';
import { block, doc, makeBundle, makePage } from './fixtures';

const base = { enabled: true, placement: 'head', pages: 'all', consent: 'none' } as const;
const ext = (over: Record<string, unknown> = {}): unknown => ({ id: 'e1', name: 'Widget', kind: 'external', src: 'https://widget.example.com/w.js', ...base, ...over });
const cod = (over: Record<string, unknown> = {}): unknown => ({ id: 'c1', name: 'Mine', kind: 'code', code: 'x=1', ...base, ...over });
const pre = (preset: string, values: Record<string, string>, over: Record<string, unknown> = {}): unknown => ({ id: 'p1', name: preset, kind: 'preset', preset, values, ...base, ...over });

export interface ScriptsValidationCase {
    name: string;
    scripts: unknown;
    pageIds?: string[];
    errors: Array<{ path: string; code: string }>;
}

export function scriptsValidationCases(): ScriptsValidationCase[] {
    const c = (name: string, scripts: unknown, errors: Array<[string, string]> = [], pageIds?: string[]): ScriptsValidationCase => ({ name, scripts, ...(pageIds ? { pageIds } : {}), errors: errors.map(([path, code]) => ({ path, code })) });
    const out: ScriptsValidationCase[] = [
        c('no list', undefined),
        c('an empty list', []),
        c('the three kinds', [ext(), cod(), pre('ga4', { measurementId: 'G-ABC123DEF4' }, { id: 'p1', consent: 'analytics' })]),
        c('not a list', 'x', [['scripts', 'invalid_type']]),
        c('21 scripts', Array.from({ length: 21 }, (_, i) => ext({ id: `e${i}` })), [['scripts', 'too_many_scripts']]),
        c('an entry that is not an object', [1], [['scripts[0]', 'invalid_script']]),
        c('a duplicate id', [ext(), ext()], [['scripts[1].id', 'duplicate_script_id']]),
        c('a bad id', [ext({ id: 'a b' })], [['scripts[0].id', 'invalid_script_id']]),
        c('an empty name', [ext({ name: '' })], [['scripts[0].name', 'invalid_script_name']]),
        c('enabled is not a boolean', [ext({ enabled: 1 })], [['scripts[0].enabled', 'invalid_type']]),
        c('a bad placement', [ext({ placement: 'top' })], [['scripts[0].placement', 'invalid_placement']]),
        c('a bad consent', [ext({ consent: 'ads' })], [['scripts[0].consent', 'invalid_consent']]),
        c('a bad kind', [ext({ kind: 'x' })], [['scripts[0].kind', 'invalid_kind']]),
        c('pages only, known', [ext({ pages: { only: ['P1'] } })], [], ['P1']),
        c('pages except, unknown', [ext({ pages: { except: ['P9'] } })], [['scripts[0].pages', 'unknown_page']], ['P1']),
        c('pages that are neither', [ext({ pages: { only: ['P1'], except: [] } })], [['scripts[0].pages', 'invalid_pages']]),
        c('http src', [ext({ src: 'http://a.example.com/x.js' })], [['scripts[0].src', 'invalid_src']]),
        c('protocol relative src', [ext({ src: '//a.example.com/x.js' })], [['scripts[0].src', 'invalid_src']]),
        c('src with credentials', [ext({ src: 'https://u:p@a.example.com/x.js' })], [['scripts[0].src', 'invalid_src']]),
        c('src with a quote', [ext({ src: 'https://a.example.com/"x' })], [['scripts[0].src', 'invalid_src']]),
        c('src with port 1', [ext({ src: 'https://a.example.com:1/x.js' })]),
        c('src with port 443', [ext({ src: 'https://a.example.com:443/x.js' })]),
        c('src with port 65535', [ext({ src: 'https://a.example.com:65535/x.js' })]),
        ...['0', '65536', '99999', '100000', '', '+80', '-80', '08080', '80a', '0x50'].map((p) => c(`src with the port "${p}"`, [ext({ src: `https://a.example.com:${p}/x.js` })], [['scripts[0].src', 'invalid_src']])),
        c('src with a space in the port', [ext({ src: 'https://a.example.com: 80/x.js' })], [['scripts[0].src', 'invalid_src']]),
        c('src with an IPv6 literal and a port', [ext({ src: 'https://[::1]:8443/x.js' })], [['scripts[0].src', 'invalid_src']]),
        c('preset address with port 65535', [pre('umami', { websiteId: '9f3b1c2e-1a2b-4c3d-8e9f-0a1b2c3d4e5f', scriptUrl: 'https://u.example.org:65535/script.js' })]),
        ...['0', '65536', '99999', ''].map((p) => c(`preset address with the port "${p}"`, [pre('umami', { websiteId: '9f3b1c2e-1a2b-4c3d-8e9f-0a1b2c3d4e5f', scriptUrl: `https://u.example.org:${p}/script.js` })], [['scripts[0].values.scriptUrl', 'invalid_preset_value']])),
        c('src with a port, a query and a fragment', [ext({ src: 'https://a.example.com:8443/x.js?id=1#a' })]),
        c('attributes that are allowed', [ext({ attributes: { async: true, defer: true, type: 'module', crossorigin: 'anonymous', integrity: 'sha384-' + 'A'.repeat(64), 'data-site': 'x' } })]),
        c('an event handler attribute', [ext({ attributes: { onload: 'x()' } })], [['scripts[0].attributes.onload', 'invalid_script_attribute']]),
        c('a type that is not module', [ext({ attributes: { type: 'text/javascript' } })], [['scripts[0].attributes.type', 'invalid_script_attribute']]),
        c('data-qs-* is the engine\'s', [ext({ attributes: { 'data-qs-consent': 'x' } })], [['scripts[0].attributes.data-qs-consent', 'invalid_script_attribute']]),
        c('crossorigin use-credentials', [ext({ attributes: { crossorigin: 'use-credentials' } })], [['scripts[0].attributes.crossorigin', 'invalid_script_attribute']]),
        c('data-src is the engine\'s', [ext({ attributes: { 'data-src': 'https://evil.example/x.js' } })], [['scripts[0].attributes.data-src', 'invalid_script_attribute']]),
        c('data-type is the engine\'s', [ext({ attributes: { 'data-type': 'module' } })], [['scripts[0].attributes.data-type', 'invalid_script_attribute']]),
        c('L8: a preset value with a line break at the end', [pre('ga4', { measurementId: 'G-ABC123DEF4\n' })], [['scripts[0].values.measurementId', 'invalid_preset_value']]),
        c('L8: a preset value with CR LF at the end', [pre('ga4', { measurementId: 'G-ABC123DEF4\r\n' })], [['scripts[0].values.measurementId', 'invalid_preset_value']]),
        c('L8: a preset value with a line break in it', [pre('plausible', { domain: 'example.com\nx.com' })], [['scripts[0].values.domain', 'invalid_preset_value']]),
        c('L8: code with a lone surrogate', [cod({ code: 'a\ud800b' })], [['scripts[0].code', 'invalid_code']]),
        c('L8: code with a pair of surrogates', [cod({ code: 'x="\ud83d\ude00";' })]),
        c('L8: code that starts with a byte order mark', [cod({ code: '\uFEFFx=1' })], [['scripts[0].code', 'invalid_code']]),
        c('L8: a name with a lone surrogate', [ext({ name: 'a\udc00' })], [['scripts[0].name', 'invalid_script_name']]),
        c('L8: a data attribute with a lone surrogate', [ext({ attributes: { 'data-x': 'a\ud800' } })], [['scripts[0].attributes.data-x', 'invalid_script_attribute']]),
        c('a bad integrity', [ext({ attributes: { integrity: 'md5-abc' } })], [['scripts[0].attributes.integrity', 'invalid_integrity']]),
        c('code at the limit', [cod({ code: 'a'.repeat(64 * 1024) })]),
        c('code over the limit', [cod({ code: 'a'.repeat(64 * 1024 + 1) })], [['scripts[0].code', 'code_too_large']]),
        c('code that is not text', [cod({ code: 5 })], [['scripts[0].code', 'invalid_code']]),
        c('a field of another kind', [ext({ code: 'x' })], [['scripts[0].code', 'unexpected_field']]),
        c('an unknown preset', [pre('nope', {})], [['scripts[0].preset', 'unknown_preset']]),
        c('a missing value', [pre('ga4', {})], [['scripts[0].values.measurementId', 'missing_preset_value']]),
        c('a bad value', [pre('ga4', { measurementId: "x');alert(1);('" })], [['scripts[0].values.measurementId', 'invalid_preset_value']]),
        c('an unknown value', [pre('ga4', { measurementId: 'G-ABC123DEF4', x: 'y' })], [['scripts[0].values.x', 'unknown_preset_value']]),
    ];
    return out;
}

export interface PresetCase {
    id: string;
    values: Record<string, string>;
    hosts: string[];
    parts: ReturnType<typeof renderPreset>;
}

const GOOD: Record<string, Record<string, string>> = {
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

/** The catalogue and what every preset writes for the example values. */
export function presetCases(): { presets: typeof siteScriptPresets; engineScripts: typeof engineScripts; cases: PresetCase[]; files: Array<{ name: string; scripts: unknown[]; files: Array<{ address: string; sha256: string; entryId: string }> }> } {
    const filesOf = (name: string, scripts: unknown[]) => ({ name, scripts, files: siteScriptFiles({ scripts: scripts as SiteScript[] }).map((f) => ({ address: f.address, sha256: sha256Hex(f.body), entryId: f.entryId })) });
    return {
        presets: siteScriptPresets,
        engineScripts,
        cases: Object.entries(GOOD).map(([id, values]) => ({ id, values, hosts: presetHosts(id, values), parts: renderPreset(id, values) })),
        files: [
            filesOf('code', [cod()]),
            filesOf('every preset', Object.entries(GOOD).map(([id, values], i) => pre(id, values, { id: `p${i}` }))),
            filesOf('a disabled script and an external one have no file', [cod({ enabled: false }), ext()]),
            filesOf('a category adds the consent file', [cod({ consent: 'analytics' })]),
            filesOf('an invalid entry has no file', [cod({ code: 5 })]),
        ],
    };
}

export interface ScriptsBuildCase {
    name: string;
    bundle: SiteBundle;
    scriptHosts: string[];
    /** Every file the site's scripts add: path and the SHA-256 (hex) of the content. */
    scriptFiles: Array<{ path: string; sha256: string }>;
    /** The pages (path, HTML) that differ from a build without the scripts. */
    pages: Array<{ path: string; html: string }>;
    /** `siteBuiltPlan` of each page (by page id): the exact site-script tags per placement (`bodyEnd` starts with the forms script's tag) and the form targets. */
    plans: Record<string, { head: string[]; bodyEnd: string[]; forms: string[] }>;
}

export function scriptsBuildCases(): ScriptsBuildCase[] {
    const mk = (scripts: unknown[], over: Record<string, unknown> = {}): SiteBundle =>
        makeBundle({ homePageId: 'P1', basePath: '/site', scripts: scripts as SiteScript[], ...over } as never, [makePage('P1', '/', 'Home', doc(block('h', 'hero', { title: 'Hi' }))), makePage('P2', '/about', 'About', doc(block('t', 'richText', { body: 'About' })))]);
    const run = (name: string, bundle: SiteBundle): ScriptsBuildCase => {
        const out = buildSite(bundle);
        return {
            name,
            bundle,
            scriptHosts: out.scriptHosts,
            scriptFiles: out.files.filter((f) => /^\/assets\/site\.[0-9a-f]{20}\.js$/.test(f.path)).map((f) => ({ path: f.path, sha256: sha256Hex(f.content) })),
            pages: out.files.filter((f) => f.contentType === 'text/html').map((f) => ({ path: f.path, html: f.content })),
            plans: Object.fromEntries(bundle.pages.map((p) => [p.id, siteBuiltPlan(bundle, p.id)])),
        };
    };
    return [
        run('external at the head, code at the end of the body', mk([ext(), cod({ placement: 'bodyEnd' })])),
        run('a preset: external and inline part', mk([pre('ga4', { measurementId: 'G-ABC123DEF4' })])),
        run('the page filter and a disabled script', mk([ext({ id: 'a', src: 'https://a.example.com/a.js', pages: { only: ['P2'] } }), ext({ id: 'b', src: 'https://b.example.com/b.js', pages: { except: ['P2'] } }), ext({ id: 'c', src: 'https://c.example.com/c.js', enabled: false })])),
        run('consent: text/plain scripts and the consent file', mk([ext({ consent: 'analytics' }), cod({ consent: 'marketing', placement: 'bodyEnd' })], { language: 'de', consent: { accept: 'Ja' } })),
        run('no script, no file', mk([])),
    ];
}
