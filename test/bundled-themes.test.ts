import { execFileSync } from 'node:child_process';
import { existsSync, readdirSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { bundledThemeDir, listBundledThemes } from '../src/themes';
import { readThemePackage } from '../src';
import { readFileSync, statSync } from 'node:fs';
import type { PackageFile } from '../src/types';

const ROOT = join(__dirname, '..');
const ids = readdirSync(join(ROOT, 'themes')).filter((n) => n !== '_example' && existsSync(join(ROOT, 'themes', n, 'theme.json'))).sort();
function folder(dir: string, base = ''): PackageFile[] {
    return readdirSync(dir).sort().flatMap((n) => {
        const p = join(dir, n);
        return statSync(p).isDirectory() ? folder(p, base + n + '/') : [{ path: base + n, content: new Uint8Array(readFileSync(p)) }];
    });
}

describe('bundled themes', () => {
    it('lists every theme folder but the example, sorted', () => {
        const list = listBundledThemes();
        expect(list.map((t) => t.id)).toEqual(ids);
        expect(list.length).toBeGreaterThanOrEqual(10);
        expect(list.every((t) => /^\d+\.\d+\.\d+/.test(t.version) && existsSync(join(t.dir, 'theme.json')))).toBe(true);
        expect(bundledThemeDir('atlas')).toBe(join(ROOT, 'themes', 'atlas'));
        expect(bundledThemeDir('_example')).toBeNull();
        expect(bundledThemeDir('nope')).toBeNull();
    });
    it('each folder is a valid package', () => {
        for (const t of listBundledThemes()) {
            expect(readThemePackage(folder(t.dir)).errors, t.id).toEqual([]);
        }
    });
    it('npm pack lists every theme.json and every file of a package, and no _example', () => {
        const out = execFileSync('npm', ['pack', '--dry-run', '--json', '--ignore-scripts'], { cwd: ROOT, encoding: 'utf8', maxBuffer: 64 * 1024 * 1024 });
        const info = JSON.parse(out)[0] as { files: Array<{ path: string }>; size: number; unpackedSize: number };
        const paths = info.files.map((f) => f.path);
        for (const id of ids) {
            expect(paths, id).toContain(`themes/${id}/theme.json`);
            // every file `theme check` reads is shipped
            for (const f of folder(join(ROOT, 'themes', id))) {
                expect(paths, `${id}/${f.path}`).toContain(`themes/${id}/${f.path}`);
            }
        }
        expect(paths.some((p) => p.startsWith('themes/_example'))).toBe(false);
        expect(paths.every((p) => !p.startsWith('themes/') || ids.includes(p.split('/')[1]))).toBe(true);
    });
});
