import { catalog } from './catalog';
import { findH1Block, renderBlock } from './blocks';
import { firstCheckOfPart, warnOnce, itemParent, joinKey, pageHref, linkAttrs, resolveLink, toLink, imageHtml, raw, token, finalizeHtml } from './context';
import type { RenderCtx } from './context';
import { prepareBundle } from './bundle';
import { buildCss } from './css';
import type { StyleBag } from './css';
import { menuHtml } from './menu';
import { collectionInfo, markerJson, tokenizeDocument, tokenizeString } from './dynamic';
import { esc, safeAssetUrl } from './html';
import { siteTexts } from './i18n';
import { ENGLISH_MONTHS, fillTemplate } from './template';
import type { FillContext, RowSource } from './template';
import { sha256Hex } from './sha256';
import type { BlockNode, BuildResult, BundlePage, BundlePart, DataRow, SiteBundle, SiteFile } from './types';
import { validateDocument } from './validate';
import { HASH_LENGTH, ThemeView } from './theme-view';
import { usableSiteTexts } from './site-texts';
import { usableSiteActions } from './site-actions';
import { FORMS_SCRIPT_ADDRESS, FORMS_SCRIPT_BODY, planSiteScripts } from './site-scripts';
import { siteFormTargets, type BuiltPagePlan } from './built-plan';
import type { AssetResolver } from './theme-view';
import { isObject } from './util';
import { scanBuilt } from './script-forms';
import { startPageBudget } from './block-template';

const PAGE_PATH = /^(?:\/|\/[a-z0-9-]+(?:\/[a-z0-9-]+)*)$/;
const views = new WeakMap<SiteBundle, ThemeView>();
/** The theme and packs of a prepared bundle (made once per build or preview). */
function viewOf(bundle: SiteBundle): ThemeView {
    let v = views.get(bundle);
    if (!v) {
        v = new ThemeView(bundle);
        views.set(bundle, v);
    }
    return v;
}
const BLOCK_ORDER = [...catalog.blocks.map((b) => b.type), 'placeholder'];
interface Rendered {
    page: BundlePage;
    /** The whole document, given the stylesheet's `<link>` or `<style>` element. */
    html: (stylesheet: string) => string;
    /** Preview only: the HTML of the block asked for with `capture`, null when the page has no such block. */
    captured?: string | null;
    used: Set<string>;
    /** The names of the site's texts this page uses. */
    texts: Set<string>;
    styles: StyleBag;
}

/** Defence in depth: a page of a site with a theme or packs is scanned once more, whole, when it is written. */
function assertPageSafe(label: string, html: string, allowed: string[], strict: boolean, plan: BuiltPagePlan): void {
    const r = scanBuilt(html, allowed, strict, plan);
    if (!r.ok) {
        throw new Error(`built_page_unsafe: the page ${label} holds markup that is not safe to publish (${r.code}: ${r.message})`);
    }
}

function absolute(bundle: SiteBundle, basePath: string, path: string): string {
    const base = bundle.site.baseUrl;
    if (!base) {
        return '';
    }
    return path === '/' ? (basePath ? base : base + '/') : base + path;
}

