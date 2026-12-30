// Cases of "Buttons that start a flow" for the Python and .NET ports. Written by hand; the engine agrees.
import { buildSite } from '../src/site';
import { sha256Hex } from '../src/sha256';
import { engineScripts } from '../src/site-scripts';
import { validateSiteActions } from '../src/site-actions';
import { validateDocument } from '../src/validate';
import { catalog } from '../src/catalog';
import type { SiteAction, SiteBundle } from '../src/types';
import { block, doc, makeBundle, makePage, renderBundles } from './fixtures';

const act = (over: Record<string, unknown> = {}): unknown => ({ id: 'a1', name: 'Request a callback', enabled: true, flowId: 'F1', success: { message: 'Thanks' }, failure: 'Try later', ...over });
const link = (actionId = 'a1', values?: Record<string, string>): unknown => ({ type: 'action', actionId, ...(values ? { values } : {}) });

export interface ActionsValidationCase {
    name: string;
    actions: unknown;
    pageIds?: string[];
    errors: Array<{ path: string; code: string }>;
}

export function actionsValidationCases(): ActionsValidationCase[] {
    const c = (name: string, actions: unknown, errors: Array<[string, string]> = [], pageIds?: string[]): ActionsValidationCase => ({ name, actions, ...(pageIds ? { pageIds } : {}), errors: errors.map(([path, code]) => ({ path, code })) });
    return [
        c('no list', undefined),
        c('a full action', [act({ input: { a: 1 }, fields: [{ name: 'product_id', type: 'text', maxLength: 40 }], confirm: 'Sure?', limit: { perVisitor: 5, perSite: 500 } })]),
        c('an unbound action', [act({ flowId: null })]),
        c('not a list', 'x', [['actions', 'invalid_type']]),
        c('51 actions', Array.from({ length: 51 }, (_, i) => act({ id: `a${i}` })), [['actions', 'too_many_actions']]),
        c('a duplicate id', [act(), act()], [['actions[1].id', 'duplicate_action_id']]),
        c('a bad id', [act({ id: 'a b' })], [['actions[0].id', 'invalid_action_id']]),
        c('an empty name', [act({ name: '' })], [['actions[0].name', 'invalid_action_name']]),
        c('enabled is not a boolean', [act({ enabled: 1 })], [['actions[0].enabled', 'invalid_type']]),
        c('a bad flow id', [act({ flowId: 'a b' })], [['actions[0].flowId', 'invalid_flow_id']]),
        c('input that is not an object', [act({ input: [] })], [['actions[0].input', 'invalid_input']]),
        c('input over 4 KB', [act({ input: { a: 'x'.repeat(5000) } })], [['actions[0].input', 'input_too_large']]),
        c('L8: a lone surrogate in the name', [act({ name: 'a\ud800b' })], [['actions[0].name', 'invalid_action_name']]),
        c('a reserved field name', [act({ fields: [{ name: 'website', type: 'text', maxLength: 5 }] })], [['actions[0].fields[0].name', 'invalid_field_name']]),
        c('a field named like a property of the form (action)', [act({ fields: [{ name: 'action', type: 'text', maxLength: 5 }] })], [['actions[0].fields[0].name', 'invalid_field_name']]),
        c('a field named submit', [act({ fields: [{ name: 'submit', type: 'text', maxLength: 5 }] })], [['actions[0].fields[0].name', 'invalid_field_name']]),
        c('a field that starts with an underscore', [act({ fields: [{ name: '_x', type: 'text', maxLength: 5 }] })], [['actions[0].fields[0].name', 'invalid_field_name']]),
        c('an upper case field name', [act({ fields: [{ name: 'A', type: 'text', maxLength: 5 }] })], [['actions[0].fields[0].name', 'invalid_field_name']]),
        c('a field twice', [act({ fields: [{ name: 'a', type: 'text', maxLength: 5 }, { name: 'a', type: 'text', maxLength: 5 }] })], [['actions[0].fields[1].name', 'duplicate_field_name']]),
        c('a field type that does not exist', [act({ fields: [{ name: 'a', type: 'date', maxLength: 5 }] })], [['actions[0].fields[0].type', 'invalid_field_type']]),
        c('a field length over 500', [act({ fields: [{ name: 'a', type: 'text', maxLength: 501 }] })], [['actions[0].fields[0].maxLength', 'invalid_field_length']]),
        c('11 fields', [act({ fields: Array.from({ length: 11 }, (_, i) => ({ name: `f${i}`, type: 'text', maxLength: 5 })) })], [['actions[0].fields', 'too_many_fields']]),
        c('an empty confirm', [act({ confirm: '' })], [['actions[0].confirm', 'invalid_confirm']]),
        c('an empty success message', [act({ success: { message: '' } })], [['actions[0].success', 'invalid_success']]),
        c('a success page that is not a page', [act({ success: { pageId: 'P9' } })], [['actions[0].success', 'unknown_page']], ['P1']),
        c('a success page', [act({ success: { pageId: 'P1' } })], [], ['P1']),
        c('a failure over 300', [act({ failure: 'x'.repeat(301) })], [['actions[0].failure', 'invalid_failure']]),
        c('a limit of 0', [act({ limit: { perVisitor: 0 } })], [['actions[0].limit', 'invalid_limit']]),
    ];
}

export interface ActionLinkCase {
    name: string;
    link: unknown;
    /** The ids of the site's actions given as `refs.actionIds`. */
    actionIds: string[];
    errors: Array<{ path: string; code: string }>;
}

