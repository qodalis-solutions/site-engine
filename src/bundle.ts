import { resolveTheme } from './theme';
import { pathProblem } from './theme-package';
import type { BlockPack, BundleForm, BundleMedia, BundlePage, BundlePart, BundleTheme, CollectionInfo, MenuItem, SiteBundle, ThemeFont } from './types';
import { usableSiteTexts } from './site-texts';
import { usableSiteActions } from './site-actions';
import { usableSiteScripts } from './site-scripts';
import { isObject, LONE_SURROGATE, sortedKeys } from './util';

export const BASE_PATH = /^(\/[a-z0-9][a-z0-9-]{0,62}){0,3}$/;
const BASE_URL = /^https?:\/\/[^\s/?#\u0000-\u001f\u007f]+(?:\/[^\s?#\u0000-\u001f\u007f]*)?$/i;

const own = (o: Record<string, unknown>, k: string): unknown =>
    Object.prototype.hasOwnProperty.call(o, k) ? o[k] : undefined;
const str = (o: Record<string, unknown>, k: string, fallback = ''): string => {
    const v = own(o, k);
    return typeof v === 'string' ? v : fallback;
};
const idOrNull = (o: Record<string, unknown>, k: string): string | null => {
    const v = own(o, k);
    return typeof v === 'string' && v !== '' ? v : null;
};
/** The two private-use characters the renderer uses to mark places it fills later: a bundle never holds them. */
const PRIVATE = /[\uE000\uE001]/g;
function clean<T>(v: T): T {
    if (ArrayBuffer.isView(v)) {
        return v;
    }
    if (typeof v === 'string') {
        return v.replace(PRIVATE, '') as unknown as T;
    }
    if (Array.isArray(v)) {
        return v.map(clean) as unknown as T;
    }
    if (isObject(v)) {
        const out: Record<string, unknown> = {};
        for (const k of Object.keys(v)) {
            if (k !== '__proto__') {
                out[k.replace(PRIVATE, '')] = clean(v[k]);
            }
        }
        return out as T;
    }
    return v;
}

const num = (v: unknown): number | null => (typeof v === 'number' && Number.isFinite(v) ? v : null);

const OWNER_ID = /^[a-z][a-z0-9-]{1,39}$/;
const MAX_STYLE_BYTES = 512 * 1024;

/** The files of a theme or pack: a list of `{ path, content }` with valid paths; anything else is skipped. */
function prepareFiles(v: unknown): Array<{ path: string; content: Uint8Array | string }> {
    return (Array.isArray(v) ? v.slice(0, 400) : [])
        .filter(isObject)
        .filter((f) => typeof f.path === 'string' && pathProblem(f.path) === null && (typeof f.content === 'string' || f.content instanceof Uint8Array))
        .map((f) => ({ path: f.path as string, content: f.content as Uint8Array | string }));
}

const textList = (v: unknown, max: number): string[] => (Array.isArray(v) ? v.filter((x): x is string => typeof x === 'string' && x.length <= MAX_STYLE_BYTES).slice(0, max) : []);

function prepareTheme(v: unknown, warnings: string[]): BundleTheme | undefined {
    if (v === undefined || v === null) {
        return undefined;
    }
    if (!isObject(v) || typeof v.id !== 'string' || !OWNER_ID.test(v.id) || v.id === 'base' || typeof v.version !== 'string') {
        warnings.push('theme_invalid: the theme of the bundle needs an id (a-z, 0-9, -; not "base") and a version: the built-in theme is used');
        return undefined;
    }
    const fonts: ThemeFont[] = (Array.isArray(v.fonts) ? v.fonts : [])
        .filter(isObject)
        .filter((f) => typeof f.family === 'string' && /^[A-Za-z0-9 ._-]{1,40}$/.test(f.family) && typeof f.file === 'string' && /^fonts\/[a-z0-9._-]+\.woff2$/.test(f.file) && typeof f.weight === 'string' && /^[1-9]00(?: [1-9]00)?$/.test(f.weight) && (f.style === 'normal' || f.style === 'italic'))
        .slice(0, 16)
        .map((f) => ({ family: f.family as string, file: f.file as string, weight: f.weight as string, style: f.style as 'normal' | 'italic' }));
    const jsIn = (Array.isArray(v.js) ? v.js : []).filter(isObject);
    const jsOk = (j: Record<string, unknown>): boolean => typeof j.path === 'string' && pathProblem(j.path) === null && /^js\/[a-z0-9._-]+\.js$/.test(j.path);
    if (jsIn.some((j) => !jsOk(j))) {
        warnings.push('theme_invalid: a script of the theme has a path that is not js/<name>.js and is left out');
    }
    const js = jsIn
        .filter((j) => typeof j.path === 'string' && pathProblem(j.path) === null && /^js\/[a-z0-9._-]+\.js$/.test(j.path) && typeof j.content === 'string' && (j.content as string).length <= MAX_STYLE_BYTES)
        .slice(0, 8)
        .map((j) => ({ path: j.path as string, content: j.content as string }));
    return {
        id: v.id,
        version: v.version,
        css: textList(v.css, 8),
        js,
        files: prepareFiles(v.files),
        blocks: (Array.isArray(v.blocks) ? v.blocks.filter(isObject) : []) as unknown as BundleTheme['blocks'],
        blockStyles: (isObject(v.blockStyles) ? v.blockStyles : {}) as BundleTheme['blockStyles'],
        ...(fonts.length > 0 ? { fonts } : {}),
    };
}

function preparePacks(v: unknown, themeId: string | undefined, warnings: string[]): BlockPack[] | undefined {
    if (!Array.isArray(v)) {
        return undefined;
    }
    const out: BlockPack[] = [];
    for (const p of v) {
        if (!isObject(p) || typeof p.id !== 'string' || !OWNER_ID.test(p.id)) {
            warnings.push('pack_invalid: a block pack without a valid plugin id is skipped');
        } else if (p.id === themeId || out.some((x) => x.id === p.id)) {
            warnings.push(`pack_invalid: the block pack ${p.id} has the id of the theme or of another pack and is skipped`);
        } else {
            out.push({
                id: p.id,
                name: typeof p.name === 'string' ? p.name : p.id,
                blocks: (Array.isArray(p.blocks) ? p.blocks.filter(isObject) : []) as unknown as BlockPack['blocks'],
                css: textList(p.css, 8),
                js: textList(p.js, 8),
                files: prepareFiles(p.files),
                ...(Array.isArray(p.publicRoutes) ? { publicRoutes: p.publicRoutes.filter((r): r is string => typeof r === 'string' && /^\/[A-Za-z0-9._~/-]{0,200}$/.test(r)).slice(0, 8) } : {}),
            });
        }
    }
    return out;
}

function consentTexts(c: Record<string, unknown>): { text?: string; accept?: string; reject?: string } {
    const out: { text?: string; accept?: string; reject?: string } = {};
    for (const k of ['text', 'accept', 'reject'] as const) {
        const v = own(c, k);
        if (typeof v === 'string' && v.trim() !== '') {
            out[k] = [...v].slice(0, k === 'text' ? 400 : 40).join('').replace(/[\u0000-\u001f\u007f]/g, ' ').replace(new RegExp(LONE_SURROGATE.source, 'g'), '\uFFFD');
        }
    }
    return out;
}

/**
 * Makes a complete bundle out of a possibly incomplete one: missing texts are '', `menus`, `forms` and `media`
 * are empty, the theme falls back token by token to `defaultTheme`. Throws an `Error` when the bundle is unusable:
 * not an object, `engine` is not 1, no `site` object, no `pages` list, or an invalid `basePath`. An invalid
 * `baseUrl` is ignored with a warning.
 */
export function prepareBundle(raw: unknown): { bundle: SiteBundle; warnings: string[] } {
    const warnings: string[] = [];
    const input = clean(raw);
    if (!isObject(input)) {
        throw new Error('The site bundle must be an object.');
    }
    if (input.engine !== 1) {
        throw new Error(`Unsupported site bundle: engine must be 1, not ${JSON.stringify(input.engine)}.`);
    }
    const site = own(input, 'site');
    if (!isObject(site)) {
        throw new Error('The site bundle has no "site" object.');
    }
    const pagesIn = own(input, 'pages');
    if (!Array.isArray(pagesIn)) {
        throw new Error('The site bundle has no "pages" list.');
    }
    const basePath = own(site, 'basePath') ?? '';
    if (typeof basePath !== 'string' || !BASE_PATH.test(basePath)) {
        throw new Error(`Invalid basePath ${JSON.stringify(basePath)}: use '' or up to three segments like '/site' (a-z, 0-9, -).`);
    }
    let baseUrl = str(site, 'baseUrl');
    if (baseUrl !== '') {
        if (BASE_URL.test(baseUrl)) {
            baseUrl = baseUrl.replace(/\/+$/, '');
        } else {
            warnings.push('The site\'s baseUrl is not an absolute http(s) address and is ignored');
            baseUrl = '';
        }
    }
    const language = str(site, 'language');

    const pages: BundlePage[] = [];
    for (const p of pagesIn) {
        if (!isObject(p)) {
            warnings.push('A page that is not an object is skipped');
            continue;
        }
        const seo = own(p, 'seo');
        const so = isObject(seo) ? seo : {};
        const layout = own(p, 'layout');
        pages.push({
            id: str(p, 'id'),
            path: str(p, 'path'),
            title: str(p, 'title'),
            layout: layout === 'narrow' || layout === 'landing' ? layout : 'default',
            document: (own(p, 'document') ?? { version: 1, blocks: [] }) as BundlePage['document'],
            seo: {
                title: str(so, 'title'),
                description: str(so, 'description'),
                ogImageMediaId: idOrNull(so, 'ogImageMediaId'),
                canonicalUrl: str(so, 'canonicalUrl'),
                noindex: own(so, 'noindex') === true,
            },
            inSitemap: own(p, 'inSitemap') === true,
            updatedAt: str(p, 'updatedAt'),
            kind: own(p, 'kind') === 'item' ? 'item' : 'page',
            itemCollection: idOrNull(p, 'itemCollection'),
            header: idOrNull(p, 'header') ?? 'default',
            footer: idOrNull(p, 'footer') ?? 'default',
        });
    }

    const menusIn = own(input, 'menus');
    const menus = (Array.isArray(menusIn) ? menusIn : []).filter(isObject).map((m) => ({
        id: str(m, 'id'),
        ...(typeof own(m, 'name') === 'string' && own(m, 'name') !== '' ? { name: [...(own(m, 'name') as string)].slice(0, 80).join('') } : {}),
        items: (Array.isArray(own(m, 'items')) ? (own(m, 'items') as unknown[]) : []) as MenuItem[],
    }));

    const formsIn = own(input, 'forms');
    const forms: BundleForm[] = (Array.isArray(formsIn) ? formsIn : []).filter(isObject).map((f) => ({
        id: str(f, 'id'),
        action: str(f, 'action'),
        fields: (Array.isArray(own(f, 'fields')) ? own(f, 'fields') : []) as BundleForm['fields'],
        submitLabel: str(f, 'submitLabel'),
        successMessage: str(f, 'successMessage'),
        errorMessage: str(f, 'errorMessage'),
        consentLabel: idOrNull(f, 'consentLabel'),
    }));

    const mediaIn = own(input, 'media');
    const media: Record<string, BundleMedia> = Object.create(null);
    if (isObject(mediaIn)) {
        for (const id of sortedKeys(mediaIn)) {
            const m = mediaIn[id];
            if (isObject(m)) {
                media[id] = {
                    url: str(m, 'url'),
                    alt: str(m, 'alt'),
                    width: num(own(m, 'width')),
                    height: num(own(m, 'height')),
                    contentType: str(m, 'contentType'),
                };
            }
        }
    }

    const partsIn = own(input, 'parts');
    const parts: BundlePart[] = [];
    const partIds = new Set<string>();
    for (const p of Array.isArray(partsIn) ? partsIn : []) {
        const kind = isObject(p) ? own(p, 'kind') : undefined;
        const id = isObject(p) ? str(p, 'id') : '';
        if (!isObject(p) || id === '' || (kind !== 'header' && kind !== 'footer' && kind !== 'shared')) {
            warnings.push('A part without an id or with an unknown kind is skipped');
        } else if (partIds.has(id)) {
            warnings.push(`The part ${id} is listed twice: the first one is used`);
        } else {
            partIds.add(id);
            const doc = own(p, 'document');
            parts.push({ id, kind, name: str(p, 'name'), document: (isObject(doc) ? doc : { version: 1, blocks: [] }) as unknown as BundlePart['document'] });
        }
    }

    const collectionsIn = own(input, 'collections');
    const collections: Record<string, CollectionInfo> = Object.create(null);
    if (isObject(collectionsIn)) {
        for (const id of sortedKeys(collectionsIn)) {
            const c = collectionsIn[id];
            if (!isObject(c)) {
                continue;
            }
            const fields = (Array.isArray(own(c, 'fields')) ? (own(c, 'fields') as unknown[]) : [])
                .filter(isObject)
                .filter((f) => typeof f.name === 'string' && /^[A-Za-z][A-Za-z0-9_]{0,63}$/.test(f.name) && typeof f.type === 'string')
                .map((f) => ({ name: f.name as string, label: typeof f.label === 'string' ? f.label : (f.name as string), type: f.type as CollectionInfo['fields'][number]['type'] }));
            const key = own(c, 'keyField');
            collections[id] = { label: str(c, 'label'), keyField: typeof key === 'string' && fields.some((f) => f.name === key) ? key : null, fields };
        }
    }

    const siteScripts = usableSiteScripts(own(site, 'scripts'));
    warnings.push(...siteScripts.problems);
    const siteTexts = usableSiteTexts(own(site, 'texts'));
    warnings.push(...siteTexts.problems);
    const siteActions = usableSiteActions(own(site, 'actions'));
    warnings.push(...siteActions.problems);
    const theme = prepareTheme(own(input, 'theme'), warnings);
    const packs = preparePacks(own(input, 'packs'), theme?.id, warnings);
    return {
        warnings,
        bundle: {
            engine: 1,
            site: {
                id: str(site, 'id'),
                name: str(site, 'name'),
                language: language || 'en',
                baseUrl,
                basePath,
                title: str(site, 'title'),
                description: str(site, 'description'),
                logoMediaId: idOrNull(site, 'logoMediaId'),
                faviconMediaId: idOrNull(site, 'faviconMediaId'),
                headerMenuId: idOrNull(site, 'headerMenuId'),
                footerMenuId: idOrNull(site, 'footerMenuId'),
                footerText: str(site, 'footerText'),
                indexable: own(site, 'indexable') === true,
                theme: resolveTheme(own(site, 'theme')),
                homePageId: str(site, 'homePageId'),
                header: idOrNull(site, 'header'),
                footer: idOrNull(site, 'footer'),
                ...(siteScripts.scripts.length > 0 ? { scripts: siteScripts.scripts } : {}),
                ...(Object.keys(siteTexts.texts).length > 0 ? { texts: siteTexts.texts } : {}),
                ...(siteActions.actions.length > 0 ? { actions: siteActions.actions } : {}),
                ...(own(site, 'flows') === false ? { flows: false } : {}),
                ...(typeof own(site, 'actionsPath') === 'string' ? { actionsPath: own(site, 'actionsPath') as string } : {}),
                ...(isObject(own(site, 'consent')) ? { consent: consentTexts(own(site, 'consent') as Record<string, unknown>) } : {}),
            },
            pages,
            menus,
            forms,
            media,
            parts,
            collections,
            ...(theme ? { theme } : {}),
            ...(packs && packs.length > 0 ? { packs } : {}),
        },
    };
}
