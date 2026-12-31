import { presetHosts, presetValueOk, renderPreset, siteScriptPresets } from './site-script-presets';
import { sha256Hex } from './sha256';
import type { ConsentCategory, SiteConsentTexts, SiteScript, ValidationError } from './types';
import { hasLoneSurrogate, isObject } from './util';

export const MAX_SITE_SCRIPTS = 20;
export const MAX_SITE_SCRIPT_CODE = 64 * 1024;
export const SITE_SCRIPT_CATEGORIES = ['analytics', 'marketing', 'preferences'] as const;

const ID = /^[A-Za-z0-9_-]{1,32}$/;
/** An absolute https address: a host with a dot, an optional port, no credentials, no white space, quote or angle bracket. */
const HTTPS_SRC = /^https:\/\/[A-Za-z0-9]([A-Za-z0-9-]{0,61}[A-Za-z0-9])?(\.[A-Za-z0-9]([A-Za-z0-9-]{0,61}[A-Za-z0-9])?)+(:(?:[1-9][0-9]{0,3}|[1-5][0-9]{4}|6[0-4][0-9]{3}|65[0-4][0-9]{2}|655[0-2][0-9]|6553[0-5]))?([/?#][^\s"'<>\\`\u0000-\u001f\u007f]*)?$/;
const INTEGRITY = /^sha(?:256-[A-Za-z0-9+/]{43}=|384-[A-Za-z0-9+/]{64}|512-[A-Za-z0-9+/]{86}==)(?: sha(?:256-[A-Za-z0-9+/]{43}=|384-[A-Za-z0-9+/]{64}|512-[A-Za-z0-9+/]{86}==))*$/;
const DATA_NAME = /^data-(?!qs-)[a-z][a-z0-9-]{0,63}$/;
const CONTROL = /[\u0000-\u001f\u007f]/;
const PAGE_ID = /^[A-Za-z0-9_-]{1,64}$/;

/** Whether `src` is an address a site script may load from. */
export function isSiteScriptSrc(src: unknown): src is string {
    return typeof src === 'string' && src.length <= 2000 && HTTPS_SRC.test(src) && !hasLoneSurrogate(src);
}

/**
 * The problem with the attributes of an external script, or null: `async` and `defer` (no value), `type` = `module`, `crossorigin`
 * (`anonymous` or none), `integrity` (sha256/384/512 hashes) and `data-*` (not `data-qs-*`, `data-src`, `data-type`; text up to 500 characters).
 */
export function siteScriptAttributeProblem(name: string, value: unknown): string | null {
    if (name === 'async' || name === 'defer') {
        return value === true || value === '' ? null : `${name} takes no value`;
    }
    if (typeof value !== 'string') {
        return `${name} must be text`;
    }
    if (name === 'type') {
        return value === 'module' ? null : 'type may only be "module"';
    }
    if (name === 'crossorigin') {
        return value === '' || value === 'anonymous' ? null : 'crossorigin is empty or "anonymous" (a built page may not ask for credentials)';
    }
    if (name === 'integrity') {
        return INTEGRITY.test(value) ? null : 'integrity is one or more sha256-, sha384- or sha512- hashes, base64, separated by a space';
    }
    if (name === 'data-src' || name === 'data-type') {
        return `${name} belongs to the engine (it writes it on a script that waits for consent)`;
    }
    if (DATA_NAME.test(name)) {
        return value.length <= 500 && !CONTROL.test(value) && !hasLoneSurrogate(value) ? null : `${name} is text of at most 500 characters without control characters or lone surrogates`;
    }
    return `the attribute ${name.slice(0, 30)} is not allowed (async, defer, type, crossorigin, integrity and data-* are)`;
}

/**
 * Checks the `scripts` of a site. `ctx.pageIds`: the ids of the site's pages (the page filter may only name those; without it the ids
 * are only checked for their form). Errors have `path` like `scripts[2].values.measurementId`.
 */
export function validateSiteScripts(scripts: unknown, ctx: { pageIds?: Iterable<string> } = {}): ValidationError[] {
    const errors: ValidationError[] = [];
    const add = (path: string, code: string, message: string): void => {
        errors.push({ path, code, message });
    };
    if (scripts === undefined) {
        return errors;
    }
    if (!Array.isArray(scripts)) {
        add('scripts', 'invalid_type', 'scripts must be a list.');
        return errors;
    }
    if (scripts.length > MAX_SITE_SCRIPTS) {
        add('scripts', 'too_many_scripts', `A site has at most ${MAX_SITE_SCRIPTS} scripts.`);
    }
    const pageIds = ctx.pageIds ? new Set(ctx.pageIds) : null;
    const seen = new Set<string>();
    scripts.slice(0, MAX_SITE_SCRIPTS + 1).forEach((raw, i) => {
        const at = `scripts[${i}]`;
        if (!isObject(raw)) {
            add(at, 'invalid_script', 'A script must be an object.');
            return;
        }
        const has = (k: string): boolean => Object.prototype.hasOwnProperty.call(raw, k) && raw[k] !== undefined;
        if (typeof raw.id !== 'string' || !ID.test(raw.id)) {
            add(`${at}.id`, 'invalid_script_id', 'The id has 1 to 32 characters of A-Z, a-z, 0-9, _ and -.');
        } else if (seen.has(raw.id)) {
            add(`${at}.id`, 'duplicate_script_id', `The id ${raw.id} is used twice.`);
        } else {
            seen.add(raw.id);
        }
        if (typeof raw.name !== 'string' || [...raw.name.trim()].length < 1 || [...raw.name].length > 80 || CONTROL.test(raw.name) || hasLoneSurrogate(raw.name)) {
            add(`${at}.name`, 'invalid_script_name', 'The name has 1 to 80 characters.');
        }
        if (typeof raw.enabled !== 'boolean') {
            add(`${at}.enabled`, 'invalid_type', 'enabled must be true or false.');
        }
        if (raw.placement !== 'head' && raw.placement !== 'bodyEnd') {
            add(`${at}.placement`, 'invalid_placement', 'placement is "head" or "bodyEnd".');
        }
        if (raw.consent !== 'none' && !(SITE_SCRIPT_CATEGORIES as readonly unknown[]).includes(raw.consent)) {
            add(`${at}.consent`, 'invalid_consent', 'consent is "none", "analytics", "marketing" or "preferences".');
        }
        const p = raw.pages;
        if (p !== 'all') {
            const list = isObject(p) ? (Array.isArray(p.only) && !('except' in p) ? p.only : Array.isArray(p.except) && !('only' in p) ? p.except : null) : null;
            if (list === null || list.length > 500 || !list.every((x) => typeof x === 'string' && PAGE_ID.test(x))) {
                add(`${at}.pages`, 'invalid_pages', 'pages is "all", { "only": [page ids] } or { "except": [page ids] }.');
            } else if (pageIds) {
                for (const id of list as string[]) {
                    if (!pageIds.has(id)) {
                        add(`${at}.pages`, 'unknown_page', `The page ${id} does not exist.`);
                    }
                }
            }
        }
        const unexpected = (kind: string, fields: string[]): void => {
            for (const f of fields) {
                if (has(f)) {
                    add(`${at}.${f}`, 'unexpected_field', `${f} does not belong to a script of kind ${kind}.`);
                }
            }
        };
        if (raw.kind === 'preset') {
            unexpected('preset', ['src', 'attributes', 'code']);
            const preset = typeof raw.preset === 'string' ? siteScriptPresets.find((x) => x.id === raw.preset) : undefined;
            if (!preset) {
                add(`${at}.preset`, 'unknown_preset', 'The preset does not exist: see siteScriptPresets.');
                return;
            }
            const values = raw.values === undefined ? {} : raw.values;
            if (!isObject(values)) {
                add(`${at}.values`, 'invalid_type', 'values must be an object.');
                return;
            }
            for (const k of Object.keys(values)) {
                if (!preset.values.some((f) => f.name === k)) {
                    add(`${at}.values.${k.slice(0, 30)}`, 'unknown_preset_value', `The preset ${preset.id} has no value ${k.slice(0, 30)}.`);
                }
            }
            for (const f of preset.values) {
                const v = Object.prototype.hasOwnProperty.call(values, f.name) ? values[f.name] : undefined;
                if (v === undefined || v === '') {
                    if (f.required) {
                        add(`${at}.values.${f.name}`, 'missing_preset_value', `${f.label} is required.`);
                    }
                } else if (typeof v !== 'string' || !presetValueOk(f, v)) {
                    add(`${at}.values.${f.name}`, 'invalid_preset_value', `${f.label} is not valid (for example ${f.example}).`);
                }
            }
        } else if (raw.kind === 'external') {
            unexpected('external', ['preset', 'values', 'code']);
            if (!isSiteScriptSrc(raw.src)) {
                add(`${at}.src`, 'invalid_src', 'src is an absolute https address of at most 2000 characters, without credentials.');
            } else if (/^https:\/\/[^/?#]*@/.test(raw.src)) {
                add(`${at}.src`, 'invalid_src', 'src has no user name or password.');
            }
            if (has('attributes')) {
                if (!isObject(raw.attributes)) {
                    add(`${at}.attributes`, 'invalid_type', 'attributes must be an object.');
                } else {
                    for (const [k, v] of Object.entries(raw.attributes)) {
                        const problem = siteScriptAttributeProblem(k, v);
                        if (problem) {
                            add(`${at}.attributes.${k.slice(0, 30)}`, k === 'integrity' ? 'invalid_integrity' : 'invalid_script_attribute', `${problem}.`);
                        }
                    }
                }
            }
        } else if (raw.kind === 'code') {
            unexpected('code', ['preset', 'values', 'src', 'attributes']);
            if (typeof raw.code !== 'string') {
                add(`${at}.code`, 'invalid_code', 'code is JavaScript text.');
            } else if (new TextEncoder().encode(raw.code).length > MAX_SITE_SCRIPT_CODE) {
                add(`${at}.code`, 'code_too_large', `The code is at most ${MAX_SITE_SCRIPT_CODE / 1024} KB.`);
            } else if (raw.code.trim() === '' || raw.code.includes('\u0000') || hasLoneSurrogate(raw.code) || raw.code.startsWith('\uFEFF')) {
                add(`${at}.code`, 'invalid_code', 'The code is not empty, has no NUL character, no lone surrogate (a half of a pair has no UTF-8 form) and does not start with a byte order mark.');
            }
        } else {
            add(`${at}.kind`, 'invalid_kind', 'kind is "preset", "external" or "code".');
        }
    });
    return errors;
}

/** The valid scripts of a list (an entry with an error is dropped), at most 20, as the build uses them. */
export function usableSiteScripts(scripts: unknown): { scripts: SiteScript[]; problems: string[] } {
    if (!Array.isArray(scripts)) {
        return { scripts: [], problems: [] };
    }
    const problems: string[] = [];
    const out: SiteScript[] = [];
    scripts.slice(0, MAX_SITE_SCRIPTS).forEach((raw, i) => {
        const errs = validateSiteScripts([raw]).filter((e) => !(e.code === 'unknown_page'));
        // a duplicate id is the one error that depends on the others
        if (errs.length === 0 && !out.some((s) => s.id === (raw as SiteScript).id)) {
            out.push(raw as SiteScript);
        } else {
            problems.push(`site_script_invalid: scripts[${i}] is skipped (${errs[0]?.code ?? 'duplicate_script_id'})`);
        }
    });
    if (scripts.length > MAX_SITE_SCRIPTS) {
        problems.push(`site_script_invalid: only the first ${MAX_SITE_SCRIPTS} scripts are used`);
    }
    return { scripts: out, problems };
}

// ---------------------------------------------------------------- build


const esc = (s: string): string => s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;').replace(/'/g, '&#39;');

const CONSENT_TEXTS: Record<string, { text: string; accept: string; reject: string }> = {
    en: { text: 'This site uses scripts that set cookies or measure visits. Do you accept them?', accept: 'Accept', reject: 'Reject' },
    de: { text: 'Diese Website verwendet Skripte, die Cookies setzen oder Besuche messen. Akzeptieren Sie diese?', accept: 'Akzeptieren', reject: 'Ablehnen' },
    es: { text: 'Este sitio usa scripts que guardan cookies o miden las visitas. ¿Los aceptas?', accept: 'Aceptar', reject: 'Rechazar' },
    fr: { text: 'Ce site utilise des scripts qui déposent des cookies ou mesurent les visites. Les acceptez-vous ?', accept: 'Accepter', reject: 'Refuser' },
    it: { text: 'Questo sito usa script che salvano cookie o misurano le visite. Li accetti?', accept: 'Accetta', reject: 'Rifiuta' },
    ja: { text: 'このサイトは、Cookie を設定したり訪問数を計測したりするスクリプトを使用します。許可しますか？', accept: '許可する', reject: '拒否する' },
    ko: { text: '이 사이트는 쿠키를 저장하거나 방문을 측정하는 스크립트를 사용합니다. 허용하시겠습니까?', accept: '허용', reject: '거부' },
    pt: { text: 'Este site usa scripts que guardam cookies ou medem as visitas. Aceita-os?', accept: 'Aceitar', reject: 'Recusar' },
    ro: { text: 'Acest site folosește scripturi care salvează cookie-uri sau măsoară vizitele. Le accepți?', accept: 'Accept', reject: 'Refuz' },
    ru: { text: 'Этот сайт использует скрипты, которые сохраняют cookie или измеряют посещения. Вы согласны?', accept: 'Принять', reject: 'Отклонить' },
    zh: { text: '本网站使用会设置 Cookie 或统计访问的脚本。您是否接受？', accept: '接受', reject: '拒绝' },
};

/** The banner texts: the site's own, else the default of its language. */
export function consentTexts(language: string, own: SiteConsentTexts | undefined): { text: string; accept: string; reject: string } {
    const primary = String(language ?? '').split('-')[0].toLowerCase();
    const d = Object.prototype.hasOwnProperty.call(CONSENT_TEXTS, primary) ? CONSENT_TEXTS[primary] : CONSENT_TEXTS.en;
    return { text: own?.text || d.text, accept: own?.accept || d.accept, reject: own?.reject || d.reject };
}

/**
 * The engine's consent script (only written when a script has a category): shows a banner with the texts, remembers the choice in
 * `localStorage` (`qs-consent:<site id>`), and runs the `<script type="text/plain" data-qs-consent>` of the accepted categories by making a
 * real script of each. An element with `data-qs-consent-open` opens the banner again. No `innerHTML`, no `eval`.
 */
function buildConsentScript(): string {
    return (
        `(function(){var S=document.currentScript,K='qs-consent:'+(S.getAttribute('data-qs-site')||'');` +
        `function cats(){var l=document.querySelectorAll('script[type="text/plain"][data-qs-consent]'),o=[];for(var i=0;i<l.length;i++){var c=l[i].getAttribute('data-qs-consent');if(o.indexOf(c)<0)o.push(c)}return o}` +
        `var C={t:S.getAttribute('data-qs-text')||'',a:S.getAttribute('data-qs-accept')||'OK',r:S.getAttribute('data-qs-reject')||''};` +
        `function read(){try{var v=JSON.parse(localStorage.getItem(K));return v&&v.v===2&&v.a&&typeof v.a==='object'?v.a:null}catch(e){return null}}` +
        `function save(a){try{localStorage.setItem(K,JSON.stringify({v:2,a:a}))}catch(e){}}` +
        `function has(a,c){return Object.prototype.hasOwnProperty.call(a,c)}` +
        `function yes(a){var o=[];for(var k in a){if(has(a,k)&&a[k]===true)o.push(k)}return o}` +
        `function run(c){var l=document.querySelectorAll('script[type="text/plain"][data-qs-consent]');` +
        `for(var i=0;i<l.length;i++){var o=l[i];if(c.indexOf(o.getAttribute('data-qs-consent'))<0||o.getAttribute('data-qs-done'))continue;o.setAttribute('data-qs-done','1');` +
        `var n=document.createElement('script');for(var j=0;j<o.attributes.length;j++){var a=o.attributes[j].name;` +
        `if(a==='type'||a==='data-qs-consent'||a==='data-src'||a==='data-qs-done'||a==='data-type')continue;n.setAttribute(a,o.attributes[j].value)}` +
        `var t=o.getAttribute('data-type');if(t)n.type=t;n.src=o.getAttribute('data-src');o.parentNode.insertBefore(n,o.nextSibling)}}` +
        `var box=null;function close(){if(box&&box.parentNode)box.parentNode.removeChild(box);box=null}` +
        `var F=false;function choose(ok){var a=read()||{},l=cats();for(var i=0;i<l.length;i++){if(F||!has(a,l[i]))a[l[i]]=ok}save(a);run(yes(a));close()}` +
        `function btn(label,cls,fn){var b=document.createElement('button');b.type='button';b.className=cls;b.textContent=label;b.addEventListener('click',fn);return b}` +
        `function open(){if(box)return;box=document.createElement('div');box.className='qs-consent';box.setAttribute('role','dialog');box.setAttribute('aria-live','polite');box.setAttribute('aria-label',C.t);` +
        `var p=document.createElement('p');p.className='qs-consent-text';p.textContent=C.t;box.appendChild(p);` +
        `var d=document.createElement('div');d.className='qs-consent-actions';var y=btn(C.a,'qs-consent-accept',function(){choose(true)});d.appendChild(y);d.appendChild(btn(C.r,'qs-consent-reject',function(){choose(false)}));box.appendChild(d);document.body.appendChild(box);if(F&&y.focus)y.focus()}` +
        `document.addEventListener('click',function(e){var t=e.target;while(t&&t.nodeType===1){if(t.hasAttribute('data-qs-consent-open')){e.preventDefault();F=true;open();return}t=t.parentNode}});` +
        `var s=read()||{},l=cats(),m=false;run(yes(s));for(var i=0;i<l.length;i++){if(!has(s,l[i]))m=true}if(m)open()})();\n`
    );
}

/** The body of the engine's consent file: fixed, the texts come from the `data-qs-*` attributes of its `<script>` tag. */
export const CONSENT_SCRIPT_BODY: string = buildConsentScript();
export const CONSENT_SCRIPT_ADDRESS = `/assets/site.${sha256Hex(CONSENT_SCRIPT_BODY).slice(0, 20)}.js`;

/**
 * The engine's forms script (written only on pages that have a button that starts a flow): sends the small form in place with `fetch`,
 * asks `data-qs-confirm` first, adds the seconds since the page opened as `_t` (a time check for the server), shows the answer's
 * message in a `span` beside the form (the server's `message`, else `data-qs-ok` / `data-qs-fail`) and follows `redirect` when it is a
 * path of this site. Without `fetch` the form posts the usual way. No `innerHTML`, no `eval`.
 */
export const FORMS_SCRIPT_BODY =
    `(function(){var T=Date.now();` +
    `function show(f,t,ok){var o=f.nextSibling;if(o&&o.classList&&o.classList.contains('qs-action-msg'))o.parentNode.removeChild(o);if(!t)return;` +
    `var m=document.createElement('span');m.className='qs-action-msg '+(ok?'qs-action-ok':'qs-action-fail');m.setAttribute('role','status');m.setAttribute('aria-live','polite');m.textContent=t;f.parentNode.insertBefore(m,f.nextSibling)}` +
    `function stamp(f,ms){var i=f.querySelector('input[name="_t"]');if(!i){i=document.createElement('input');i.type='hidden';i.name='_t';f.appendChild(i)}i.value=String(ms)}` +
    `function go(r){if(typeof r!=='string'||!/^\\/(?![\\/\\\\\\s\\u0000-\\u001f\\u007f])/.test(r)||/[\\u0000-\\u001f\\u007f]/.test(r))return false;` +
    `var u;try{u=new URL(r,location.origin)}catch(x){return false}if(u.origin!==location.origin)return false;location.assign(u.href);return true}` +
    `document.addEventListener('submit',function(e){var f=e.target;if(!f||!f.classList||!f.classList.contains('qs-action'))return;` +
    `var q=f.getAttribute('data-qs-confirm');if(q&&!window.confirm(q)){e.preventDefault();return}` +
    `stamp(f,Date.now()-T);if(!window.fetch||!window.FormData)return;e.preventDefault();` +
    `var b=f.querySelector('button[type="submit"]');if(b){b.disabled=true;b.setAttribute('aria-busy','true')}` +
    `fetch(f.getAttribute('action'),{method:'POST',body:new FormData(f),headers:{Accept:'application/json'},credentials:'omit'})` +
    `.then(function(r){return r.json().catch(function(){return{ok:r.ok}})})` +
    `.then(function(j){j=j||{};if(go(j.redirect))return;` +
    `show(f,typeof j.message==='string'&&j.message?j.message:f.getAttribute(j.ok?'data-qs-ok':'data-qs-fail'),j.ok===true)})` +
    `.catch(function(){show(f,f.getAttribute('data-qs-fail'),false)})` +
    `.then(function(){if(b){b.disabled=false;b.removeAttribute('aria-busy')}})},true)})();\n`;
export const FORMS_SCRIPT_ADDRESS = `/assets/site.${sha256Hex(FORMS_SCRIPT_BODY).slice(0, 20)}.js`;

/** The scripts the engine itself may write (for the catalogue): a server accepts exactly these files besides the site's own. */
export const engineScripts = {
    consent: { address: CONSENT_SCRIPT_ADDRESS, sha256: sha256Hex(CONSENT_SCRIPT_BODY), body: CONSENT_SCRIPT_BODY },
    forms: { address: FORMS_SCRIPT_ADDRESS, sha256: sha256Hex(FORMS_SCRIPT_BODY), body: FORMS_SCRIPT_BODY },
};

export interface SiteScriptFile {
    /** `/assets/site.<first 20 hex of the SHA-256 of the body, UTF-8>.js`, without the site's `basePath`. */
    address: string;
    body: string;
    /** The id of the script entry the file belongs to; `'qs-consent'` for the engine's consent file. */
    entryId: string;
}

const addressOf = (body: string): string => `/assets/site.${sha256Hex(body).slice(0, 20)}.js`;

/** The inline parts of the preset or code of an entry (what its one file holds); null when the entry has no file. */
function entryBody(script: SiteScript): string | null {
    if (script.kind === 'code') {
        return script.code as string;
    }
    if (script.kind === 'preset') {
        return renderPreset(script.preset as string, script.values ?? {}).flatMap((p) => (p.kind === 'code' ? [p.code] : []))[0] ?? null;
    }
    return null;
}

/**
 * Every file the site's scripts need, one per entry that has inline code (kind `code`: the body is exactly the `code`; kind `preset`: the
 * preset's template filled by `fillPresetTemplate`), plus the engine's consent file when some enabled entry has a category. A host serves
 * these files and, without the engine, refuses any `/assets/site.*.js` that is not in this list. Only enabled, valid entries count.
 */
export function siteScriptFiles(site: { scripts?: SiteScript[] }): SiteScriptFile[] {
    const files: SiteScriptFile[] = [];
    let consent = false;
    for (const script of usableSiteScripts(site.scripts).scripts.filter((s) => s.enabled)) {
        const body = entryBody(script);
        if (body !== null) {
            files.push({ address: addressOf(body), body, entryId: script.id });
        }
        consent = consent || script.consent !== 'none';
    }
    if (consent) {
        files.push({ address: CONSENT_SCRIPT_ADDRESS, body: CONSENT_SCRIPT_BODY, entryId: 'qs-consent' });
    }
    return files;
}

export interface SitePlan {
    /** The files of the site's scripts, with the base path not yet applied. */
    files: Array<{ path: string; contentType: string; content: string }>;
    /** The outside hosts, sorted. */
    hosts: string[];
    /** Every address a page may link (the site list of `checkBuiltScripts`). */
    addresses: string[];
    /** The `<script>` tags a page gets at a placement, in list order; the consent file is last at `bodyEnd`. */
    tags(pageId: string, placement: 'head' | 'bodyEnd'): string[];
    /** The exact tags allowed on a page (`siteScriptTags`): `bodyEnd` starts with the forms script's tag, which only pages with an action button write. */
    pageTags(pageId: string): SiteScriptTags;
}

/** The exact `<script>` tags of the site's own list (and the engine's two files) a built page may hold, by placement. Each is optional and at most once. */
export interface SiteScriptTags {
    head: string[];
    bodyEnd: string[];
}

function attrText(attrs: Record<string, string | true> | undefined, skipType: boolean): string {
    let out = '';
    for (const [k, v] of Object.entries(attrs ?? {})) {
        if (skipType && k === 'type') {
            out += ` data-type="${esc(String(v))}"`;
        } else {
            out += v === true || v === '' ? ` ${k}` : ` ${k}="${esc(v)}"`;
        }
    }
    return out;
}

/** What the site's scripts write: files, tags per page and placement, hosts. `basePath` is the site's. */
export function planSiteScripts(scripts: SiteScript[] | undefined, basePath: string, language: string, consent: SiteConsentTexts | undefined, siteId = ''): SitePlan {
    const hosts = new Set<string>();
    const addresses = new Set<string>();
    const entries: Array<{ script: SiteScript; tag: string }> = [];
    let anyCategory = false;
    for (const script of (scripts ?? []).filter((s) => s.enabled)) {
        const parts: Array<{ address: string; attributes?: Record<string, string | true> }> = [];
        if (script.kind === 'external') {
            parts.push({ address: script.src as string, attributes: script.attributes ?? {} });
        } else if (script.kind === 'preset') {
            for (const p of renderPreset(script.preset as string, script.values ?? {})) {
                if (p.kind === 'external') {
                    parts.push({ address: p.src, attributes: p.attributes });
                }
            }
            for (const h of presetHosts(script.preset as string, script.values ?? {})) {
                hosts.add(h);
            }
        }
        const body = entryBody(script);
        if (body !== null) {
            parts.push({ address: basePath + addressOf(body) });
        }
        for (const part of parts) {
            addresses.add(part.address);
            if (/^https:/.test(part.address)) {
                hosts.add(new URL(part.address).host);
            }
            const categorised = script.consent !== 'none';
            anyCategory = anyCategory || categorised;
            entries.push({
                script,
                tag: categorised
                    ? `<script type="text/plain" data-qs-consent="${script.consent}" data-src="${esc(part.address)}"${attrText(part.attributes, true)}></script>`
                    : `<script src="${esc(part.address)}"${attrText(part.attributes, false)}></script>`,
            });
        }
    }
    const texts = consentTexts(language, consent);
    const consentAddress = basePath + CONSENT_SCRIPT_ADDRESS;
    if (anyCategory) {
        addresses.add(consentAddress);
    }
    addresses.add(basePath + FORMS_SCRIPT_ADDRESS);
    const files = new Map<string, { path: string; contentType: string; content: string }>();
    for (const f of siteScriptFiles({ scripts })) {
        files.set(f.address, { path: f.address, contentType: 'text/javascript', content: f.body });
    }
    const applies = (s: SiteScript, pageId: string): boolean => (s.pages === 'all' ? true : 'only' in s.pages ? s.pages.only.includes(pageId) : !s.pages.except.includes(pageId));
    const formsTag = formsScriptTag(basePath);
    const plan: SitePlan = {
        files: [...files.values()].sort((a, b) => (a.path < b.path ? -1 : 1)),
        hosts: [...hosts].sort(),
        addresses: [...addresses].sort(),
        tags(pageId, placement) {
            const mine = entries.filter((e) => e.script.placement === placement && applies(e.script, pageId));
            const out = mine.map((e) => e.tag);
            if (placement === 'bodyEnd' && entries.some((e) => e.script.consent !== 'none' && applies(e.script, pageId))) {
                out.push(`<script src="${esc(consentAddress)}" defer data-qs-site="${esc(siteId)}" data-qs-text="${esc(texts.text)}" data-qs-accept="${esc(texts.accept)}" data-qs-reject="${esc(texts.reject)}"></script>`);
            }
            return out;
        },
        pageTags(pageId) {
            return { head: plan.tags(pageId, 'head'), bodyEnd: [formsTag, ...plan.tags(pageId, 'bodyEnd')] };
        },
    };
    return plan;
}

/** The tag of the engine's forms script, as the build writes it (`basePath` is the site's). */
export function formsScriptTag(basePath: string): string {
    return `<script src="${esc(basePath + FORMS_SCRIPT_ADDRESS)}" defer></script>`;
}

/**
 * The exact `<script>` tags the engine writes for the site's own list on one page, by placement: what `checkBuiltScripts` compares a built
 * page with, byte for byte. `site` is `bundle.site` (only `id`, `scripts`, `basePath`, `language` and `consent` are read); `pageId` the page's id.
 */
export function siteScriptTags(site: { id?: string; scripts?: SiteScript[]; basePath?: string; language?: string; consent?: SiteConsentTexts }, pageId: string): SiteScriptTags {
    return planSiteScripts(usableSiteScripts(site.scripts).scripts, site.basePath ?? '', site.language ?? 'en', site.consent, site.id ?? '').pageTags(pageId);
}
