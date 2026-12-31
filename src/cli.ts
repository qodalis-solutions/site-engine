import { existsSync, lstatSync, rmSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, writeFileSync } from 'node:fs';
import { createServer } from 'node:http';
import { tmpdir } from 'node:os';
import { dirname, join, resolve, sep } from 'node:path';
import { buildSite } from './site';
import { buildThemePreview } from './theme-preview';
import { PACKAGE_LIMITS, readThemePackage } from './theme-package';
import type { PackageIssue } from './theme-package';
import { ZipError, readZip, writeZip } from './zip';
import type { PackageFile, SiteBundle, SiteFile } from './types';
import { ENGINE_VERSION } from './version';

export interface CliIo {
    out: (line: string) => void;
    err: (line: string) => void;
    fetch: typeof fetch;
    /** Environment variables (`QD_URL`, `QD_TOKEN`). */
    env?: Record<string, string | undefined>;
}

const USAGE = `site-engine ${ENGINE_VERSION}

Usage:
  site-engine build <bundle.json> --out <dir>
  site-engine publish --server <url> --site <id> [--note <text>] [--token-file <file>]  (token: QD_TOKEN)
                      [--publish <pageId,pageId>] [--unpublish <pageId,pageId>]
  site-engine theme check <folder|file.zip>
  site-engine theme pack <folder> [--out <dir>]
  site-engine theme preview <folder|file.zip> [--out <dir>] [--port <n>]

build    renders a site bundle to a folder of static files.
publish  (--server and --token may come from QD_URL and QD_TOKEN; prefer QD_TOKEN: a flag shows in the process list)
         fetches the bundle of a site from a Qodalis server, renders it here and uploads the result as a new
         version (for servers that cannot render: Python and .NET).
theme    check: reads a theme package (a folder or a .zip) and prints its errors and warnings; exit code 1 on errors.
         pack: checks a theme folder and writes <id>-<version>.zip (sorted entries, fixed timestamps: the same folder
         always gives the same file).
         preview: builds the theme's ready pages and a "Kitchen sink" page (every section, block style and own block)
         as static files; without --port it writes them to --out (default a new temporary folder) and prints the path,
         with --port it serves them on http://127.0.0.1:<port> until Ctrl+C.`;

function parseArgs(argv: string[]): { positional: string[]; flags: Record<string, string> } {
    const positional: string[] = [];
    const flags: Record<string, string> = {};
    for (let i = 0; i < argv.length; i++) {
        const a = argv[i];
        if (a.startsWith('--')) {
            const eq = a.indexOf('=');
            if (eq > 0) {
                flags[a.slice(2, eq)] = a.slice(eq + 1);
            } else {
                flags[a.slice(2)] = argv[i + 1] !== undefined && !argv[i + 1].startsWith('--') ? argv[++i] : '';
            }
        } else {
            positional.push(a);
        }
    }
    return { positional, flags };
}

/** The file a build file is written to: a page `/about` is `about/index.html`, `/` is `index.html`, `/404` is `404.html`. */
export function filePathFor(file: SiteFile): string {
    const p = file.path;
    if (file.contentType === 'text/html') {
        if (p === '/') {
            return 'index.html';
        }
        if (p === '/404') {
            return '404.html';
        }
        return `${p.slice(1)}/index.html`;
    }
    return p.slice(1);
}

/** Throws when `target` or a folder between `root` (not included) and it is a symbolic link. */
function refuseSymlinks(root: string, target: string): void {
    let current = root;
    for (const part of target.slice(root.length + 1).split(sep)) {
        current = join(current, part);
        const st = lstatSync(current, { throwIfNoEntry: false });
        if (st?.isSymbolicLink()) {
            throw new Error(`Refusing to write through the symbolic link ${current}`);
        }
    }
}

export function writeBuild(files: SiteFile[], outDir: string): void {
    const root = resolve(outDir);
    for (const f of files) {
        if (!/^\/[A-Za-z0-9._~/-]*$/.test(f.path) || f.path.includes('//') || f.path.split('/').includes('..')) {
            throw new Error(`Refusing to write the unsafe path ${f.path}`);
        }
        const target = join(root, filePathFor(f));
        if (target !== root && !target.startsWith(root + sep)) {
            throw new Error(`Refusing to write outside the output folder: ${f.path}`);
        }
        refuseSymlinks(root, target);
        mkdirSync(dirname(target), { recursive: true });
        writeFileSync(target, f.encoding === 'base64' ? Buffer.from(f.content, 'base64') : f.content, f.encoding === 'base64' ? undefined : 'utf8');
    }
}

