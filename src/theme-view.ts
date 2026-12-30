import { compileTemplate, newRenderBudget } from './block-template';
import type { CompiledTemplate, RenderBudget } from './block-template';
import { cssQuote, processCss } from './css-check';
import { cssUrl, esc } from './html';
import { sha256Hex } from './sha256';
import { OWN_TYPE, catalogFor } from './theme-blocks';
import { pathProblem } from './theme-package';
import type { BlockDefinition, Catalog, SiteBundle, SiteFile, ThemeBlock, ThemeFont } from './types';
import { isObject, utf8Length } from './util';

/** What a preview asks its caller for: the address of a file of a theme or a pack (an image, a font, a script). */
export interface AssetRef {
    owner: 'theme' | 'pack';
    id: string;
    /** The path in the package (`assets/logo.svg`, `js/app.js`). */
    path: string;
    kind: 'asset' | 'script';
}
export type AssetResolver = (ref: AssetRef) => string | null | undefined;

export type ViewMode = { kind: 'build' } | { kind: 'preview'; resolve?: AssetResolver };

interface Owner {
    kind: 'theme' | 'pack';
    id: string;
    /** The file name prefix in `/assets/`: `theme` or `pack.<id>`, so a built address says whose file it is. */
    prefix: string;
    files: Map<string, Uint8Array | string>;
    css: Array<{ path: string; content: string }>;
    js: Array<{ path: string; content: string }>;
    fonts: ThemeFont[];
    publicRoutes: string[];
}

export interface OwnRuntime {
    def: BlockDefinition;
    template: CompiledTemplate;
    owner: Owner;
}

const MIME: Record<string, string> = {
    png: 'image/png', jpg: 'image/jpeg', jpeg: 'image/jpeg', gif: 'image/gif', webp: 'image/webp', avif: 'image/avif', svg: 'image/svg+xml', ico: 'image/x-icon', woff2: 'font/woff2',
};
const ASSET_PATH = /^(?:assets\/(?:[a-z0-9._-]+\/){0,3}[a-z0-9._-]+\.(?:png|jpe?g|gif|webp|avif|svg|ico)|fonts\/[a-z0-9._-]+\.woff2)$/;
/** The length of the hash in the name of a built file. */
export const HASH_LENGTH = 20;
const B64 = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/';

export function toBase64(bytes: Uint8Array): string {
    let out = '';
    for (let i = 0; i < bytes.length; i += 3) {
        const n = (bytes[i] << 16) | ((bytes[i + 1] ?? 0) << 8) | (bytes[i + 2] ?? 0);
        out += B64[(n >> 18) & 63] + B64[(n >> 12) & 63] + (i + 1 < bytes.length ? B64[(n >> 6) & 63] : '=') + (i + 2 < bytes.length ? B64[n & 63] : '=');
    }
    return out;
}

function asText(content: Uint8Array | string): string | null {
    if (typeof content === 'string') {
        return content;
    }
    try {
        return new TextDecoder('utf-8', { fatal: true }).decode(content);
    } catch {
        return null;
    }
}

function fileMap(files: unknown, warnings: string[], what: string): Map<string, Uint8Array | string> {
    const map = new Map<string, Uint8Array | string>();
    for (const f of Array.isArray(files) ? files.slice(0, 400) : []) {
        if (isObject(f) && typeof f.path === 'string' && pathProblem(f.path) === null && (typeof f.content === 'string' || f.content instanceof Uint8Array)) {
            if (!map.has(f.path)) {
                map.set(f.path, f.content);
            }
        } else {
            warnings.push(`${what}: a file with an invalid path or content is skipped`);
        }
    }
    return map;
}

/**
 * The theme and the block packs of a bundle, ready to render: the catalogue with their blocks, the compiled templates, and the
 * files they bring (images and fonts get hashed addresses in a build; a preview asks the caller). One view per build or preview.
 */
export class ThemeView {
    readonly catalog: Catalog;
    readonly own = new Map<string, OwnRuntime>();
    /** Problems found while preparing the theme and packs; the build adds them to its warnings. */
    readonly warnings: string[] = [];
    /** The work the templates of the whole build or preview may do together (see `renderTemplate`). */
    readonly budget: RenderBudget = newRenderBudget();
    /** The origins of the addresses the caller gave a preview (`'self'` for a relative one): what its policy lets scripts and fonts load from. */
    readonly assetOrigins = new Set<string>();
    /** What a preview's policy lets run as a script: the exact address of each script (`https://host/path`), `'self'` for a relative one, `blob:` for a blob. */
    readonly scriptSources = new Set<string>();
    readonly packs = new Map<string, Owner>();
    readonly theme: Owner | null;
    readonly themeVersion: string | null;
    private readonly emitted = new Map<string, SiteFile>();
    private readonly addresses = new Map<string, string | null>();

