import { DEFAULT_MAX_ITEMS } from './catalog';
import { esc, safeAssetUrl } from './html';
import { isExternalUrl, isValidUrl } from './links';
import { actionLink } from './site-actions';
import type { ThemeView } from './theme-view';
import type { BlockDefinition, BundleForm, BundleMedia, BundlePage, BundlePart, CollectionInfo, Field, LinkValue, SiteAction, SiteBundle } from './types';
import { isObject } from './util';

export interface RenderCtx {
    bundle: SiteBundle;
    page: BundlePage;
    preview: boolean;
    warnings: string[];
    pagesById: Map<string, BundlePage>;
    formsById: Map<string, BundleForm>;
    /** The site's actions by id (valid ones). */
    actionsById: Map<string, SiteAction>;
    /** The parts of the site by id. */
    partsById: Map<string, BundlePart>;
    /** A prefix for the element ids a block writes (tabs): '' on the page, another one inside a part, so a part used twice never repeats an id. */
    scope: string;
    scopeCounter: number;
    /** Blocks rendered so far on this page (parts included), against `MAX_RENDERED_BLOCKS`. */
    rendered: number;
    /** `header` or `footer` while the chrome of the page renders, else null: names its navigation landmarks. */
    chrome: 'header' | 'footer' | null;
    /** How often each navigation name has been used on this page; a repeat gets a number so landmarks stay distinct. */
    navNames: Map<string, number>;
    carousels: number;
    budgetWarned: boolean;
    /** The UTF-8 bytes of the block HTML rendered so far on this page, against `MAX_PAGE_BYTES`. */
    bytes: number;
    /** How often each shared part has been used on this page. */
    sharedUses: Map<string, number>;
    /** Preview only: capture the HTML of the block with this id (and in this part: null = on the page itself). */
    capture: { id: string; partId: string | null } | null;
    captured: string | null;
    /** The id of the part being rendered (a header, a footer or a shared part), null on the page. */
    partId: string | null;
    /** Built-in header and footer blocks are not the author's: they carry no `data-block-id`. */
    builtin: boolean;
    /** The kind of the part being rendered inside a `shared` block (a part cannot hold another `shared`). */
    part: 'shared' | null;
    defs: Map<string, BlockDefinition>;
    /** The theme and block packs of the site: own blocks, block styles, files. */
    view: ThemeView;
    usedTypes: Set<string>;
    /** Style classes (`qs-pt-lg`, `qs-t:bg-primary`...) the blocks of the page use: the stylesheet gets their rules. */
    styleUsed: Set<string>;
    /** Media ids used as background images, and palette ids named by styles. */
    styleMedia: Set<string>;
    stylePalette: Set<string>;
    basePath: string;
    /** `true` until the first content image of the page is rendered. */
    firstImage: boolean;
    /** The block that carries the page's h1 (the first hero with a title), if any. */
    h1Block: string | null;
    /** Trusted fragments (template tokens, region markers) written as a private marker and put in at the end. */
    raws: string[];
    rawIndex: Map<string, number>;
    /** The collection of the item page being rendered. */
    item: { id: string; info: CollectionInfo } | null;
    /** The collection whose row a button being written belongs to (a row of a `data-list`); an item page uses `item`. */
    rowInfo?: CollectionInfo | null;
    /** The site's named texts, and the names this page used (header, footer and shared parts included). */
    texts: Record<string, string>;
    textsUsed: Set<string>;
}

/** A marker for a trusted fragment: the text is not escaped and is put in after the page is complete. */
export function raw(ctx: RenderCtx, fragment: string): string {
    let i = ctx.rawIndex.get(fragment);
    if (i === undefined) {
        i = ctx.raws.length;
        ctx.raws.push(fragment);
        ctx.rawIndex.set(fragment, i);
    }
    return `\uE000${i}\uE001`;
}

/** A template token (`{{name}}` or `{{name|mod}}`) for the region fill. */
export function token(ctx: RenderCtx, name: string, mod?: string): string {
    return raw(ctx, `{{${name}${mod ? '|' + mod : ''}}}`);
}