async function build(args: string[], io: CliIo): Promise<number> {
    const { positional, flags } = parseArgs(args);
    const input = positional[0];
    if (!input || !flags.out) {
        io.err('Usage: site-engine build <bundle.json> --out <dir>');
        return 1;
    }
    let bundle: SiteBundle;
    try {
        const parsed = JSON.parse(readFileSync(input, 'utf8')) as SiteBundle | { bundle: SiteBundle };
        bundle = 'bundle' in parsed && parsed.bundle ? parsed.bundle : (parsed as SiteBundle);
    } catch (e) {
        io.err(`Cannot read ${input}: ${(e as Error).message}`);
        return 1;
    }
    try {
        const result = buildSite(bundle);
        writeBuild(result.files, flags.out);
        result.warnings.forEach((w) => io.err(`warning: ${w}`));
        io.out(`Built ${result.files.length} files into ${flags.out}`);
        return 0;
    } catch (e) {
        io.err(`Build failed: ${(e as Error).message}`);
        return 1;
    }
}

async function readError(res: Response): Promise<string> {
    const text = await res.text();
    try {
        const body = JSON.parse(text) as { error?: string; code?: string };
        if (body && typeof body.error === 'string') {
            return `${body.error}${body.code ? ` (${body.code})` : ''}`;
        }
    } catch {
        // not JSON
    }
    return text.trim().slice(0, 300) || `${res.status} ${res.statusText}`;
}

/** `https://` anywhere; `http://` only for the machine itself (localhost, 127.0.0.1, ::1). */
function isSecureTarget(server: string): boolean {
    try {
        const u = new URL(server);
        if (u.protocol === 'https:') return true;
        return u.protocol === 'http:' && ['localhost', '127.0.0.1', '[::1]'].includes(u.hostname);
    } catch {
        return false;
    }
}

