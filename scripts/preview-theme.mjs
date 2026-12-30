#!/usr/bin/env node
// Builds a static preview site from a theme folder: its ready pages (home at "/"), its default header and footer, a menu
// that links the pages, and one extra page "Kitchen sink" with every section, every block style and every own block.
//
//   node scripts/preview-theme.mjs <theme folder> <out folder>
//
// Needs the built engine (`npm run build`). Writes plain files; serve the out folder with any static server.
import { copyFileSync, existsSync, mkdirSync, readFileSync, readdirSync, rmSync, statSync, writeFileSync } from 'node:fs';
import { basename, dirname, join, relative, resolve, sep } from 'node:path';
import { fileURLToPath } from 'node:url';

const here = dirname(fileURLToPath(import.meta.url));
const engine = await import(new URL('../dist/index.mjs', import.meta.url).href).catch(() => {
    console.error('The engine is not built: run "npm run build" first.');
    process.exit(2);
});
const { buildSite, readThemePackage } = engine;

const [themeArg, outArg] = process.argv.slice(2);
if (!themeArg || !outArg) {
    console.error('Usage: node scripts/preview-theme.mjs <theme folder> <out folder>');
    process.exit(2);
}
const themeDir = resolve(themeArg);
const outDir = resolve(outArg);

// ---------- read the folder ----------
function walk(dir, files = []) {
    for (const name of readdirSync(dir).sort()) {
        const p = join(dir, name);
        const st = statSync(p);
        if (st.isDirectory()) {
            walk(p, files);
        } else if (st.isFile()) {
            files.push(p);
        }
    }
    return files;
}
const TEXT = /\.(json|css|js|html|svg|md|txt)$/;
const files = walk(themeDir).map((p) => {
    const path = relative(themeDir, p).split(sep).join('/');
    const bytes = readFileSync(p);
    return { path, content: TEXT.test(path) ? bytes.toString('utf8') : new Uint8Array(bytes) };
});
const result = readThemePackage(files);
for (const e of result.errors) {
    console.error(`error   ${e.path} ${e.code}: ${e.message}`);
}
for (const e of result.warnings) {
    console.warn(`warning ${e.path} ${e.code}: ${e.message}`);
}
if (!result.theme || !result.manifest) {
    console.error('The theme has errors; nothing was built.');
    process.exit(1);
}
const { manifest, theme } = result;
const text = (path) => {
    const f = files.find((x) => x.path === path);
    return f ? (typeof f.content === 'string' ? f.content : Buffer.from(f.content).toString('utf8')) : null;
};
const json = (path) => JSON.parse(text(path));

// ---------- media: every file of assets/ is a media item of the preview site ----------
const media = {};
const mediaId = {};
for (const f of files.filter((x) => x.path.startsWith('assets/'))) {
    const name = basename(f.path);
    const id = 'm-' + name.replace(/\.[^.]+$/, '').replace(/[^A-Za-z0-9_-]/g, '-');
    const src = typeof f.content === 'string' ? f.content : '';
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

const built = buildSite(bundle);

// ---------- write ----------
if (outDir === themeDir || outDir === resolve('/') || outDir.split(sep).filter(Boolean).length < 3) {
    console.error(`Refusing to clear ${outDir}.`);
    process.exit(2);
}
rmSync(outDir, { recursive: true, force: true });
mkdirSync(outDir, { recursive: true });
const filePathFor = (f) => {
    if (f.contentType === 'text/html') {
        return f.path === '/' ? 'index.html' : f.path === '/404' ? '404.html' : `${f.path.slice(1)}/index.html`;
    }
    return f.path.slice(1);
};
for (const f of built.files) {
    const target = join(outDir, filePathFor(f));
    mkdirSync(dirname(target), { recursive: true });
    writeFileSync(target, f.encoding === 'base64' ? Buffer.from(f.content, 'base64') : f.content);
}
for (const f of files.filter((x) => x.path.startsWith('assets/'))) {
    const target = join(outDir, 'media', basename(f.path));
    mkdirSync(dirname(target), { recursive: true });
    copyFileSync(join(themeDir, f.path), target);
}
for (const w of built.warnings) {
    console.warn(`build warning: ${w}`);
}
console.log(`${manifest.name} ${manifest.version}: ${built.files.length} built files, ${Object.keys(media).length} media, written to ${outDir}`);
console.log('pages: ' + built.routes.map((r) => r.path).join(' '));
