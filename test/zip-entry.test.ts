import { readFileSync, readdirSync, statSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { readThemeZip, writeThemeZip, ZipError, readZip, writeZip } from '../src/node';
import type { PackageFile } from '../src/types';

const EXAMPLE = join(__dirname, '..', 'themes', '_example');
function folder(dir: string, base = ''): PackageFile[] {
    return readdirSync(dir).sort().flatMap((n) => {
        const p = join(dir, n);
        return statSync(p).isDirectory() ? folder(p, base + n + '/') : [{ path: base + n, content: new Uint8Array(readFileSync(p)) }];
    });
}

describe('the Node-only zip entry', () => {
    it('writes a checked package and reads it back to the same theme', () => {
        const written = writeThemeZip(folder(EXAMPLE));
        expect(written.errors).toEqual([]);
        expect(written.zip).not.toBeNull();
        const read = readThemeZip(written.zip!);
        expect(read.errors).toEqual([]);
        expect(read.manifest?.id).toBe('example');
        expect(read.theme).toEqual(written.theme);
        expect(read.files.length).toBe(folder(EXAMPLE).length);
        expect(writeThemeZip(read.files).zip).toEqual(written.zip);
    });
    it('does not write a package with errors', () => {
        const files = folder(EXAMPLE).filter((f) => f.path !== 'theme.json');
        const r = writeThemeZip(files);
        expect(r.zip).toBeNull();
        expect(r.errors.length).toBeGreaterThan(0);
    });
    it('turns a damaged archive into one error instead of throwing', () => {
        expect(readThemeZip(new Uint8Array([1, 2, 3])).errors.map((e) => e.code)).toEqual(['invalid_archive']);
        const zip = writeZip([{ path: 'a.txt', content: 'x' }]);
        const withTail = new Uint8Array(zip.length + 1);
        withTail.set(zip);
        const r = readThemeZip(withTail);
        expect(r.errors.map((e) => e.code)).toEqual(['invalid_archive']);
        expect(r.theme).toBeNull();
    });
    it('refuses a file name that starts with a byte-order mark instead of dropping it', () => {
        const zip = writeZip([{ path: '\uFEFFstyles/x.css', content: 'x' }]);
        expect(() => readZip(zip)).toThrow(ZipError);
        expect(() => readZip(zip)).toThrowError(/plain ASCII/);
        expect(readThemeZip(zip).errors.map((e) => e.code)).toEqual(['invalid_path']);
    });
    it('exports the raw reader, writer and error', () => {
        expect(() => readZip(new Uint8Array(4))).toThrow(ZipError);
    });
});
