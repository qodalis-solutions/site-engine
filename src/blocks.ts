import { catalog, MAX_DEPTH, MAX_PAGE_BYTES, MAX_RENDERED_BLOCKS } from './catalog';
import { fitBoundText, resolveTextBindings, textBinding } from './site-texts';
import { actionButton } from './action-button';
import { actionLink } from './site-actions';
import { Reader, firstCheckOfPart, hasBlockType, imageHtml, itemParent, joinKey, linkAttrs, pageHref, raw, resolveLink, toLink, token, warn } from './context';
import type { RenderCtx } from './context';
import { cls, esc, safeAssetUrl, textHtml } from './html';
import { collectionInfo, markerJson } from './dynamic';
import { iconSvg, socialSvg } from './icons';
import { siteTexts } from './i18n';
import { renderMarkdown } from './markdown';
import type { BlockDefinition, BlockNode, CollectionFieldType, CollectionInfo, FormField, LinkValue } from './types';
import { isValidAnchor } from './links';
import { MAX_TABLE_COLUMNS, MAX_TABLE_ROWS, tableLines, tableTooBig } from './table';
import { menuHtml } from './menu';
import { styleClasses } from './styles';
import { isObject, utf8Length } from './util';
import { validateDocument } from './validate';
import { TemplateLimitError, renderTemplate } from './block-template';
import { checkBlockMarkup, scanBuilt } from './script-forms';
import type { TemplateEnv } from './block-template';
import { OWN_TYPE } from './theme-blocks';
import type { OwnRuntime } from './theme-view';

type Renderer = (node: BlockNode, r: Reader, ctx: RenderCtx, nested: boolean, depth: number) => string;

/** Block types whose class is not `qs-<type>` (a clash with another class, or camel case). */
const TYPE_CLASS: Record<string, string> = { richText: 'rich-text', iconList: 'icon-list', container: 'container-block', grid: 'grid-block', quote: 'quote-block', menu: 'menu-block' };

/** The class of the design (variant) of a block. */
const vcls = (r: Reader): string => `qs-v-${r.sel('variant')}`;

function open(
    tag: string,
    node: BlockNode,
    ctx: RenderCtx,
    nested: boolean | null,
    classes: Array<string | false | undefined>,
    anchor = '',
): string {
    const use = styleClasses(node, ctx.defs.get(node.type)?.styles ?? []);
    use.classes.forEach((c) => ctx.styleUsed.add(c));
    use.media.forEach((m) => ctx.styleMedia.add(m));
    use.palette.forEach((p) => ctx.stylePalette.add(p));
    const typeClass = TYPE_CLASS[node.type] ?? (node.type.includes(':') ? 'x-' + node.type.replace(':', '-') : node.type);
    const style = typeof node.variant === 'string' ? ctx.defs.get(node.type)?.variants?.find((v) => v.id === node.variant) : undefined;
    const c = cls('qs-b', `qs-${typeClass}`, ...classes, nested === null ? '' : nested ? 'qs-nested' : 'qs-top', ...use.classes, style?.className);
    let h = `<${tag} class="${c}"`;
    if (anchor && isValidAnchor(anchor) && !(ctx.partId !== null && ctx.part === 'shared' && ctx.scope.startsWith('s') && (ctx.sharedUses.get(ctx.partId) ?? 0) > 1)) {
        h += ` id="${anchor}"`;
    }
    if (ctx.preview && !ctx.builtin) {
        h += ` data-block-id="${esc(node.id)}"`;
    }
    return h + '>';
}

function button(ctx: RenderCtx, blockId: string, label: string, link: LinkValue | null, kind: 'primary' | 'secondary' | 'link', attr = ''): string {
    if (!label || !link) {
        return '';
    }
    if (link.type === 'action') {
        return actionButton(ctx, blockId, label, link, kind, attr);
    }
    const c = `qs-btn qs-btn-${kind}`;
    const resolved = resolveLink(ctx, link);
    if (!resolved) {
        warn(ctx, blockId, 'a button links to a page that is not in the site');
        return `<span class="${c}"${attr}>${esc(label)}</span>`;
    }
    return `<a class="${c}"${linkAttrs(resolved)}${attr}>${esc(label)}</a>`;
}

function actions(ctx: RenderCtx, id: string, r: Reader): string {
    const a =
        button(ctx, id, r.str('primaryLabel'), r.link('primaryLink'), 'primary', r.fa('primaryLabel')) +
        button(ctx, id, r.str('secondaryLabel'), r.link('secondaryLink'), 'secondary', r.fa('secondaryLabel'));
    return a ? `<div class="qs-actions">${a}</div>` : '';
}

function sectionHead(title: string, text: string, titleAttr = '', textAttr = ''): string {
    if (!title && !text) {
        return '';
    }
    return (
        '<div class="qs-sec-head">' +
        (title ? `<h2 class="qs-sec-title"${titleAttr}>${esc(title)}</h2>` : '') +
        (text ? `<div class="qs-sec-text"${textAttr}>${textHtml(text)}</div>` : '') +
        '</div>'
    );
}

function prose(ctx: RenderCtx, md: string, extra = ''): string {
    return `<div class="qs-prose${extra ? ' ' + extra : ''}">${renderMarkdown(md, ctx.basePath)}</div>`;
}

function placeholder(ctx: RenderCtx, id: string, text: string, nested: boolean): string {
    ctx.usedTypes.add('placeholder');
    return `<div class="qs-b qs-placeholder ${nested ? 'qs-nested' : 'qs-top'}" data-block-id="${esc(id)}" role="note">${esc(text)}</div>`;
}

function renderChildren(node: BlockNode, ctx: RenderCtx, depth: number, wrapCols: boolean): string {
    if (!Array.isArray(node.children)) {
        return '';
    }
    if (depth >= MAX_DEPTH) {
        if (node.children.length > 0) {
            warn(ctx, node.id, 'blocks are nested too deep: the children are left out');
        }
        return '';
    }
    let out = '';
    for (const child of node.children) {
        if (isObject(child) && child.type === 'section') {
            warn(ctx, node.id, 'a section cannot be nested in another block');
            if (ctx.preview && typeof child.id === 'string') {
                out += wrapCols ? `<div class="qs-col">${placeholder(ctx, child.id, 'Section: a section cannot be placed inside another block', true)}</div>` : placeholder(ctx, child.id, 'Section: a section cannot be placed inside another block', true);
            }
            continue;
        }
        const html = renderBlock(child, ctx, true, depth + 1);
        if (html) {
            out += wrapCols ? `<div class="qs-col">${html}</div>` : html;
        }
    }
    return out;
}