    constructor(
        readonly bundle: SiteBundle,
        readonly mode: ViewMode = { kind: 'build' },
    ) {
        const w = this.warnings;
        const t = bundle.theme;
        this.theme = t ? { kind: 'theme', id: t.id, prefix: 'theme', files: fileMap(t.files, w, `theme ${t.id}`), css: t.css.map((content, i) => ({ path: `css/${i}.css`, content })), js: t.js, fonts: t.fonts ?? [], publicRoutes: [] } : null;
        this.themeVersion = t ? t.version : null;
        for (const p of bundle.packs ?? []) {
            const files = fileMap(p.files, w, `plugin ${p.id}`);
            const text = (paths: string[] | undefined): Array<{ path: string; content: string }> =>
                (paths ?? []).flatMap((path) => {
                    const c = files.get(path);
                    const s = c === undefined ? null : asText(c);
                    if (s === null) {
                        w.push(`plugin ${p.id}: the file ${path} is missing or is not text: it is skipped`);
                        return [];
                    }
                    return [{ path, content: s }];
                });
            this.packs.set(p.id, { kind: 'pack', id: p.id, prefix: `pack.${p.id}`, files, css: text(p.css), js: text(p.js), fonts: [], publicRoutes: p.publicRoutes ?? [] });
        }
        this.catalog = catalogFor(t, bundle.packs);
        const defs = new Map(this.catalog.blocks.filter((b) => b.source).map((b) => [b.type, b]));
        const blocks: Array<{ block: ThemeBlock; owner: Owner }> = [];
        if (t && this.theme) {
            t.blocks.forEach((b) => blocks.push({ block: b, owner: this.theme as Owner }));
        }
        for (const p of bundle.packs ?? []) {
            p.blocks.forEach((b) => blocks.push({ block: b, owner: this.packs.get(p.id) as Owner }));
        }
        for (const { block, owner } of blocks) {
            const def = defs.get(block.type);
            if (!def || def.source?.id !== owner.id || this.own.has(block.type)) {
                continue;
            }
            const source = owner.files.get(block.template);
            const text = source === undefined ? null : asText(source);
            if (text === null) {
                w.push(`block_template_invalid: ${block.type}: the template ${block.template} is missing: the block is left out`);
                continue;
            }
            const c = compileTemplate(text, { fields: def.fields, container: def.container === true, hasFile: (p) => owner.files.has(p) && ASSET_PATH.test(p) });
            if (!c.template) {
                w.push(`block_template_invalid: ${block.type}: ${block.template}:${c.errors[0].line}: ${c.errors[0].code}: ${c.errors[0].message}: the block is left out`);
                continue;
            }
            this.own.set(block.type, { def, template: c.template, owner });
        }
    }