export function actionLinkCases(): ActionLinkCase[] {
    const c = (name: string, l: unknown, errors: Array<[string, string]> = []): ActionLinkCase => ({ name, link: l, actionIds: ['a1'], errors: errors.map(([path, code]) => ({ path, code })) });
    return [
        c('an action', link()),
        c('an action with values', link('a1', { product_id: '42' })),
        c('a value from the row', { type: 'action', actionId: 'a1', values: { product_id: { from: 'row', field: 'id' } } }),
        c('a value from the row with an extra key', { type: 'action', actionId: 'a1', values: { product_id: { from: 'row', field: 'id', x: 1 } } }, [['blocks[0].settings.primaryLink.values', 'invalid_link']]),
        c('a value from something else', { type: 'action', actionId: 'a1', values: { product_id: { from: 'cookie', field: 'id' } } }, [['blocks[0].settings.primaryLink.values', 'invalid_link']]),
        c('an action that is not in the site', link('zz'), [['blocks[0].settings.primaryLink.actionId', 'unknown_action']]),
        c('an action link without id', { type: 'action' }, [['blocks[0].settings.primaryLink', 'invalid_link']]),
        c('an action link with an extra key', { type: 'action', actionId: 'a1', flow: 'x' }, [['blocks[0].settings.primaryLink', 'invalid_link']]),
        c('a reserved value name', { type: 'action', actionId: 'a1', values: { website: 'x' } }, [['blocks[0].settings.primaryLink.values', 'invalid_link']]),
        c('a placeholder', { type: 'action', placeholder: 'Notify me' }),
        c('an empty placeholder', { type: 'action', placeholder: '' }, [['blocks[0].settings.primaryLink.placeholder', 'invalid_link']]),
        c('another type', { type: 'nope' }, [['blocks[0].settings.primaryLink.type', 'invalid_type']]),
    ];
}

export function actionLinkResult(c: ActionLinkCase): Array<{ path: string; code: string }> {
    return validateDocument(doc(block('h', 'hero', { title: 'Hi', primaryLabel: 'Go', primaryLink: c.link })), catalog, { mediaIds: [], formIds: [], pageIds: ['P1'], actionIds: c.actionIds }).map((e) => ({ path: e.path, code: e.code }));
}

export interface ActionsBuildCase {
    name: string;
    bundle: SiteBundle;
    /** The page `/` and whether the forms script file is written (its address and body are `engineScripts.forms`). */
    html: string;
    formsScript: boolean;
    warnings: string[];
}

export function actionsBuildCases(): ActionsBuildCase[] {
    const mk = (actions: unknown[], settings: Record<string, unknown> = {}, over: Record<string, unknown> = {}): SiteBundle =>
        makeBundle({ homePageId: 'P1', actions: actions as SiteAction[], ...over } as never, [makePage('P1', '/', 'Home', doc(block('h', 'hero', { title: 'Hi', primaryLabel: 'Call me', primaryLink: link(), ...settings })))]);
    const run = (name: string, bundle: SiteBundle): ActionsBuildCase => {
        const out = buildSite(bundle);
        return { name, bundle, html: out.files.find((f) => f.path === '/')!.content, formsScript: out.files.some((f) => f.path === engineScripts.forms.address && sha256Hex(f.content) === engineScripts.forms.sha256), warnings: out.warnings };
    };
    return [
        run('a bound action', mk([act({ confirm: 'Sure?', fields: [{ name: 'product_id', type: 'text', maxLength: 10 }] })], { primaryLink: link('a1', { product_id: 'p-7', other: 'x' }) })),
        run('a disabled action', mk([act({ enabled: false })])),
        run('an unbound action', mk([act({ flowId: null })])),
        run('an action that does not exist', mk([])),
        run('a placeholder', mk([], { primaryLink: { type: 'action', placeholder: 'Notify me' } })),
        run('no flows plugin', mk([act()], {}, { flows: false })),
        run('a base path and a route of the host', mk([act()], {}, { basePath: '/site', actionsPath: '/x/actions' })),
        run('a route that is not a path', mk([act()], {}, { actionsPath: '//evil.example/a' })),
        run('values from the row: a list, a table and an item page', rowActionBundle()),
    ];
}

/** The `dynamic` fixture with a button on every row of the news list, one in the table of people and one on the item page; the action takes `product_id` (text) and `n` (number) from the row. */
export function rowActionBundle(): SiteBundle {
    const b = JSON.parse(JSON.stringify(renderBundles().dynamic)) as SiteBundle;
    b.site.actions = [act({ fields: [{ name: 'product_id', type: 'text', maxLength: 40 }, { name: 'n', type: 'number', maxLength: 9 }, { name: 'x', type: 'text', maxLength: 5 }] }) as SiteAction];
    const values = { product_id: { from: 'row', field: 'title' }, n: { from: 'row', field: 'views' }, x: { from: 'row', field: 'nope' } };
    const findBlock = (id: string) => b.pages.flatMap((p) => (p.document as { blocks: Array<{ id: string; settings: Record<string, unknown> }> }).blocks).find((x) => x.id === id)!;
    Object.assign(findBlock('news').settings, { rowActionLabel: 'Buy', rowAction: { type: 'action', actionId: 'a1', values } });
    Object.assign(findBlock('who').settings, { rowActionLabel: 'Hire', rowAction: { type: 'action', actionId: 'a1', values: { product_id: { from: 'row', field: 'name' } } } });
    const item = b.pages.find((p) => p.id === 'P2')!.document as { blocks: unknown[] };
    item.blocks.push(block('buy', 'cta', { title: 'Buy', primaryLabel: 'Order', primaryLink: { type: 'action', actionId: 'a1', values: { product_id: { from: 'row', field: 'title' } } } }));
    return b;
}
