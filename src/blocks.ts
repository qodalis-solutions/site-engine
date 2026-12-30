import { MAX_DEPTH } from './catalog';
import { Reader, imageHtml, linkAttrs, resolveLink, toLink, warn } from './context';
import type { RenderCtx } from './context';
import { cls, esc, safeAssetUrl, textHtml } from './html';
import { iconSvg } from './icons';
import { renderMarkdown } from './markdown';
import type { BlockDefinition, BlockNode, FormField, LinkValue } from './types';
import { isValidAnchor } from './links';
import { isObject } from './util';

type Renderer = (node: BlockNode, r: Reader, ctx: RenderCtx, nested: boolean, depth: number) => string;

const HIDE_ON = ['mobile', 'tablet', 'desktop'];

function open(
    tag: string,
    node: BlockNode,
    ctx: RenderCtx,
    nested: boolean | null,
    classes: Array<string | false | undefined>,
    anchor = '',
): string {
    const hide = Array.isArray(node.hideOn)
        ? HIDE_ON.filter((h) => (node.hideOn as unknown[]).includes(h)).map((h) => `qs-hide-${h}`)
        : [];
    const c = cls('qs-b', `qs-${node.type === 'richText' ? 'rich-text' : node.type}`, ...classes, nested === null ? '' : nested ? 'qs-nested' : 'qs-top', ...hide);
    let h = `<${tag} class="${c}"`;
    if (anchor && isValidAnchor(anchor)) {
        h += ` id="${anchor}"`;
    }
    if (ctx.preview) {
        h += ` data-block-id="${esc(node.id)}"`;
    }
    return h + '>';
}

function button(ctx: RenderCtx, blockId: string, label: string, link: LinkValue | null, kind: 'primary' | 'secondary'): string {
    if (!label || !link) {
        return '';
    }
    const c = `qs-btn qs-btn-${kind}`;
    const resolved = resolveLink(ctx, link);
    if (!resolved) {
        warn(ctx, blockId, 'a button links to a page that is not in the site');
        return `<span class="${c}">${esc(label)}</span>`;
    }
    return `<a class="${c}"${linkAttrs(resolved)}>${esc(label)}</a>`;
}

function actions(ctx: RenderCtx, id: string, r: Reader): string {
    const a =
        button(ctx, id, r.str('primaryLabel'), r.link('primaryLink'), 'primary') +
        button(ctx, id, r.str('secondaryLabel'), r.link('secondaryLink'), 'secondary');
    return a ? `<div class="qs-actions">${a}</div>` : '';
}

