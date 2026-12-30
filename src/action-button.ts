import { actionLink } from './site-actions';
import { esc } from './html';
import { token, type RenderCtx } from './context';
import type { LinkValue, SiteAction } from './types';

/** A route path the host serves: one leading `/`, no backslash, no white space or control character. */
export const SAFE_PATH = /^\/(?![/\\])[^\s\u0000-\u001f\u007f\\]*$/;

/** The public route of the actions of a site: `actionsPath`, else `/api/qd/site/public/sites/<id>/actions`; null when it is not a safe path. */
export function actionsRoute(site: { id: string; actionsPath?: unknown }): string | null {
    const p = typeof site.actionsPath === 'string' ? site.actionsPath : `/api/qd/site/public/sites/${site.id}/actions`;
    return SAFE_PATH.test(p) && !p.endsWith('/') ? p : null;
}

export function actionsPath(ctx: RenderCtx): string | null {
    return actionsRoute(ctx.bundle.site);
}

function actionById(ctx: RenderCtx, id: string): SiteAction | undefined {
    return ctx.actionsById.get(id);
}

/**
 * The button of an action link, written as a small form that posts to the site's own public route (it works without a script; the
 * engine's forms script sends it in place). An action that is not usable (unknown, off, not bound to a flow, or a theme's placeholder)
 * is a plain disabled button; when the host says it has no flows (`site.flows === false`) the button is left out.
 */
export function actionButton(ctx: RenderCtx, blockId: string | null, label: string, link: LinkValue, kind: string, attr = ''): string {
    const target = actionLink(link);
    if (!target) {
        return '';
    }
    if (ctx.bundle.site.flows === false) {
        return '';
    }
    const cls = `qs-btn qs-btn-${kind}`;
    const disabled = `<button type="button" class="${cls}" disabled aria-disabled="true"${attr}>${esc(label)}</button>`;
    if (!('actionId' in target)) {
        return disabled;
    }
    const action = actionById(ctx, target.actionId);
    const base = actionsPath(ctx);
    if (!action) {
        ctx.warnings.push(`unknown_action: a button uses the action ${target.actionId}, which the site does not have`);
        return disabled;
    }
    if (!action.enabled || !action.flowId || base === null) {
        return disabled;
    }
    const info = ctx.rowInfo ?? ctx.item?.info ?? null;
    let hidden = '';
    for (const f of action.fields ?? []) {
        const v = target.values && Object.prototype.hasOwnProperty.call(target.values, f.name) ? target.values[f.name] : undefined;
        if (typeof v === 'string') {
            if ([...v].length <= f.maxLength && (f.type === 'text' || /^-?\d{1,15}(?:\.\d{1,9})?$/.test(v))) {
                hidden += `<input type="hidden" name="${esc(f.name)}" value="${esc(v)}">`;
            }
        } else if (v) {
            // the value of a field of the current row: written as a token the data fill replaces (escaped there); the server applies the limits on the press
            const col = info?.fields.find((c) => c.name === v.field);
            if (!col || (col.type !== 'text' && col.type !== 'number')) {
                ctx.warnings.push(`action_row_field: a button of the action ${action.id} takes ${f.name} from "${v.field}", which is not a text or number field of the data around the button: it is not sent`);
            } else {
                hidden += `<input type="hidden" name="${esc(f.name)}" value="${token(ctx, col.name)}">`;
            }
        }
    }
    const confirm = action.confirm ? ` data-qs-confirm="${esc(action.confirm)}"` : '';
    const texts = ` data-qs-ok="${esc(successMessage(action))}" data-qs-fail="${esc(action.failure ?? '')}"`;
    return (
        `<form class="qs-action" method="post" action="${esc(base)}/${esc(action.id)}"${confirm}${texts}>` +
        hidden +
        '<div class="qs-hp" aria-hidden="true"><label>Leave this field empty<input type="text" name="website" tabindex="-1" autocomplete="off"></label></div>' +
        `<input type="hidden" name="_page" value="${esc(ctx.page.path)}">` +
        (blockId ? `<input type="hidden" name="_block" value="${esc(blockId)}">` : '') +
        `<button type="submit" class="${cls}"${attr}>${esc(label)}</button>` +
        '</form>'
    );
}

function successMessage(action: SiteAction): string {
    return action.success && 'message' in action.success ? action.success.message : '';
}
