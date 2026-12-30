import type { LinkValue, RowValue, SiteAction, ValidationError } from './types';
import { hasLoneSurrogate, isObject } from './util';

export const MAX_SITE_ACTIONS = 50;
const ID = /^[A-Za-z0-9_-]{1,32}$/;
const FLOW_ID = /^[A-Za-z0-9_.:-]{1,64}$/;
const PAGE_ID = /^[A-Za-z0-9_-]{1,64}$/;
const FIELD_NAME = /^[a-z][a-z0-9_]{0,31}$/;
/** Names the form of an action already uses. */
export const RESERVED_ACTION_FIELDS = [
    'website', '_page', '_block', '_t', '_consent', '_action',
    // a control named like a property of the form takes the property over in a browser (`form.action` becomes the input): every name of
    // a form, an element or a node that is all lower case (a field name is `[a-z][a-z0-9_]*`)
    'action', 'method', 'target', 'enctype', 'encoding', 'elements', 'length', 'name', 'id', 'submit', 'reset', 'autocomplete', 'novalidate',
    'title', 'lang', 'dir', 'hidden', 'style', 'slot', 'part', 'children', 'attributes', 'dataset', 'inert', 'popover', 'translate', 'draggable', 'spellcheck', 'nonce', 'autofocus',
    'click', 'focus', 'blur', 'remove', 'append', 'prepend', 'before', 'after', 'closest', 'matches', 'contains', 'normalize', 'animate',
];
const CONTROL = /[\u0000-\u001f\u007f]/;

const text = (v: unknown, max: number, min = 1): v is string => typeof v === 'string' && [...v.trim()].length >= min && [...v].length <= max && !CONTROL.test(v) && !hasLoneSurrogate(v);

/**
 * Checks `site.actions`. `ctx.pageIds`: the site's pages (a `success` page must be one of them). Errors have `path` like
 * `actions[1].fields[0].name`. Codes: `invalid_type`, `too_many_actions`, `invalid_action`, `invalid_action_id`, `duplicate_action_id`,
 * `invalid_action_name`, `invalid_flow_id`, `invalid_input`, `input_too_large`, `too_many_fields`, `invalid_field_name`,
 * `duplicate_field_name`, `invalid_field_type`, `invalid_field_length`, `invalid_confirm`, `invalid_success`, `unknown_page`,
 * `invalid_failure`, `invalid_limit`.
 */
