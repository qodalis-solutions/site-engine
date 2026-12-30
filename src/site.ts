import { catalog } from './catalog';
import { findH1Block, renderBlock } from './blocks';
import { itemParent, joinKey, pageHref, linkAttrs, resolveLink, toLink, imageHtml, raw, token, finalizeHtml } from './context';
import type { RenderCtx } from './context';
import { prepareBundle } from './bundle';
import { buildCss } from './css';
import type { StyleBag } from './css';
import { collectionInfo, markerJson, tokenizeDocument, tokenizeString } from './dynamic';
import { esc, safeAssetUrl } from './html';
import { siteTexts } from './i18n';
import { ENGLISH_MONTHS, fillTemplate } from './template';
import type { RowSource } from './template';
import { sha256Hex } from './sha256';
import type { BuildResult, BundlePage, DataRow, MenuItem, SiteBundle, SiteFile } from './types';
import { validateDocument } from './validate';
import { isObject } from './util';

const PAGE_PATH = /^(?:\/|\/[a-z0-9-]+(?:\/[a-z0-9-]+)*)$/;
const BLOCK_ORDER = [...catalog.blocks.map((b) => b.type), 'placeholder'];
const MENU_ICON =
    '<svg viewBox="0 0 24 24" width="24" height="24" fill="none" stroke="currentColor" stroke-width="2" ' +
    'stroke-linecap="round" aria-hidden="true" focusable="false"><path d="M4 7h16M4 12h16M4 17h16"/></svg>';

interface Rendered {
    page: BundlePage;
    /** The whole document, given the stylesheet's `<link>` or `<style>` element. */
    html: (stylesheet: string) => string;
    used: Set<string>;
    styles: StyleBag;
}

function absolute(bundle: SiteBundle, basePath: string, path: string): string {
    const base = bundle.site.baseUrl;
    if (!base) {
        return '';
    }
    return path === '/' ? (basePath ? base : base + '/') : base + path;
}