/** Puts the trusted fragments in and writes every other `{{` as `&#123;&#123;`. */
export function finalizeHtml(html: string, ctx: RenderCtx): string {
    const out = html.replace(/\{\{/g, '&#123;&#123;').replace(/\uE000(\d+)\uE001/g, (_m, i: string) => ctx.raws[+i] ?? '');
    // A placeholder that survives would put a private character in a file (or in a marker's JSON): that is a bug, never output.
    if (/[\uE000\uE001]/.test(out)) {
        throw new Error(`site-engine: an internal placeholder survived in the output of page ${ctx.page.path}`);
    }
    return out;
}

const checkedParts = new WeakMap<string[], Set<string>>();

/** True the first time a part is asked about in a build (the warnings array is the build's): a part's document is validated once per build or preview call, not on every use. */
export function firstCheckOfPart(ctx: RenderCtx, partId: string): boolean {
    let seen = checkedParts.get(ctx.warnings);
    if (!seen) {
        seen = new Set();
        checkedParts.set(ctx.warnings, seen);
    }
    if (seen.has(partId)) {
        return false;
    }
    seen.add(partId);
    return true;
}

/** Whether a document holds a block of this type, at any depth. */
export function hasBlockType(blocks: unknown, type: string, depth = 0): boolean {
    if (!Array.isArray(blocks) || depth > 12) {
        return false;
    }
    return blocks.some((b) => isObject(b) && (b.type === type || hasBlockType(b.children, type, depth + 1)));
}

const seenWarnings = new WeakMap<string[], Set<string>>();

/** Adds a warning unless the build already has it (a Set, so a build of many warnings stays linear). */
export function warnOnce(ctx: RenderCtx, message: string): void {
    let seen = seenWarnings.get(ctx.warnings);
    if (!seen) {
        seen = new Set(ctx.warnings);
        seenWarnings.set(ctx.warnings, seen);
    }
    if (!seen.has(message)) {
        seen.add(message);
        ctx.warnings.push(message);
    }
}

export function warn(ctx: RenderCtx, blockId: string | null, message: string): void {
    ctx.warnings.push(`Page ${ctx.page.path}${blockId ? `, block ${blockId}` : ''}: ${message}`);
}

/** Reads settings leniently: wrong types give the field's default, never an error. */
export class Reader {
    constructor(
        private readonly raw: Record<string, unknown>,
        private readonly fields: Field[],
        /** The path of this object in the block's settings (`items.2.`), for the preview markers. */
        private readonly prefix = '',
        private readonly preview = false,
    ) {}

    /** In the preview, the marker that tells the editor which setting an element shows: ` data-qs-field="items.2.title"`; otherwise ''. */
    fa(name: string): string {
        return this.preview ? ` data-qs-field="${this.prefix}${name}"` : '';
    }

    /** In the preview, the marker that tells the editor which media setting an image shows: ` data-qs-media="items.2.image"`; otherwise ''. */
    ma(name: string): string {
        return this.preview ? ` data-qs-media="${this.prefix}${name}"` : '';
    }

    private field(name: string): Field | undefined {
        return this.fields.find((f) => f.name === name);
    }

    /** Whether the setting is a non-empty string. */
    has(name: string): boolean {
        const v = this.raw[name];
        return typeof v === 'string' && v !== '';
    }

    /** The raw value of a setting (an own property only). */
    value(name: string): unknown {
        return Object.prototype.hasOwnProperty.call(this.raw, name) ? this.raw[name] : undefined;
    }

    str(name: string): string {
        const v = this.raw[name];
        return typeof v === 'string' ? v : '';
    }

    sel(name: string): string {
        const f = this.field(name);
        const v = this.raw[name];
        const values = (f?.options ?? []).map((o) => o.value);
        if (typeof v === 'string' && values.includes(v)) {
            return v;
        }
        return typeof f?.default === 'string' ? f.default : (values[0] ?? '');
    }

    /** A number setting: the value when it is a finite number, clamped to the range and rounded down, else `fallback`. */
    int(name: string, fallback: number, min: number, max: number): number {
        const v = this.raw[name];
        return typeof v === 'number' && Number.isFinite(v) ? Math.min(max, Math.max(min, Math.floor(v))) : fallback;
    }

    num(name: string): number {
        return parseInt(this.sel(name), 10);
    }

    bool(name: string): boolean {
        const v = this.raw[name];
        if (typeof v === 'boolean') {
            return v;
        }
        return this.field(name)?.default === true;
    }

    link(name: string): LinkValue | null {
        return toLink(this.raw[name]);
    }

    list(name: string): Reader[] {
        const f = this.field(name);
        const v = this.raw[name];
        if (!f || !Array.isArray(v)) {
            return [];
        }
        const out: Reader[] = [];
        const max = f.maxItems ?? DEFAULT_MAX_ITEMS;
        for (let i = 0; i < v.length && out.length < max; i++) {
            const item = v[i];
            if (isObject(item)) {
                out.push(new Reader(item, f.itemFields ?? [], `${this.prefix}${name}.${i}.`, this.preview));
            }
        }
        return out;
    }
}

export function toLink(v: unknown): LinkValue | null {
    if (!isObject(v)) {
        return null;
    }
    if (v.type === 'page' && typeof v.pageId === 'string' && v.pageId !== '') {
        return { type: 'page', pageId: v.pageId };
    }
    if (v.type === 'url' && typeof v.url === 'string' && isValidUrl(v.url)) {
        return { type: 'url', url: v.url };
    }
    if (v.type === 'action') {
        return actionLink(v);
    }
    return null;
}

export interface ResolvedLink {
    href: string;
    external: boolean;
    pageId?: string;
}

/** The path an item page is addressed under: its parent (the path without the last segment; `/` for a page at the top). */
export function itemParent(path: string): string {
    const i = path.lastIndexOf('/');
    return i <= 0 ? '/' : path.slice(0, i);
}

/** An address and a key, with one slash between them. */
export function joinKey(address: string, key: string): string {
    return address.endsWith('/') ? address + key : `${address}/${key}`;
}

export function pageHref(basePath: string, path: string): string {
    return path === '/' ? basePath || '/' : basePath + path;
}

/** The address of a link, or null when it cannot be resolved (a page that is not in the bundle). */
export function resolveLink(ctx: RenderCtx, link: LinkValue | null): ResolvedLink | null {
    if (!link) {
        return null;
    }
    if (link.type === 'page') {
        const page = ctx.pagesById.get(link.pageId);
        return page ? { href: pageHref(ctx.basePath, page.path), external: false, pageId: page.id } : null;
    }
    if (link.type === 'action') {
        return null;
    }
    const url = link.url;
    if (url.charAt(0) === '/') {
        return { href: ctx.basePath + url, external: false };
    }
    return { href: url, external: isExternalUrl(url) };
}

export function linkAttrs(r: ResolvedLink, newTab = false): string {
    let a = ` href="${esc(r.href)}"`;
    if (newTab) {
        a += ' target="_blank"';
    }
    if (r.external || newTab) {
        a += ' rel="noopener"';
    }
    return a;
}

export interface ImageOptions {
    alt?: string;
    className?: string;
    /** The header logo: eager, and not counted as the first image of the page. */
    logo?: boolean;
    /** Preview: the `data-qs-media` marker (written by `Reader.ma`). */
    mediaAttr?: string;
}

/** `<img>` for a media id, or null (with a warning) when the media is missing or not an image. */
export function imageHtml(ctx: RenderCtx, blockId: string | null, mediaId: string, o: ImageOptions = {}): string | null {
    const m: BundleMedia | undefined = mediaId ? ctx.bundle.media[mediaId] : undefined;
    const src = m ? safeAssetUrl(m.url) : null;
    if (!m || !src || !/^image\//i.test(m.contentType || 'image/')) {
        warn(ctx, blockId, `media ${mediaId || '(none)'} is missing or is not an image`);
        return null;
    }
    const first = o.logo !== true && ctx.firstImage;
    if (o.logo !== true) {
        ctx.firstImage = false;
    }
    const alt = o.alt ?? m.alt ?? '';
    let h = `<img${o.className ? ` class="${o.className}"` : ''} src="${esc(src)}" alt="${esc(alt)}"${o.mediaAttr ?? ''}`;
    if (typeof m.width === 'number' && m.width > 0) {
        h += ` width="${Math.round(m.width)}"`;
    }
    if (typeof m.height === 'number' && m.height > 0) {
        h += ` height="${Math.round(m.height)}"`;
    }
    if (first) {
        h += ' loading="eager" fetchpriority="high"';
    } else {
        h += o.logo ? ' loading="eager"' : ' loading="lazy"';
    }
    h += ' decoding="async">';
    return h;
}
