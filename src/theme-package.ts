import { compileTemplate } from './block-template';
import { catalog } from './catalog';
import { processCss } from './css-check';
import { OWN_TYPE, STYLE_ID, catalogFor, sanitizeFields, validClassName, MAX_BLOCKS_PER_PACKAGE, MAX_STYLES_PER_BLOCK } from './theme-blocks';
import { svgProblem } from './svg-check';
import { textBinding } from './site-texts';
import { contrastRatio, validateTheme } from './theme';
import type { BlockDefinition, BlockPack, BundleTheme, Catalog, Field, PackageFile, PageDocument, ThemeBlock, ThemeFont, ThemeManifest, ThemeTokens } from './types';
import { isObject, utf8Length } from './util';
import { validateDocument } from './validate';

/**
 * Reads a theme package (the files of a folder, a `.zip` or an npm tarball, in memory) and checks all of it. The checks are the
 * contract of the three servers; the codes are stable. Nothing is thrown for a bad package: it is `errors`.
 */
export interface PackageIssue {
    /** The file the problem is in (`theme.json`, `blocks/hero.html`, `css/theme.css`), or `` for the package as a whole. */
    path: string;
    code: string;
    message: string;
    /** For a manifest: the field (`tokens.colors.text`, `blocks[0].fields[1]`). */
    field?: string;
    /** For a text file: the line (from 1). */
    line?: number;
}

export interface ThemePackageResult {
    /** The manifest as written, or null when `theme.json` is missing or is not an object. */
    manifest: ThemeManifest | null;
    errors: PackageIssue[];
    warnings: PackageIssue[];
    /** What `SiteBundle.theme` takes, or null when there are errors. */
    theme: BundleTheme | null;
}

export const PACKAGE_LIMITS = {
    packedBytes: 20 * 1024 * 1024,
    unpackedBytes: 40 * 1024 * 1024,
    files: 400,
    fileBytes: 5 * 1024 * 1024,
    textFileBytes: 512 * 1024,
    maxCss: 8,
    maxJs: 8,
    maxScreenshots: 9,
    pathLength: 160,
} as const;

const SEMVER = /^(0|[1-9]\d*)\.(0|[1-9]\d*)\.(0|[1-9]\d*)(?:-[0-9A-Za-z.-]+)?(?:\+[0-9A-Za-z.-]+)?$/;
const THEME_ID = /^[a-z][a-z0-9-]{1,39}$/;
const FILE_ID = /^[a-z0-9][a-z0-9-]{0,63}$/;
const IMAGE_EXT = 'png|jpe?g|gif|webp|avif|svg|ico';
/** `README.md`, `LICENSE`, `LICENSE.md` and `licenses/<name>.txt`: kept in the package (a font's licence travels with it), never built into a site. */
const DOC_PATH = /^(?:README\.md|LICENSE|LICENSE\.md|licenses\/[A-Za-z0-9][A-Za-z0-9._-]{0,59}\.txt)$/;
const PATH_RULES: Array<[string, RegExp]> = [
    ['package', /^package\.json$/],
    ['manifest', /^theme\.json$/],
    ['screenshot', /^screenshots\/[a-z0-9._-]+\.(?:png|jpe?g|webp)$/],
    ['font', /^fonts\/[a-z0-9._-]+\.woff2$/],
    ['asset', new RegExp(`^assets/(?:[a-z0-9._-]+/){0,3}[a-z0-9._-]+\\.(?:${IMAGE_EXT})$`)],
    ['css', /^css\/[a-z0-9._-]+\.css$/],
    ['js', /^js\/[a-z0-9._-]+\.js$/],
    ['block', /^blocks\/[a-z][a-z0-9-]{0,39}\.html$/],
    ['part', /^parts\/[a-z0-9][a-z0-9-]{0,63}\.json$/],
    ['page', /^pages\/[a-z0-9][a-z0-9-]{0,63}\.json$/],
    ['section', /^sections\/[a-z0-9][a-z0-9-]{0,63}\.json$/],
    ['doc', DOC_PATH],
];

type Kind = 'package' | 'manifest' | 'screenshot' | 'font' | 'asset' | 'css' | 'js' | 'block' | 'part' | 'page' | 'section' | 'doc';
const TEXT_KINDS = new Set<Kind>(['package', 'manifest', 'css', 'js', 'block', 'part', 'page', 'section', 'doc']);
/** A README, a LICENSE or a licence text is at most this long. */
const DOC_BYTES = 64 * 1024;

export function pathProblem(path: unknown): string | null {
    if (typeof path !== 'string' || path === '') {
        return 'The path is empty.';
    }
    if (path.length > PACKAGE_LIMITS.pathLength) {
        return `The path has more than ${PACKAGE_LIMITS.pathLength} characters.`;
    }
    if (!/^[a-z0-9._/-]+$/.test(path)) {
        return 'A path has only a-z, 0-9, ., _, - and /.';
    }
    if (path.startsWith('/') || path.endsWith('/') || path.includes('//')) {
        return 'A path is relative and has no empty part.';
    }
    if (path.split('/').some((s) => s === '.' || s === '..' || s.startsWith('.'))) {
        return 'A path has no ".", ".." or hidden part.';
    }
    return null;
}

/**
 * Paths that name one file for a file system or a reader that folds ASCII case (`A`..`Z` to `a`..`z`, nothing else: paths are
 * ASCII), or that sit below a path that is a file. Checked for the whole list, so the order does not matter; the error is on
 * the later path (same name) or on the path below the file. Ports and the servers' tarball reader use the same rule.
 */
function treeProblems(paths: string[]): Array<[string, string, string]> {
    const out: Array<[string, string, string]> = [];
    const fold = (p: string): string => p.replace(/[A-Z]/g, (c) => String.fromCharCode(c.charCodeAt(0) + 32));
    const byFold = new Map<string, string>();
    const unique: string[] = [];
    for (const p of paths) {
        const key = fold(p);
        if (byFold.has(key)) {
            out.push([p, 'duplicate_path', `${p} and ${byFold.get(key)} are the same name when case is ignored.`]);
        } else {
            byFold.set(key, p);
            unique.push(p);
        }
    }
    for (const p of unique) {
        const parts = fold(p).split('/');
        for (let i = 1; i < parts.length; i++) {
            if (byFold.has(parts.slice(0, i).join('/'))) {
                out.push([p, 'path_conflict', `${p} is inside ${byFold.get(parts.slice(0, i).join('/'))}, which is a file.`]);
                break;
            }
        }
    }
    return out;
}

function kindOf(path: string): Kind | null {
    for (const [kind, re] of PATH_RULES) {
        if (re.test(path)) {
            return kind as Kind;
        }
    }
    return null;
}

