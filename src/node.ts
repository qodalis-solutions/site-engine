// The Node-only entry `@qodalis/site-engine/zip`: reading and writing theme packages as `.zip` files. It uses `node:zlib`,
// so the browser-safe main entry does not export it.
import { PACKAGE_LIMITS, readThemePackage, type ThemePackageResult } from './theme-package';
import type { PackageFile } from './types';
import { ZipError, readZip, writeZip } from './zip';

export { ZipError, readZip, writeZip, crc32 } from './zip';

/**
 * Reads the bytes of a theme `.zip` and checks the package: the zip reader (traversal, overlap, zip-bomb, trailing-byte and
 * header checks) and then `readThemePackage`. A damaged archive does not throw: it is one error
 * with the `ZipError` code (`invalid_archive`, `package_too_large`, `unsafe_path`, ...), so a host handles one result shape.
 */
export function readThemeZip(bytes: Uint8Array): ThemePackageResult & { files: PackageFile[] } {
    try {
        const { files, packedSize } = readZip(bytes);
        return { ...readThemePackage(files, { packedSize }), files };
    } catch (e) {
        if (e instanceof ZipError) {
            return { manifest: null, theme: null, files: [], warnings: [], errors: [{ path: '', code: e.code, message: e.message }] };
        }
        throw e;
    }
}

/**
 * The inverse: checks the files as a theme package and writes the same bytes for the same files (sorted, stored, fixed
 * timestamp). Returns the check result, and `zip` only when there are no errors and the archive is within the packed limit.
 */
export function writeThemeZip(files: PackageFile[]): ThemePackageResult & { zip: Uint8Array | null } {
    const result = readThemePackage(files);
    if (result.errors.length > 0) {
        return { ...result, zip: null };
    }
    const zip = writeZip(files);
    if (zip.length > PACKAGE_LIMITS.packedBytes) {
        return { ...result, theme: null, errors: [{ path: '', code: 'package_too_large', message: 'A package is at most 20 MB packed.' }], zip: null };
    }
    return { ...result, zip };
}
