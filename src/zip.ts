import { inflateRawSync } from 'node:zlib';
import { PACKAGE_LIMITS } from './theme-package';
import type { PackageFile } from './types';

/** Reading and writing `.zip` files for theme packages (store and deflate, no encryption, no zip64). Only the command line uses it. */
export class ZipError extends Error {
    constructor(
        readonly code: string,
        message: string,
    ) {
        super(message);
    }
}

const TABLE = (() => {
    const t = new Uint32Array(256);
    for (let n = 0; n < 256; n++) {
        let c = n;
        for (let k = 0; k < 8; k++) {
            c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
        }
        t[n] = c >>> 0;
    }
    return t;
})();

export function crc32(bytes: Uint8Array): number {
    let c = 0xffffffff;
    for (let i = 0; i < bytes.length; i++) {
        c = TABLE[(c ^ bytes[i]) & 0xff] ^ (c >>> 8);
    }
    return (c ^ 0xffffffff) >>> 0;
}

/** The files of a zip, in the order of its central directory. Directory entries are skipped. */
export function readZip(buf: Uint8Array): { files: PackageFile[]; packedSize: number } {
    if (buf.length > PACKAGE_LIMITS.packedBytes) {
        throw new ZipError('package_too_large', 'A package is at most 20 MB packed.');
    }
    const dv = new DataView(buf.buffer, buf.byteOffset, buf.byteLength);
    let eocd = -1;
    // the end record is the last one whose comment runs exactly to the end of the file (a signature inside a comment is no record)
    for (let i = buf.length - 22; i >= Math.max(0, buf.length - 22 - 0xffff); i--) {
        if (dv.getUint32(i, true) === 0x06054b50 && i + 22 + dv.getUint16(i + 20, true) === buf.length) {
            eocd = i;
            break;
        }
    }
    if (eocd === -1) {
        throw new ZipError('invalid_archive', 'This is not a zip file (or has bytes after its end record).');
    }
    const count = dv.getUint16(eocd + 10, true);
    const cdOffset = dv.getUint32(eocd + 16, true);
    if (count === 0xffff || cdOffset === 0xffffffff) {
        throw new ZipError('invalid_archive', 'Zip64 archives are not supported.');
    }
    if (count > PACKAGE_LIMITS.files * 2) {
        throw new ZipError('too_many_files', `A package has at most ${PACKAGE_LIMITS.files} files.`);
    }
    if (dv.getUint16(eocd + 4, true) !== 0 || dv.getUint16(eocd + 6, true) !== 0 || dv.getUint16(eocd + 8, true) !== dv.getUint16(eocd + 10, true)) {
        throw new ZipError('invalid_archive', 'Zip archives in several parts are not supported.');
    }
    const files: PackageFile[] = [];
    let p = cdOffset;
    let total = 0;
    // the byte ranges of the entries (local header and data), which may not overlap
    const ranges: Array<[number, number]> = [];
    for (let i = 0; i < count; i++) {
        if (p + 46 > buf.length || dv.getUint32(p, true) !== 0x02014b50) {
            throw new ZipError('invalid_archive', 'The zip directory is damaged.');
        }
        const flags = dv.getUint16(p + 8, true);
        const method = dv.getUint16(p + 10, true);
        const crc = dv.getUint32(p + 16, true);
        const csize = dv.getUint32(p + 20, true);
        const usize = dv.getUint32(p + 24, true);
        const nameLen = dv.getUint16(p + 28, true);
        const extraLen = dv.getUint16(p + 30, true);
        const commentLen = dv.getUint16(p + 32, true);
        const extAttr = dv.getUint32(p + 38, true);
        const local = dv.getUint32(p + 42, true);
        const nameAt = p + 46;
        // the bytes are checked before any decoding: TextDecoder would silently drop a leading byte-order mark
        const nameBytes = buf.subarray(p + 46, p + 46 + nameLen);
        if (nameBytes.some((b) => b < 0x20 || b > 0x7e || b === 0x5c)) {
            throw new ZipError('invalid_path', 'File names must be plain ASCII, without a backslash.');
        }
        let name = '';
        for (const b of nameBytes) {
            name += String.fromCharCode(b);
        }
        p += 46 + nameLen + extraLen + commentLen;
        if (name.endsWith('/')) {
            continue;
        }
        if (flags & 1) {
            throw new ZipError('invalid_archive', `${name} is encrypted.`);
        }
        if (((extAttr >>> 16) & 0xf000) === 0xa000) {
            throw new ZipError('invalid_path', `${name} is a symbolic link.`);
        }
        if (method !== 0 && method !== 8) {
            throw new ZipError('invalid_archive', `${name} uses a compression method that is not supported.`);
        }
        if (usize > PACKAGE_LIMITS.fileBytes) {
            throw new ZipError('file_too_large', `${name} is larger than 5 MB.`);
        }
        total += usize;
        if (total > PACKAGE_LIMITS.unpackedBytes) {
            throw new ZipError('package_too_large', 'A package is at most 40 MB unpacked.');
        }
        if (local + 30 > buf.length || dv.getUint32(local, true) !== 0x04034b50) {
            throw new ZipError('invalid_archive', `The entry ${name} is damaged.`);
        }
        const localNameLen = dv.getUint16(local + 26, true);
        const start = local + 30 + localNameLen + dv.getUint16(local + 28, true);
        if (start + csize > buf.length) {
            throw new ZipError('invalid_archive', `The entry ${name} is cut short.`);
        }
        // the local header says the same as the directory: a reader that trusts either sees the same files
        const localName = buf.subarray(local + 30, local + 30 + localNameLen);
        const centralName = buf.subarray(nameAt, nameAt + nameLen);
        if (localNameLen !== nameLen || localName.some((b, k) => b !== centralName[k]) || dv.getUint16(local + 8, true) !== method) {
            throw new ZipError('invalid_archive', `The entry ${name} says something else in its local header than in the directory.`);
        }
        ranges.push([local, start + csize]);
        const raw = buf.subarray(start, start + csize);
        let data: Uint8Array;
        try {
            data = method === 0 ? raw.slice() : new Uint8Array(inflateRawSync(raw, { maxOutputLength: usize + 1 }));
        } catch {
            throw new ZipError('invalid_archive', `The entry ${name} cannot be unpacked (or is larger than it says).`);
        }
        if (data.length !== usize || crc32(data) !== crc) {
            throw new ZipError('invalid_archive', `The entry ${name} does not match its checksum.`);
        }
        files.push({ path: name, content: data });
    }
    if (p !== cdOffset + dv.getUint32(eocd + 12, true) || p > eocd) {
        throw new ZipError('invalid_archive', 'The zip directory is damaged.');
    }
    ranges.sort((a, b) => a[0] - b[0]);
    for (let k = 1; k < ranges.length; k++) {
        if (ranges[k][0] < ranges[k - 1][1]) {
            throw new ZipError('invalid_archive', 'Two entries of the zip overlap.');
        }
    }
    return { files, packedSize: buf.length };
}