function sectionHead(title: string, text: string): string {
    if (!title && !text) {
        return '';
    }
    return (
        '<div class="qs-sec-head">' +
        (title ? `<h2 class="qs-sec-title">${esc(title)}</h2>` : '') +
        (text ? `<div class="qs-sec-text">${textHtml(text)}</div>` : '') +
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
    if (!Array.isArray(node.children) || depth >= MAX_DEPTH) {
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

const hero: Renderer = (node, r, ctx, nested) => {
    let layout = r.sel('layout');
    const mediaId = r.str('image');
    let img: string | null = null;
    if (mediaId && layout === 'image-background') {
        img = imageHtml(ctx, node.id, mediaId, { alt: '', className: 'qs-hero-bg' });
    } else if (mediaId && layout === 'split') {
        img = imageHtml(ctx, node.id, mediaId);
    } else if (mediaId) {
        warn(ctx, node.id, 'the hero image is only shown in the split and image-background layouts');
    }
    if (!img) {
        layout = 'centered';
    }
    const tag = ctx.h1Block === node.id ? 'h1' : 'h2';
    const title = r.str('title');
    const text = r.str('text');
    const eyebrow = r.str('eyebrow');
    return (
        open('section', node, ctx, nested, [`qs-hero-${layout}`, layout === 'image-background' && 'qs-on-dark']) +
        (layout === 'image-background' ? `${img}<div class="qs-hero-scrim"></div>` : '') +
        '<div class="qs-hero-inner"><div class="qs-hero-copy">' +
        (eyebrow ? `<p class="qs-eyebrow">${esc(eyebrow)}</p>` : '') +
        (title ? `<${tag} class="qs-hero-title">${esc(title)}</${tag}>` : '') +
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
    const img = imageHtml(ctx, node.id, r.str('image'));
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
        (caption ? `<figcaption>${esc(caption)}</figcaption>` : '') +
        '</figure>'
    );
};

const gallery: Renderer = (node, r, ctx, nested) => {
    let items = '';
    for (const it of r.list('images')) {
        const img = imageHtml(ctx, node.id, it.str('image'));
        if (img) {
            const cap = it.str('caption');
            items += `<li><figure>${img}${cap ? `<figcaption>${esc(cap)}</figcaption>` : ''}</figure></li>`;
        }
    }
    return open('div', node, ctx, nested, []) + `<ul class="qs-grid qs-g${r.num('columns')}">${items}</ul></div>`;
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
        open('figure', node, ctx, nested, []) + body + (caption ? `<figcaption>${esc(caption)}</figcaption>` : '') + '</figure>'
    );
};

const cards: Renderer = (node, r, ctx, nested) => {
    const h = r.str('title') ? 'h3' : 'h2';
    let items = '';
    for (const it of r.list('items')) {
        const img = it.str('image') ? imageHtml(ctx, node.id, it.str('image')) : null;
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
            `<${h} class="qs-card-title">${titleHtml}</${h}>` +
            (text ? `<div class="qs-card-text">${textHtml(text)}</div>` : '') +
            (resolved && label ? `<p class="qs-card-link"><a${linkAttrs(resolved)}>${esc(label)}</a></p>` : '') +
            '</div></li>';
    }
    return (
        open('section', node, ctx, nested, [`qs-cards-${r.sel('style')}`]) +
        sectionHead(r.str('title'), '') +
        `<ul class="qs-grid qs-g${r.num('columns')}">${items}</ul></section>`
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
            `<${h} class="qs-feature-title">${esc(it.str('title'))}</${h}>` +
            (text ? `<div class="qs-feature-text">${textHtml(text)}</div>` : '') +
            '</li>';
    }
    return (
        open('section', node, ctx, nested, []) +
        sectionHead(r.str('title'), r.str('text')) +
        `<ul class="qs-grid qs-g${r.num('columns')}">${items}</ul></section>`
    );
};

const cta: Renderer = (node, r, ctx, nested) => {
    const style = r.sel('style');
    const text = r.str('text');
    return (
        open('section', node, ctx, nested, [`qs-cta-${style}`, style === 'band' && 'qs-on-primary']) +
        '<div class="qs-cta-inner">' +
        `<h2 class="qs-cta-title">${esc(r.str('title'))}</h2>` +
        (text ? `<div class="qs-cta-text">${textHtml(text)}</div>` : '') +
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
        const btn = button(ctx, node.id, p.str('buttonLabel'), p.link('buttonLink'), p.bool('highlighted') ? 'primary' : 'secondary');
        items +=
            `<li class="${cls('qs-plan', p.bool('highlighted') && 'qs-plan-hl')}">` +
            `<${h} class="qs-plan-name">${esc(p.str('name'))}</${h}>` +
            `<p class="qs-plan-price"><span class="qs-price">${esc(p.str('price'))}</span>` +
            (period ? ` <span class="qs-period">${esc(period)}</span>` : '') +
            '</p>' +
            (desc ? `<p class="qs-plan-desc">${esc(desc)}</p>` : '') +
            (lines.length ? `<ul class="qs-plan-features">${lines.map((l) => `<li>${esc(l)}</li>`).join('')}</ul>` : '') +
            (btn ? `<div class="qs-plan-action">${btn}</div>` : '') +
            '</li>';
    }
    return (
        open('section', node, ctx, nested, []) +
        sectionHead(r.str('title'), r.str('text')) +
        `<ul class="qs-grid qs-g${Math.min(Math.max(plans.length, 1), 3)} qs-plans">${items}</ul></section>`
    );
};

const faq: Renderer = (node, r, ctx, nested) => {
    let items = '';
    for (const it of r.list('items')) {
        items +=
            '<details class="qs-faq-item">' +
            `<summary>${esc(it.str('question'))}</summary>` +
            prose(ctx, it.str('answer')) +
            '</details>';
    }
    return (
        open('section', node, ctx, nested, []) +
        sectionHead(r.str('title'), '') +
        `<div class="qs-faq-list">${items}</div></section>`
    );
};

const testimonials: Renderer = (node, r, ctx, nested) => {
    let items = '';
    for (const it of r.list('items')) {
        const photo = it.str('photo') ? imageHtml(ctx, node.id, it.str('photo'), { className: 'qs-avatar' }) : null;
        const role = it.str('role');
        items +=
            '<li><figure class="qs-quote">' +
            `<blockquote>${textHtml(it.str('quote'))}</blockquote>` +
            '<figcaption>' +
            (photo ?? '') +
            `<span class="qs-quote-who"><strong>${esc(it.str('name'))}</strong>` +
            (role ? `<span class="qs-quote-role">${esc(role)}</span>` : '') +
            '</span></figcaption></figure></li>';
    }
    return (
        open('section', node, ctx, nested, []) +
        sectionHead(r.str('title'), '') +
        `<ul class="qs-grid qs-g${r.num('columns')}">${items}</ul></section>`
    );
};

const logos: Renderer = (node, r, ctx, nested) => {
    let items = '';
    for (const it of r.list('items')) {
        const img = imageHtml(ctx, node.id, it.str('image'));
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
        open('section', node, ctx, nested, [r.bool('grayscale') && 'qs-gray']) +
        sectionHead(r.str('title'), '') +
        `<ul class="qs-logo-row">${items}</ul></section>`
    );
};

const stats: Renderer = (node, r, ctx, nested) => {
    let items = '';
    for (const it of r.list('items')) {
        items +=
            '<div class="qs-stat">' +
            `<dt class="qs-stat-label">${esc(it.str('label'))}</dt>` +
            `<dd class="qs-stat-value">${esc(it.str('value'))}</dd></div>`;
    }
    return open('section', node, ctx, nested, []) + `<dl class="qs-grid qs-g${r.num('columns')}">${items}</dl></section>`;
};

const heading: Renderer = (node, r, ctx, nested) => {
    const level = r.sel('level');
    return (
        open(`h${level}`, node, ctx, nested, [`qs-ta-${r.sel('align')}`], r.str('anchor')) +
        `${esc(r.str('text'))}</h${level}>`
    );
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
        (title ? `<h2 class="qs-sec-title">${esc(title)}</h2>` : '') +
        (text ? `<div class="qs-sec-text">${textHtml(text)}</div>` : '') +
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

const RENDERERS: Record<string, Renderer> = {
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
    form: formBlock,
};

function missingText(def: BlockDefinition, r: Reader, added: string[]): string {
    for (const f of def.fields) {
        if (f.required && (f.type === 'media' || f.type === 'form') && r.str(f.name) === '') {
            return `${def.title}: choose ${f.type === 'media' ? 'an image' : 'a form'}`;
        }
    }
    const last = added[added.length - 1];
    return `${def.title}: ${last ? last.replace(/^Page [^:]*?, block [^:]*: /, '') : 'nothing to show yet'}`;
}

/** Renders one block node (any input shape: invalid nodes are skipped with a warning). In preview mode a block that renders nothing gets a placeholder, so every block has an element with `data-block-id`. */
export function renderBlock(node: unknown, ctx: RenderCtx, nested: boolean, depth: number): string {
    if (!isObject(node) || typeof node.type !== 'string' || typeof node.id !== 'string') {
        warn(ctx, null, 'a block is not an object with an id and a type');
        return isObject(node) && typeof node.id === 'string' && ctx.preview ? placeholder(ctx, node.id, 'This block has no type', nested) : '';
    }
    const def: BlockDefinition | undefined = ctx.defs.get(node.type);
    const render = def ? RENDERERS[node.type] : undefined;
    if (!def || !render) {
        warn(ctx, node.id, `unknown block type "${node.type}"`);
        return ctx.preview ? placeholder(ctx, node.id, `Unknown block type "${node.type}"`, nested) : '';
    }
    if (depth > MAX_DEPTH) {
        warn(ctx, node.id, 'blocks are nested too deep');
        return ctx.preview ? placeholder(ctx, node.id, `${def.title}: nested too deep`, nested) : '';
    }
    ctx.usedTypes.add(def.type);
    const block = node as unknown as BlockNode;
    const reader = new Reader(isObject(block.settings) ? block.settings : {}, def.fields);
    const before = ctx.warnings.length;
    const html = render(block, reader, ctx, nested, depth);
    if (html === '' && ctx.preview) {
        return placeholder(ctx, block.id, missingText(def, reader, ctx.warnings.slice(before)), nested);
    }
    return html;
}

/** The id of the first hero (document order) with a title: it carries the page's h1. */
export function findH1Block(blocks: unknown): string | null {
    if (!Array.isArray(blocks)) {
        return null;
    }
    for (const b of blocks) {
        if (!isObject(b)) {
            continue;
        }
        if (b.type === 'hero' && typeof b.id === 'string' && isObject(b.settings) && typeof b.settings.title === 'string' && b.settings.title !== '') {
            return b.id;
        }
        const inner = findH1Block(b.children);
        if (inner) {
            return inner;
        }
    }
    return null;
}

export { toLink };