export function validateSiteActions(actions: unknown, ctx: { pageIds?: Iterable<string> } = {}): ValidationError[] {
    const errors: ValidationError[] = [];
    const add = (path: string, code: string, message: string): void => {
        errors.push({ path, code, message });
    };
    if (actions === undefined) {
        return errors;
    }
    if (!Array.isArray(actions)) {
        add('actions', 'invalid_type', 'actions must be a list.');
        return errors;
    }
    if (actions.length > MAX_SITE_ACTIONS) {
        add('actions', 'too_many_actions', `A site has at most ${MAX_SITE_ACTIONS} actions.`);
    }
    const pageIds = ctx.pageIds ? new Set(ctx.pageIds) : null;
    const seen = new Set<string>();
    actions.slice(0, MAX_SITE_ACTIONS + 1).forEach((raw, i) => {
        const at = `actions[${i}]`;
        if (!isObject(raw)) {
            add(at, 'invalid_action', 'An action must be an object.');
            return;
        }
        const has = (k: string): boolean => Object.prototype.hasOwnProperty.call(raw, k) && raw[k] !== undefined && raw[k] !== null;
        if (typeof raw.id !== 'string' || !ID.test(raw.id)) {
            add(`${at}.id`, 'invalid_action_id', 'The id has 1 to 32 characters of A-Z, a-z, 0-9, _ and -.');
        } else if (seen.has(raw.id)) {
            add(`${at}.id`, 'duplicate_action_id', `The id ${raw.id} is used twice.`);
        } else {
            seen.add(raw.id);
        }
        if (!text(raw.name, 80)) {
            add(`${at}.name`, 'invalid_action_name', 'The name has 1 to 80 characters.');
        }
        if (typeof raw.enabled !== 'boolean') {
            add(`${at}.enabled`, 'invalid_type', 'enabled must be true or false.');
        }
        if (has('flowId') && (typeof raw.flowId !== 'string' || !FLOW_ID.test(raw.flowId))) {
            add(`${at}.flowId`, 'invalid_flow_id', 'flowId is the id of a flow (1 to 64 characters).');
        }
        if (has('input')) {
            if (!isObject(raw.input)) {
                add(`${at}.input`, 'invalid_input', 'input is an object of fixed values.');
            } else if (JSON.stringify(raw.input).length > 4096) {
                add(`${at}.input`, 'input_too_large', 'input is at most 4 KB.');
            }
        }
        if (has('fields')) {
            if (!Array.isArray(raw.fields)) {
                add(`${at}.fields`, 'invalid_type', 'fields must be a list.');
            } else {
                if (raw.fields.length > 10) {
                    add(`${at}.fields`, 'too_many_fields', 'An action has at most 10 fields.');
                }
                const names = new Set<string>();
                raw.fields.slice(0, 11).forEach((f, j) => {
                    const fp = `${at}.fields[${j}]`;
                    if (!isObject(f)) {
                        add(fp, 'invalid_type', 'A field must be an object.');
                        return;
                    }
                    if (typeof f.name !== 'string' || !FIELD_NAME.test(f.name) || RESERVED_ACTION_FIELDS.includes(f.name)) {
                        add(`${fp}.name`, 'invalid_field_name', 'A field name is a-z, 0-9 and _, starting with a letter (1 to 32 characters), and not one the form uses.');
                    } else if (names.has(f.name)) {
                        add(`${fp}.name`, 'duplicate_field_name', `The field ${f.name} is listed twice.`);
                    } else {
                        names.add(f.name);
                    }
                    if (f.type !== 'text' && f.type !== 'number') {
                        add(`${fp}.type`, 'invalid_field_type', 'type is "text" or "number".');
                    }
                    if (typeof f.maxLength !== 'number' || !Number.isInteger(f.maxLength) || f.maxLength < 1 || f.maxLength > 500) {
                        add(`${fp}.maxLength`, 'invalid_field_length', 'maxLength is a whole number from 1 to 500.');
                    }
                });
            }
        }
        if (has('confirm') && !text(raw.confirm, 200)) {
            add(`${at}.confirm`, 'invalid_confirm', 'confirm is a question of 1 to 200 characters.');
        }
        if (has('success')) {
            const sx = raw.success;
            if (isObject(sx) && Object.keys(sx).length === 1 && 'message' in sx && text(sx.message, 300)) {
                // a message
            } else if (isObject(sx) && Object.keys(sx).length === 1 && 'pageId' in sx && typeof sx.pageId === 'string' && PAGE_ID.test(sx.pageId)) {
                if (pageIds && !pageIds.has(sx.pageId)) {
                    add(`${at}.success`, 'unknown_page', `The page ${sx.pageId} does not exist.`);
                }
            } else {
                add(`${at}.success`, 'invalid_success', 'success is { "message": text } or { "pageId": a page of the site }.');
            }
        }
        if (has('failure') && !text(raw.failure, 300)) {
            add(`${at}.failure`, 'invalid_failure', 'failure is a message of 1 to 300 characters.');
        }
        if (has('limit')) {
            const l = raw.limit;
            const ok = (v: unknown, max: number): boolean => v === undefined || (typeof v === 'number' && Number.isInteger(v) && v >= 1 && v <= max);
            if (!isObject(l) || !ok(l.perVisitor, 1000) || !ok(l.perSite, 100000) || Object.keys(l).some((k) => k !== 'perVisitor' && k !== 'perSite')) {
                add(`${at}.limit`, 'invalid_limit', 'limit is { perVisitor: 1 to 1000, perSite: 1 to 100000 } (runs per hour).');
            }
        }
    });
    return errors;
}

