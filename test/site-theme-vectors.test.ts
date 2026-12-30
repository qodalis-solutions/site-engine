import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { compileTemplate, checkBuiltScripts, processCss, readThemePackage, renderTemplate } from '../src';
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
        for (const code of ['missing_file', 'invalid_json', 'invalid_kind', 'version_mismatch', 'missing_cover', 'cover_size', 'unknown_file', 'invalid_path', 'duplicate_path', 'invalid_encoding', 'unsupported_api', 'invalid_id', 'reserved_id', 'invalid_version', 'invalid_url', 'invalid_font', 'invalid_block_type', 'duplicate_block', 'invalid_field', 'forbidden_element', 'event_handler_attribute', 'style_attribute', 'unsafe_url', 'css_import', 'css_url_external', 'css_expression', 'css_behavior', 'unknown_block', 'unknown_media', 'unknown_page', 'wrong_part_kind', 'unsafe_svg', 'invalid_file']) {
            expect(codes.has(code), code).toBe(true);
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
                    link: (v) => (v ? (v.type === 'url' ? v.url : `/p/${v.pageId}`) : null),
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
            const r = checkBuiltScripts(c.html, c.allowed);
            expect(r.ok, `${c.name}: ${r.message}`).toBe(c.ok);
            expect(r.code, c.name).toBe(c.code);
            if (c.ok) {
                expect(r.scripts, c.name).toEqual(c.scripts);
            }
        }
    });
});
