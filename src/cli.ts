import { lstatSync, mkdirSync, readdirSync, readFileSync, writeFileSync } from 'node:fs';
import { dirname, join, resolve, sep } from 'node:path';
import { buildSite } from './site';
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
  site-engine publish --server <url> --token <qd_pat_...> --site <id> [--note <text>]
                      [--publish <pageId,pageId>] [--unpublish <pageId,pageId>]
  site-engine theme check <folder|file.zip>
  site-engine theme pack <folder> [--out <dir>]

build    renders a site bundle to a folder of static files.
publish  (--server and --token may come from QD_URL and QD_TOKEN; prefer QD_TOKEN: a flag shows in the process list)
         fetches the bundle of a site from a Qodalis server, renders it here and uploads the result as a new
         version (for servers that cannot render: Python and .NET).
theme    check: reads a theme package (a folder or a .zip) and prints its errors and warnings; exit code 1 on errors.
         pack: checks a theme folder and writes <id>-<version>.zip (sorted entries, fixed timestamps: the same folder
         always gives the same file).`;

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

async function publish(args: string[], io: CliIo): Promise<number> {
    const { flags } = parseArgs(args);
    const env = io.env ?? {};
    const server = flags.server || env.QD_URL;
    const token = flags.token || env.QD_TOKEN;
    if (!server || !token || !flags.site) {
        io.err(
            'Usage: site-engine publish --server <url> --token <qd_pat_...> --site <id> [--note <text>] [--publish <ids>] [--unpublish <ids>]\n' +
                '(--server and --token may come from QD_URL and QD_TOKEN)',
        );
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

async function theme(args: string[], io: CliIo): Promise<number> {
    const [sub, ...rest] = args;
    const { positional, flags } = parseArgs(rest);
    const target = positional[0];
    if ((sub !== 'check' && sub !== 'pack') || !target) {
        io.err('Usage: site-engine theme check <folder|file.zip>\n       site-engine theme pack <folder> [--out <dir>]');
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