const MAGIC: Record<string, (b: Uint8Array) => boolean> = {
    png: (b) => b.length > 24 && b[0] === 0x89 && b[1] === 0x50 && b[2] === 0x4e && b[3] === 0x47 && b[4] === 0x0d && b[5] === 0x0a && b[6] === 0x1a && b[7] === 0x0a,
    jpg: (b) => b.length > 4 && b[0] === 0xff && b[1] === 0xd8 && b[2] === 0xff,
    gif: (b) => b.length > 6 && b[0] === 0x47 && b[1] === 0x49 && b[2] === 0x46 && b[3] === 0x38,
    webp: (b) => b.length > 30 && b[0] === 0x52 && b[1] === 0x49 && b[2] === 0x46 && b[3] === 0x46 && b[8] === 0x57 && b[9] === 0x45 && b[10] === 0x42 && b[11] === 0x50,
    avif: (b) => b.length > 12 && b[4] === 0x66 && b[5] === 0x74 && b[6] === 0x79 && b[7] === 0x70,
    ico: (b) => b.length > 6 && b[0] === 0 && b[1] === 0 && b[2] === 1 && b[3] === 0,
    woff2: (b) => b.length > 4 && b[0] === 0x77 && b[1] === 0x4f && b[2] === 0x46 && b[3] === 0x32,
};

/** The width and height of a png, jpeg or webp image, or null. */
export function imageSize(b: Uint8Array): { width: number; height: number } | null {
    if (MAGIC.png(b)) {
        const u32 = (o: number): number => ((b[o] << 24) | (b[o + 1] << 16) | (b[o + 2] << 8) | b[o + 3]) >>> 0;
        return { width: u32(16), height: u32(20) };
    }
    if (MAGIC.jpg(b)) {
        let p = 2;
        while (p + 9 < b.length) {
            if (b[p] !== 0xff) {
                p++;
                continue;
            }
            const marker = b[p + 1];
            if (marker === 0xff) {
                p++;
                continue;
            }
            if (marker >= 0xc0 && marker <= 0xcf && marker !== 0xc4 && marker !== 0xc8 && marker !== 0xcc) {
                return { height: (b[p + 5] << 8) | b[p + 6], width: (b[p + 7] << 8) | b[p + 8] };
            }
            if (marker === 0xd8 || (marker >= 0xd0 && marker <= 0xd7) || marker === 0x01) {
                p += 2;
                continue;
            }
            p += 2 + ((b[p + 2] << 8) | b[p + 3]);
        }
        return null;
    }
    if (MAGIC.webp(b)) {
        const tag = String.fromCharCode(b[12], b[13], b[14], b[15]);
        if (tag === 'VP8 ' && b.length > 30) {
            return { width: (b[26] | (b[27] << 8)) & 0x3fff, height: (b[28] | (b[29] << 8)) & 0x3fff };
        }
        if (tag === 'VP8L' && b.length > 25) {
            return { width: 1 + (b[21] | ((b[22] & 0x3f) << 8)), height: 1 + ((b[22] >> 6) | (b[23] << 2) | ((b[24] & 0x0f) << 10)) };
        }
        if (tag === 'VP8X' && b.length > 30) {
            return { width: 1 + (b[24] | (b[25] << 8) | (b[26] << 16)), height: 1 + (b[27] | (b[28] << 8) | (b[29] << 16)) };
        }
    }
    return null;
}

class Report {
    errors: PackageIssue[] = [];
    warnings: PackageIssue[] = [];
    err(path: string, code: string, message: string, extra: { field?: string; line?: number } = {}): void {
        this.errors.push({ path, code, message, ...extra });
    }
    warn(path: string, code: string, message: string, extra: { field?: string; line?: number } = {}): void {
        this.warnings.push({ path, code, message, ...extra });
    }
}

const own = (o: Record<string, unknown>, k: string): unknown => (Object.prototype.hasOwnProperty.call(o, k) ? o[k] : undefined);

function decode(content: Uint8Array | string): string | null {
    if (typeof content === 'string') {
        return content.replace(/^\uFEFF/, '');
    }
    try {
        return new TextDecoder('utf-8', { fatal: true }).decode(content).replace(/^\uFEFF/, '');
    } catch {
        return null;
    }
}

function bytesOf(content: Uint8Array | string): number {
    return typeof content === 'string' ? utf8Length(content) : content.length;
}

const CONTROL = /[\u0000-\u0008\u000b\u000e-\u001f\u007f]/;

/**
 * The checks every file of a theme package or of a block pack gets: text files are UTF-8 without control characters, an SVG
 * passes the allow-list (`svg-check.ts`), a binary file has the magic bytes of its type. Returns the text of a text file.
 */
function checkFileContent(r: Report, path: string, kind: Kind, content: Uint8Array | string): string | null {
    if (TEXT_KINDS.has(kind) || (kind === 'asset' && path.endsWith('.svg'))) {
        const t = decode(content);
        if (t === null) {
            r.err(path, 'invalid_encoding', 'The file is not valid UTF-8 text.');
            return null;
        }
        if (CONTROL.test(t)) {
            r.err(path, 'invalid_character', 'The file holds a control character.');
            return null;
        }
        if (kind === 'asset') {
            const bad = svgProblem(t);
            if (bad) {
                r.err(path, 'unsafe_svg', `${bad}.`);
            }
        }
        return t;
    }
    if (typeof content === 'string') {
        r.err(path, 'invalid_file', 'An image or a font is given as bytes.');
        return null;
    }
    const ext = path.slice(path.lastIndexOf('.') + 1);
    const magic = MAGIC[ext === 'jpeg' ? 'jpg' : ext];
    if (magic && !magic(content)) {
        r.err(path, 'invalid_file', `The file is not a real ${ext.toUpperCase()} file.`);
    }
    return null;
}

/**
 * The alt text of a picture of a theme document, which names its file by its package path. A site's picture has its alt text on the
 * media item; a package's picture has it on the block, in the setting next to the media field: the field `image` has `imageAlt`.
 * `''` marks a decorative picture. Returns the text, `''` for a decoration, or null when there is none (or it is not valid).
 */
export const MEDIA_ALT_SUFFIX = 'Alt';
export const MEDIA_ALT_MAX = 300;
export function packageMediaAlt(values: Record<string, unknown>, field: string): string | null {
    const v = isObject(values) ? own(values, field + MEDIA_ALT_SUFFIX) : undefined;
    return typeof v === 'string' && [...v].length <= MEDIA_ALT_MAX && !CONTROL.test(v) ? v : null;
}