/** Escapes everything that is punctuation in Markdown, and turns line breaks into hard breaks: the footer text as a rich text body. */
function plainAsMarkdown(text: string): string {
    return text.replace(/[!-/:-@[-`{-~]/g, '\\$&').replace(/\r?\n/g, '\\\n');
}

type Chrome = { part: BundlePart } | { builtin: true } | null;

/** What a page shows as its header or footer: its own part, the site's, the built-in one, or nothing. */
function chromeChoice(ctx: RenderCtx, kind: 'header' | 'footer'): Chrome {
    const page = ctx.page;
    if (page.layout === 'landing') {
        return null;
    }
    const own = page[kind];
    if (own === 'none') {
        return null;
    }
    const wanted = typeof own === 'string' && own !== '' && own !== 'default' ? own : ctx.bundle.site[kind];
    if (typeof wanted === 'string' && wanted !== '') {
        const part = ctx.partsById.get(wanted);
        if (part && part.kind === kind && isObject(part.document) && Array.isArray(part.document.blocks)) {
            return { part };
        }
        warnOnce(ctx, `The ${kind} "${wanted}" is not a ${kind} part of the site: the built-in ${kind} is used`);
    }
    return { builtin: true };
}

/** The built-in header: the logo and the header menu, on one line. */
function builtinHeader(ctx: RenderCtx): BlockNode[] {
    const menu = ctx.bundle.site.headerMenuId;
    return [
        {
            id: 'builtin-header',
            type: 'container',
            settings: { direction: 'row', align: 'center', justify: 'between', wrap: false },
            children: [
                { id: 'builtin-header-logo', type: 'logo', settings: {} },
                ...(menu ? [{ id: 'builtin-header-menu', type: 'menu', settings: { menu, layout: 'bar', align: 'right' } }] : []),
            ],
        },
    ];
}

/** The built-in footer: the footer menu and the footer text; no blocks when there is neither. */
function builtinFooter(ctx: RenderCtx): BlockNode[] {
    const site = ctx.bundle.site;
    const text = typeof site.footerText === 'string' ? site.footerText.trim() : '';
    const before = ctx.warnings.length;
    const names = new Map(ctx.navNames);
    const hasMenu = !!site.footerMenuId && menuHtml(ctx, site.footerMenuId, 'inline') !== '';
    ctx.navNames = names;
    ctx.warnings.length = before;
    const children: BlockNode[] = [];
    const title = typeof site.title === 'string' ? site.title.trim() : '';
    if (title && (hasMenu || text)) {
        children.push({ id: 'builtin-footer-title', type: 'richText', settings: { body: `**${plainAsMarkdown(title)}**` } });
    }
    if (hasMenu) {
        children.push({ id: 'builtin-footer-menu', type: 'menu', settings: { menu: site.footerMenuId, layout: 'inline' } });
    }
    if (text) {
        children.push({ id: 'builtin-footer-text', type: 'richText', settings: { body: plainAsMarkdown(text) } });
    }
    return children.length
        ? [{ id: 'builtin-footer', type: 'container', settings: { direction: 'column', align: 'stretch', justify: 'start', wrap: false }, children }]
        : [];
}

/** The header or footer element of a page ('' when the page has none). */
function chromeHtml(ctx: RenderCtx, kind: 'header' | 'footer'): string {
    const choice = chromeChoice(ctx, kind);
    if (!choice) {
        return '';
    }
    const part = 'part' in choice ? choice.part : null;
    const blocks = part ? (part.document.blocks as BlockNode[]) : kind === 'header' ? builtinHeader(ctx) : builtinFooter(ctx);
    if (part && firstCheckOfPart(ctx, part.id)) {
        for (const e of validateDocument(part.document, ctx.view.catalog, undefined, { part: part.kind })) {
            ctx.warnings.push(`Part ${part.id}: ${e.path || '(document)'}: ${e.code}: ${e.message}`);
        }
    }
    const savedScope = ctx.scope;
    const savedFirst = ctx.firstImage;
    ctx.scope = kind === 'header' ? 'h' : 'f';
    ctx.chrome = kind;
    ctx.part = 'shared';
    ctx.partId = part ? part.id : null;
    ctx.firstImage = false;
    ctx.builtin = !part;
    const inner = blocks.map((b) => renderBlock(b, ctx, false, 1)).join('');
    ctx.scope = savedScope;
    ctx.part = null;
    ctx.partId = null;
    ctx.chrome = null;
    ctx.builtin = false;
    ctx.firstImage = savedFirst;
    if (inner === '') {
        return '';
    }
    const mark = ctx.preview ? ` data-qs-part="${part ? esc(part.id) : 'builtin-' + kind}"` : '';
    return `<${kind} class="qs-${kind}"${mark}>${inner}</${kind}>`;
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
    const view = viewOf(bundle);
    return {
        view,
        bundle,
        page,
        preview,
        warnings,
        pagesById,
        partsById: new Map((Array.isArray(bundle.parts) ? bundle.parts : []).filter(isObject).map((p) => [p.id, p])),
        scope: '',
        scopeCounter: 0,
        rendered: 0,
        chrome: null,
        navNames: new Map(),
        carousels: 0,
        budgetWarned: false,
        bytes: 0,
        part: null,
        builtin: false,
        sharedUses: new Map(),
        capture: null,
        captured: null,
        partId: null,
        formsById: new Map((Array.isArray(bundle.forms) ? bundle.forms : []).filter(isObject).map((f) => [f.id, f])),
        texts: usableSiteTexts(bundle.site.texts).texts,
        textsUsed: new Set(),
        actionsById: new Map(usableSiteActions(bundle.site.actions).actions.map((a) => [a.id, a])),
        defs: new Map(view.catalog.blocks.map((b) => [b.type, b])),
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
    capture: { id: string; partId: string | null } | null = null,
): Rendered {
    const ctx = makeCtx(bundle, page, preview, warnings, pagesById);
    // the render budget of own blocks is per page (header and footer are rendered with it)
    startPageBudget(ctx.view.budget);
    ctx.capture = capture;
    const itemId = page.kind === 'item' && page.itemCollection ? page.itemCollection : null;
    const itemInfo = itemId ? collectionInfo(bundle.collections, itemId) : null;
    ctx.item = itemId && itemInfo ? { id: itemId, info: itemInfo } : null;
    for (const e of validateDocument(page.document, ctx.view.catalog, undefined, { kind: page.kind, itemCollection: page.itemCollection })) {
        warnings.push(`Page ${page.path}: ${e.path || '(document)'}: ${e.code}: ${e.message}`);
    }
    const source = isObject(page.document) ? page.document : { version: 1 as const, blocks: [] };
    const doc = ctx.item ? tokenizeDocument(source, ctx.defs, ctx) : source;
    const blocks = Array.isArray(doc.blocks) ? doc.blocks : [];
    ctx.h1Block = findH1Block(blocks, ctx.texts);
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
    const header = chromeHtml(ctx, 'header');
    const main =
        `<main id="main" class="qs-main${layout === 'narrow' ? ' qs-main-narrow' : ''}">` +
        (ctx.h1Block ? '' : `<h1 class="qs-sr">${esc((ctx.item && seoTitle) || page.title || siteTitle)}</h1>`) +
        blocks.map((b) => renderBlock(b, ctx, false, 1)).join('') +
        '</main>';
    const footer = chromeHtml(ctx, 'footer');
    const itemKey = ctx.item && ctx.item.info.keyField ? token(ctx, ctx.item.info.keyField, 'seg') : undefined;
    return {
        page,
        captured:
            ctx.captured === null
                ? null
                : finalizeHtml((ctx.item ? raw(ctx, `<!--qs:item ${markerJson({ collection: ctx.item.id, months: siteTexts(bundle.site.language).months })}-->`) : '') + ctx.captured, ctx),
        used: ctx.usedTypes,
        texts: ctx.textsUsed,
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
    startPageBudget(ctx.view.budget);
    const siteTitle = bundle.site.title || bundle.site.name;
    const homeHref = pageHref(ctx.basePath, home ? home.path : '/');
    const main =
        '<main id="main" class="qs-main"><section class="qs-b qs-notfound qs-top">' +
        '<h1>Page not found</h1><p>The page you are looking for does not exist or has moved.</p>' +
        `<p><a class="qs-btn qs-btn-primary" href="${esc(homeHref)}">Back to the home page</a></p></section></main>`;
    // the header and footer are rendered now, so the block types and style classes they use reach the stylesheet like any page's
    const header = chromeHtml(ctx, 'header');
    const footer = chromeHtml(ctx, 'footer');
    return {
        page,
        used: ctx.usedTypes,
        texts: ctx.textsUsed,
        styles: { used: ctx.styleUsed, media: ctx.styleMedia },
        html: (stylesheet) =>
            finalizeHtml(headHtml(ctx, page, `Page not found · ${siteTitle}`, { notFound: true }, raw(ctx, stylesheet)) + bodyHtml('qs-page-default', header, main, footer), ctx),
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
    const view = new ThemeView(bundle, { kind: 'build' });
    views.set(bundle, view);
    const basePath = bundle.site.basePath;
    const pages = collectPages(bundle, warnings);
    const pagesById = new Map(pages.map((p) => [p.id, p]));
    const rendered = pages.map((p) => renderPage(bundle, p, false, warnings, pagesById));
    const notFound = renderNotFound(bundle, warnings, pagesById);

    const used = new Set<string>();
    const styles: StyleBag = { used: new Set(), media: new Set() };
    [...rendered, notFound].forEach((r) => {
        r.used.forEach((t) => used.add(t));
        r.styles.used.forEach((c) => styles.used.add(c));
        r.styles.media.forEach((m) => styles.media.add(m));
    });
    // one stylesheet for the site: the engine's rules, then the theme's, then the CSS of every pack a page uses
    const packs = view.packsUsed(used);
    const css = buildCss(bundle.site.theme, used, BLOCK_ORDER, styles, bundle.media) + view.themeCss();
    const cssPath = `/assets/site.${sha256Hex(css).slice(0, 12)}.css`;
    const link = `<link rel="stylesheet" href="${esc(basePath + cssPath)}">`;
    // the CSS of a pack is a file of its own (`/assets/pack.<id>.<hash>.css`), linked only by the pages that use one of its blocks
    const packFiles: SiteFile[] = [];
    const packLinks = new Map<string, string>();
    for (const id of [...packs].sort()) {
        const packCss = view.packCss([id]);
        if (packCss !== '') {
            const path = `/assets/pack.${id}.${sha256Hex(packCss).slice(0, HASH_LENGTH)}.css`;
            packFiles.push({ path, contentType: 'text/css', content: packCss });
            packLinks.set(id, `<link rel="stylesheet" href="${esc(basePath + path)}">`);
        }
    }
    // the scripts of the theme go on every page, those of a pack only on the pages that use one of its blocks
    // the scripts of the site's own list come after those of the theme and the packs, each at its placement
    const plan = planSiteScripts(bundle.site.scripts, basePath, bundle.site.language, bundle.site.consent, bundle.site.id);
    const head = (r: Rendered): string => {
        const usedPacks = view.packsUsed(r.used);
        return [link, ...[...usedPacks].sort().flatMap((id) => packLinks.get(id) ?? []), ...view.scriptTags(usedPacks), ...plan.tags(r.page.id, 'head')].join('\n');
    };
    if (bundle.theme && bundle.theme.js.length > 0) {
        for (const type of used) {
            const def = view.own.get(type)?.def;
            if (def?.needsStorage && def.source?.kind === 'pack') {
                warnings.push(`needs_storage: the block ${type} of the plugin ${def.source.id} keeps data in the browser, but the pages of this site run the scripts of the theme ${bundle.theme.id} in a sandbox, where cookies and localStorage do not work`);
            }
        }
    }

    const formTargets = siteFormTargets(bundle);
    let formsUsed = false;
    const pageFile = (r: Rendered, path: string): string => {
        let content = r.html(head(r));
        const tags = plan.pageTags(r.page.id);
        const usesForms = content.includes('<form class="qs-action" ');
        formsUsed = formsUsed || usesForms;
        const end = usesForms ? tags.bodyEnd : tags.bodyEnd.slice(1);
        if (end.length > 0) {
            const at = content.lastIndexOf('</body>');
            content = content.slice(0, at) + end.join('\n') + '\n' + content.slice(at);
        }
        assertPageSafe(path, content, view.scriptAddresses(view.packsUsed(r.used)), true, { head: tags.head, bodyEnd: tags.bodyEnd, forms: formTargets });
        return content;
    };
    const files: SiteFile[] = rendered.map((r) => {
        // An item page has no file of its own and is addressed under its parent: its file is `<parent>/[key]`, filled for every row.
        const path = r.page.kind === 'item' ? joinKey(itemParent(r.page.path), '[key]') : r.page.path;
        return { path, contentType: 'text/html', content: pageFile(r, path) };
    });
    files.push({ path: '/404', contentType: 'text/html', content: pageFile(notFound, '/404'), status: 404 });

    const textsUsed: Record<string, string[]> = {};
    for (const r of [...rendered, notFound]) {
        if (r.texts.size > 0) {
            Object.defineProperty(textsUsed, r.page.id, { value: [...r.texts].sort(), enumerable: true, writable: true, configurable: true });
        }
    }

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
    files.push(...packFiles, ...plan.files);
    if (formsUsed) {
        files.push({ path: FORMS_SCRIPT_ADDRESS, contentType: 'text/javascript', content: FORMS_SCRIPT_BODY });
    }
    files.push(...view.files());
    warnings.push(...view.warnings);

    return { files, routes: pages.map((p) => ({ pageId: p.id, path: p.kind === 'item' ? joinKey(itemParent(p.path), '[key]') : p.path })), warnings: [...new Set(warnings)], scriptHosts: plan.hosts, textsUsed };
}

export interface PreviewOptions {
    /** The address of a file of the theme or of a pack (an image, a font, a script). Without it images and fonts travel inside the page as data: addresses and scripts are left out. */
    assets?: AssetResolver;
    /** Sample rows by collection id (`<source>/<collection>`): the regions of the page are filled with them, an item page shows the first row. Without rows for a collection its regions show the "not available" text. */
    data?: Record<string, DataRow[]>;
}

/** The sample rows and the item row of a preview. */
function previewSources(bundle: SiteBundle, page: BundlePage, options: PreviewOptions): FillContext {
    const data = isObject(options.data) ? options.data : {};
    const known = (id: string): boolean => Object.prototype.hasOwnProperty.call(data, id);
    const rows: RowSource = (id) => {
        const info = collectionInfo(bundle.collections, id);
        return info && known(id) && Array.isArray(data[id]) ? { rows: data[id], fields: info.fields.map((f) => f.name) } : null;
    };
    const itemRows = page.kind === 'item' && page.itemCollection && known(page.itemCollection) ? data[page.itemCollection] : [];
    return { rows, row: Array.isArray(itemRows) && itemRows.length > 0 ? itemRows[0] : null, page: 1, url: pageHref(bundle.site.basePath, page.kind === 'item' ? itemParent(page.path) : page.path) };
}

function previewPage(input: SiteBundle, pageId: string, capture: { id: string; partId: string | null } | null, assets?: AssetResolver): { bundle: SiteBundle; page: BundlePage; rendered: Rendered; view: ThemeView } {
    const { bundle } = prepareBundle(input);
    const view = new ThemeView(bundle, { kind: 'preview', resolve: assets });
    views.set(bundle, view);
    const page = bundle.pages.find((p) => p.id === pageId);
    if (!page) {
        throw new Error(`The bundle has no page ${pageId}.`);
    }
    const pagesById = new Map(bundle.pages.map((p) => [p.id, p]));
    return { bundle, page, rendered: renderPage(bundle, page, true, [], pagesById, capture), view };
}

/**
 * One HTML document for the page: stylesheet inline, `data-block-id` on every block's root element (also inside parts, with
 * `data-qs-part` on the root of a part), `data-qs-field` and `data-qs-media` on the elements that show a setting, regions
 * filled with `options.data`.
 */
export function renderPreview(input: SiteBundle, pageId: string, options: PreviewOptions = {}): string {
    return renderPreviewDocument(input, pageId, options).html;
}

/**
 * `renderPreview` and what the Console must apply to the frame that shows it:
 *
 *  - `sandbox`: the value of the `sandbox` attribute of the `<iframe>`. `'allow-scripts'` when the page carries a script of the theme
 *    or of a pack, `''` (everything sandboxed) when it carries none. The frame is `<iframe sandbox="<this value>" srcdoc=...>` or a
 *    blob URL; NEVER add `allow-same-origin` and never use a same-origin `src`: a theme script would then run on the Console's
 *    origin and could read its storage and call its API. A `<meta>` policy cannot sandbox (browsers ignore `sandbox` there), so
 *    the attribute is the only way and the policy below does not repeat it.
 *  - `csp`: the `Content-Security-Policy` (as a header, or in the `<meta>` of a `srcdoc` frame, which cannot carry `frame-ancestors`):
 *    styles are inline, scripts load only from the exact addresses `options.assets` gave, fonts and media only from the origins of
 *    those addresses, no request is made by script, no form is sent, no `<base>`. When scripts run, images, fonts and media do not
 *    come from arbitrary `https:` hosts either (a script could send data out in an image address).
 */
export function renderPreviewDocument(input: SiteBundle, pageId: string, options: PreviewOptions = {}): { html: string; csp: string; sandbox: string } {
    const { bundle, page, rendered: r, view } = previewPage(input, pageId, null, options.assets);
    const packs = view.packsUsed(r.used);
    const css = buildCss(bundle.site.theme, r.used, BLOCK_ORDER, r.styles, bundle.media) + view.themeCss() + view.packCss(packs);
    const entries = view.scriptEntries(packs);
    const html = fillTemplate(r.html([`<style>\n${inlineCss(css)}</style>`, ...entries.map((e) => e.tag)].join('\n')), previewSources(bundle, page, options));
    assertPageSafe(page.path, html, entries.map((e) => e.address), false, { head: [], bodyEnd: [], forms: siteFormTargets(bundle) });
    const scripts = entries.length > 0;
    return { html, csp: previewCsp([...view.assetOrigins].sort(), { scripts, scriptSources: [...view.scriptSources].sort() }), sandbox: scripts ? 'allow-scripts' : '' };
}

export interface PreviewCspOptions {
    /** Whether the page runs scripts (default true: the strict policy). Without scripts the images and media of the site may come over https. */
    scripts?: boolean;
    /** What `script-src` allows (exact addresses, `'self'`, `blob:`); default: the `origins`. */
    scriptSources?: string[];
}

/** The policy of a preview frame for assets served from `origins` (`'self'` or `https://host`). */
export function previewCsp(origins: string[], options: PreviewCspOptions = {}): string {
    const scripts = options.scripts !== false;
    const own = origins.length > 0 ? origins.join(' ') : "'none'";
    const scriptSources = options.scriptSources ?? origins;
    const fromOrigins = (...base: string[]): string => [...base, ...origins].join(' ');
    return [
        "default-src 'none'",
        `script-src ${scriptSources.length > 0 ? scriptSources.join(' ') : "'none'"}`,
        `style-src 'unsafe-inline' ${origins.join(' ')}`.trim(),
        scripts ? `img-src ${fromOrigins('data:', 'blob:')}` : "img-src 'self' data: https:",
        `font-src ${own} data:`,
        scripts ? `media-src ${fromOrigins('blob:')}` : "media-src 'self' https:",
        'frame-src https://www.youtube-nocookie.com https://player.vimeo.com',
        "connect-src 'none'",
        "form-action 'none'",
        "base-uri 'none'",
        "frame-ancestors 'self'",
    ].join('; ');
}

/**
 * The stylesheet for the inline `<style>` of a preview. The checked CSS never holds `<` (the checker writes it as a hex escape), so
 * this is a belt for the braces: any `<` that got here is written as `\3c ` and the element cannot be closed early.
 */
function inlineCss(css: string): string {
    return css.replace(/</g, '\\3c ');
}

export interface PreviewBlockOptions extends PreviewOptions {
    /** The block is in the document of this part (a header, a footer or a shared part), not in the page's. A block inside a part is found in the page's render of it: `shared` blocks and the page's header and footer. */
    partId?: string;
}

/**
 * The HTML of one block's root element (with everything inside it), exactly as `renderPreview` has it for that block: the page is
 * rendered the same way (so a block's `loading` attributes and data regions are the same) and the block is cut out. Throws when
 * the page or the block does not exist.
 */
export function renderPreviewBlock(input: SiteBundle, pageId: string, blockId: string, options: PreviewBlockOptions = {}): string {
    const { bundle, page, rendered } = previewPage(input, pageId, { id: blockId, partId: typeof options.partId === 'string' ? options.partId : null }, options.assets);
    if (rendered.captured === null || rendered.captured === undefined) {
        throw new Error(`The page ${pageId} has no block ${blockId}.`);
    }
    const html = fillTemplate(rendered.captured, previewSources(bundle, page, options));
    assertPageSafe(`${page.path} (block ${blockId})`, html, [], false, { head: [], bodyEnd: [], forms: siteFormTargets(bundle) });
    return html;
}
