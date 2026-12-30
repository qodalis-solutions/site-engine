import { actionsRoute, SAFE_PATH } from './action-button';
import { siteScriptTags } from './site-scripts';
import type { SiteBundle } from './types';

/**
 * What a built page of the site may hold besides the scripts of its theme and packs: the exact tags of the site's own scripts per
 * placement (`siteScriptTags`) and the paths its `<form>`s may post to. Each planned tag is optional and counts once.
 */
export interface BuiltPagePlan {
    head: string[];
    bodyEnd: string[];
    /** The `action` of every form the engine may write: the site's forms (`bundle.forms[].action`) and `<actionsPath>/<id>` of every action that starts a flow. */
    forms: string[];
}

/** The paths a `<form>` of the site's pages may post to: the action of each form of the bundle and the route of each usable action. */
export function siteFormTargets(bundle: Pick<SiteBundle, 'forms'> & { site: { id: string; actionsPath?: unknown; actions?: unknown; flows?: boolean } }): string[] {
    const out = new Set<string>();
    for (const f of Array.isArray(bundle.forms) ? bundle.forms : []) {
        if (f && typeof f.action === 'string' && SAFE_PATH.test(f.action)) {
            out.add(f.action);
        }
    }
    const base = actionsRoute(bundle.site);
    if (base !== null && bundle.site.flows !== false && Array.isArray(bundle.site.actions)) {
        for (const a of bundle.site.actions as Array<Record<string, unknown>>) {
            if (a && a.enabled === true && typeof a.id === 'string' && /^[A-Za-z0-9_-]{1,32}$/.test(a.id) && typeof a.flowId === 'string' && a.flowId !== '') {
                out.add(`${base}/${a.id}`);
            }
        }
    }
    return [...out].sort();
}

/** The plan `checkBuiltScripts` takes for the page `pageId` of this bundle. */
export function siteBuiltPlan(bundle: SiteBundle, pageId: string): BuiltPagePlan {
    const tags = siteScriptTags(bundle.site, pageId);
    return { head: tags.head, bodyEnd: tags.bodyEnd, forms: siteFormTargets(bundle) };
}