async function publish(args: string[], io: CliIo): Promise<number> {
    const { flags } = parseArgs(args);
    const env = io.env ?? {};
    const server = flags.server || env.QD_URL;
    let token = flags.token || env.QD_TOKEN;
    if (flags['token-file']) {
        try {
            token = readFileSync(flags['token-file'], 'utf8').trim();
        } catch (e) {
            io.err(`Cannot read --token-file: ${(e as Error).message}`);
            return 1;
        }
    }
    if (!server || !token || !flags.site) {
        io.err(
            'Usage: site-engine publish --server <url> --site <id> [--note <text>] [--publish <ids>] [--unpublish <ids>]\n' +
                '(the token comes from QD_TOKEN or --token-file <file>; the server may come from QD_URL)',
        );
        return 1;
    }
    if (flags.token && !flags['token-file']) {
        io.err('warning: --token is visible to other users in the process list and in shell history; set QD_TOKEN or use --token-file instead.');
    }
    if (!isSecureTarget(server)) {
        io.err('Refusing to send the token over http://: use an https:// server (http:// is accepted only for localhost and 127.0.0.1).');
        return 1;
    }
    const ids = (v: string | undefined): string[] => (v ?? '').split(',').map((x) => x.trim()).filter((x) => x !== '');
    const publishIds = ids(flags.publish);
    const unpublishIds = ids(flags.unpublish);
    const base = `${server.replace(/\/+$/, '')}/api/v1/qd/site/sites/${encodeURIComponent(flags.site)}`;
    const headers = { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` };
    const post = (path: string, body: unknown) =>
        io.fetch(base + path, { method: 'POST', headers, body: JSON.stringify(body) });
    try {
        const bundleRes = await post('/bundle', { publish: publishIds, unpublish: unpublishIds });
        if (!bundleRes.ok) {
            io.err(`Error: ${await readError(bundleRes)}`);
            return 1;
        }
        const { bundle, stamp } = (await bundleRes.json()) as { bundle: SiteBundle; stamp: string };
        const result = buildSite(bundle);
        result.warnings.forEach((w) => io.err(`warning: ${w}`));
        const versionRes = await post('/versions', {
            stamp,
            publish: publishIds,
            unpublish: unpublishIds,
            note: flags.note ?? '',
            files: result.files,
            routes: result.routes,
        });
        if (!versionRes.ok) {
            io.err(`Error: ${await readError(versionRes)}`);
            return 1;
        }
        const version = (await versionRes.json()) as { number: number };
        io.out(`Published version ${version.number}`);
        return 0;
    } catch (e) {
        io.err(`Error: ${(e as Error).message}`);
        return 1;
    }
}

/**
 * The files of a folder as a package: paths relative to it with `/`, symbolic links refused. Entries whose name starts with `.`
 * (`.git`, `.DS_Store`), `node_modules` and `*.zip` files are left out and named in `skipped`.
 */
function readFolder(root: string, skipped: string[] = []): PackageFile[] {
    const files: PackageFile[] = [];
    let total = 0;
    const walk = (dir: string, prefix: string): void => {
        for (const name of readdirSync(dir).sort()) {
            const full = join(dir, name);
            const st = lstatSync(full);
            if (name.startsWith('.') || name === 'node_modules' || (name.endsWith('.zip') && !st.isDirectory())) {
                if (skipped.length < 20) {
                    skipped.push(`${prefix}${name}${st.isDirectory() ? '/' : ''}`);
                }
                continue;
            }
            if (st.isSymbolicLink()) {
                throw new ZipError('invalid_path', `${prefix}${name} is a symbolic link.`);
            }
            if (st.isDirectory()) {
                walk(full, `${prefix}${name}/`);
            } else if (st.isFile()) {
                total += st.size;
                if (files.length >= PACKAGE_LIMITS.files * 2 || total > PACKAGE_LIMITS.unpackedBytes * 2) {
                    throw new ZipError('too_many_files', 'The folder holds too many files or too much data for a theme.');
                }
                files.push({ path: `${prefix}${name}`, content: new Uint8Array(readFileSync(full)) });
            }
        }
    };
    walk(root, '');
    return files;
}

function loadPackage(target: string): { files: PackageFile[]; packedSize?: number; skipped?: string[] } {
    const st = lstatSync(target);
    if (st.isDirectory()) {
        const skipped: string[] = [];
        return { files: readFolder(target, skipped), skipped };
    }
    return readZip(new Uint8Array(readFileSync(target)));
}

function formatIssue(kind: 'error' | 'warning', i: PackageIssue): string {
    const where = i.path ? `${i.path}${i.line ? ':' + i.line : ''}` : '(package)';
    return `${kind} ${where}${i.field ? ` [${i.field}]` : ''} ${i.code}: ${i.message}`;
}

const MARKER = '.site-engine-preview';
const TYPES: Record<string, string> = { html: 'text/html; charset=utf-8', css: 'text/css', js: 'text/javascript', svg: 'image/svg+xml', json: 'application/json', png: 'image/png', jpg: 'image/jpeg', webp: 'image/webp', woff2: 'font/woff2', txt: 'text/plain' };

async function themePreview(files: PackageFile[], flags: Record<string, string>, io: CliIo): Promise<number> {
    const built = buildThemePreview(files);
    if (!built.ok) {
        built.warnings.forEach((w) => io.err(`warning ${w.path} ${w.code}: ${w.message}`));
        built.errors.forEach((e) => io.err(`error ${e.path} ${e.code}: ${e.message}`));
        io.err('The theme has errors; nothing was built (see: site-engine theme check).');
        return 1;
    }
    built.issues.forEach((w) => io.err(`warning ${w.path} ${w.code}: ${w.message}`));
    built.warnings.forEach((w) => io.err(`build warning: ${w}`));
    const bytes = (f: { content: Uint8Array | string; encoding?: string }): Uint8Array | string => (f.encoding === 'base64' ? new Uint8Array(Buffer.from(f.content as string, 'base64')) : f.content);
    const summary = `${built.name} ${built.version}: ${built.files.length} files; pages: ${built.routes.join(' ')}`;
    if (flags.port !== undefined) {
        const port = Number(flags.port);
        if (!/^\d+$/.test(flags.port) || port > 65535) {
            io.err('--port must be a number from 0 to 65535.');
            return 1;
        }
        const table = new Map(built.files.map((f) => [`/${f.path}`, f]));
        const server = createServer((req, res) => {
            let path: string;
            try {
                path = decodeURIComponent((req.url ?? '/').split('?')[0]);
            } catch {
                // a malformed % escape in the address
                res.writeHead(400, { 'Content-Type': 'text/plain', 'X-Content-Type-Options': 'nosniff' });
                res.end('Bad request');
                return;
            }
            if (path.endsWith('/')) path += 'index.html';
            const f = table.get(path) ?? table.get(`${path}/index.html`) ?? table.get('/404.html');
            const found = table.has(path) || table.has(`${path}/index.html`);
            res.writeHead(found ? 200 : 404, { 'Content-Type': TYPES[(f?.path.split('.').pop() ?? '')] ?? 'application/octet-stream', 'X-Content-Type-Options': 'nosniff' });
            res.end(f ? Buffer.from(bytes(f) as string | Uint8Array) : 'Not found');
        });
        await new Promise<void>((ok, fail) => {
            server.once('error', fail);
            server.listen(port, '127.0.0.1', ok);
        }).catch((e: Error) => {
            io.err(`Cannot listen on port ${port}: ${e.message}`);
            return 'failed';
        });
        if (!server.listening) return 1;
        const address = server.address();
        io.out(`${summary}\nServing http://127.0.0.1:${typeof address === 'object' && address ? address.port : port}/ (Ctrl+C to stop)`);
        return new Promise<number>((done) => {
            const stop = (): void => {
                server.close();
                done(0);
            };
            process.once('SIGINT', stop);
            process.once('SIGTERM', stop);
        });
    }
    const out = resolve(flags.out || mkdtempSync(join(tmpdir(), 'site-theme-preview-')));
    // an existing folder is cleared only when an earlier preview made it: a preview never deletes someone's files
    if (existsSync(out) && readdirSync(out).length > 0 && !existsSync(join(out, MARKER))) {
        io.err(`${out} is not empty and was not made by "theme preview": give an empty or new --out folder.`);
        return 1;
    }
    mkdirSync(out, { recursive: true });
    rmSync(out, { recursive: true, force: true });
    mkdirSync(out, { recursive: true });
    writeFileSync(join(out, MARKER), 'written by site-engine theme preview\n');
    for (const f of built.files) {
        const target = join(out, f.path);
        mkdirSync(dirname(target), { recursive: true });
        writeFileSync(target, bytes(f));
    }
    io.out(`${summary}\nWrote ${out}`);
    return 0;
}