/** A document file (`document` or `blocks`) checked against the catalogue the package gives; errors are written to `r`. */
function checkDocument(r: Report, path: string, field: string, doc: unknown, cat: Catalog, pageIds: Set<string>, assets: Set<string>, part?: 'header' | 'footer' | 'shared'): void {
    const defs = new Map(cat.blocks.map((b) => [b.type, b]));
    for (const e of validateDocument(doc, cat, undefined, part ? { part } : undefined)) {
        r.err(path, e.code, e.message, { field: `${field}${e.path ? '.' + e.path : ''}` });
    }
    const blocks = isObject(doc) && Array.isArray(doc.blocks) ? doc.blocks : [];
    const checkMedia = (value: unknown, at: string): void => {
        if (typeof value === 'string' && value !== '' && !assets.has(value)) {
            r.err(path, 'unknown_media', `The image "${value.slice(0, 60)}" is not a file in assets/ of the package: images in a theme's documents are named by their package path.`, { field: at });
        }
    };
    const walkFields = (fields: Field[], values: Record<string, unknown>, at: string): void => {
        for (const f of fields) {
            const v = own(values, f.name);
            if (f.type === 'media') {
                checkMedia(v, `${at}.${f.name}`);
                if (typeof v === 'string' && v !== '' && assets.has(v)) {
                    const alt = own(values, f.name + MEDIA_ALT_SUFFIX);
                    if (alt === undefined) {
                        r.warn(path, 'missing_alt', `The picture ${v} has no alt text: write ${f.name}${MEDIA_ALT_SUFFIX} next to ${f.name} (an empty text, "", marks the picture as decoration).`, { field: `${at}.${f.name}${MEDIA_ALT_SUFFIX}` });
                    } else if (packageMediaAlt(values, f.name) === null) {
                        r.err(path, 'invalid_alt', `${f.name}${MEDIA_ALT_SUFFIX} is the alt text of the picture: text of at most ${MEDIA_ALT_MAX} characters, without control characters ("" for a decoration).`, { field: `${at}.${f.name}${MEDIA_ALT_SUFFIX}` });
                    }
                }
            } else if (f.type === 'link' && isObject(v) && v.type === 'page' && typeof v.pageId === 'string' && !pageIds.has(v.pageId)) {
                r.err(path, 'unknown_page', `The link goes to the page "${v.pageId}", which is not a page of the package.`, { field: `${at}.${f.name}` });
            } else if (f.type === 'link' && isObject(v) && v.type === 'action' && (v.actionId !== undefined || typeof v.placeholder !== 'string')) {
                r.err(path, 'action_in_theme', 'A theme carries no action: a button that does something is { "type": "action", "placeholder": "<name>" } and stays disabled until the owner of a site binds an action to it.', { field: `${at}.${f.name}` });
            } else if ((f.type === 'string' || f.type === 'text' || f.type === 'markdown') && textBinding(v) !== null) {
                r.err(path, 'text_in_theme', 'A theme carries no binding to a text of a site: it cannot know which texts a site has, and could publish one the owner kept for internal use. Write the text in the document.', { field: `${at}.${f.name}` });
            } else if (f.type === 'list' && Array.isArray(v) && f.itemFields) {
                v.forEach((item, i) => isObject(item) && walkFields(f.itemFields as Field[], item, `${at}.${f.name}[${i}]`));
            }
        }
    };
    const walk = (list: unknown[], at: string): void => {
        list.forEach((b, i) => {
            if (!isObject(b)) {
                return;
            }
            const here = `${at}[${i}]`;
            const def: BlockDefinition | undefined = typeof b.type === 'string' ? defs.get(b.type) : undefined;
            if (!def && typeof b.type === 'string' && OWN_TYPE.test(b.type)) {
                r.warn(path, 'foreign_block', `The block type ${b.type} is not provided by this package: a site without it shows a placeholder.`, { field: `${here}.type` });
            }
            if (def && isObject(b.settings)) {
                walkFields(def.fields, b.settings, `${here}.settings`);
            }
            if (isObject(b.style) && isObject(b.style.base)) {
                checkMedia(b.style.base.backgroundImage, `${here}.style.base.backgroundImage`);
            }
            if (Array.isArray(b.children)) {
                walk(b.children, `${here}.children`);
            }
        });
    };
    walk(blocks, `${field}.blocks`);
}

/** Documents of a theme leave out what only a site can know: the form, collection, menu and part fields are not required. */
function relaxed(cat: Catalog): Catalog {
    const relax = (f: Field): Field => {
        if (['form', 'collection', 'datafield', 'menu', 'part'].includes(f.type)) {
            const { required: _r, requiredWhen: _w, ...rest } = f;
            return rest;
        }
        return f.itemFields ? { ...f, itemFields: f.itemFields.map(relax) } : f;
    };
    return { ...cat, blocks: cat.blocks.map((b) => ({ ...b, fields: b.fields.map(relax) })) };
}

function checkContrast(r: Report, tokens: ThemeTokens, field: string): void {
    const sets: Array<[string, ThemeTokens['colors']]> = [[`${field}.colors`, tokens.colors]];
    if (tokens.darkMode !== 'off' || tokens.scheme === 'dark') {
        sets.push([`${field}.darkColors`, tokens.darkColors]);
    }
    for (const [at, p] of sets) {
        for (const [fg, bg] of [['text', 'background'], ['muted', 'background'], ['primaryText', 'primary']] as const) {
            if (p && typeof p[fg] === 'string' && typeof p[bg] === 'string' && contrastRatio(p[fg], p[bg]) < 4.5) {
                r.warn('theme.json', 'low_contrast', `${fg} on ${bg} has a contrast of ${contrastRatio(p[fg], p[bg]).toFixed(2)}:1; WCAG AA asks for 4.5:1.`, { field: `${at}.${fg}` });
            }
        }
    }
}

function text(o: Record<string, unknown>, k: string, r: Report, path: string, opts: { max: number; required?: boolean; field?: string }): string | undefined {
    const v = own(o, k);
    const field = opts.field ?? k;
    if (v === undefined || v === null || v === '') {
        if (opts.required) {
            r.err(path, 'required', `${k} is required.`, { field });
        }
        return undefined;
    }
    if (typeof v !== 'string') {
        r.err(path, 'invalid_type', `${k} must be text.`, { field });
        return undefined;
    }
    if ([...v].length > opts.max) {
        r.err(path, 'too_long', `${k} has at most ${opts.max} characters.`, { field });
        return undefined;
    }
    return v;
}