/** The renderer of an own block of a theme or a pack: a `div` with the usual classes around the template's output. */
function ownRenderer(own: OwnRuntime): Renderer {
    return (node, r, ctx, nested, depth) => {
        const env: TemplateEnv = {
            link: (value) => {
                const resolved = resolveLink(ctx, value);
                return resolved ? resolved.href : null;
            },
            media: (id) => {
                const m = id ? ctx.bundle.media[id] : undefined;
                const url = m ? safeAssetUrl(m.url) : null;
                return m && url ? { url, alt: typeof m.alt === 'string' ? m.alt : '' } : null;
            },
            markdown: (text) => renderMarkdown(text, ctx.basePath),
            button: (value) => {
                const t = value && value.type === 'action' ? actionLink(value) : null;
                if (!t) {
                    return '';
                }
                const a = 'actionId' in t ? ctx.actionsById.get(t.actionId) : undefined;
                return actionButton(ctx, node.id, a ? a.name : 'placeholder' in t ? t.placeholder : '', t, 'primary');
            },
            asset: (path) => {
                const address = ctx.view.assetUrl(own.owner, path);
                if (address === null) {
                    warn(ctx, node.id, `asset_missing: the block ${node.type} asks for ${path}, which the package does not have`);
                }
                return address;
            },
            children: () => renderChildren(node, ctx, depth, false),
            warn: (message) => warn(ctx, node.id, message),
        };
        let inner: string;
        try {
            inner = renderTemplate(own.template, r, env, ctx.view.budget);
        } catch (e) {
            if (e instanceof TemplateLimitError) {
                throw new Error(`${e.code}: the block ${node.type} (${node.id}) cannot be rendered: ${e.message}`);
            }
            throw e;
        }
        const html = open('div', node, ctx, nested, []) + inner + '</div>';
        // Defence in depth: the checker of the template should make this impossible. The output of the block is read again, once: it
        // must be one balanced element with the wrapper the engine wrote, and hold nothing that runs or loads code.
        const problem = checkBlockMarkup(html) ?? scanBuilt(html, [], false).message ?? null;
        if (problem !== null) {
            throw new Error(`block_output_unsafe: the block ${node.type} (${node.id}) on page ${ctx.page.path} wrote output that is not safe to publish: ${problem}`);
        }
        return html;
    };
}

const section: Renderer = (node, r, ctx, _nested, depth) => {
    const bg = r.sel('background');
    return (
        open('section', node, ctx, null, [
            `qs-bg-${bg}`,
            bg === 'primary' && 'qs-on-primary',
            `qs-pad-${r.sel('padding')}`,
        ], r.str('anchor')) +
        `<div class="qs-section-inner qs-w-${r.sel('width')}">${renderChildren(node, ctx, depth, false)}</div></section>`
    );
};

const columns: Renderer = (node, r, ctx, nested, depth) =>
    open('div', node, ctx, nested, [
        `qs-n${r.sel('count')}`,
        `qs-gap-${r.sel('gap')}`,
        `qs-align-${r.sel('align')}`,
        `qs-stack-${r.sel('stackOn')}`,
    ]) +
    renderChildren(node, ctx, depth, true) +
    '</div>';

const spacer: Renderer = (node, r, ctx, nested) =>
    open('div', node, ctx, nested, [`qs-sp-${r.sel('size')}`]) +
    (r.bool('divider') ? '<hr class="qs-hr">' : '') +
    '</div>';

const HERO_LAYOUT: Record<string, string> = {
    centered: 'centered',
    'image-left': 'split',
    'image-right': 'split',
    'image-behind': 'image-background',
    minimal: 'minimal',
};

const hero: Renderer = (node, r, ctx, nested) => {
    // Documents without a design keep the look of their old `layout` setting.
    const legacy = r.sel('layout');
    const variant = r.has('variant') ? r.sel('variant') : legacy === 'split' ? 'image-right' : legacy === 'image-background' ? 'image-behind' : 'centered';
    let layout = HERO_LAYOUT[variant];
    const mediaId = r.str('image');
    let img: string | null = null;
    if (mediaId && layout === 'image-background') {
        img = imageHtml(ctx, node.id, mediaId, { alt: '', className: 'qs-hero-bg', mediaAttr: r.ma('image') });
    } else if (mediaId && layout === 'split') {
        img = imageHtml(ctx, node.id, mediaId, { mediaAttr: r.ma('image') });
    } else if (mediaId) {
        warn(ctx, node.id, 'the hero image is only shown in the image left, image right and image behind designs');
    }
    if (!img && layout !== 'minimal') {
        layout = 'centered';
    }
    const tag = ctx.h1Block === node.id ? 'h1' : 'h2';
    const title = r.str('title');
    const text = r.str('text');
    const eyebrow = r.str('eyebrow');
    return (
        open('section', node, ctx, nested, [`qs-hero-${layout}`, layout === 'split' && variant === 'image-left' && 'qs-hero-flip', `qs-v-${variant}`, layout === 'image-background' && 'qs-on-dark']) +
        (layout === 'image-background' ? `${img}<div class="qs-hero-scrim"></div>` : '') +
        '<div class="qs-hero-inner"><div class="qs-hero-copy">' +
        (eyebrow ? `<p class="qs-eyebrow"${r.fa('eyebrow')}>${esc(eyebrow)}</p>` : '') +
        (title ? `<${tag} class="qs-hero-title"${r.fa('title')}>${esc(title)}</${tag}>` : '') +
        (text ? prose(ctx, text, 'qs-hero-text') : '') +
        actions(ctx, node.id, r) +
        '</div>' +
        (layout === 'split' ? `<div class="qs-hero-media">${img}</div>` : '') +
        '</div></section>'
    );
};

const richText: Renderer = (node, r, ctx, nested) =>
    open('div', node, ctx, nested, [`qs-ta-${r.sel('align')}`]) +
    prose(ctx, r.str('body'), `qs-prose-${r.sel('width')}`) +
    '</div>';

const image: Renderer = (node, r, ctx, nested) => {
    const img = imageHtml(ctx, node.id, r.str('image'), { mediaAttr: r.ma('image') });
    if (!img) {
        return '';
    }
    const link = r.link('link');
    const resolved = link ? resolveLink(ctx, link) : null;
    if (link && !resolved) {
        warn(ctx, node.id, 'the image links to a page that is not in the site');
    }
    const caption = r.str('caption');
    return (
        open('figure', node, ctx, nested, [`qs-iw-${r.sel('width')}`, r.bool('rounded') && 'qs-rounded']) +
        (resolved ? `<a class="qs-image-link"${linkAttrs(resolved)}>${img}</a>` : img) +
        (caption ? `<figcaption${r.fa('caption')}>${esc(caption)}</figcaption>` : '') +
        '</figure>'
    );
};

/** The column count of a grid: the setting, but never more than the number of items (a lone item is not left in a half-empty row). */
function cols(r: Reader, list: string): number {
    return Math.max(1, Math.min(r.num('columns'), r.list(list).length));
}

const gallery: Renderer = (node, r, ctx, nested) => {
    let items = '';
    for (const it of r.list('images')) {
        const img = imageHtml(ctx, node.id, it.str('image'), { mediaAttr: it.ma('image') });
        if (img) {
            const cap = it.str('caption');
            items += `<li><figure>${img}${cap ? `<figcaption${it.fa('caption')}>${esc(cap)}</figcaption>` : ''}</figure></li>`;
        }
    }
    return open('div', node, ctx, nested, [vcls(r)]) + `<ul class="qs-grid qs-g${cols(r, 'images')}">${items}</ul></div>`;
};