async function theme(args: string[], io: CliIo): Promise<number> {
    const [sub, ...rest] = args;
    const { positional, flags } = parseArgs(rest);
    const target = positional[0];
    if ((sub !== 'check' && sub !== 'pack' && sub !== 'preview') || !target) {
        io.err('Usage: site-engine theme check <folder|file.zip>\n       site-engine theme pack <folder> [--out <dir>]\n       site-engine theme preview <folder|file.zip> [--out <dir>] [--port <n>]');
        return 1;
    }
    let loaded: { files: PackageFile[]; packedSize?: number; skipped?: string[] };
    try {
        if (sub === 'pack' && !lstatSync(target).isDirectory()) {
            io.err('theme pack takes a folder.');
            return 1;
        }
        loaded = loadPackage(target);
    } catch (e) {
        const code = e instanceof ZipError ? e.code : 'invalid_archive';
        io.err(`error (package) ${code}: ${e instanceof ZipError ? e.message : `Cannot read ${target}: ${(e as Error).message}`}`);
        return 1;
    }
    if (loaded.skipped && loaded.skipped.length > 0) {
        io.err(`note: skipped ${loaded.skipped.join(', ')} (hidden entries, node_modules and .zip files are not part of a theme)`);
    }
    if (sub === 'preview') {
        return themePreview(loaded.files, flags, io);
    }
    const result = readThemePackage(loaded.files, { packedSize: loaded.packedSize });
    result.warnings.forEach((w) => io.err(formatIssue('warning', w)));
    result.errors.forEach((e) => io.err(formatIssue('error', e)));
    if (result.errors.length > 0 || !result.manifest) {
        io.err(`${result.errors.length} error${result.errors.length === 1 ? '' : 's'}, ${result.warnings.length} warning${result.warnings.length === 1 ? '' : 's'}`);
        return 1;
    }
    const m = result.manifest;
    if (sub === 'check') {
        io.out(`${m.id} ${m.version}: ${loaded.files.length} files, ${result.warnings.length} warning${result.warnings.length === 1 ? '' : 's'}, no errors`);
        return 0;
    }
    try {
        const zip = writeZip(loaded.files);
        if (zip.length > PACKAGE_LIMITS.packedBytes) {
            io.err('error (package) package_too_large: A package is at most 20 MB packed.');
            return 1;
        }
        const dir = resolve(flags.out || '.');
        mkdirSync(dir, { recursive: true });
        const file = join(dir, `${m.id}-${m.version}.zip`);
        writeFileSync(file, zip);
        io.out(`Wrote ${file} (${loaded.files.length} files, ${zip.length} bytes)`);
        return 0;
    } catch (e) {
        io.err(`Cannot write the package: ${(e as Error).message}`);
        return 1;
    }
}

/** Runs the command line; returns the exit code. */
export async function main(argv: string[], io: CliIo): Promise<number> {
    const [command, ...rest] = argv;
    switch (command) {
        case 'build':
            return build(rest, io);
        case 'publish':
            return publish(rest, io);
        case 'theme':
            return theme(rest, io);
        case '--version':
        case '-v':
            io.out(ENGINE_VERSION);
            return 0;
        case undefined:
        case '--help':
        case '-h':
        case 'help':
            io.out(USAGE);
            return command === undefined ? 1 : 0;
        default:
            io.err(`Unknown command "${command}"\n\n${USAGE}`);
            return 1;
    }
}
