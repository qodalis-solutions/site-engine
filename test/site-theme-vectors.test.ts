import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { buildSite, siteBuiltPlan, checkBlockPack, compileTemplate, checkBuiltScripts, svgProblem, processCss, readThemePackage, renderTemplate } from '../src';
import { Reader } from '../src/context';
import { siteThemeVectorFiles } from '../scripts/vector-files';
import { cssCases, exampleFiles, packageCases, scriptFormCases, templateCheckCases, templateRenderCases } from '../scripts/site-theme-cases';
import type { VFile } from '../scripts/site-theme-cases';
import type { PackageFile } from '../src/types';

const toFile = (f: VFile): PackageFile => ({ path: f.path, content: f.base64 !== undefined ? new Uint8Array(Buffer.from(f.base64, 'base64')) : (f.text as string) });
const pairs = (list: Array<{ path: string; code: string }>): string[] => [...new Set(list.map((i) => `${i.path} ${i.code}`))].sort();

function applyChanges(base: VFile[], changes: ReturnType<typeof packageCases>[number]['changes']): PackageFile[] {
    let files: VFile[] = base.map((f) => ({ ...f }));
    for (const ch of changes) {
        if (ch.delete) {
            files = files.filter((f) => f.path !== ch.path);
        } else if (!ch.append && files.some((f) => f.path === ch.path)) {
            files = files.map((f) => (f.path === ch.path ? { path: ch.path, text: ch.text, base64: ch.base64 } : f));
        } else {
            files.push({ path: ch.path, text: ch.text, base64: ch.base64 });
        }
    }
    return files.map(toFile);
}
import { blockMarkupCases, buildCase, packCases, svgCases, zipCases } from '../scripts/site-theme-security-cases';
import { checkBlockMarkup } from '../src/script-forms';
import { sha256Hex } from '../src/sha256';
import { textBindingCases, textBindingResult, textsBuildCases, textsValidationCases } from '../scripts/site-texts-cases';
import { validateSiteTexts } from '../src/site-texts';
import { actionLinkCases, actionLinkResult, actionsBuildCases, actionsValidationCases } from '../scripts/site-actions-cases';
import { validateSiteActions } from '../src/site-actions';
import { siteScriptFiles, validateSiteScripts } from '../src/site-scripts';
import { presetCases, scriptsBuildCases, scriptsValidationCases } from '../scripts/site-scripts-cases';
import { readZip, ZipError } from '../src/zip';

describe('vectors/site-theme', () => {
    it('the files on disk are up to date', () => {
        for (const [name, content] of Object.entries(siteThemeVectorFiles())) {
            expect(readFileSync(join(__dirname, '..', 'vectors', name), 'utf8'), name).toBe(content);
        }
    });

    it('packages: the engine gives the expected errors and warnings', () => {
        const base = exampleFiles();
        for (const c of packageCases()) {
            const r = readThemePackage(applyChanges(base, c.changes));
            expect(pairs(r.errors), c.name).toEqual(pairs(c.errors));
            if (c.warnings) {
                expect(pairs(r.warnings), c.name).toEqual(pairs(c.warnings));
            }
            expect(r.theme === null, c.name).toBe(c.errors.length > 0);
        }
    });

    it('every refusal of the spec has a case', () => {
        const codes = new Set(packageCases().flatMap((c) => c.errors.map((e) => e.code)));
        for (const code of ['missing_file', 'invalid_json', 'invalid_kind', 'version_mismatch', 'missing_cover', 'cover_size', 'unknown_file', 'invalid_path', 'duplicate_path', 'invalid_encoding', 'unsupported_api', 'invalid_id', 'reserved_id', 'invalid_version', 'invalid_url', 'invalid_font', 'invalid_block_type', 'duplicate_block', 'invalid_field', 'forbidden_element', 'event_handler_attribute', 'style_attribute', 'unsafe_url', 'css_import', 'css_url_external', 'css_expression', 'css_behavior', 'unknown_block', 'unknown_media', 'unknown_page', 'wrong_part_kind', 'unsafe_svg', 'invalid_file', 'path_conflict']) {
            expect(codes.has(code), code).toBe(true);
        }
    });

    it('block output: read with the rules of the HTML parser', () => {
        for (const c of blockMarkupCases()) {
            expect(checkBlockMarkup(c.html) === null, c.name).toBe(c.ok);
        }
    });

    it('templates: check', () => {
        for (const c of templateCheckCases()) {
            const r = compileTemplate(c.template, { fields: c.fields, container: c.container, hasFile: (p) => c.files.includes(p) });
            expect(r.errors.map((e) => ({ code: e.code, line: e.line })), c.name).toEqual(c.errors);
            expect(r.warnings.map((w) => w.code), c.name).toEqual(c.warnings);
        }
    });

    it('templates: render', () => {
        for (const c of templateRenderCases()) {
            const r = compileTemplate(c.template, { fields: c.fields, container: c.container });
            expect(r.errors, c.name).toEqual([]);
            const out = renderTemplate(
                r.template!,
                new Reader(c.settings, c.fields, '', c.preview),
                {
                    link: (v) => (v ? (v.type === 'url' ? v.url : v.type === 'page' ? `/p/${v.pageId}` : null) : null),
                    media: (id) => c.env.media[id] ?? null,
                    markdown: (t) => t,
                    asset: (p) => c.env.assets[p] ?? null,
                    children: () => c.env.children,
                },
            );
            expect(out, c.name).toBe(c.output);
        }
    });

    it('stylesheets', () => {
        for (const c of cssCases()) {
            const r = processCss(c.css, { baseDir: c.baseDir, resolve: (p) => (c.files.includes(p) ? `/built/${p}` : null) });
            expect([...new Set(r.errors.map((e) => e.code))].sort(), c.name).toEqual([...new Set(c.errors)].sort());
            if (c.errors.length === 0) {
                expect(r.css, c.name).toBe(c.output);
            }
        }
    });

    it('script forms', () => {
        for (const c of scriptFormCases()) {
            const r = checkBuiltScripts(c.html, c.allowed, c.plan);
            expect(r.ok, `${c.name}: ${r.message}`).toBe(c.ok);
            expect(r.code, c.name).toBe(c.code);
            if (c.ok) {
                expect(r.scripts, c.name).toEqual(c.scripts);
            }
        }
    });
});