function parseVideo(url: string): string | null {
    let m = /^https?:\/\/(?:www\.|m\.)?youtube\.com\/watch\?(?:[^#]*&)?v=([A-Za-z0-9_-]{11})(?:[&#]|$)/i.exec(url);
    if (!m) {
        m = /^https?:\/\/youtu\.be\/([A-Za-z0-9_-]{11})(?:[?&#/]|$)/i.exec(url);
    }
    if (!m) {
        m = /^https?:\/\/(?:www\.)?youtube\.com\/embed\/([A-Za-z0-9_-]{11})(?:[?&#/]|$)/i.exec(url);
    }
    if (m) {
        return `https://www.youtube-nocookie.com/embed/${m[1]}`;
    }
    const v = /^https?:\/\/(?:www\.)?vimeo\.com\/(\d{1,12})(?:[?#/]|$)/i.exec(url) ??
        /^https?:\/\/player\.vimeo\.com\/video\/(\d{1,12})(?:[?#/]|$)/i.exec(url);
    return v ? `https://player.vimeo.com/video/${v[1]}` : null;
}

const video: Renderer = (node, r, ctx, nested) => {
    const url = r.str('url');
    const title = r.str('title');
    const caption = r.str('caption');
    const embed = parseVideo(url);
    let body: string;
    if (embed) {
        body =
            `<div class="qs-video-frame"><iframe src="${esc(embed)}" title="${esc(title)}" loading="lazy" ` +
            'referrerpolicy="strict-origin-when-cross-origin" allowfullscreen></iframe></div>';
    } else {
        const safe = /^https?:\/\//i.test(url) ? safeAssetUrl(url) : null;
        warn(ctx, node.id, 'only YouTube and Vimeo videos can be embedded; a link is shown instead');
        body = safe
            ? `<p class="qs-video-link"><a href="${esc(safe)}" rel="noopener">${esc(title || url)}</a></p>`
            : `<p class="qs-video-link">${esc(title)}</p>`;
    }
    return (
        open('figure', node, ctx, nested, []) + body + (caption ? `<figcaption${r.fa('caption')}>${esc(caption)}</figcaption>` : '') + '</figure>'
    );
};

const cards: Renderer = (node, r, ctx, nested) => {
    const h = r.str('title') ? 'h3' : 'h2';
    let items = '';
    for (const it of r.list('items')) {
        const img = it.str('image') ? imageHtml(ctx, node.id, it.str('image'), { mediaAttr: it.ma('image') }) : null;
        const title = it.str('title');
        const text = it.str('text');
        const label = it.str('linkLabel');
        const link = it.link('link');
        const resolved = link ? resolveLink(ctx, link) : null;
        if (link && !resolved) {
            warn(ctx, node.id, 'a card links to a page that is not in the site');
        }
        const titleHtml = resolved && !label ? `<a${linkAttrs(resolved)}>${esc(title)}</a>` : esc(title);
        items +=
            '<li class="qs-card">' +
            (img ? `<div class="qs-card-img">${img}</div>` : '') +
            '<div class="qs-card-body">' +
            `<${h} class="qs-card-title"${it.fa('title')}>${titleHtml}</${h}>` +
            (text ? `<div class="qs-card-text"${it.fa('text')}>${textHtml(text)}</div>` : '') +
            (resolved && label ? `<p class="qs-card-link"><a${linkAttrs(resolved)}${it.fa('linkLabel')}>${esc(label)}</a></p>` : '') +
            '</div></li>';
    }
    return (
        open('section', node, ctx, nested, [`qs-cards-${r.sel('style')}`, vcls(r)]) +
        sectionHead(r.str('title'), '', r.fa('title')) +
        `<ul class="qs-grid qs-g${cols(r, 'items')}">${items}</ul></section>`
    );
};

const features: Renderer = (node, r, ctx, nested) => {
    const h = r.str('title') ? 'h3' : 'h2';
    let items = '';
    for (const it of r.list('items')) {
        const icon = it.sel('icon');
        const text = it.str('text');
        items +=
            '<li class="qs-feature">' +
            (icon !== 'none' && iconSvg(icon) ? `<span class="qs-icon">${iconSvg(icon)}</span>` : '') +
            `<${h} class="qs-feature-title"${it.fa('title')}>${esc(it.str('title'))}</${h}>` +
            (text ? `<div class="qs-feature-text"${it.fa('text')}>${textHtml(text)}</div>` : '') +
            '</li>';
    }
    return (
        open('section', node, ctx, nested, [vcls(r)]) +
        sectionHead(r.str('title'), r.str('text'), r.fa('title'), r.fa('text')) +
        `<ul class="qs-grid qs-g${cols(r, 'items')}">${items}</ul></section>`
    );
};

const cta: Renderer = (node, r, ctx, nested) => {
    const style = r.sel('style');
    const text = r.str('text');
    return (
        open('section', node, ctx, nested, [`qs-cta-${style}`, vcls(r), style === 'band' && 'qs-on-primary']) +
        '<div class="qs-cta-inner">' +
        `<h2 class="qs-cta-title"${r.fa('title')}>${esc(r.str('title'))}</h2>` +
        (text ? `<div class="qs-cta-text"${r.fa('text')}>${textHtml(text)}</div>` : '') +
        actions(ctx, node.id, r) +
        '</div></section>'
    );
};

const pricing: Renderer = (node, r, ctx, nested) => {
    const plans = r.list('plans');
    const h = r.str('title') ? 'h3' : 'h2';
    let items = '';
    for (const p of plans) {
        const period = p.str('period');
        const desc = p.str('description');
        const lines = p
            .str('features')
            .split(/\r\n?|\n/)
            .map((l) => l.trim())
            .filter((l) => l !== '');
        const btn = button(ctx, node.id, p.str('buttonLabel'), p.link('buttonLink'), p.bool('highlighted') ? 'primary' : 'secondary', p.fa('buttonLabel'));
        items +=
            `<li class="${cls('qs-plan', p.bool('highlighted') && 'qs-plan-hl')}">` +
            `<${h} class="qs-plan-name"${p.fa('name')}>${esc(p.str('name'))}</${h}>` +
            `<p class="qs-plan-price"><span class="qs-price"${p.fa('price')}>${esc(p.str('price'))}</span>` +
            (period ? ` <span class="qs-period"${p.fa('period')}>${esc(period)}</span>` : '') +
            '</p>' +
            (desc ? `<p class="qs-plan-desc"${p.fa('description')}>${esc(desc)}</p>` : '') +
            (lines.length ? `<ul class="qs-plan-features"${p.fa('features')}>${lines.map((l) => `<li>${esc(l)}</li>`).join('')}</ul>` : '') +
            (btn ? `<div class="qs-plan-action">${btn}</div>` : '') +
            '</li>';
    }
    return (
        open('section', node, ctx, nested, [vcls(r)]) +
        sectionHead(r.str('title'), r.str('text'), r.fa('title'), r.fa('text')) +
        `<ul class="qs-grid qs-g${Math.min(Math.max(plans.length, 1), 3)} qs-plans">${items}</ul></section>`
    );
};

const faq: Renderer = (node, r, ctx, nested) => {
    const plain = r.sel('variant') === 'plain';
    let items = '';
    for (const it of r.list('items')) {
        items +=
            `<details class="qs-faq-item"${plain ? ' open' : ''}>` +
            `<summary${it.fa('question')}>${esc(it.str('question'))}</summary>` +
            prose(ctx, it.str('answer')) +
            '</details>';
    }
    return (
        open('section', node, ctx, nested, [vcls(r)]) +
        sectionHead(r.str('title'), '', r.fa('title')) +
        `<div class="qs-faq-list">${items}</div></section>`
    );
};

const testimonials: Renderer = (node, r, ctx, nested) => {
    let items = '';
    for (const it of r.list('items')) {
        const photo = it.str('photo') ? imageHtml(ctx, node.id, it.str('photo'), { className: 'qs-avatar', mediaAttr: it.ma('photo') }) : null;
        const role = it.str('role');
        items +=
            '<li><figure class="qs-quote">' +
            `<blockquote${it.fa('quote')}>${textHtml(it.str('quote'))}</blockquote>` +
            '<figcaption>' +
            (photo ?? '') +
            `<span class="qs-quote-who"><strong${it.fa('name')}>${esc(it.str('name'))}</strong>` +
            (role ? `<span class="qs-quote-role"${it.fa('role')}>${esc(role)}</span>` : '') +
            '</span></figcaption></figure></li>';
    }
    return (
        open('section', node, ctx, nested, [vcls(r)]) +
        sectionHead(r.str('title'), '', r.fa('title')) +
        `<ul class="qs-grid qs-g${cols(r, 'items')}">${items}</ul></section>`
    );
};

const logos: Renderer = (node, r, ctx, nested) => {
    let items = '';
    for (const it of r.list('items')) {
        const img = imageHtml(ctx, node.id, it.str('image'), { mediaAttr: it.ma('image') });
        if (!img) {
            continue;
        }
        const link = it.link('link');
        const resolved = link ? resolveLink(ctx, link) : null;
        if (link && !resolved) {
            warn(ctx, node.id, 'a logo links to a page that is not in the site');
        }
        items += `<li>${resolved ? `<a${linkAttrs(resolved)}>${img}</a>` : img}</li>`;
    }
    return (
        open('section', node, ctx, nested, [vcls(r), r.bool('grayscale') && 'qs-gray']) +
        sectionHead(r.str('title'), '', r.fa('title')) +
        `<ul class="qs-logo-row">${items}</ul></section>`
    );
};

const stats: Renderer = (node, r, ctx, nested) => {
    let items = '';
    for (const it of r.list('items')) {
        items +=
            '<div class="qs-stat">' +
            `<dt class="qs-stat-label"${it.fa('label')}>${esc(it.str('label'))}</dt>` +
            `<dd class="qs-stat-value"${it.fa('value')}>${esc(it.str('value'))}</dd></div>`;
    }
    return open('section', node, ctx, nested, [vcls(r)]) + `<dl class="qs-grid qs-g${cols(r, 'items')}">${items}</dl></section>`;
};

const heading: Renderer = (node, r, ctx, nested) => {
    const level = r.sel('level');
    return (
        open(`h${level}`, node, ctx, nested, [`qs-ta-${r.sel('align')}`], r.str('anchor')).replace('>', `${r.fa('text')}>`) +
        `${esc(r.str('text'))}</h${level}>`
    );
};

const container: Renderer = (node, r, ctx, nested, depth) =>
    open('div', node, ctx, nested, [
        `qs-dir-${r.sel('direction')}`,
        `qs-ai-${r.sel('align')}`,
        `qs-jc-${r.sel('justify')}`,
        r.bool('wrap') && 'qs-wrap',
    ], r.str('anchor')) +
    renderChildren(node, ctx, depth, false) +
    '</div>';

const grid: Renderer = (node, r, ctx, nested, depth) =>
    open('div', node, ctx, nested, [`qs-gc-${r.num('columns')}`, `qs-gt-${r.num('columnsTablet')}`, `qs-gm-${r.num('columnsMobile')}`], r.str('anchor')) +
    renderChildren(node, ctx, depth, false) +
    '</div>';

const buttons: Renderer = (node, r, ctx, nested) => {
    let items = '';
    for (const it of r.list('items')) {
        items += button(ctx, node.id, it.str('label'), it.link('link'), it.sel('style') as 'primary' | 'secondary' | 'link', it.fa('label'));
    }
    return open('div', node, ctx, nested, [`qs-btns-${r.sel('align')}`]) + (items ? `<div class="qs-actions">${items}</div>` : '') + '</div>';
};

const divider: Renderer = (node, r, ctx, nested) => {
    const label = r.str('label');
    return (
        open('div', node, ctx, nested, [`qs-dv-${r.sel('style')}`, label && 'qs-dv-labeled']) +
        (label ? `<p class="qs-dv-label" role="separator"${r.fa('label')}>${esc(label)}</p>` : '<hr class="qs-dv-hr">') +
        '</div>'
    );
};

const iconList: Renderer = (node, r, ctx, nested) => {
    let items = '';
    for (const it of r.list('items')) {
        const icon = iconSvg(it.sel('icon'));
        const desc = it.str('description');
        items +=
            '<li class="qs-il-item">' +
            (icon ? `<span class="qs-icon">${icon}</span>` : '') +
            `<span class="qs-il-body"><span class="qs-il-text"${it.fa('text')}>${esc(it.str('text'))}</span>` +
            (desc ? `<span class="qs-il-desc"${it.fa('description')}>${esc(desc)}</span>` : '') +
            '</span></li>';
    }
    return open('section', node, ctx, nested, [`qs-il-c${r.num('columns')}`]) + sectionHead(r.str('title'), '', r.fa('title')) + `<ul class="qs-il">${items}</ul></section>`;
};

const quote: Renderer = (node, r, ctx, nested) => {
    const photo = r.has('image') ? imageHtml(ctx, node.id, r.str('image'), { className: 'qs-avatar', mediaAttr: r.ma('image') }) : null;
    const author = r.str('author');
    const role = r.str('role');
    const who =
        author || role || photo
            ? '<figcaption>' +
              (photo ?? '') +
              `<span class="qs-quote-who">${author ? `<strong${r.fa('author')}>${esc(author)}</strong>` : ''}${role ? `<span class="qs-quote-role"${r.fa('role')}>${esc(role)}</span>` : ''}</span></figcaption>`
            : '';
    return open('figure', node, ctx, nested, [vcls(r)]) + `<blockquote${r.fa('text')}>${textHtml(r.str('text'))}</blockquote>` + who + '</figure>';
};

const table: Renderer = (node, r, ctx, nested) => {
    const caption = r.str('caption');
    const body = r.str('body');
    if (tableTooBig(body)) {
        warn(ctx, node.id, `the table has more than ${MAX_TABLE_ROWS} rows or ${MAX_TABLE_COLUMNS} columns and is left out`);
        return '';
    }
    return (
        open('figure', node, ctx, nested, [r.bool('striped') && 'qs-tbl-striped', r.bool('stickyHeader') && 'qs-tbl-sticky']) +
        (caption ? `<figcaption class="qs-tbl-caption"${r.fa('caption')}>${esc(caption)}</figcaption>` : '') +
        prose(ctx, tableLines(body).join('\n'), 'qs-tbl') +
        '</figure>'
    );
};

const tabs: Renderer = (node, r, ctx, nested) => {
    const items = r.list('items').slice(0, 8);
    // `_` is in no anchor and the scope has none, so this id can equal no anchor and no other block's id, on the page or in a part
    const id = esc(`qs_t_${ctx.scope || 'p'}_${node.id}`);
    let radios = '';
    let labels = '';
    let panels = '';
    items.forEach((it, i) => {
        radios += `<input class="qs-tab-input" type="radio" name="${id}_g" id="${id}_${i}"${i === 0 ? ' checked' : ''}>`;
        labels += `<label class="qs-tab-label" for="${id}_${i}"${it.fa('label')}>${esc(it.str('label'))}</label>`;
        panels += `<div class="qs-tab-panel">${prose(ctx, it.str('body'))}</div>`;
    });
    return open('div', node, ctx, nested, [vcls(r)]) + sectionHead(r.str('title'), r.str('text'), r.fa('title'), r.fa('text')) + radios + `<div class="qs-tab-list">${labels}</div><div class="qs-tab-panels">${panels}</div></div>`;
};

const carousel: Renderer = (node, r, ctx, nested) => {
    let slides = '';
    for (const it of r.list('items')) {
        const img = imageHtml(ctx, node.id, it.str('image'), { mediaAttr: it.ma('image') });
        if (!img) {
            continue;
        }
        const title = it.str('title');
        const text = it.str('text');
        const link = it.link('link');
        const resolved = link ? resolveLink(ctx, link) : null;
        if (link && !resolved) {
            warn(ctx, node.id, 'a slide links to a page that is not in the site');
        }
        const t = title ? (resolved ? `<a${linkAttrs(resolved)}>${esc(title)}</a>` : esc(title)) : '';
        slides +=
            '<li class="qs-slide"><figure>' +
            `<div class="qs-slide-img">${img}</div>` +
            (t || text ? `<figcaption>${t ? `<strong class="qs-slide-title"${it.fa('title')}>${t}</strong>` : ''}${text ? `<span class="qs-slide-text"${it.fa('text')}>${esc(text)}</span>` : ''}</figcaption>` : '') +
            '</figure></li>';
    }
    const label = esc(`${siteTexts(ctx.bundle.site.language).carousel} ${++ctx.carousels}`);
    return (
        open('div', node, ctx, nested, [`qs-cv-${r.sel('perView')}`, `qs-as-${r.sel('aspect')}`]) +
        `<div class="qs-car" role="region" aria-roledescription="carousel" aria-label="${label}" tabindex="0"><ul class="qs-car-track">${slides}</ul></div></div>`
    );
};

const steps: Renderer = (node, r, ctx, nested) => {
    const numbered = r.bool('numbered');
    let items = '';
    for (const it of r.list('items')) {
        const text = it.str('text');
        items +=
            '<li class="qs-step">' +
            (numbered ? '<span class="qs-step-n" aria-hidden="true"></span>' : '') +
            `<div class="qs-step-body"><h3 class="qs-step-title"${it.fa('title')}>${esc(it.str('title'))}</h3>` +
            (text ? `<div class="qs-step-text"${it.fa('text')}>${textHtml(text)}</div>` : '') +
            '</div></li>';
    }
    return open('section', node, ctx, nested, [vcls(r), numbered && 'qs-steps-n']) + sectionHead(r.str('title'), '', r.fa('title')) + `<ol class="qs-steps-list">${items}</ol></section>`;
};

const team: Renderer = (node, r, ctx, nested) => {
    const h = r.str('title') ? 'h3' : 'h2';
    let items = '';
    for (const it of r.list('items')) {
        const img = it.has('image') ? imageHtml(ctx, node.id, it.str('image'), { className: 'qs-member-img', mediaAttr: it.ma('image') }) : null;
        const link = it.link('link');
        const resolved = link ? resolveLink(ctx, link) : null;
        if (link && !resolved) {
            warn(ctx, node.id, 'a team member links to a page that is not in the site');
        }
        const name = esc(it.str('name'));
        const role = it.str('role');
        const text = it.str('text');
        items +=
            '<li class="qs-member">' +
            (img ? `<div class="qs-member-photo">${img}</div>` : '') +
            `<${h} class="qs-member-name"${it.fa('name')}>${resolved ? `<a${linkAttrs(resolved)}>${name}</a>` : name}</${h}>` +
            (role ? `<p class="qs-member-role"${it.fa('role')}>${esc(role)}</p>` : '') +
            (text ? `<div class="qs-member-text"${it.fa('text')}>${textHtml(text)}</div>` : '') +
            '</li>';
    }
    return open('section', node, ctx, nested, [vcls(r)]) + sectionHead(r.str('title'), '', r.fa('title')) + `<ul class="qs-grid qs-g${cols(r, 'items')}">${items}</ul></section>`;
};

const banner: Renderer = (node, r, ctx, nested) => {
    const tone = r.sel('tone');
    const label = r.str('linkLabel');
    const link = r.link('link');
    const resolved = label && link ? resolveLink(ctx, link) : null;
    if (label && link && !resolved) {
        warn(ctx, node.id, 'the banner links to a page that is not in the site');
    }
    return (
        open('div', node, ctx, nested, [`qs-bn-${tone}`, tone === 'primary' && 'qs-on-primary']) +
        `<p class="qs-bn-text"${r.fa('text')}>${esc(r.str('text'))}${resolved ? ` <a class="qs-bn-link"${linkAttrs(resolved)}${r.fa('linkLabel')}>${esc(label)}</a>` : ''}</p></div>`
    );
};

const SEPARATORS: Record<string, string> = { slash: '/', chevron: '&rsaquo;', dot: '&middot;' };

const breadcrumbs: Renderer = (node, r, ctx, nested) => {
    const texts = siteTexts(ctx.bundle.site.language);
    const page = ctx.page;
    const crumbs: Array<{ title: string; href: string | null }> = [];
    const byPath = new Map(ctx.bundle.pages.map((p) => [p.path, p]));
    const segs = page.path.split('/').filter((x) => x !== '');
    if (r.bool('showHome') && page.path !== '/') {
        const home = byPath.get('/');
        crumbs.push({ title: home && home.title ? home.title : texts.home, href: pageHref(ctx.basePath, '/') });
    }
    for (let i = 1; i < segs.length; i++) {
        const path = '/' + segs.slice(0, i).join('/');
        const p = byPath.get(path);
        if (p) {
            crumbs.push({ title: p.title, href: pageHref(ctx.basePath, path) });
        }
    }
    crumbs.push({ title: page.title, href: null });
    if (crumbs.length < 2) {
        return '';
    }
    const sep = SEPARATORS[r.sel('separator')];
    const items = crumbs
        .map((c) =>
            c.href
                ? `<li class="qs-crumb"><a href="${esc(c.href)}">${esc(c.title)}</a><span class="qs-crumb-sep" aria-hidden="true">${sep}</span></li>`
                : `<li class="qs-crumb" aria-current="page">${esc(c.title)}</li>`,
        )
        .join('');
    return open('nav', node, ctx, nested, [], '').replace('>', ` aria-label="${esc(texts.breadcrumb)}">`) + `<ol class="qs-crumbs">${items}</ol></nav>`;
};

const NETWORKS: Record<string, string> = {
    github: 'GitHub',
    linkedin: 'LinkedIn',
    facebook: 'Facebook',
    instagram: 'Instagram',
    youtube: 'YouTube',
    x: 'X',
    mastodon: 'Mastodon',
    email: 'Email',
    rss: 'RSS',
    website: 'Website',
};

const social: Renderer = (node, r, ctx, nested) => {
    let items = '';
    for (const it of r.list('items')) {
        const link = it.link('link');
        const resolved = link ? resolveLink(ctx, link) : null;
        const net = it.sel('network');
        if (link && !resolved) {
            warn(ctx, node.id, 'a social link goes to a page that is not in the site');
        }
        if (resolved) {
            items += `<li><a class="qs-soc-link"${linkAttrs(resolved)} aria-label="${esc(NETWORKS[net] ?? net)}">${socialSvg(net)}</a></li>`;
        }
    }
    const label = esc(siteTexts(ctx.bundle.site.language).social);
    return items ? open('nav', node, ctx, nested, [`qs-soc-${r.sel('align')}`]).replace('>', ` aria-label="${label}">`) + `<ul class="qs-soc">${items}</ul></nav>` : '';
};

const menu: Renderer = (node, r, ctx, nested) => {
    const html = menuHtml(ctx, r.str('menu'), r.sel('layout') as 'bar' | 'vertical' | 'inline', r.str('label'));
    return html ? open('div', node, ctx, nested, [`qs-menu-${r.sel('layout')}`, `qs-ma-${r.sel('align')}`]) + html + '</div>' : '';
};

const logo: Renderer = (node, r, ctx, nested) => {
    const site = ctx.bundle.site;
    const mediaId = r.has('image') ? r.str('image') : (site.logoMediaId ?? '');
    const img = mediaId ? imageHtml(ctx, node.id, mediaId, { logo: true, alt: ctx.bundle.media[mediaId]?.alt || site.title, mediaAttr: r.has('image') ? r.ma('image') : '' }) : null;
    const text = r.str('text') || site.title || site.name;
    return open('div', node, ctx, nested, [`qs-logo-${r.sel('size')}`]) + `<a class="qs-brand" href="${esc(pageHref(ctx.basePath, '/'))}"${img || !r.has('text') ? '' : r.fa('text')}>${img ?? esc(text)}</a></div>`;
};

const shared: Renderer = (node, r, ctx, nested, depth) => {
    const part = ctx.partsById.get(r.str('part'));
    if (!part || part.kind !== 'shared' || !isObject(part.document) || !Array.isArray(part.document.blocks)) {
        warn(ctx, node.id, `the shared part ${r.str('part') || '(none)'} is not a shared part of the site`);
        return '';
    }
    if (ctx.part) {
        warn(ctx, node.id, 'a shared block cannot be placed in a header, a footer or a shared part');
        return '';
    }
    const saved = ctx.scope;
    const savedPartId = ctx.partId;
    ctx.scope = `s${++ctx.scopeCounter}`;
    ctx.part = 'shared';
    ctx.partId = part.id;
    // a part's document is its own tree: its blocks start at depth 1 wherever the shared block stands
    const uses = (ctx.sharedUses.get(part.id) ?? 0) + 1;
    ctx.sharedUses.set(part.id, uses);
    let inner = '';
    for (const child of part.document.blocks) {
        inner += renderBlock(child, ctx, nested, 1);
    }
    ctx.part = null;
    ctx.partId = savedPartId;
    ctx.scope = saved;
    if (firstCheckOfPart(ctx, part.id)) {
        for (const e of validateDocument(part.document, catalog, undefined, { part: 'shared' })) {
            ctx.warnings.push(`Part ${part.id}: ${e.path || '(document)'}: ${e.code}: ${e.message}`);
        }
    }
    if (uses === 2 && hasBlockType(part.document.blocks, 'form')) {
        warn(ctx, node.id, `repeated_form_part: the shared part ${part.id} holds a form and is used more than once on this page; the message anchors of the form repeat`);
    }
    const head = open('div', node, ctx, nested, []);
    return (ctx.preview ? head.replace('>', ` data-qs-part="${esc(part.id)}">`) : head) + inner + '</div>';
};

const FIELD_NAME = /^[a-z][a-z0-9_]{0,39}$/;
const RESERVED_FIELDS = ['website', '_page', '_block', '_consent'];
const TEXT_TYPES = ['text', 'email', 'tel', 'url', 'textarea'];

/** A form action must be a root-relative path: one leading `/`, no backslash, no whitespace or control character. */
function safeFormAction(a: string): boolean {
    return /^\/(?![/\\])[^\s\u0000-\u001f\u007f\\]*$/.test(a);
}

const FIELD_AUTOCOMPLETE: Record<string, string> = { email: 'email', tel: 'tel', url: 'url' };

function formField(f: FormField, blockId: string): string {
    const id = `${esc(blockId)}-${esc(f.name)}`;
    const name = esc(f.name);
    const req = f.required ? ' required' : '';
    const label = esc(f.label);
    if (f.type === 'checkbox') {
        return `<div class="qs-field qs-field-check"><label class="qs-check"><input type="checkbox" id="${id}" name="${name}" value="1"${req}><span>${label}</span></label></div>`;
    }
    const lbl = `<label for="${id}">${label}${f.required ? '<span class="qs-req" aria-hidden="true"> *</span>' : ''}</label>`;
    const ph = f.placeholder ? ` placeholder="${esc(f.placeholder)}"` : '';
    const limit =
        typeof f.maxLength === 'number' && f.maxLength > 0 ? Math.round(f.maxLength) : f.type === 'textarea' ? 5000 : 2000;
    const max = TEXT_TYPES.includes(f.type) ? ` maxlength="${limit}"` : '';
    let control: string;
    if (f.type === 'textarea') {
        control = `<textarea id="${id}" name="${name}" rows="5"${max}${ph}${req}></textarea>`;
    } else if (f.type === 'select') {
        const options = (f.options ?? []).map((o) => `<option value="${esc(o)}">${esc(o)}</option>`).join('');
        control = `<select id="${id}" name="${name}"${req}><option value="">${esc(f.placeholder ?? '')}</option>${options}</select>`;
    } else {
        const ac = FIELD_AUTOCOMPLETE[f.type] ? ` autocomplete="${FIELD_AUTOCOMPLETE[f.type]}"` : '';
        control = `<input type="${f.type}" id="${id}" name="${name}"${max}${ph}${ac}${req}>`;
    }
    return `<div class="qs-field">${lbl}${control}</div>`;
}

const FORM_FIELD_TYPES = ['text', 'email', 'tel', 'url', 'number', 'date', 'textarea', 'select', 'checkbox'];

const formBlock: Renderer = (node, r, ctx, nested) => {
    const form = ctx.formsById.get(r.str('form'));
    if (!form) {
        warn(ctx, node.id, `form ${r.str('form') || '(none)'} is not in the bundle`);
        return '';
    }
    if (!safeFormAction(form.action)) {
        warn(ctx, node.id, `form ${form.id} has an action that is not a root-relative path`);
        return '';
    }
    const fields = (Array.isArray(form.fields) ? form.fields : []).filter((f) => {
        const ok =
            isObject(f) &&
            typeof f.name === 'string' &&
            FIELD_NAME.test(f.name) &&
            !RESERVED_FIELDS.includes(f.name) &&
            FORM_FIELD_TYPES.includes(f.type) &&
            typeof f.label === 'string';
        if (!ok) {
            warn(ctx, node.id, `a field of form ${form.id} is skipped (name, type or label is not valid)`);
        }
        return ok;
    });
    const title = r.str('title');
    const text = r.str('text');
    const id = esc(node.id);
    return (
        open('section', node, ctx, nested, []) +
        '<div class="qs-form-inner">' +
        (title ? `<h2 class="qs-sec-title"${r.fa('title')}>${esc(title)}</h2>` : '') +
        (text ? `<div class="qs-sec-text"${r.fa('text')}>${textHtml(text)}</div>` : '') +
        `<form class="qs-form-el" method="post" action="${esc(form.action)}">` +
        fields.map((f) => formField(f, node.id)).join('') +
        '<div class="qs-hp" aria-hidden="true"><label>Leave this field empty' +
        '<input type="text" name="website" tabindex="-1" autocomplete="off"></label></div>' +
        `<input type="hidden" name="_page" value="${esc(ctx.page.path)}">` +
        `<input type="hidden" name="_block" value="${id}">` +
        (form.consentLabel
            ? `<div class="qs-field qs-field-check"><label class="qs-check"><input type="checkbox" id="${id}-consent" name="_consent" value="1" required><span>${esc(form.consentLabel)}</span></label></div>`
            : '') +
        `<button type="submit" class="qs-btn qs-btn-primary">${esc(form.submitLabel)}</button>` +
        '</form>' +
        `<p id="${id}-sent" class="qs-msg qs-msg-ok" role="status">${esc(form.successMessage)}</p>` +
        `<p id="${id}-error" class="qs-msg qs-msg-error" role="alert">${esc(form.errorMessage)}</p>` +
        '</div></section>'
    );
};

type DataField = CollectionInfo['fields'][number];

/** A field setting that names a field of the collection (of one of the types), or null with a warning. */
function dataField(ctx: RenderCtx, blockId: string, info: CollectionInfo, name: string, types?: CollectionFieldType[]): DataField | null {
    if (!name) {
        return null;
    }
    const f = info.fields.find((x) => x.name === name);
    if (!f || (types && !types.includes(f.type))) {
        warn(ctx, blockId, `the field "${name}" is not a usable field of the collection`);
        return null;
    }
    return f;
}

/** The token that writes a field's value the way its type needs. */
function dataValue(ctx: RenderCtx, f: DataField): string {
    switch (f.type) {
        case 'date':
            return token(ctx, f.name, 'date');
        case 'markdown':
            return token(ctx, f.name, 'md');
        case 'longtext':
            return token(ctx, f.name, 'text');
        default:
            return token(ctx, f.name);
    }
}

const ifField = (name: string, html: string): string => `<!--qs:if ${name}-->${html}<!--/qs:if-->`;

const dataList: Renderer = (node, r, ctx, nested) => {
    const collectionId = r.str('collection');
    const info = collectionInfo(ctx.bundle.collections, collectionId);
    if (!info) {
        warn(ctx, node.id, `the collection ${collectionId || '(none)'} is not one of the site's data`);
        return '';
    }
    const layout = r.sel('layout');
    const title = dataField(ctx, node.id, info, r.str('titleField'), ['text', 'number', 'date']);
    const text = dataField(ctx, node.id, info, r.str('textField'), ['text', 'longtext', 'markdown']);
    const image = dataField(ctx, node.id, info, r.str('imageField'), ['image']);
    const date = dataField(ctx, node.id, info, r.str('dateField'), ['date']);
    const columns = r
        .list('columns')
        .slice(0, 8)
        .map((c) => ({ field: dataField(ctx, node.id, info, c.str('field')), label: c.str('label') }))
        .filter((c): c is { field: DataField; label: string } => c.field !== null && c.label !== '');
    if (layout === 'table' ? columns.length === 0 : !title) {
        warn(ctx, node.id, layout === 'table' ? 'a table needs at least one column' : 'a list needs a title field');
        return '';
    }

    // Where a row links to.
    let href = '';
    const linkTo = r.sel('linkTo');
    if (linkTo === 'item') {
        const link = r.link('itemPage');
        const page = link && link.type === 'page' ? ctx.pagesById.get(link.pageId) : undefined;
        if (page && page.kind === 'item' && page.itemCollection === collectionId && info.keyField) {
            href = joinKey(esc(pageHref(ctx.basePath, itemParent(page.path))), token(ctx, info.keyField, 'seg'));
        } else {
            warn(ctx, node.id, 'the item page is missing or is not an item page of this collection: rows are not linked');
        }
    } else if (linkTo === 'field') {
        const f = dataField(ctx, node.id, info, r.str('linkField'), ['url']);
        if (f) {
            href = token(ctx, f.name, 'url');
        }
    }
    // a button on every row (an action whose values may come from the row)
    const rowLink = r.link('rowAction');
    ctx.rowInfo = info;
    const rowBtn = rowLink && rowLink.type === 'action' && r.str('rowActionLabel') ? button(ctx, node.id, r.str('rowActionLabel'), rowLink, 'secondary', r.fa('rowActionLabel')) : '';
    ctx.rowInfo = null;
    const aOpen = href ? `<a class="qs-dl-link" href="${href}">` : '';
    const aClose = href ? '</a>' : '';

    const texts = siteTexts(ctx.bundle.site.language);
    const heading = r.str('heading');
    const itemTag = heading ? 'h3' : 'h2';
    let body: string;
    if (layout === 'table') {
        const head = columns.map((c) => `<th scope="col">${esc(c.label)}</th>`).join('');
        const cells = columns
            .map((c, i) => {
                const f = c.field;
                let inner: string;
                let linkable = true;
                if (f.type === 'url') {
                    inner = ifField(f.name, `<a href="${token(ctx, f.name, 'url')}">${token(ctx, f.name)}</a>`);
                    linkable = false;
                } else if (f.type === 'image') {
                    inner = ifField(f.name, `<img class="qs-dl-thumb" src="${token(ctx, f.name, 'url')}" alt="" loading="lazy" decoding="async">`);
                } else {
                    inner = dataValue(ctx, f);
                }
                return `<td>${i === 0 && linkable ? aOpen + inner + aClose : inner}</td>`;
            })
            .join('') + (rowBtn ? `<td>${rowBtn}</td>` : '');
        body =
            `<div class="qs-dl-scroll"><table class="qs-dl qs-dl-table"><thead><tr>${head}${rowBtn ? `<th scope="col"><span class="qs-sr">${esc(r.str('rowActionLabel'))}</span></th>` : ''}</tr></thead>` +
            `<tbody><!--qs:each--><tr>${cells}</tr><!--/qs:each--></tbody></table></div>`;
    } else {
        const media = image
            ? ifField(image.name, `<div class="qs-dl-media"><img src="${token(ctx, image.name, 'url')}" alt="" loading="lazy" decoding="async"></div>`)
            : '';
        const when = date ? ifField(date.name, `<p class="qs-dl-date">${token(ctx, date.name, 'date')}</p>`) : '';
        const summary = text ? ifField(text.name, `<div class="qs-dl-text">${dataValue(ctx, text)}</div>`) : '';
        const head = `<${itemTag} class="qs-dl-title">${aOpen}${dataValue(ctx, title as DataField)}${aClose}</${itemTag}>`;
        body = `<ul class="qs-dl qs-dl-${layout}"><!--qs:each--><li class="qs-dl-item">${media}<div class="qs-dl-body">${when}${head}${summary}${rowBtn}</div></li><!--/qs:each--></ul>`;
    }

    const filters = r.list('filters').map((f) => ({ field: f.str('field'), op: f.sel('op'), value: f.str('value') }));
    const sortField = r.str('sortField');
    const sort = sortField && dataField(ctx, node.id, info, sortField) ? { field: sortField, dir: r.sel('sortDir') } : null;
    const paged = r.bool('paged');
    const marker = `<!--qs:list ${markerJson({
        collection: collectionId,
        filters,
        sort,
        size: r.int('size', 10, 1, 50),
        paged,
        months: texts.months,
        unavailable: texts.unavailable,
    })}-->`;
    const emptyText = r.str('emptyText');
    const pager = paged
        ? '<!--qs:pager--><nav class="qs-pager" aria-label="Pages">' +
          ifField('prevUrl', `<a class="qs-pager-link" href="${token(ctx, 'prevUrl')}" rel="prev">&larr; ${esc(texts.previous)}</a>`) +
          `<span class="qs-pager-info">${token(ctx, 'page')} / ${token(ctx, 'pages')}</span>` +
          ifField('nextUrl', `<a class="qs-pager-link" href="${token(ctx, 'nextUrl')}" rel="next">${esc(texts.next)} &rarr;</a>`) +
          '</nav><!--/qs:pager-->'
        : '';
    return (
        open('div', node, ctx, nested, []) +
        (heading ? `<h2 class="qs-dl-heading"${r.fa('heading')}>${esc(heading)}</h2>` : '') +
        raw(ctx, marker) +
        body +
        (emptyText ? `<!--qs:empty--><p class="qs-dl-empty">${esc(emptyText)}</p><!--/qs:empty-->` : '') +
        pager +
        '<!--/qs:list--></div>'
    );
};

function itemField(ctx: RenderCtx, blockId: string, name: string, types: CollectionFieldType[]): DataField | null {
    if (!ctx.item) {
        warn(ctx, blockId, 'this block only works on an item page');
        return null;
    }
    return dataField(ctx, blockId, ctx.item.info, name, types);
}

const dataText: Renderer = (node, r, ctx, nested) => {
    const f = itemField(ctx, node.id, r.str('field'), ['longtext', 'markdown']);
    return f ? open('div', node, ctx, nested, ['qs-prose']) + dataValue(ctx, f) + '</div>' : '';
};

const dataImage: Renderer = (node, r, ctx, nested) => {
    const f = itemField(ctx, node.id, r.str('field'), ['image']);
    if (!f) {
        return '';
    }
    const alt = r.str('altField') ? itemField(ctx, node.id, r.str('altField'), ['text', 'longtext']) : null;
    return (
        open('figure', node, ctx, nested, []) +
        ifField(f.name, `<img class="qs-di-img" src="${token(ctx, f.name, 'url')}" alt="${alt ? token(ctx, alt.name) : ''}" loading="lazy" decoding="async">`) +
        '</figure>'
    );
};

const RENDERERS: Record<string, Renderer> = {
    'data-list': dataList,
    'data-text': dataText,
    'data-image': dataImage,
    section,
    columns,
    spacer,
    hero,
    richText,
    image,
    gallery,
    video,
    cards,
    features,
    cta,
    pricing,
    faq,
    testimonials,
    logos,
    stats,
    heading,
    container,
    grid,
    buttons,
    divider,
    iconList,
    quote,
    table,
    tabs,
    carousel,
    steps,
    team,
    banner,
    breadcrumbs,
    social,
    menu,
    logo,
    shared,
    form: formBlock,
};

function missingText(def: BlockDefinition, r: Reader, added: string[]): string {
    for (const f of def.fields) {
        if (f.required && (f.type === 'media' || f.type === 'form' || f.type === 'collection') && r.str(f.name) === '') {
            return `${def.title}: choose ${f.type === 'media' ? 'an image' : f.type === 'form' ? 'a form' : 'a collection'}`;
        }
    }
    const last = added[added.length - 1];
    return `${def.title}: ${last ? last.replace(/^Page [^:]*?, block [^:]*: /, '') : 'nothing to show yet'}`;
}

/** Renders one block node (any input shape: invalid nodes are skipped with a warning). In preview mode a block that renders nothing gets a placeholder, so every block has an element with `data-block-id`. */
export function renderBlock(node: unknown, ctx: RenderCtx, nested: boolean, depth: number): string {
    const html = renderBlockHtml(node, ctx, nested, depth);
    if (ctx.capture && ctx.captured === null && isObject(node) && node.id === ctx.capture.id && ctx.partId === ctx.capture.partId && !ctx.builtin) {
        ctx.captured = html;
    }
    return html;
}

function renderBlockHtml(node: unknown, ctx: RenderCtx, nested: boolean, depth: number): string {
    if (!isObject(node) || typeof node.type !== 'string' || typeof node.id !== 'string') {
        warn(ctx, null, 'a block is not an object with an id and a type');
        return isObject(node) && typeof node.id === 'string' && ctx.preview ? placeholder(ctx, node.id, 'This block has no type', nested) : '';
    }
    const def: BlockDefinition | undefined = ctx.defs.get(node.type);
    const own = ctx.view.own.get(node.type);
    const render = def ? (own ? ownRenderer(own) : def.source ? undefined : RENDERERS[node.type]) : undefined;
    if (!def || !render) {
        const m = OWN_TYPE.exec(node.type);
        if (m) {
            warn(ctx, node.id, `block_unavailable: the block type "${node.type}" is not provided by the theme or the plugins of the site: it is left out`);
            return ctx.preview ? placeholder(ctx, node.id, `Block from "${m[1]}" is not available`, nested) : '';
        }
        warn(ctx, node.id, `unknown block type "${node.type}"`);
        return ctx.preview ? placeholder(ctx, node.id, `Unknown block type "${node.type}"`, nested) : '';
    }
    if (++ctx.rendered > MAX_RENDERED_BLOCKS || ctx.bytes > MAX_PAGE_BYTES) {
        if (!ctx.budgetWarned) {
            ctx.budgetWarned = true;
            warn(ctx, null, `page_too_large: a page renders at most ${MAX_RENDERED_BLOCKS} blocks and ${MAX_PAGE_BYTES} bytes of block HTML (parts included); the rest is left out`);
        }
        return '';
    }
    if (depth > MAX_DEPTH) {
        warn(ctx, node.id, 'blocks are nested too deep');
        return ctx.preview ? placeholder(ctx, node.id, `${def.title}: nested too deep`, nested) : '';
    }
    ctx.usedTypes.add(def.type);
    const block = node as unknown as BlockNode;
    const rawSettings = isObject(block.settings) ? block.settings : {};
    const settings = resolveTextBindings(rawSettings, def.fields, ctx.texts, ctx.textsUsed, (name) => warn(ctx, block.id, `site_text_missing: the site has no text "${name}"`), (name, field, note) => warn(ctx, block.id, `site_text_fitted: the text "${name}" does not fit the field ${field.name}: ${note}`));
    const reader = new Reader(settings, def.fields, '', ctx.preview && !ctx.builtin);
    const before = ctx.warnings.length;
    const startBytes = ctx.bytes;
    const html = render(block, reader, ctx, nested, depth);
    // the block's own HTML: what its children already added is not counted twice
    ctx.bytes += utf8Length(html) - (ctx.bytes - startBytes);
    if (html === '' && ctx.preview) {
        return placeholder(ctx, block.id, missingText(def, reader, ctx.warnings.slice(before)), nested);
    }
    return html;
}

/** The title of a hero as it will be written: its own text, or the site's text it is bound to (as the field takes it); '' when it has none. */
function heroTitle(v: unknown, texts: Record<string, string>): string {
    const name = textBinding(v);
    if (name !== null) {
        const f = catalog.blocks.find((x) => x.type === 'hero')?.fields.find((x) => x.name === 'title');
        return Object.prototype.hasOwnProperty.call(texts, name) && f ? fitBoundText(f, texts[name]).text : '';
    }
    return typeof v === 'string' ? v : '';
}

/** The id of the first hero (document order) with a title: it carries the page's h1. */
export function findH1Block(blocks: unknown, texts: Record<string, string> = {}): string | null {
    if (!Array.isArray(blocks)) {
        return null;
    }
    for (const b of blocks) {
        if (!isObject(b)) {
            continue;
        }
        if (b.type === 'hero' && typeof b.id === 'string' && isObject(b.settings) && heroTitle(b.settings.title, texts) !== '') {
            return b.id;
        }
        const inner = findH1Block(b.children, texts);
        if (inner) {
            return inner;
        }
    }
    return null;
}

export { toLink };
