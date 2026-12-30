// The menus of a site as HTML: the desktop bar with sub menus, the phone panel and the footer list.
import { linkAttrs, pageHref, resolveLink, toLink } from './context';
import type { RenderCtx } from './context';
import { esc } from './html';
import type { MenuItem } from './types';
import { isObject } from './util';

export const MENU_ICON =
    '<svg viewBox="0 0 24 24" width="24" height="24" fill="none" stroke="currentColor" stroke-width="2" ' +
    'stroke-linecap="round" aria-hidden="true" focusable="false"><path d="M4 7h16M4 12h16M4 17h16"/></svg>';

export function menuItemsHtml(
    ctx: RenderCtx,
    items: MenuItem[],
    kind: 'desktop' | 'mobile' | 'footer',
    menuId: string,
    nestedLevel = false,
): string {
    const here = pageHref(ctx.basePath, ctx.page.path);
    let out = '';
    for (const item of Array.isArray(items) ? items.filter(isObject) : []) {
        const label = typeof item.label === 'string' ? item.label : '';
        const link = toLink(item.link);
        const resolved = resolveLink(ctx, link);
        if (!label || !resolved) {
            if (label) {
                ctx.warnings.push(`Menu ${menuId}: "${label}" is left out (its page is not in the site)`);
            }
            continue;
        }
        const current = resolved.href === here ? ' aria-current="page"' : '';
        const a = `<a${linkAttrs(resolved, item.newTab === true)}${current}>${esc(label)}</a>`;
        const kids =
            !nestedLevel && Array.isArray(item.children) && item.children.length > 0
                ? menuItemsHtml(ctx, item.children, kind === 'footer' ? 'footer' : kind, menuId, true)
                : '';
        if (kind === 'footer') {
            out += `<li>${a}</li>${kids ? kids : ''}`;
        } else if (kind === 'mobile') {
            out += `<li>${a}${kids ? `<ul class="qs-mobile-list">${kids}</ul>` : ''}</li>`;
        } else {
            out += kids
                ? `<li class="qs-has-sub">${a}<ul class="qs-sub">${kids}</ul></li>`
                : `<li>${a}</li>`;
        }
    }
    return out;
}

export function menuById(ctx: RenderCtx, id: string | null): MenuItem[] | null {
    if (!id) {
        return null;
    }
    const m = Array.isArray(ctx.bundle.menus) ? ctx.bundle.menus.find((x) => x && x.id === id) : undefined;
    if (!m) {
        ctx.warnings.push(`Menu ${id} is not in the bundle`);
        return null;
    }
    return Array.isArray(m.items) ? m.items : [];
}


export type MenuLayout = 'bar' | 'vertical' | 'inline';

/**
 * A menu as navigation HTML, or '' when no item can be shown. `bar`: the desktop list with its sub menus and, below 960 px, a
 * button that opens the same links; `vertical`: one list with the sub menus under their parent; `inline`: the links in a
 * row (the footer style).
 */
export function menuHtml(ctx: RenderCtx, menuId: string, layout: MenuLayout): string {
    const items = menuById(ctx, menuId);
    if (!items) {
        return '';
    }
    if (layout === 'inline') {
        const list = menuItemsHtml(ctx, items, 'footer', menuId);
        return list ? `<nav aria-label="Footer"><ul class="qs-footer-menu">${list}</ul></nav>` : '';
    }
    if (layout === 'vertical') {
        const list = menuItemsHtml(ctx, items, 'mobile', menuId);
        return list ? `<nav aria-label="Menu"><ul class="qs-mobile-list qs-menu-vertical">${list}</ul></nav>` : '';
    }
    const desktop = menuItemsHtml(ctx, items, 'desktop', menuId);
    if (!desktop) {
        return '';
    }
    const mobile = menuItemsHtml(ctx, items, 'mobile', menuId);
    return (
        `<nav class="qs-nav-desktop" aria-label="Main"><ul class="qs-menu">${desktop}</ul></nav>` +
        `<details class="qs-mobile"><summary><span class="qs-sr">Menu</span>${MENU_ICON}</summary>` +
        `<nav class="qs-mobile-panel" aria-label="Main"><ul class="qs-mobile-list">${mobile}</ul></nav></details>`
    );
}