function bytesOf(content: Uint8Array | string): Uint8Array {
    return typeof content === 'string' ? new TextEncoder().encode(content) : content;
}

/**
 * A zip of the files: sorted by path, stored (not compressed) and with fixed timestamps (1980-01-01), so the same files always
 * give the same bytes, on any machine and with any version of zlib.
 */
export function writeZip(files: PackageFile[]): Uint8Array {
    const sorted = [...files].sort((a, b) => (a.path < b.path ? -1 : a.path > b.path ? 1 : 0));
    const chunks: Uint8Array[] = [];
    const central: Uint8Array[] = [];
    let offset = 0;
    const enc = new TextEncoder();
    for (const f of sorted) {
        const name = enc.encode(f.path);
        const data = bytesOf(f.content);
        const crc = crc32(data);
        const local = new Uint8Array(30 + name.length);
        const l = new DataView(local.buffer);
        l.setUint32(0, 0x04034b50, true);
        l.setUint16(4, 20, true);
        l.setUint16(6, 0x0800, true);
        l.setUint16(8, 0, true);
        l.setUint16(10, 0, true);
        l.setUint16(12, 0x0021, true);
        l.setUint32(14, crc, true);
        l.setUint32(18, data.length, true);
        l.setUint32(22, data.length, true);
        l.setUint16(26, name.length, true);
        local.set(name, 30);
        const cd = new Uint8Array(46 + name.length);
        const c = new DataView(cd.buffer);
        c.setUint32(0, 0x02014b50, true);
        c.setUint16(4, 0x031e, true);
        c.setUint16(6, 20, true);
        c.setUint16(8, 0x0800, true);
        c.setUint16(10, 0, true);
        c.setUint16(12, 0, true);
        c.setUint16(14, 0x0021, true);
        c.setUint32(16, crc, true);
        c.setUint32(20, data.length, true);
        c.setUint32(24, data.length, true);
        c.setUint16(28, name.length, true);
        c.setUint32(38, (0o100644 << 16) >>> 0, true);
        c.setUint32(42, offset, true);
        cd.set(name, 46);
        chunks.push(local, data);
        central.push(cd);
        offset += local.length + data.length;
    }
    const cdSize = central.reduce((n, c) => n + c.length, 0);
    const end = new Uint8Array(22);
    const e = new DataView(end.buffer);
    e.setUint32(0, 0x06054b50, true);
    e.setUint16(8, sorted.length, true);
    e.setUint16(10, sorted.length, true);
    e.setUint32(12, cdSize, true);
    e.setUint32(16, offset, true);
    const all = [...chunks, ...central, end];
    const out = new Uint8Array(all.reduce((n, c) => n + c.length, 0));
    let at = 0;
    for (const c of all) {
        out.set(c, at);
        at += c.length;
    }
    return out;
}