const MANIFEST_KEYS = new Set(['api', 'id', 'name', 'version', 'author', 'description', 'license', 'homepage', 'demo', 'engine', 'tokens', 'schemes', 'fonts', 'css', 'js', 'blockStyles', 'blocks', 'parts', 'pages', 'sections', 'defaults']);

/** Reads and checks a theme package. `options.packedSize` is the size of the archive the files came from (20 MB at most). */
export function readThemePackage(input: PackageFile[], options: { packedSize?: number } = {}): ThemePackageResult {
    const r = new Report();
    const result = (manifest: ThemeManifest | null, theme: BundleTheme | null = null): ThemePackageResult => ({ manifest, errors: r.errors, warnings: r.warnings, theme: r.errors.length === 0 ? theme : null });
    if (!Array.isArray(input)) {
        r.err('', 'invalid_package', 'The package is not a list of files.');
        return result(null);
    }
    if (options.packedSize !== undefined && options.packedSize > PACKAGE_LIMITS.packedBytes) {
        r.err('', 'package_too_large', 'A package is at most 20 MB packed.');
    }
    if (input.length > PACKAGE_LIMITS.files) {
        r.err('', 'too_many_files', `A package has at most ${PACKAGE_LIMITS.files} files.`);
        return result(null);
    }
    // ---- the file list
    const files = new Map<string, { content: Uint8Array | string; kind: Kind; size: number }>();
    let total = 0;
    for (const f of input) {
        const path = isObject(f) ? (f as unknown as PackageFile).path : undefined;
        const isDoc = typeof path === 'string' && DOC_PATH.test(path);
        const bad = isDoc ? null : pathProblem(path);
        if (bad) {
            r.err(typeof path === 'string' ? path.slice(0, 80) : '', 'invalid_path', bad);
            continue;
        }
        if (files.has(path as string)) {
            r.err(path as string, 'duplicate_path', 'The package has this file twice.');
            continue;
        }
        const kind = kindOf(path as string);
        if (!kind) {
            r.err(path as string, 'unknown_file', 'This file is not part of a theme package: only package.json, theme.json, screenshots/, fonts/, assets/, css/, js/, blocks/, parts/, pages/ and sections/ are allowed, besides README.md, LICENSE, LICENSE.md and licenses/*.txt.');
            continue;
        }
        const content = (f as PackageFile).content;
        if (typeof content !== 'string' && !(content instanceof Uint8Array)) {
            r.err(path as string, 'invalid_package', 'The content of a file is text or bytes.');
            continue;
        }
        const size = bytesOf(content);
        total += size;
        const limit = kind === 'doc' ? DOC_BYTES : kind === 'css' || kind === 'js' ? PACKAGE_LIMITS.textFileBytes : PACKAGE_LIMITS.fileBytes;
        if (size > limit) {
            r.err(path as string, 'file_too_large', `A ${kind === 'doc' ? 'README, LICENSE or licence text is at most 64 KB' : kind === 'css' || kind === 'js' ? 'stylesheet or script is at most 512 KB' : 'file is at most 5 MB'}.`);
        }
        files.set(path as string, { content, kind, size });
    }
    if (total > PACKAGE_LIMITS.unpackedBytes) {
        r.err('', 'package_too_large', 'A package is at most 40 MB unpacked.');
    }
    for (const [path, code, message] of treeProblems([...files.keys()])) {
        r.err(path, code, message);
        files.delete(path);
    }
    const kinds = (k: Kind): string[] => [...files].filter(([, v]) => v.kind === k).map(([p]) => p).sort();
    if (kinds('css').length > PACKAGE_LIMITS.maxCss) {
        r.err('css', 'too_many_css', `A package has at most ${PACKAGE_LIMITS.maxCss} stylesheets.`);
    }
    if (kinds('js').length > PACKAGE_LIMITS.maxJs) {
        r.err('js', 'too_many_js', `A package has at most ${PACKAGE_LIMITS.maxJs} scripts.`);
    }

    // ---- text files, and what a binary file must look like
    const texts = new Map<string, string>();
    for (const [path, f] of [...files].sort(([a], [b]) => (a < b ? -1 : 1))) {
        const t = checkFileContent(r, path, f.kind, f.content);
        if (t !== null) {
            texts.set(path, t);
        }
    }

    // ---- package.json and theme.json
    const readJson = (path: string): Record<string, unknown> | null => {
        const t = texts.get(path);
        if (t === undefined) {
            if (!files.has(path)) {
                r.err(path, 'missing_file', `The package has no ${path}.`);
            }
            return null;
        }
        try {
            const v: unknown = JSON.parse(t);
            if (!isObject(v)) {
                r.err(path, 'invalid_json', 'The file must hold a JSON object.');
                return null;
            }
            return v;
        } catch (e) {
            r.err(path, 'invalid_json', `The file is not valid JSON: ${(e as Error).message.slice(0, 120)}`);
            return null;
        }
    };
    const pkg = readJson('package.json');
    const m = readJson('theme.json');
    if (pkg) {
        text(pkg, 'name', r, 'package.json', { max: 214, required: true });
        const name = own(pkg, 'name');
        if (typeof name === 'string' && !/^(?:@[a-z0-9~-][a-z0-9._~-]*\/)?[a-z0-9~-][a-z0-9._~-]*$/.test(name)) {
            r.err('package.json', 'invalid_name', 'The npm package name is not valid.', { field: 'name' });
        }
        const version = own(pkg, 'version');
        if (typeof version !== 'string' || !SEMVER.test(version)) {
            r.err('package.json', 'invalid_version', 'version must be a semantic version (1.2.3).', { field: 'version' });
        }
        const q = own(pkg, 'qodalis');
        if (!isObject(q) || q.kind !== 'site-theme') {
            r.err('package.json', 'invalid_kind', 'package.json needs "qodalis": { "kind": "site-theme" }.', { field: 'qodalis.kind' });
        }
        const kw = own(pkg, 'keywords');
        if (!Array.isArray(kw) || !kw.includes('qodalis-site-theme')) {
            r.warn('package.json', 'missing_keyword', 'Add the keyword "qodalis-site-theme" so the Plugin store finds the theme.', { field: 'keywords' });
        }
    }
    if (!m) {
        if (!files.has('screenshots/cover.png') && !files.has('screenshots/cover.jpg') && !files.has('screenshots/cover.webp')) {
            r.err('screenshots/cover.png', 'missing_cover', 'A theme needs a cover screenshot (screenshots/cover.png, .jpg or .webp, 1600x1000).');
        }
        return result(null);
    }
    for (const k of Object.keys(m)) {
        if (!MANIFEST_KEYS.has(k)) {
            r.warn('theme.json', 'unknown_key', `"${k}" is not a field of theme.json and is ignored.`, { field: k });
        }
    }
    const MJ = 'theme.json';
    const api = own(m, 'api');
    if (api !== 1) {
        if (typeof api === 'number' && Number.isInteger(api) && api > 1) {
            r.err(MJ, 'unsupported_api', `This theme is written for site theme api ${api}; this engine reads api 1.`, { field: 'api' });
        } else {
            r.err(MJ, 'invalid_api', 'api must be 1.', { field: 'api' });
        }
    }
    const id = text(m, 'id', r, MJ, { max: 40, required: true });
    if (id !== undefined && !THEME_ID.test(id)) {
        r.err(MJ, 'invalid_id', 'The theme id has 2 to 40 characters of a-z, 0-9 and -, and starts with a letter.', { field: 'id' });
    } else if (id === 'base') {
        r.err(MJ, 'reserved_id', '"base" is the built-in theme and cannot be a package id.', { field: 'id' });
    }
    text(m, 'name', r, MJ, { max: 60, required: true });
    const version = text(m, 'version', r, MJ, { max: 64, required: true });
    if (version !== undefined && !SEMVER.test(version)) {
        r.err(MJ, 'invalid_version', 'version must be a semantic version (1.2.3).', { field: 'version' });
    } else if (version !== undefined && pkg && typeof own(pkg, 'version') === 'string' && own(pkg, 'version') !== version) {
        r.err(MJ, 'version_mismatch', `theme.json says ${version} and package.json says ${String(own(pkg, 'version'))}.`, { field: 'version' });
    }
    text(m, 'author', r, MJ, { max: 80, required: true });
    text(m, 'description', r, MJ, { max: 500, required: true });
    text(m, 'license', r, MJ, { max: 40 });
    for (const k of ['homepage', 'demo']) {
        const v = text(m, k, r, MJ, { max: 300 });
        if (v !== undefined && !/^https:\/\/[^\s/?#]+(?:[/?#]\S*)?$/.test(v)) {
            r.err(MJ, 'invalid_url', `${k} must be an https address.`, { field: k });
        }
    }
    const engine = text(m, 'engine', r, MJ, { max: 64, required: true });
    if (engine !== undefined && !/^[0-9A-Za-z.^~<>=| *-]+$/.test(engine)) {
        r.err(MJ, 'invalid_engine', 'engine is a version range like ^3.1.0.', { field: 'engine' });
    }

    // tokens and schemes
    const tokens = own(m, 'tokens');
    if (!isObject(tokens)) {
        r.err(MJ, 'required', 'tokens is required: the complete theme of the site builder.', { field: 'tokens' });
    } else {
        for (const e of validateTheme(tokens)) {
            r.err(MJ, e.code, e.message, { field: `tokens${e.path ? '.' + e.path : ''}` });
        }
        const custom = isObject(tokens.fonts) ? tokens.fonts.custom : undefined;
        if (Array.isArray(custom) && custom.length > 0) {
            r.err(MJ, 'invalid_tokens', 'A theme lists its fonts in "fonts", not in tokens.fonts.custom (those are media of a site).', { field: 'tokens.fonts.custom' });
        }
        checkContrast(r, tokens as unknown as ThemeTokens, 'tokens');
    }
    const schemesRaw = own(m, 'schemes');
    if (schemesRaw !== undefined) {
        if (!Array.isArray(schemesRaw) || schemesRaw.length > 12) {
            r.err(MJ, 'invalid_scheme', 'schemes is a list of at most 12 colour variations.', { field: 'schemes' });
        } else {
            const seen = new Set<string>();
            schemesRaw.forEach((s: unknown, i) => {
                const at = `schemes[${i}]`;
                if (!isObject(s) || typeof s.id !== 'string' || !STYLE_ID.test(s.id) || typeof s.name !== 'string' || s.name === '' || [...s.name].length > 40 || !isObject(s.tokens)) {
                    r.err(MJ, 'invalid_scheme', 'A scheme is { id, name, tokens } (id a-z, 0-9, -).', { field: at });
                } else if (seen.has(s.id)) {
                    r.err(MJ, 'duplicate_id', `The scheme id "${s.id}" is used twice.`, { field: `${at}.id` });
                } else {
                    seen.add(s.id);
                    if (isObject(tokens)) {
                        const merged = { ...tokens, ...s.tokens } as Record<string, unknown>;
                        for (const e of validateTheme(merged)) {
                            r.err(MJ, e.code, e.message, { field: `${at}.tokens${e.path ? '.' + e.path : ''}` });
                        }
                        checkContrast(r, merged as unknown as ThemeTokens, `${at}.tokens`);
                    }
                }
            });
        }
    }

    // files named by the manifest
    const list = (k: string, kind: Kind, max: number, dir: string): string[] => {
        const v = own(m, k);
        if (v === undefined) {
            return [];
        }
        if (!Array.isArray(v) || v.length > max) {
            r.err(MJ, 'invalid_type', `${k} is a list of at most ${max} paths.`, { field: k });
            return [];
        }
        const out: string[] = [];
        v.forEach((p: unknown, i) => {
            const at = `${k}[${i}]`;
            if (typeof p !== 'string' || (kind !== 'css' && kind !== 'js' && !FILE_ID.test(p))) {
                r.err(MJ, 'invalid_path', `${k} names files of ${dir}.`, { field: at });
            } else {
                const path = kind === 'css' || kind === 'js' ? p : `${dir}${p}.json`;
                if (!files.has(path)) {
                    r.err(MJ, 'missing_file', `${path} is not in the package.`, { field: at });
                } else if (files.get(path)!.kind !== kind) {
                    r.err(MJ, 'wrong_file_type', `${path} is not a ${kind} file.`, { field: at });
                } else if (out.includes(path)) {
                    r.err(MJ, 'duplicate_path', `${path} is listed twice.`, { field: at });
                } else {
                    out.push(path);
                }
            }
        });
        return out;
    };
    const cssFiles = list('css', 'css', PACKAGE_LIMITS.maxCss, 'css/');
    const jsFiles = list('js', 'js', PACKAGE_LIMITS.maxJs, 'js/');
    const partIds = list('parts', 'part', 40, 'parts/');
    const pageIds = list('pages', 'page', 60, 'pages/');
    const sectionIds = list('sections', 'section', 80, 'sections/');
    const idOf = (p: string): string => p.slice(p.lastIndexOf('/') + 1, -5);
    for (const [k, kind] of [['css', 'css'], ['js', 'js'], ['parts', 'part'], ['pages', 'page'], ['sections', 'section']] as const) {
        const listed = k === 'css' ? cssFiles : k === 'js' ? jsFiles : k === 'parts' ? partIds : k === 'pages' ? pageIds : sectionIds;
        for (const p of kinds(kind)) {
            if (!listed.includes(p)) {
                r.warn(p, 'unused_file', `The file is not listed in "${k}" of theme.json and is not used.`);
            }
        }
    }

    // fonts
    const fonts: ThemeFont[] = [];
    const fontsRaw = own(m, 'fonts');
    if (fontsRaw !== undefined) {
        if (!Array.isArray(fontsRaw) || fontsRaw.length > 16) {
            r.err(MJ, 'invalid_font', 'fonts is a list of at most 16 fonts.', { field: 'fonts' });
        } else {
            fontsRaw.forEach((f: unknown, i) => {
                const at = `fonts[${i}]`;
                if (!isObject(f) || typeof f.family !== 'string' || !/^[A-Za-z0-9 ._-]{1,40}$/.test(f.family) || typeof f.weight !== 'string' || !/^[1-9]00(?: [1-9]00)?$/.test(f.weight) || (f.style !== 'normal' && f.style !== 'italic') || typeof f.file !== 'string') {
                    r.err(MJ, 'invalid_font', 'A font is { family (A-Z a-z 0-9 space . _ -), file, weight ("400" or "300 700"), style }.', { field: at });
                } else if (!files.has(f.file) || files.get(f.file)!.kind !== 'font') {
                    r.err(MJ, 'missing_file', `${f.file} is not a font file (fonts/<name>.woff2) of the package.`, { field: `${at}.file` });
                } else {
                    fonts.push({ family: f.family, file: f.file, weight: f.weight, style: f.style });
                }
            });
        }
    }
    const assetPaths = new Set(kinds('asset'));

    // own blocks
    const blocks: ThemeBlock[] = [];
    const blocksRaw = own(m, 'blocks');
    const blockTypes = new Set<string>();
    if (blocksRaw !== undefined) {
        if (!Array.isArray(blocksRaw) || blocksRaw.length > MAX_BLOCKS_PER_PACKAGE) {
            r.err(MJ, 'invalid_block', `blocks is a list of at most ${MAX_BLOCKS_PER_PACKAGE} blocks.`, { field: 'blocks' });
        } else {
            blocksRaw.forEach((b: unknown, i) => {
                const at = `blocks[${i}]`;
                if (!isObject(b)) {
                    r.err(MJ, 'invalid_block', 'A block must be an object.', { field: at });
                    return;
                }
                const type = typeof b.type === 'string' ? b.type : '';
                const tm = OWN_TYPE.exec(type);
                if (!tm || tm[1] !== id) {
                    r.err(MJ, 'invalid_block_type', `A block type is "${id ?? '<theme id>'}:<name>" (a-z, 0-9, -).`, { field: `${at}.type` });
                    return;
                }
                if (blockTypes.has(type)) {
                    r.err(MJ, 'duplicate_block', `The block type ${type} is used twice.`, { field: `${at}.type` });
                    return;
                }
                blockTypes.add(type);
                text(b, 'name', r, MJ, { max: 60, required: true, field: `${at}.name` });
                text(b, 'category', r, MJ, { max: 40, required: true, field: `${at}.category` });
                text(b, 'icon', r, MJ, { max: 40, field: `${at}.icon` });
                text(b, 'description', r, MJ, { max: 200, field: `${at}.description` });
                const { fields, issues } = sanitizeFields(b.fields, `${at}.fields`);
                for (const e of issues) {
                    r.err(MJ, e.code, e.message, { field: e.path });
                }
                const template = typeof b.template === 'string' ? b.template : '';
                const expected = `blocks/${tm[2]}.html`;
                if (template !== expected) {
                    r.err(MJ, 'invalid_template_path', `The template of ${type} must be ${expected}.`, { field: `${at}.template` });
                } else if (!files.has(template)) {
                    r.err(MJ, 'missing_file', `${template} is not in the package.`, { field: `${at}.template` });
                } else if (fields) {
                    const src = texts.get(template);
                    if (src !== undefined) {
                        const c = compileTemplate(src, { fields, container: b.container === true, hasFile: (p) => assetPaths.has(p) });
                        c.errors.forEach((e) => r.err(template, e.code, e.message, { line: e.line }));
                        c.warnings.forEach((e) => r.warn(template, e.code, e.message, { line: e.line }));
                    }
                }
                for (const k of ['container', 'needsStorage'] as const) {
                    if (b[k] !== undefined && typeof b[k] !== 'boolean') {
                        r.err(MJ, 'invalid_block', `${k} must be true or false.`, { field: `${at}.${k}` });
                    }
                }
                if (fields) {
                    blocks.push({ type, name: String(b.name), category: String(b.category), template, fields, ...(b.container === true ? { container: true } : {}), ...(typeof b.icon === 'string' ? { icon: b.icon } : {}), ...(typeof b.description === 'string' ? { description: b.description } : {}) });
                }
            });
            for (const p of kinds('block')) {
                if (!blocks.some((b) => b.template === p)) {
                    r.warn(p, 'unused_file', 'No block of theme.json uses this template.');
                }
            }
        }
    } else {
        for (const p of kinds('block')) {
            r.warn(p, 'unused_file', 'No block of theme.json uses this template.');
        }
    }

    // block styles
    const blockStyles: Record<string, Array<{ id: string; name: string; className: string }>> = {};
    const stylesRaw = own(m, 'blockStyles');
    if (stylesRaw !== undefined) {
        if (!isObject(stylesRaw)) {
            r.err(MJ, 'invalid_block_style', 'blockStyles maps a block type to a list of styles.', { field: 'blockStyles' });
        } else {
            for (const type of Object.keys(stylesRaw).sort()) {
                const at = `blockStyles.${type}`;
                const list = stylesRaw[type];
                if (!catalog.blocks.some((b) => b.type === type) && !blockTypes.has(type)) {
                    r.err(MJ, 'unknown_block', `${type} is neither a block of the catalogue nor an own block of this theme.`, { field: at });
                } else if (!Array.isArray(list) || list.length > MAX_STYLES_PER_BLOCK) {
                    r.err(MJ, 'invalid_block_style', `A block has at most ${MAX_STYLES_PER_BLOCK} styles.`, { field: at });
                } else {
                    const ids = new Set<string>();
                    const ok: Array<{ id: string; name: string; className: string }> = [];
                    list.forEach((s: unknown, i) => {
                        if (!isObject(s) || typeof s.id !== 'string' || !STYLE_ID.test(s.id) || typeof s.name !== 'string' || s.name === '' || [...s.name].length > 40 || !validClassName(s.className)) {
                            r.err(MJ, 'invalid_block_style', 'A block style is { id (a-z, 0-9, -), name, className (one to four class names) }.', { field: `${at}[${i}]` });
                        } else if (ids.has(s.id)) {
                            r.err(MJ, 'duplicate_id', `The style id "${s.id}" is used twice for ${type}.`, { field: `${at}[${i}].id` });
                        } else {
                            ids.add(s.id);
                            ok.push({ id: s.id, name: s.name, className: s.className });
                        }
                    });
                    blockStyles[type] = ok;
                }
            }
        }
    }

    // stylesheets
    const resolveForCheck = (p: string): string | null => (files.has(p) ? `/${p}` : null);
    for (const p of cssFiles) {
        const t = texts.get(p);
        if (t !== undefined) {
            const out = processCss(t, { baseDir: 'css', resolve: resolveForCheck });
            out.errors.forEach((e) => r.err(p, e.code, e.message, { line: e.line }));
        }
    }

    // documents: parts, pages, sections
    const themeForCatalog = { id: id ?? '', blocks, blockStyles };
    const cat = relaxed(catalogFor(themeForCatalog));
    const pageIdSet = new Set(pageIds.map(idOf));
    for (const p of partIds) {
        const j = readJson(p);
        if (!j) {
            continue;
        }
        const kind = own(j, 'kind');
        if (kind !== 'header' && kind !== 'footer' && kind !== 'shared') {
            r.err(p, 'invalid_part', 'A part has "kind": "header", "footer" or "shared".', { field: 'kind' });
            continue;
        }
        text(j, 'name', r, p, { max: 60, required: true });
        checkDocument(r, p, 'document', own(j, 'document'), cat, pageIdSet, assetPaths, kind);
    }
    for (const p of pageIds) {
        const j = readJson(p);
        if (!j) {
            continue;
        }
        text(j, 'name', r, p, { max: 80, required: true });
        text(j, 'description', r, p, { max: 300 });
        const slug = own(j, 'slug');
        if (typeof slug !== 'string' || !(slug === '/' || /^[a-z0-9][a-z0-9-]{0,62}$/.test(slug))) {
            r.err(p, 'invalid_slug', 'slug is "/" for the home page or a name of a-z, 0-9 and -.', { field: 'slug' });
        }
        const seo = own(j, 'seo');
        if (seo !== undefined && (!isObject(seo) || (seo.title !== undefined && typeof seo.title !== 'string') || (seo.description !== undefined && typeof seo.description !== 'string'))) {
            r.err(p, 'invalid_type', 'seo is { title?, description? }.', { field: 'seo' });
        }
        checkDocument(r, p, 'document', own(j, 'document'), cat, pageIdSet, assetPaths);
    }
    for (const p of sectionIds) {
        const j = readJson(p);
        if (!j) {
            continue;
        }
        text(j, 'name', r, p, { max: 60, required: true });
        text(j, 'category', r, p, { max: 40, required: true });
        checkDocument(r, p, 'blocks', { version: 1, blocks: own(j, 'blocks') } as PageDocument, cat, pageIdSet, assetPaths);
    }

    // defaults
    const defaults = own(m, 'defaults');
    if (defaults !== undefined) {
        if (!isObject(defaults)) {
            r.err(MJ, 'invalid_type', 'defaults is { header?, footer?, home? }.', { field: 'defaults' });
        } else {
            for (const k of ['header', 'footer', 'home'] as const) {
                const v = defaults[k];
                if (v === undefined) {
                    continue;
                }
                const at = `defaults.${k}`;
                if (typeof v !== 'string') {
                    r.err(MJ, 'invalid_type', `${k} names a ${k === 'home' ? 'page' : 'part'} of the package.`, { field: at });
                } else if (k === 'home' ? !pageIdSet.has(v) : !partIds.includes(`parts/${v}.json`)) {
                    r.err(MJ, k === 'home' ? 'unknown_page' : 'unknown_part', `"${v}" is not listed in ${k === 'home' ? 'pages' : 'parts'}.`, { field: at });
                } else if (k !== 'home') {
                    const j = readJson(`parts/${v}.json`);
                    if (j && own(j, 'kind') !== k) {
                        r.err(MJ, 'wrong_part_kind', `The part "${v}" is not a ${k}.`, { field: at });
                    }
                }
            }
        }
    }

    // screenshots
    const shots = kinds('screenshot');
    const cover = shots.find((p) => /^screenshots\/cover\.(?:png|jpe?g|webp)$/.test(p));
    if (!cover) {
        r.err('screenshots/cover.png', 'missing_cover', 'A theme needs a cover screenshot (screenshots/cover.png, .jpg or .webp, 1600x1000).');
    } else {
        const c = files.get(cover)!.content;
        const size = typeof c === 'string' ? null : imageSize(c);
        if (!size) {
            r.err(cover, 'invalid_file', 'The size of the cover cannot be read.');
        } else if (size.width !== 1600 || size.height !== 1000) {
            r.err(cover, 'cover_size', `The cover is ${size.width}x${size.height}; it must be 1600x1000.`);
        }
    }
    if (shots.length > PACKAGE_LIMITS.maxScreenshots) {
        r.err('screenshots', 'too_many_screenshots', 'A theme has a cover and at most 8 more screenshots.');
    }

    if (r.errors.length > 0) {
        return result(m as unknown as ThemeManifest);
    }
    const manifest = m as unknown as ThemeManifest;
    const theme: BundleTheme = {
        id: manifest.id,
        version: manifest.version,
        css: cssFiles.map((p) => texts.get(p) as string),
        js: jsFiles.map((p) => ({ path: p, content: texts.get(p) as string })),
        files: [...files].filter(([, f]) => f.kind === 'asset' || f.kind === 'font' || f.kind === 'block').map(([path, f]) => ({ path, content: texts.get(path) ?? f.content })).sort((a, b) => (a.path < b.path ? -1 : 1)),
        blocks,
        blockStyles,
        ...(fonts.length > 0 ? { fonts } : {}),
    };
    return result(manifest, theme);
}

/**
 * Checks a block pack as a plugin registers it (`site.blocks`): the same rules as the blocks, stylesheets and scripts of a theme.
 * Block types are `<pack id>:<name>`; templates are `blocks/<name>.html` in `files`.
 */
export function checkBlockPack(pack: BlockPack): { errors: PackageIssue[]; warnings: PackageIssue[] } {
    const r = new Report();
    if (!isObject(pack) || typeof pack.id !== 'string' || !THEME_ID.test(pack.id)) {
        r.err('', 'invalid_id', 'The plugin id has 2 to 40 characters of a-z, 0-9 and -, and starts with a letter.', { field: 'id' });
        return r;
    }
    if (typeof pack.name !== 'string' || pack.name === '' || [...pack.name].length > 60) {
        r.err('', 'invalid_type', 'name is 1 to 60 characters.', { field: 'name' });
    }
    const files = new Map<string, Uint8Array | string>();
    let total = 0;
    for (const f of Array.isArray(pack.files) ? pack.files : []) {
        const bad = isObject(f) ? pathProblem(f.path) : 'The file is not an object.';
        const path = isObject(f) ? String(f.path) : '';
        if (bad || (typeof f.content !== 'string' && !(f.content instanceof Uint8Array))) {
            r.err(path.slice(0, 80), 'invalid_path', bad ?? 'The content of a file is text or bytes.');
        } else if (!kindOf(path) || !['asset', 'font', 'css', 'js', 'block'].includes(kindOf(path) as string)) {
            r.err(path, 'unknown_file', 'A pack brings blocks/, css/, js/, assets/ and fonts/ files only.');
        } else if (files.has(path)) {
            r.err(path, 'duplicate_path', 'The pack has this file twice.');
        } else {
            total += bytesOf(f.content);
            files.set(path, f.content);
            const kind = kindOf(path) as Kind;
            if (bytesOf(f.content) > (kind === 'css' || kind === 'js' ? PACKAGE_LIMITS.textFileBytes : PACKAGE_LIMITS.fileBytes)) {
                r.err(path, 'file_too_large', kind === 'css' || kind === 'js' ? 'A stylesheet or script is at most 512 KB.' : 'A file is at most 5 MB.');
            } else {
                // the checks of a theme package: encoding, control characters, the SVG allow-list, the magic bytes of images and fonts
                checkFileContent(r, path, kind, f.content);
            }
        }
    }
    for (const [path, code, message] of treeProblems([...files.keys()])) {
        r.err(path, code, message);
    }
    if (files.size > PACKAGE_LIMITS.files || total > PACKAGE_LIMITS.unpackedBytes) {
        r.err('', 'package_too_large', 'A pack has at most 400 files and 40 MB.');
    }
    const textOf = (path: string, max: number): string | null => {
        const c = files.get(path);
        const t = c === undefined ? null : decode(c);
        if (t === null) {
            r.err(path, files.has(path) ? 'invalid_encoding' : 'missing_file', files.has(path) ? 'The file is not valid UTF-8 text.' : `The pack has no file ${path}.`);
        } else if (bytesOf(t) > max) {
            r.err(path, 'file_too_large', 'A stylesheet or script is at most 512 KB.');
            return null;
        }
        return t;
    };
    const names: Array<['css' | 'js', string[] | undefined]> = [['css', pack.css], ['js', pack.js]];
    for (const [kind, list] of names) {
        if (list !== undefined && (!Array.isArray(list) || list.length > 8)) {
            r.err('', 'invalid_type', `${kind} is a list of at most 8 paths.`, { field: kind });
            continue;
        }
        for (const p of list ?? []) {
            if (typeof p !== 'string' || (files.has(p) && kindOf(p) !== kind) || (!files.has(p) && !r.errors.some((e) => e.path === p))) {
                r.err(String(p), files.has(String(p)) ? 'wrong_file_type' : 'missing_file', `${String(p)} is not a ${kind} file of the pack.`, { field: kind });
                continue;
            }
            const t = textOf(p, PACKAGE_LIMITS.textFileBytes);
            if (t !== null && kind === 'css') {
                const dir = p.slice(0, p.lastIndexOf('/'));
                processCss(t, { baseDir: dir, resolve: (a) => (files.has(a) ? `/${a}` : null) }).errors.forEach((e) => r.err(p, e.code, e.message, { line: e.line }));
            }
        }
    }
    const routes = (pack as { publicRoutes?: unknown }).publicRoutes;
    if (routes !== undefined && (!Array.isArray(routes) || routes.length > 8 || routes.some((x) => typeof x !== 'string' || !/^\/[A-Za-z0-9._~/-]{0,200}$/.test(x)))) {
        r.err('', 'invalid_route', 'publicRoutes is a list of at most 8 paths, each starting with / and made of A-Z, a-z, 0-9, . _ ~ - / (at most 201 characters), for example /api/qd/<plugin>/public/form.', { field: 'publicRoutes' });
    }
    if (!Array.isArray(pack.blocks) || pack.blocks.length > MAX_BLOCKS_PER_PACKAGE) {
        r.err('', 'invalid_block', `blocks is a list of at most ${MAX_BLOCKS_PER_PACKAGE} blocks.`, { field: 'blocks' });
        return r;
    }
    const seen = new Set<string>();
    pack.blocks.forEach((b, i) => {
        const at = `blocks[${i}]`;
        const tm = isObject(b) && typeof b.type === 'string' ? OWN_TYPE.exec(b.type) : null;
        if (!isObject(b) || !tm || tm[1] !== pack.id) {
            r.err('', 'invalid_block_type', `A block type is "${pack.id}:<name>" (a-z, 0-9, -).`, { field: `${at}.type` });
            return;
        }
        if (seen.has(b.type)) {
            r.err('', 'duplicate_block', `The block type ${b.type} is used twice.`, { field: `${at}.type` });
            return;
        }
        seen.add(b.type);
        if (typeof b.name !== 'string' || b.name === '' || typeof b.category !== 'string' || b.category === '') {
            r.err('', 'required', 'A block needs a name and a category.', { field: at });
        }
        for (const k of ['container', 'needsStorage'] as const) {
            if ((b as unknown as Record<string, unknown>)[k] !== undefined && typeof (b as unknown as Record<string, unknown>)[k] !== 'boolean') {
                r.err('', 'invalid_block', `${k} must be true or false.`, { field: `${at}.${k}` });
            }
        }
        const { fields, issues } = sanitizeFields(b.fields, `${at}.fields`);
        issues.forEach((e) => r.err('', e.code, e.message, { field: e.path }));
        if (typeof b.template !== 'string' || !/^blocks\/[a-z][a-z0-9-]{0,39}\.html$/.test(b.template)) {
            r.err('', 'invalid_template_path', 'A template is blocks/<name>.html.', { field: `${at}.template` });
        } else if (fields) {
            const src = textOf(b.template, 64 * 1024);
            if (src !== null) {
                const c = compileTemplate(src, { fields, container: b.container === true, hasFile: (p) => files.has(p) && kindOf(p) === 'asset' });
                c.errors.forEach((e) => r.err(b.template, e.code, e.message, { line: e.line }));
                c.warnings.forEach((e) => r.warn(b.template, e.code, e.message, { line: e.line }));
            }
        }
    });
    return r;
}
