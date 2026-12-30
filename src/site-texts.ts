import { DEFAULT_MAX_LENGTH } from './catalog';
import { tableTooBig } from './table';
import type { Field, ValidationError } from './types';
import { hasLoneSurrogate, isObject } from './util';

export const MAX_SITE_TEXTS = 100;
export const MAX_SITE_TEXT_LENGTH = 2000;
export const SITE_TEXT_NAME = /^[a-z][a-z0-9_]{0,39}$/;
const CONTROL = /[\u0000-\u0008\u000b-\u001f\u007f]/;

/** Checks `site.texts`, an object of named texts (at most 100; name `[a-z][a-z0-9_]{0,39}`, text up to 2,000 characters, new lines allowed). Codes: `invalid_type`, `too_many_texts`, `invalid_text_name`, `invalid_text_value`. */
export function validateSiteTexts(texts: unknown): ValidationError[] {
    const errors: ValidationError[] = [];
    if (texts === undefined) {
        return errors;
    }
    if (!isObject(texts)) {
        return [{ path: 'texts', code: 'invalid_type', message: 'texts must be an object of named texts.' }];
    }
    const names = Object.keys(texts);
    if (names.length > MAX_SITE_TEXTS) {
        errors.push({ path: 'texts', code: 'too_many_texts', message: `A site has at most ${MAX_SITE_TEXTS} texts.` });
    }
    for (const name of names.slice(0, MAX_SITE_TEXTS + 1)) {
        if (!SITE_TEXT_NAME.test(name)) {
            errors.push({ path: `texts.${name.slice(0, 40)}`, code: 'invalid_text_name', message: 'A text name is a-z, 0-9 and _, starting with a letter (1 to 40 characters).' });
            continue;
        }
        const v = texts[name];
        if (typeof v !== 'string' || [...v].length > MAX_SITE_TEXT_LENGTH || CONTROL.test(v) || hasLoneSurrogate(v)) {
            errors.push({ path: `texts.${name}`, code: 'invalid_text_value', message: `A text is at most ${MAX_SITE_TEXT_LENGTH} characters, without control characters.` });
        }
    }
    return errors;
}

/** The valid texts of a value (an invalid one is dropped), as the build uses them. */
export function usableSiteTexts(texts: unknown): { texts: Record<string, string>; problems: string[] } {
    const out: Record<string, string> = {};
    const problems: string[] = [];
    if (!isObject(texts)) {
        return { texts: out, problems };
    }
    let n = 0;
    for (const name of Object.keys(texts)) {
        const errs = validateSiteTexts({ [name]: texts[name] });
        if (errs.length > 0 || n >= MAX_SITE_TEXTS) {
            problems.push(`site_text_invalid: the text ${name.slice(0, 40)} is skipped (${errs[0]?.code ?? 'too_many_texts'})`);
            continue;
        }
        Object.defineProperty(out, name, { value: texts[name] as string, enumerable: true, writable: true, configurable: true });
        n++;
    }
    return { texts: out, problems };
}

/** The name a field value binds to (`{ bind: { text: '<name>' } }`), or null when the value is not a binding. */
export function textBinding(v: unknown): string | null {
    if (!isObject(v) || Object.keys(v).length !== 1 || !isObject(v.bind)) {
        return null;
    }
    const b = v.bind;
    return Object.keys(b).length === 1 && typeof b.text === 'string' && SITE_TEXT_NAME.test(b.text) ? b.text : null;
}

const BINDABLE = new Set(['string', 'text', 'markdown']);

/**
 * A site's text as the field it is bound to would take it, by the limits `validateDocument` applies to the field's own text: a `string` is
 * one line (line breaks become one space), at most `maxLength` characters (default 300 / 2,000 / 20,000: longer text is cut there), and a
 * `table` field takes no Markdown table of more than 100 rows or 12 columns (the text is left out). `note` says what was done, or null.
 */
export function fitBoundText(field: Field, text: string): { text: string; note: string | null } {
    const notes: string[] = [];
    let out = text;
    if (field.type === 'string' && /[\r\n]/.test(out)) {
        out = out.replace(/[ \t]*[\r\n]+[ \t]*/g, ' ').trim();
        notes.push('line breaks became spaces (the field is one line)');
    }
    const max = field.maxLength ?? DEFAULT_MAX_LENGTH[field.type as 'string' | 'text' | 'markdown'];
    const chars = [...out];
    if (chars.length > max) {
        out = chars.slice(0, max).join('');
        notes.push(`cut at ${max} characters`);
    }
    if (field.table && tableTooBig(out)) {
        out = '';
        notes.push('left out (the table has too many rows or columns for the field)');
    }
    return { text: out, note: notes.length > 0 ? notes.join(', ') : null };
}

/**
 * A copy of the settings in which every bound text field (also in the rows of a list) holds the site's text: a name that is not a text of
 * the site gives an empty text and a warning. `used` collects the names the settings used.
 */
export function resolveTextBindings(
    settings: Record<string, unknown>,
    fields: Field[],
    texts: Record<string, string>,
    used: Set<string>,
    missing: (name: string) => void,
    fitted: (name: string, field: Field, note: string) => void = () => {},
): Record<string, unknown> {
    let out: Record<string, unknown> | null = null;
    const set = (name: string, value: unknown): void => {
        if (!out) {
            out = { ...settings };
        }
        Object.defineProperty(out, name, { value, enumerable: true, writable: true, configurable: true });
    };
    for (const f of fields) {
        if (!Object.prototype.hasOwnProperty.call(settings, f.name)) {
            continue;
        }
        const v = settings[f.name];
        if (BINDABLE.has(f.type)) {
            const name = textBinding(v);
            if (name !== null) {
                used.add(name);
                if (Object.prototype.hasOwnProperty.call(texts, name)) {
                    const fit = fitBoundText(f, texts[name]);
                    if (fit.note !== null) {
                        fitted(name, f, fit.note);
                    }
                    set(f.name, fit.text);
                } else {
                    missing(name);
                    set(f.name, '');
                }
            }
        } else if (f.type === 'list' && Array.isArray(v) && f.itemFields) {
            let changed = false;
            const rows = v.map((row) => {
                if (!isObject(row)) {
                    return row;
                }
                const r = resolveTextBindings(row, f.itemFields as Field[], texts, used, missing, fitted);
                changed = changed || r !== row;
                return r;
            });
            if (changed) {
                set(f.name, rows);
            }
        }
    }
    return out ?? settings;
}
