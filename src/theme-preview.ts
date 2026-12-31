// @ts-nocheck -- the body is the dynamic code of scripts/preview-theme.mjs (JSON documents handled untyped); its public shape is the interfaces below.
import { buildSite } from './site';
import { readThemePackage } from './theme-package';
import type { PackageFile } from './types';

export interface PreviewIssue {
    path: string;
    code: string;
    message: string;
}

export interface PreviewOutput {
    /** Files to write below the output folder, paths without a leading slash. */
    files: Array<{ path: string; content: Uint8Array | string; encoding?: 'base64' }>;
    routes: string[];
    warnings: string[];
    name: string;
    version: string;
}

/** The file a built file is written to: a page `/about` is `about/index.html`, `/` is `index.html`, `/404` is `404.html`. */
function filePathFor(f: { path: string; contentType: string }): string {
    if (f.contentType === 'text/html') {
        return f.path === '/' ? 'index.html' : f.path === '/404' ? '404.html' : `${f.path.slice(1)}/index.html`;
    }
    return f.path.slice(1);
}

const basename = (p: string): string => p.slice(p.lastIndexOf('/') + 1);
const decode = (c: Uint8Array | string): string => (typeof c === 'string' ? c : new TextDecoder().decode(c));

/**
 * Builds a static preview of a theme package (its files in memory): the ready pages (home at `/`), the default header and
 * footer, a menu that links the pages, and a page `/kitchen-sink` with every section, every block style and every own block.
 * Returns the package's errors when it has any; nothing is built then.
 */