describe('vectors/site-theme (review of 2026-12-30)', () => {
    it('svg: every case', () => {
        for (const c of svgCases()) {
            expect(svgProblem(c.svg) === null, c.name).toBe(c.ok);
        }
        expect(svgCases().filter((c) => !c.ok).length).toBeGreaterThanOrEqual(30);
    });
    it('packs: the errors of checkBlockPack', () => {
        for (const c of packCases()) {
            const r = checkBlockPack(c.pack as never);
            expect(r.errors.map((e) => e.code), c.name).toEqual(c.errors);
        }
    });
    it('zip: refusals and plain archives', () => {
        for (const c of zipCases()) {
            const bytes = new Uint8Array(Buffer.from(c.zip, 'base64'));
            if (c.code === null) {
                expect(readZip(bytes).files.map((f) => f.path), c.name).toEqual(c.files);
            } else {
                let code = 'none';
                try {
                    readZip(bytes);
                } catch (e) {
                    code = e instanceof ZipError ? e.code : 'other';
                }
                expect(code, c.name).toBe(c.code);
            }
        }
    });
    it('script forms: at least 40 cases', () => {
        expect(scriptFormCases().length).toBeGreaterThanOrEqual(40);
    });
    it('build with a theme: the files, the heads and the scripts', () => {
        const c = buildCase();
        const built = buildSite(c.bundle);
        expect(built.files.map((f) => f.path)).toEqual(c.files.map((f) => f.path));
        expect(c.files.every((f) => f.path.startsWith('/assets/') ? /\/assets\/(?:theme|pack\.shop|site)\.[0-9a-f]{12,20}\.[a-z0-9]+$/.test(f.path) : true)).toBe(true);
        expect(c.scripts['/']).toHaveLength(2);
        expect(c.scripts['/about']).toHaveLength(1);
    });

    it('site scripts: validation, presets, builds', () => {
        for (const c of scriptsValidationCases()) {
            expect(validateSiteScripts(c.scripts, c.pageIds ? { pageIds: c.pageIds } : {}).map((e) => ({ path: e.path, code: e.code })), c.name).toEqual(c.errors);
        }
        const { cases, files, engineScripts: eng } = presetCases();
        expect(cases).toHaveLength(10);
        expect(eng.consent.address).toBe(`/assets/site.${sha256Hex(eng.consent.body).slice(0, 20)}.js`);
        for (const f of files) {
            expect(siteScriptFiles({ scripts: f.scripts as never }).map((x) => ({ address: x.address, sha256: sha256Hex(x.body), entryId: x.entryId })), f.name).toEqual(f.files);
        }
        for (const c of scriptsBuildCases()) {
            const out = buildSite(c.bundle);
            expect(out.scriptHosts, c.name).toEqual(c.scriptHosts);
            expect(out.files.filter((f) => /^\/assets\/site\.[0-9a-f]{20}\.js$/.test(f.path)).map((f) => f.path), c.name).toEqual(c.scriptFiles.map((f) => f.path));
            for (const p of c.pages) {
                expect(out.files.find((f) => f.path === p.path)?.content, `${c.name} ${p.path}`).toBe(p.html);
                // a page the engine wrote passes the check with the plan of the vector
                const id = c.bundle.pages.find((q) => q.path === p.path)?.id ?? c.bundle.site.homePageId;
                expect(checkBuiltScripts(p.html, [], c.plans[id]).ok, `${c.name} ${p.path}`).toBe(true);
            }
            for (const p of c.bundle.pages) {
                expect(siteBuiltPlan(c.bundle, p.id), `${c.name} ${p.id}`).toEqual(c.plans[p.id]);
            }
        }
    });

    it('site actions: validation, links, builds', () => {
        for (const c of actionsValidationCases()) {
            expect(validateSiteActions(c.actions, c.pageIds ? { pageIds: c.pageIds } : {}).map((e) => ({ path: e.path, code: e.code })), c.name).toEqual(c.errors);
        }
        for (const c of actionLinkCases()) {
            expect(actionLinkResult(c), c.name).toEqual(c.errors);
        }
        for (const c of actionsBuildCases()) {
            const out = buildSite(c.bundle);
            expect(out.files.find((f) => f.path === '/')?.content, c.name).toBe(c.html);
            expect(out.warnings, c.name).toEqual(c.warnings);
        }
    });

    it('site texts: validation, bindings, builds', () => {
        for (const c of textsValidationCases()) {
            expect(validateSiteTexts(c.texts).map((e) => ({ path: e.path, code: e.code })), c.name).toEqual(c.errors);
        }
        for (const c of textBindingCases()) {
            expect(textBindingResult(c), c.name).toEqual(c.errors);
        }
        for (const c of textsBuildCases()) {
            const out = buildSite(c.bundle);
            for (const [path, html] of Object.entries(c.html)) {
                expect(out.files.find((f) => f.path === path)?.content, `${c.name} ${path}`).toBe(html);
            }
            expect(out.textsUsed, c.name).toEqual(c.textsUsed);
            expect(out.warnings, c.name).toEqual(c.warnings);
        }
    });
});