    private noteOrigin(address: string): void {
        const m = /^[A-Za-z][A-Za-z0-9+.-]*:\/\/[^/?#\s;,'"]+/.exec(address);
        if (m) {
            this.assetOrigins.add(m[0]);
        } else if (address.startsWith('/') && !address.startsWith('//')) {
            this.assetOrigins.add("'self'");
        }
    }

    /** The first 20 hex characters (80 bits) of the SHA-256 of a file: the name of a built file. */
    protected hash(content: Uint8Array | string): string {
        return sha256Hex(content).slice(0, HASH_LENGTH);
    }

    /** Adds a built file; two different files with one address are an error of the build. */
    private emit(file: string, entry: SiteFile): void {
        const known = this.emitted.get(file);
        if (known === undefined) {
            this.emitted.set(file, entry);
        } else if (known.content !== entry.content || known.contentType !== entry.contentType) {
            throw new Error(`asset_collision: two different files of the theme or its plugins have the address ${file}`);
        }
    }

    /** The built address of a file of a theme or pack (`/prefix/assets/theme.<hash>.svg`), or null. */
    assetUrl(owner: Owner, path: string): string | null {
        const key = `${owner.prefix}\n${path}`;
        const known = this.addresses.get(key);
        if (known !== undefined) {
            return known;
        }
        const address = this.resolveAsset(owner, path);
        this.addresses.set(key, address);
        return address;
    }

    private resolveAsset(owner: Owner, path: string): string | null {
        const content = owner.files.get(path);
        if (content === undefined || !ASSET_PATH.test(path)) {
            return null;
        }
        const ext = path.slice(path.lastIndexOf('.') + 1);
        const mime = MIME[ext];
        if (this.mode.kind === 'preview') {
            const given = this.mode.resolve?.({ owner: owner.kind, id: owner.id, path, kind: 'asset' });
            if (typeof given === 'string') {
                this.noteOrigin(given);
                return given;
            }
            // no address from the caller: the file travels inside the page
            const bytes = typeof content === 'string' ? null : content;
            const size = bytes ? bytes.length : utf8Length(content as string);
            if (size > 2 * 1024 * 1024) {
                return null;
            }
            return `data:${mime};base64,${toBase64(bytes ?? new TextEncoder().encode(content as string))}`;
        }
        const isText = ext === 'svg';
        const text = isText ? asText(content) : null;
        const hash = this.hash(isText && text !== null ? text : typeof content === 'string' ? new TextEncoder().encode(content) : content);
        const file = `/assets/${owner.prefix}.${hash}.${ext}`;
        this.emit(
            file,
            isText && text !== null
                ? { path: file, contentType: mime, content: text }
                : { path: file, contentType: mime, content: toBase64(typeof content === 'string' ? new TextEncoder().encode(content) : content), encoding: 'base64' },
        );
        return this.bundle.site.basePath + file;
    }

    private cssOf(owner: Owner, label: string): string {
        let out = '';
        for (const f of owner.fonts) {
            // checked again here: this class is exported with its bundle, and what it writes goes straight into the stylesheet
            if (!/^[A-Za-z0-9 ._-]{1,40}$/.test(f.family) || !/^[1-9]00(?: [1-9]00)?$/.test(f.weight) || (f.style !== 'normal' && f.style !== 'italic')) {
                this.warnings.push(`${label}: the font ${String(f.family).slice(0, 40)} has a family, weight or style that is not valid: the font is left out`);
                continue;
            }
            const address = this.assetUrl(owner, f.file);
            if (address) {
                out += `@font-face{font-family:${cssQuote(f.family)};src:url(${cssQuote(cssUrl(address))}) format("woff2");font-weight:${f.weight};font-style:${f.style};font-display:swap}\n`;
            } else {
                this.warnings.push(`${label}: the font file ${f.file} is missing: the font is left out`);
            }
        }
        for (const file of owner.css) {
            const dir = file.path.includes('/') ? file.path.slice(0, file.path.lastIndexOf('/')) : '';
            const r = processCss(file.content, { baseDir: dir, resolve: (p) => this.assetUrl(owner, p) });
            if (r.errors.length > 0) {
                this.warnings.push(`theme_css_invalid: ${label}: ${file.path}:${r.errors[0].line}: ${r.errors[0].code}: ${r.errors[0].message}: the stylesheet is left out`);
            } else {
                out += r.css + '\n';
            }
        }
        return out;
    }

    /** The CSS of the theme (fonts, then the stylesheets in order). */
    themeCss(): string {
        return this.theme ? this.cssOf(this.theme, `theme ${this.theme.id}`) : '';
    }

    /** The CSS of the packs in `used`, by pack id. */
    packCss(used: Iterable<string>): string {
        let out = '';
        for (const id of [...used].sort()) {
            const p = this.packs.get(id);
            if (p) {
                out += this.cssOf(p, `plugin ${id}`);
            }
        }
        return out;
    }

    /** The ids of the packs that own a block type in `types`. */
    packsUsed(types: Iterable<string>): Set<string> {
        const out = new Set<string>();
        for (const t of types) {
            const m = OWN_TYPE.exec(t);
            const owner = m ? this.own.get(t)?.owner : undefined;
            if (owner && owner.kind === 'pack') {
                out.add(owner.id);
            }
        }
        return out;
    }

    private scriptAddress(owner: Owner, js: { path: string; content: string }): string | null {
        if (this.mode.kind === 'preview') {
            const given = this.mode.resolve?.({ owner: owner.kind, id: owner.id, path: js.path, kind: 'script' });
            if (typeof given === 'string') {
                this.noteOrigin(given);
                const exact = /^https?:\/\/[^?#\s;,'"]+/i.exec(given);
                this.scriptSources.add(exact ? exact[0] : /^blob:/i.test(given) ? 'blob:' : given.startsWith('/') && !given.startsWith('//') ? "'self'" : '');
                this.scriptSources.delete('');
                return given;
            }
            return null;
        }
        const file = `/assets/${owner.prefix}.${this.hash(js.content)}.js`;
        this.emit(file, { path: file, contentType: 'text/javascript', content: js.content });
        return this.bundle.site.basePath + file;
    }

    /** The scripts of a page: those of the theme, then of the packs whose blocks the page uses (`address` and its `<script src defer>` tag). */
    scriptEntries(usedPacks: Iterable<string>): Array<{ address: string; tag: string }> {
        const entries: Array<{ address: string; tag: string }> = [];
        const add = (owner: Owner | undefined): void => {
            for (const js of owner?.js ?? []) {
                const address = this.scriptAddress(owner as Owner, js);
                const tag = address === null ? null : `<script src="${esc(address)}" defer></script>`;
                if (address !== null && tag && !entries.some((e) => e.tag === tag)) {
                    entries.push({ address, tag });
                }
            }
        };
        add(this.theme ?? undefined);
        for (const id of [...usedPacks].sort()) {
            add(this.packs.get(id));
        }
        return entries;
    }

    /** The `<script src defer>` tags of a page. */
    scriptTags(usedPacks: Iterable<string>): string[] {
        return this.scriptEntries(usedPacks).map((e) => e.tag);
    }

    /** The addresses of the scripts of a page. */
    scriptAddresses(usedPacks: Iterable<string>): string[] {
        return this.scriptEntries(usedPacks).map((e) => e.address);
    }

    /** Whether the bundle has a theme or packs: their pages are scanned once more when they are written. */
    get hasThemeOrPacks(): boolean {
        return this.theme !== null || this.packs.size > 0;
    }

    /** Files a build adds for the theme and packs: images, fonts and scripts, by path. */
    files(): SiteFile[] {
        return [...this.emitted.values()].sort((a, b) => (a.path < b.path ? -1 : a.path > b.path ? 1 : 0));
    }
}