function menuItemsHtml(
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

function menuById(ctx: RenderCtx, id: string | null): MenuItem[] | null {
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

function headerHtml(ctx: RenderCtx): string {
    const site = ctx.bundle.site;
    const home = pageHref(ctx.basePath, '/');
    const logo = site.logoMediaId ? imageHtml(ctx, null, site.logoMediaId, { logo: true, alt: ctx.bundle.media[site.logoMediaId]?.alt || site.title }) : null;
    const brand = `<a class="qs-brand" href="${esc(home)}">${logo ?? esc(site.title || site.name)}</a>`;
    const items = menuById(ctx, site.headerMenuId);
    let nav = '';
    if (items) {
        const desktop = menuItemsHtml(ctx, items, 'desktop', site.headerMenuId as string);
        if (desktop) {
            const mobile = menuItemsHtml(ctx, items, 'mobile', site.headerMenuId as string);
            nav =
                `<nav class="qs-nav-desktop" aria-label="Main"><ul class="qs-menu">${desktop}</ul></nav>` +
                `<details class="qs-mobile"><summary><span class="qs-sr">Menu</span>${MENU_ICON}</summary>` +
                `<nav class="qs-mobile-panel" aria-label="Main"><ul class="qs-mobile-list">${mobile}</ul></nav></details>`;
        }
    }
    return `<header class="qs-header"><div class="qs-header-inner">${brand}${nav}</div></header>`;
}

function footerHtml(ctx: RenderCtx): string {
    const site = ctx.bundle.site;
    const items = menuById(ctx, site.footerMenuId);
    const list = items ? menuItemsHtml(ctx, items, 'footer', site.footerMenuId as string) : '';
    const text = typeof site.footerText === 'string' ? site.footerText.trim() : '';
    if (!list && !text) {
        return '';
    }
    return (
        '<footer class="qs-footer"><div class="qs-footer-inner">' +
        (list ? `<nav aria-label="Footer"><ul class="qs-footer-menu">${list}</ul></nav>` : '') +
        (text ? `<p class="qs-footer-text">${esc(text).replace(/\r?\n/g, '<br>')}</p>` : '') +
        '</div></footer>'
    );
}

function headHtml(ctx: RenderCtx, page: BundlePage, title: string, opts: { notFound?: boolean; itemKey?: string }, stylesheet: string): string {
    const { site } = ctx.bundle;
    const seo = isObject(page.seo) ? page.seo : ({} as BundlePage['seo']);
    const lang = /^[A-Za-z0-9-]{2,35}$/.test(site.language) ? site.language : 'en';
    const description = (typeof seo.description === 'string' && seo.description) || site.description || '';
    const base = opts.notFound ? '' : absolute(ctx.bundle, ctx.basePath, opts.itemKey ? itemParent(page.path) : page.path);
    const abs = base && opts.itemKey ? joinKey(base, opts.itemKey) : base;
    let canonical = '';
    if (!opts.notFound) {
        // An item page has one file for many rows: an author's canonical address would be every row's, so it is ignored.
        canonical = !opts.itemKey && typeof seo.canonicalUrl === 'string' && /^https?:\/\//i.test(seo.canonicalUrl) ? seo.canonicalUrl : abs;
    }
    const noindex = opts.notFound || seo.noindex === true || !site.indexable;
    const origin = /^(https?:\/\/[^/]+)/i.exec(site.baseUrl || '')?.[1] ?? '';
    const absUrl = (u: string): string => (u.charAt(0) === '/' ? (origin ? origin + u : '') : u);

    const lines = [
        '<!doctype html>',
        `<html lang="${esc(lang)}">`,
        '<head>',
        '<meta charset="utf-8">',
        '<meta name="viewport" content="width=device-width, initial-scale=1">',
        `<title>${esc(title)}</title>`,
    ];
    if (description) {
        lines.push(`<meta name="description" content="${esc(description)}">`);
    }
    if (canonical) {
        lines.push(`<link rel="canonical" href="${esc(canonical)}">`);
    }
    if (noindex) {
        lines.push('<meta name="robots" content="noindex">');
    }
    lines.push(`<meta property="og:title" content="${esc(title)}">`);
    if (description) {
        lines.push(`<meta property="og:description" content="${esc(description)}">`);
    }
    lines.push('<meta property="og:type" content="website">');
    if (canonical) {
        lines.push(`<meta property="og:url" content="${esc(canonical)}">`);
    }
    const ogId = seo.ogImageMediaId;
    const ogUrl = ogId && ctx.bundle.media[ogId] ? safeAssetUrl(ctx.bundle.media[ogId].url) : null;
    if (ogUrl && absUrl(ogUrl)) {
        lines.push(`<meta property="og:image" content="${esc(absUrl(ogUrl))}">`);
    }
    const fav = site.faviconMediaId ? ctx.bundle.media[site.faviconMediaId] : undefined;
    const favUrl = fav ? safeAssetUrl(fav.url) : null;
    if (favUrl) {
        lines.push(`<link rel="icon" href="${esc(favUrl)}">`);
    }
    lines.push(stylesheet, '</head>');
    return `${lines.join('\n')}\n`;
}

function bodyHtml(bodyClass: string, header: string, main: string, footer: string): string {
    const parts = ['<a class="qs-skip" href="#main">Skip to content</a>', header, main, footer].filter((p) => p !== '');
    return `<body class="${bodyClass}">\n${parts.join('\n')}\n</body>\n</html>\n`;
}

function makeCtx(bundle: SiteBundle, page: BundlePage, preview: boolean, warnings: string[], pagesById: Map<string, BundlePage>): RenderCtx {
    return {
        bundle,
        page,
        preview,
        warnings,
        pagesById,
        formsById: new Map((Array.isArray(bundle.forms) ? bundle.forms : []).filter(isObject).map((f) => [f.id, f])),
        defs: new Map(catalog.blocks.map((b) => [b.type, b])),
        usedTypes: new Set(),
        styleUsed: new Set(),
        styleMedia: new Set(),
        stylePalette: new Set(),
        basePath: bundle.site.basePath,
        firstImage: true,
        h1Block: null,
        raws: [],
        rawIndex: new Map(),
        item: null,
    };
}

function renderPage(
    bundle: SiteBundle,
    page: BundlePage,
    preview: boolean,
    warnings: string[],
    pagesById: Map<string, BundlePage>,
): Rendered {
    const ctx = makeCtx(bundle, page, preview, warnings, pagesById);
    const itemId = page.kind === 'item' && page.itemCollection ? page.itemCollection : null;
    const itemInfo = itemId ? collectionInfo(bundle.collections, itemId) : null;
    ctx.item = itemId && itemInfo ? { id: itemId, info: itemInfo } : null;
    for (const e of validateDocument(page.document, catalog, undefined, { kind: page.kind, itemCollection: page.itemCollection })) {
        warnings.push(`Page ${page.path}: ${e.path || '(document)'}: ${e.code}: ${e.message}`);
    }
    const source = isObject(page.document) ? page.document : { version: 1 as const, blocks: [] };
    const doc = ctx.item ? tokenizeDocument(source, ctx.defs, ctx) : source;
    const blocks = Array.isArray(doc.blocks) ? doc.blocks : [];
    ctx.h1Block = findH1Block(blocks);
    const isHome = page.id === bundle.site.homePageId;
    const siteTitle = bundle.site.title || bundle.site.name;
    const rawSeo = isObject(page.seo) ? page.seo : ({} as BundlePage['seo']);
    const seoTitle = typeof rawSeo.title === 'string' ? (ctx.item ? tokenizeString(rawSeo.title, ctx) : rawSeo.title) : '';
    if (ctx.item) {
        page = {
            ...page,
            seo: { ...rawSeo, description: typeof rawSeo.description === 'string' ? tokenizeString(rawSeo.description, ctx) : '' },
        };
    }
    const title = seoTitle || (isHome || !page.title ? siteTitle : `${page.title} · ${siteTitle}`);

    const layout = page.layout === 'narrow' || page.layout === 'landing' ? page.layout : 'default';
    const header = layout === 'landing' ? '' : headerHtml(ctx);
    const main =
        `<main id="main" class="qs-main${layout === 'narrow' ? ' qs-main-narrow' : ''}">` +
        (ctx.h1Block ? '' : `<h1 class="qs-sr">${esc((ctx.item && seoTitle) || page.title || siteTitle)}</h1>`) +
        blocks.map((b) => renderBlock(b, ctx, false, 1)).join('') +
        '</main>';
    const footer = layout === 'landing' ? '' : footerHtml(ctx);
    const itemKey = ctx.item && ctx.item.info.keyField ? token(ctx, ctx.item.info.keyField, 'seg') : undefined;
    return {
        page,
        used: ctx.usedTypes,
        styles: { used: ctx.styleUsed, media: ctx.styleMedia },
        html: (stylesheet) =>
            finalizeHtml(
                (ctx.item ? raw(ctx, `<!--qs:item ${markerJson({ collection: ctx.item.id, months: siteTexts(bundle.site.language).months })}-->`) : '') +
                    headHtml(ctx, page, title, { itemKey }, raw(ctx, stylesheet)) +
                    bodyHtml(`qs-page-${layout}`, header, main, footer),
                ctx,
            ),
    };
}

function renderNotFound(bundle: SiteBundle, warnings: string[], pagesById: Map<string, BundlePage>): Rendered {
    const home = [...pagesById.values()].find((p) => p.id === bundle.site.homePageId);
    const page: BundlePage = {
        id: '',
        path: '/404',
        title: 'Page not found',
        layout: 'default',
        document: { version: 1, blocks: [] },
        seo: { title: '', description: '', ogImageMediaId: null, canonicalUrl: '', noindex: true },
        inSitemap: false,
        updatedAt: '',
    };
    const ctx = makeCtx(bundle, page, false, warnings, pagesById);
    const siteTitle = bundle.site.title || bundle.site.name;
    const homeHref = pageHref(ctx.basePath, home ? home.path : '/');
    const main =
        '<main id="main" class="qs-main"><section class="qs-b qs-notfound qs-top">' +
        '<h1>Page not found</h1><p>The page you are looking for does not exist or has moved.</p>' +
        `<p><a class="qs-btn qs-btn-primary" href="${esc(homeHref)}">Back to the home page</a></p></section></main>`;
    return {
        page,
        used: new Set(),
        styles: { used: new Set(), media: new Set() },
        html: (stylesheet) =>
            finalizeHtml(
                headHtml(ctx, page, `Page not found · ${siteTitle}`, { notFound: true }, raw(ctx, stylesheet)) +
                    bodyHtml('qs-page-default', headerHtml(ctx), main, footerHtml(ctx)),
                ctx,
            ),
    };
}

function collectPages(bundle: SiteBundle, warnings: string[]): BundlePage[] {
    const seen = new Set<string>();
    const pages: BundlePage[] = [];
    for (const p of bundle.pages) {
        if (!isObject(p) || typeof p.path !== 'string' || typeof p.id !== 'string') {
            warnings.push('A page without an id and a path is skipped');
        } else if (!PAGE_PATH.test(p.path) || p.path === '/404' || /^\/assets(\/|$)/.test(p.path)) {
            warnings.push(`Page ${p.path} has a path the site cannot serve and is skipped`);
        } else if (seen.has(p.path)) {
            warnings.push(`Page ${p.path} appears twice; the later one is skipped`);
        } else if (p.kind === 'item' && (p.path === '/' || p.id === bundle.site.homePageId)) {
            warnings.push(`Page ${p.path} is an item page and cannot be the home page: it is skipped`);
        } else if (p.kind === 'item' && !collectionInfo(bundle.collections, p.itemCollection)?.keyField) {
            warnings.push(`Page ${p.path} is an item page of a collection that is not in the site or has no key field: it is skipped`);
        } else {
            seen.add(p.path);
            pages.push(p);
        }
    }
    const parents = new Map<string, string>();
    for (const p of pages) {
        if (p.kind === 'item') {
            const parent = itemParent(p.path);
            const other = parents.get(parent);
            if (other !== undefined) {
                throw new Error(`site-engine: the item pages ${other} and ${p.path} have the same parent ${parent}: their rows would share one address`);
            }
            parents.set(parent, p.path);
        }
    }
    return pages.sort((a, b) => (a.path < b.path ? -1 : a.path > b.path ? 1 : 0));
}

/** XML text; `{` is a character reference too, so the text can never hold a template token. */
function xml(s: string): string {
    return esc(s).replace(/\{/g, '&#123;');
}

/** Renders the whole site to files (see the README for the list). Deterministic: same bundle, same bytes. */
export function buildSite(input: SiteBundle): BuildResult {
    const { bundle, warnings } = prepareBundle(input);
    const basePath = bundle.site.basePath;
    const pages = collectPages(bundle, warnings);
    const pagesById = new Map(pages.map((p) => [p.id, p]));
    const rendered = pages.map((p) => renderPage(bundle, p, false, warnings, pagesById));
    const notFound = renderNotFound(bundle, warnings, pagesById);

    const used = new Set<string>();
    const styles: StyleBag = { used: new Set(), media: new Set() };
    rendered.forEach((r) => {
        r.used.forEach((t) => used.add(t));
        r.styles.used.forEach((c) => styles.used.add(c));
        r.styles.media.forEach((m) => styles.media.add(m));
    });
    const css = buildCss(bundle.site.theme, used, BLOCK_ORDER, styles, bundle.media);
    const cssPath = `/assets/site.${sha256Hex(css).slice(0, 12)}.css`;
    const link = `<link rel="stylesheet" href="${esc(basePath + cssPath)}">`;

    const files: SiteFile[] = rendered.map((r) => ({
        // An item page has no file of its own and is addressed under its parent: its file is `<parent>/[key]`, filled for every row.
        path: r.page.kind === 'item' ? joinKey(itemParent(r.page.path), '[key]') : r.page.path,
        contentType: 'text/html',
        content: r.html(link),
    }));
    files.push({ path: '/404', contentType: 'text/html', content: notFound.html(link), status: 404 });

    const baseUrl = bundle.site.baseUrl;
    if (baseUrl) {
        const entries = pages.filter((p) => p.inSitemap === true && !(isObject(p.seo) && p.seo.noindex === true));
        const urls = entries
            .map((p) => {
                if (p.kind === 'item') {
                    const info = collectionInfo(bundle.collections, p.itemCollection);
                    const region = markerJson({ collection: p.itemCollection, filters: [], sort: null, size: 1000, paged: false, months: ENGLISH_MONTHS, unavailable: '' });
                    return (
                        `<!--qs:list ${region}--><!--qs:each--><url><loc>${joinKey(xml(absolute(bundle, basePath, itemParent(p.path))), `{{${info?.keyField}|seg}}`)}</loc></url>` +
                        '<!--/qs:each--><!--/qs:list-->'
                    );
                }
                return (
                    `<url><loc>${xml(absolute(bundle, basePath, p.path))}</loc>` +
                    (p.updatedAt ? `<lastmod>${xml(p.updatedAt)}</lastmod>` : '') +
                    '</url>'
                );
            })
            .join('\n');
        files.push({
            path: '/sitemap.xml',
            contentType: 'application/xml',
            content: `<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n${urls}${urls ? '\n' : ''}</urlset>\n`,
        });
    } else if (bundle.site.indexable) {
        warnings.push('The site has no baseUrl: sitemap.xml is left out');
    }
    let robots = `User-agent: *\n${bundle.site.indexable ? 'Allow: /' : 'Disallow: /'}\n`;
    if (baseUrl) {
        robots += `Sitemap: ${baseUrl}/sitemap.xml\n`;
    }
    files.push({ path: '/robots.txt', contentType: 'text/plain', content: robots });
    files.push({ path: cssPath, contentType: 'text/css', content: css });

    return { files, routes: pages.map((p) => ({ pageId: p.id, path: p.kind === 'item' ? joinKey(itemParent(p.path), '[key]') : p.path })), warnings: [...new Set(warnings)] };
}

export interface PreviewOptions {
    /** Sample rows by collection id (`<source>/<collection>`): the regions of the page are filled with them, an item page shows the first row. Without rows for a collection its regions show the "not available" text. */
    data?: Record<string, DataRow[]>;
}

/** One HTML document for the page: stylesheet inline, `data-block-id` on every block's root element, regions filled with `options.data`. */
export function renderPreview(input: SiteBundle, pageId: string, options: PreviewOptions = {}): string {
    const { bundle } = prepareBundle(input);
    const page = bundle.pages.find((p) => p.id === pageId);
    if (!page) {
        throw new Error(`The bundle has no page ${pageId}.`);
    }
    const pagesById = new Map(bundle.pages.map((p) => [p.id, p]));
    const r = renderPage(bundle, page, true, [], pagesById);
    const css = buildCss(bundle.site.theme, r.used, BLOCK_ORDER, r.styles, bundle.media);
    const html = r.html(`<style>\n${css}</style>`);
    const data = isObject(options.data) ? options.data : {};
    const known = (id: string): boolean => Object.prototype.hasOwnProperty.call(data, id);
    const rows: RowSource = (id) => {
        const info = collectionInfo(bundle.collections, id);
        return info && known(id) && Array.isArray(data[id]) ? { rows: data[id], fields: info.fields.map((f) => f.name) } : null;
    };
    const itemRows = page.kind === 'item' && page.itemCollection && known(page.itemCollection) ? data[page.itemCollection] : [];
    return fillTemplate(html, { rows, row: Array.isArray(itemRows) && itemRows.length > 0 ? itemRows[0] : null, page: 1, url: pageHref(bundle.site.basePath, page.kind === 'item' ? itemParent(page.path) : page.path) });
}