export function buildThemePreview(files: PackageFile[]): { ok: false; errors: PreviewIssue[]; warnings: PreviewIssue[] } | ({ ok: true; issues: PreviewIssue[] } & PreviewOutput) {
    const result = readThemePackage(files);
    const issues = (list: Array<{ path?: string; code: string; message: string }>): PreviewIssue[] => list.map((e) => ({ path: e.path ?? '(package)', code: e.code, message: e.message }));
    if (result.errors.length > 0 || !result.theme || !result.manifest) {
        return { ok: false, errors: issues(result.errors), warnings: issues(result.warnings) };
    }
    const { manifest, theme } = result;
    const text = (path: string): string | null => {
        const f = files.find((x) => x.path === path);
        return f ? decode(f.content) : null;
    };
    const json = (path: string): any => JSON.parse(text(path) as string);

    // ---------- media: every file of assets/ is a media item of the preview site ----------
    const media = {};
    const mediaId = {};
    for (const f of files.filter((x) => x.path.startsWith('assets/'))) {
        const name = basename(f.path);
        const id = 'm-' + name.replace(/\.[^.]+$/, '').replace(/[^A-Za-z0-9_-]/g, '-');
        const src = /\.svg$/.test(name) ? decode(f.content) : '';
        const alt = (/aria-label="([^"]*)"/.exec(src) ?? /<title>([^<]*)<\/title>/.exec(src) ?? [])[1] ?? '';
        const size = /viewBox="0 0 (\d+) (\d+)"/.exec(src);
        media[id] = { url: `/media/${name}`, alt, width: size ? +size[1] : null, height: size ? +size[2] : null, contentType: /\.svg$/.test(name) ? 'image/svg+xml' : 'application/octet-stream' };
        mediaId[f.path] = id;
    }
    // A picture named by its package path carries its alt text in the setting next to it (`image` has `imageAlt`): the site's
    // media item gets that alt, as the server does when it applies the theme.
    const altMedia = {};
    const mediaFor = (path, alt) => {
        if (typeof alt !== 'string') {
            return mediaId[path];
        }
        const id = `${mediaId[path]}-alt-${Object.keys(altMedia).length}`;
        const key = `${path}\n${alt}`;
        altMedia[key] ??= id;
        media[altMedia[key]] = { ...media[mediaId[path]], alt };
        return altMedia[key];
    };
    const swapMedia = (value) => {
        if (Array.isArray(value)) {
            return value.map(swapMedia);
        }
        if (value && typeof value === 'object') {
            return Object.fromEntries(Object.entries(value).map(([k, v]) => [k, typeof v === 'string' && mediaId[v] ? mediaFor(v, value[`${k}Alt`]) : swapMedia(v)]));
        }
        return value;
    };
    const FORM_ID = 'contact';
    const prepare = (doc) => {
        const walkBlocks = (list) => list.map((b) => {
            const settings = swapMedia(b.settings ?? {});
            if (b.type === 'form' && !settings.form) {
                settings.form = FORM_ID;
            }
            return { ...b, settings, ...(b.children ? { children: walkBlocks(b.children) } : {}) };
        });
        return { ...doc, blocks: walkBlocks(doc.blocks) };
    };

    // ---------- pages, parts, sections ----------
    const pageIds = manifest.pages ?? [];
    const pagesIn = pageIds.map((pid) => ({ id: pid, ...json(`pages/${pid}.json`) }));
    const partsIn = (manifest.parts ?? []).map((pid) => ({ id: pid, ...json(`parts/${pid}.json`) }));
    const sectionsIn = (manifest.sections ?? []).map((sid) => ({ id: sid, ...json(`sections/${sid}.json`) }));
    const homeId = manifest.defaults?.home ?? pageIds[0];

    // The kitchen sink: every section, then every block style on a sample block of its type, then the own blocks.
    let counter = 0;
    const reid = (list) => list.map((b) => ({ ...b, id: `k${++counter}`, ...(b.children ? { children: reid(b.children) } : {}) }));
    const clone = (v) => JSON.parse(JSON.stringify(v));
    const exemplars = {};
    const collect = (list) => {
        for (const b of list) {
            if (!exemplars[b.type]) {
                exemplars[b.type] = b;
            }
            if (b.variant && !exemplars[`${b.type}:${b.variant}`]) {
                exemplars[`${b.type}:${b.variant}`] = b; // a block that already uses this style is the best sample for it
            }
            if (b.children) {
                collect(b.children);
            }
        }
    };
    pagesIn.forEach((p) => collect(p.document.blocks));
    sectionsIn.forEach((s) => collect(s.blocks));
    partsIn.forEach((p) => collect(p.document.blocks));
    const label = (text, level = '2') => ({ id: 'x', type: 'heading', settings: { text, level, align: 'left' } });
    const wrap = (children, padding = 'medium', background = 'none') => ({ id: 'x', type: 'section', settings: { background, width: 'normal', padding }, children });
    const sink = [];
    sink.push(wrap([label('Kitchen sink'), { id: 'x', type: 'richText', settings: { body: `Every section, every block style and every own block of the ${manifest.name} theme, on one page.`, align: 'left', width: 'normal' } }], 'small'));
    sink.push(wrap([label('Sections', '2')], 'small'));
    for (const s of sectionsIn) {
        sink.push(wrap([label(`Section: ${s.name}`, '4')], 'none'));
        sink.push(...clone(s.blocks));
    }
    sink.push(wrap([label('Block styles', '2')], 'small'));
    for (const [type, styles] of Object.entries(manifest.blockStyles ?? {})) {
        if (!exemplars[type]) {
            continue;
        }
        for (const style of styles) {
            const block = clone(exemplars[`${type}:${style.id}`] ?? exemplars[type]);
            block.variant = style.id;
            if (type === 'cta') {
                block.settings.style = style.id === 'boxed' ? 'card' : 'band';
            }
            sink.push(wrap([label(`${type}: ${style.name} (${style.className})`, '4')], 'none'));
            // a section is a top-level block: it cannot sit inside another section
            const topLevel = type === 'hero' || type === 'cta' || type === 'section';
            sink.push(topLevel ? block : wrap([block], 'medium', 'none'));
        }
    }
    if ((manifest.blocks ?? []).length) {
        sink.push(wrap([label('Own blocks', '2')], 'small'));
        for (const own of manifest.blocks) {
            const sample = exemplars[own.type];
            if (sample) {
                sink.push(wrap([label(`${own.type}: ${own.name}`, '4')], 'none'));
                sink.push(wrap([clone(sample)], 'medium', 'surface'));
            }
        }
    }
    const sinkDoc = { version: 1, blocks: reid(sink) };

    const bundlePages = [
        ...pagesIn.map((p) => ({
            id: p.id,
            path: p.slug === '/' || p.id === homeId ? '/' : `/${p.slug}`,
            title: p.name,
            layout: 'default',
            document: prepare(p.document),
            seo: { title: p.seo?.title ?? p.name, description: p.seo?.description ?? p.description ?? '', ogImageMediaId: null, canonicalUrl: '', noindex: true },
            inSitemap: false,
            updatedAt: '2026-12-30T00:00:00Z',
        })),
        {
            id: 'kitchen-sink', path: '/kitchen-sink', title: 'Kitchen sink', layout: 'default', document: prepare(sinkDoc),
            seo: { title: 'Kitchen sink', description: `Every section, block style and own block of ${manifest.name}.`, ogImageMediaId: null, canonicalUrl: '', noindex: true },
            inSitemap: false, updatedAt: '2026-12-30T00:00:00Z',
        },
    ];
    const menuItems = [...pagesIn.filter((p) => p.id !== homeId), { id: 'kitchen-sink', name: 'Kitchen sink' }].map((p) => ({ label: p.name, link: { type: 'page', pageId: p.id } }));
    const defaultHeader = manifest.defaults?.header ?? partsIn.find((p) => p.kind === 'header')?.id ?? null;
    const defaultFooter = manifest.defaults?.footer ?? partsIn.find((p) => p.kind === 'footer')?.id ?? null;
    const bundle = {
        engine: 1,
        site: {
            id: 'preview', name: `${manifest.name} preview`, language: 'en', baseUrl: '', basePath: '', title: `${manifest.name} theme preview`,
            description: manifest.description, logoMediaId: null, faviconMediaId: null, headerMenuId: 'header', footerMenuId: 'footer', footerText: '',
            indexable: false, theme: manifest.tokens, homePageId: homeId, header: defaultHeader, footer: defaultFooter,
        },
        pages: bundlePages,
        menus: [{ id: 'header', name: 'Header', items: menuItems }, { id: 'footer', name: 'Footer', items: menuItems }],
        forms: [{
            id: FORM_ID, action: '/preview-form-is-not-connected', submitLabel: 'Send message', successMessage: 'Thank you. This is a preview: nothing was sent.', errorMessage: 'This is a preview: the form is not connected.', consentLabel: 'I agree that the studio may use my details to reply to this message.',
            fields: [
                { name: 'name', label: 'Your name', type: 'text', required: true },
                { name: 'email', label: 'Email', type: 'email', required: true },
                { name: 'topic', label: 'What is it about?', type: 'select', required: false, options: ['A new house', 'An extension', 'Interiors', 'Something else'] },
                { name: 'message', label: 'Tell us about the space', type: 'textarea', required: true, placeholder: 'Where is it, what would you like to change, and roughly when?' },
            ],
        }],
        media,
        parts: partsIn.map((p) => ({ id: p.id, kind: p.kind, name: p.name, document: prepare(p.document) })),
        theme,
    };


    const built = buildSite(bundle as any);
    const out: PreviewOutput['files'] = [];
    for (const f of built.files) {
        out.push({ path: filePathFor(f), content: f.content, ...(f.encoding === 'base64' ? { encoding: 'base64' as const } : {}) });
    }
    for (const f of files.filter((x) => x.path.startsWith('assets/'))) {
        out.push({ path: `media/${basename(f.path)}`, content: f.content });
    }
    return {
        ok: true,
        issues: issues(result.warnings),
        files: out,
        routes: built.routes.map((r) => r.path),
        warnings: [...built.warnings],
        name: manifest.name,
        version: manifest.version,
    };
}