/** The valid actions of a list (an invalid one is dropped), at most 50, as the build uses them. */
export function usableSiteActions(actions: unknown): { actions: SiteAction[]; problems: string[] } {
    if (!Array.isArray(actions)) {
        return { actions: [], problems: [] };
    }
    const out: SiteAction[] = [];
    const problems: string[] = [];
    actions.slice(0, MAX_SITE_ACTIONS).forEach((raw, i) => {
        const errs = validateSiteActions([raw]).filter((e) => e.code !== 'unknown_page');
        if (errs.length === 0 && !out.some((a) => a.id === (raw as SiteAction).id)) {
            out.push(raw as SiteAction);
        } else {
            problems.push(`site_action_invalid: actions[${i}] is skipped (${errs[0]?.code ?? 'duplicate_action_id'})`);
        }
    });
    if (actions.length > MAX_SITE_ACTIONS) {
        problems.push(`site_action_invalid: only the first ${MAX_SITE_ACTIONS} actions are used`);
    }
    return { actions: out, problems };
}

const ROW_FIELD = /^[A-Za-z][A-Za-z0-9_]{0,63}$/;

/** Whether `x` is a good value for the action field `name`: text of at most 500 characters, or `{ from: 'row', field }` (nothing else in it). */
export function actionValueOk(name: string, x: unknown): boolean {
    if (!FIELD_NAME.test(name) || RESERVED_ACTION_FIELDS.includes(name)) {
        return false;
    }
    if (typeof x === 'string') {
        return x.length <= 500 && !CONTROL.test(x);
    }
    return isObject(x) && Object.keys(x).length === 2 && x.from === 'row' && typeof x.field === 'string' && ROW_FIELD.test(x.field);
}

/** The link as a value the engine reads, or null. */
export function actionLink(v: unknown): Extract<LinkValue, { type: 'action' }> | null {
    if (!isObject(v) || v.type !== 'action') {
        return null;
    }
    if (typeof v.actionId === 'string' && ID.test(v.actionId)) {
        const values: Record<string, string | RowValue> = {};
        if (isObject(v.values)) {
            for (const [k, x] of Object.entries(v.values)) {
                if (!actionValueOk(k, x)) {
                    continue;
                }
                Object.defineProperty(values, k, { value: isObject(x) ? { from: 'row', field: x.field } : x, enumerable: true, writable: true, configurable: true });
            }
        }
        return Object.keys(values).length > 0 ? { type: 'action', actionId: v.actionId, values } : { type: 'action', actionId: v.actionId };
    }
    if (typeof v.placeholder === 'string' && text(v.placeholder, 80)) {
        return { type: 'action', placeholder: v.placeholder };
    }
    return null;
}

/**
 * A copy of a document (or any JSON) in which every action link `{ type: 'action', actionId }` is a placeholder
 * `{ type: 'action', placeholder: <the action's name> }`: what an exported theme carries (no flow, no id of the site). An action link
 * of an unknown id becomes the placeholder "Action". The input is not changed.
 */
export function placeholderActionLinks<T>(doc: T, actions: SiteAction[]): T {
    const names = new Map(actions.map((a) => [a.id, a.name]));
    const walk = (v: unknown, depth: number): unknown => {
        if (depth > 40) {
            return v;
        }
        if (Array.isArray(v)) {
            return v.map((x) => walk(x, depth + 1));
        }
        if (isObject(v)) {
            if (v.type === 'action' && typeof v.actionId === 'string') {
                const name = names.get(v.actionId);
                return { type: 'action', placeholder: text(name, 80) ? name : 'Action' };
            }
            const out: Record<string, unknown> = {};
            for (const k of Object.keys(v)) {
                Object.defineProperty(out, k, { value: walk(v[k], depth + 1), enumerable: true, writable: true, configurable: true });
            }
            return out;
        }
        return v;
    };
    return walk(doc, 0) as T;
}
