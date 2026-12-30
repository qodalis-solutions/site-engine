import { presetValueOk, siteScriptPresets } from './site-script-presets';
import type { SiteScript, ValidationError } from './types';
import { isObject } from './util';

export const MAX_SITE_SCRIPTS = 20;
export const MAX_SITE_SCRIPT_CODE = 64 * 1024;
export const SITE_SCRIPT_CATEGORIES = ['analytics', 'marketing', 'preferences'] as const;

const ID = /^[A-Za-z0-9_-]{1,32}$/;
/** An absolute https address: a host with a dot, an optional port, no credentials, no white space, quote or angle bracket. */
const HTTPS_SRC = /^https:\/\/[A-Za-z0-9]([A-Za-z0-9-]{0,61}[A-Za-z0-9])?(\.[A-Za-z0-9]([A-Za-z0-9-]{0,61}[A-Za-z0-9])?)+(:[0-9]{1,5})?([/?#][^\s"'<>\\`\u0000-\u001f\u007f]*)?$/;
const INTEGRITY = /^sha(?:256-[A-Za-z0-9+/]{43}=|384-[A-Za-z0-9+/]{64}|512-[A-Za-z0-9+/]{86}==)(?: sha(?:256-[A-Za-z0-9+/]{43}=|384-[A-Za-z0-9+/]{64}|512-[A-Za-z0-9+/]{86}==))*$/;
const DATA_NAME = /^data-(?!qs-)[a-z][a-z0-9-]{0,63}$/;
const CONTROL = /[\u0000-\u001f\u007f]/;
const PAGE_ID = /^[A-Za-z0-9_-]{1,64}$/;

/** Whether `src` is an address a site script may load from. */
export function isSiteScriptSrc(src: unknown): src is string {
    return typeof src === 'string' && src.length <= 2000 && HTTPS_SRC.test(src);
}

/**
 * The problem with the attributes of an external script, or null: `async` and `defer` (no value), `type` = `module`, `crossorigin`
 * (`anonymous`, `use-credentials` or none), `integrity` (sha256/384/512 hashes) and `data-*` (not `data-qs-*`; text up to 500 characters).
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
        return value === '' || value === 'anonymous' || value === 'use-credentials' ? null : 'crossorigin is "anonymous" or "use-credentials"';
    }
    if (name === 'integrity') {
        return INTEGRITY.test(value) ? null : 'integrity is one or more sha256-, sha384- or sha512- hashes, base64, separated by a space';
    }
    if (DATA_NAME.test(name)) {
        return value.length <= 500 && !CONTROL.test(value) ? null : `${name} is text of at most 500 characters without control characters`;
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
        if (typeof raw.name !== 'string' || [...raw.name.trim()].length < 1 || [...raw.name].length > 80 || CONTROL.test(raw.name)) {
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
            } else if (raw.code.trim() === '' || raw.code.includes('\u0000')) {
                add(`${at}.code`, 'invalid_code', 'The code is not empty and has no NUL character.');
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
