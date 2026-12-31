import { cpSync, existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { createServer } from 'node:http';
import type { Server } from 'node:http';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { makeBundle, makePage, doc, renderBundles } from '../scripts/fixtures';
import { buildSite } from '../src';
import { filePathFor, main } from '../src/cli';

let dir = '';
beforeEach(() => {
    dir = mkdtempSync(join(tmpdir(), 'site-engine-'));
});
afterEach(() => {
    rmSync(dir, { recursive: true, force: true });
});

function io() {
    const out: string[] = [];
    const err: string[] = [];
    return { out, err, io: { out: (l: string) => out.push(l), err: (l: string) => err.push(l), fetch: globalThis.fetch, env: {} as Record<string, string | undefined> } };
}

describe('site-engine build', () => {
    it('writes pages as folders with index.html, / as index.html and /404 as 404.html', async () => {
        const bundle = makeBundle({}, [makePage('P1', '/', 'Home', doc()), makePage('P2', '/about', 'About', doc()), makePage('P3', '/about/team', 'Team', doc())]);
        const file = join(dir, 'bundle.json');
        writeFileSync(file, JSON.stringify(bundle));
        const c = io();
        expect(await main(['build', file, '--out', join(dir, 'site')], c.io)).toBe(0);
        const expected = buildSite(bundle).files;
        for (const f of ['index.html', 'about/index.html', 'about/team/index.html', '404.html', 'sitemap.xml', 'robots.txt']) {
            expect(existsSync(join(dir, 'site', f)), f).toBe(true);
        }
        const css = expected.find((f) => f.contentType === 'text/css')!;
        expect(readFileSync(join(dir, 'site', css.path.slice(1)), 'utf8')).toBe(css.content);
        expect(readFileSync(join(dir, 'site', 'about/index.html'), 'utf8')).toBe(expected.find((f) => f.path === '/about')!.content);
        expect(c.out[0]).toContain(`Built ${expected.length} files`);
    });

    it('accepts the { bundle, stamp } answer of the server and a vector file', async () => {
        const v = JSON.parse(readFileSync(join(__dirname, '..', 'vectors', 'render', 'minimal.json'), 'utf8'));
        const file = join(dir, 'v.json');
        writeFileSync(file, JSON.stringify(v));
        expect(await main(['build', file, '--out', join(dir, 'o')], io().io)).toBe(0);
        expect(existsSync(join(dir, 'o', 'index.html'))).toBe(true);
    });

    it('fails on a missing file, bad JSON, a missing --out and an unsupported bundle', async () => {
        const c = io();
        expect(await main(['build', join(dir, 'nope.json'), '--out', dir], c.io)).toBe(1);
        writeFileSync(join(dir, 'bad.json'), '{');
        expect(await main(['build', join(dir, 'bad.json'), '--out', dir], c.io)).toBe(1);
        expect(await main(['build', join(dir, 'bad.json')], c.io)).toBe(1);
        writeFileSync(join(dir, 'old.json'), JSON.stringify({ engine: 9 }));
        expect(await main(['build', join(dir, 'old.json'), '--out', join(dir, 'x')], c.io)).toBe(1);
        expect(c.err.length).toBe(4);
    });

    it('maps file paths', () => {
        expect(filePathFor({ path: '/', contentType: 'text/html', content: '' })).toBe('index.html');
        expect(filePathFor({ path: '/404', contentType: 'text/html', content: '' })).toBe('404.html');
        expect(filePathFor({ path: '/a/b', contentType: 'text/html', content: '' })).toBe('a/b/index.html');
        expect(filePathFor({ path: '/robots.txt', contentType: 'text/plain', content: '' })).toBe('robots.txt');
    });

    it('prints usage and unknown commands', async () => {
        const c = io();
        expect(await main([], c.io)).toBe(1);
        expect(await main(['--help'], c.io)).toBe(0);
        expect(await main(['nope'], c.io)).toBe(1);
        expect(await main(['--version'], c.io)).toBe(0);
    });
});

describe('site-engine publish', () => {
    let server: Server | undefined;
    afterEach(async () => {
        await new Promise<void>((r) => (server ? server.close(() => r()) : r()));
        server = undefined;
    });

    function start(handler: (req: { url: string; auth: string; body: unknown }) => { status: number; body: unknown }) {
        const calls: Array<{ url: string; auth: string; body: any }> = [];
        server = createServer((req, res) => {
            let raw = '';
            req.on('data', (c) => (raw += c));
            req.on('end', () => {
                const call = { url: req.url ?? '', auth: String(req.headers.authorization), body: raw ? JSON.parse(raw) : null };
                calls.push(call);
                const r = handler(call);
                res.writeHead(r.status, { 'Content-Type': 'application/json' });
                res.end(JSON.stringify(r.body));
            });
        });
        return new Promise<{ url: string; calls: typeof calls }>((resolve) =>
            server!.listen(0, '127.0.0.1', () => resolve({ url: `http://127.0.0.1:${(server!.address() as { port: number }).port}`, calls })),
        );
    }

    it('fetches the bundle, builds, uploads and prints the version number', async () => {
        const bundle = renderBundles().minimal;
        const s = await start((c) =>
            c.url.endsWith('/bundle') ? { status: 200, body: { bundle, stamp: 'abc123' } } : { status: 201, body: { number: 7 } },
        );
        const c = io();
        const code = await main(['publish', '--server', s.url + '/', '--token', 'qd_pat_x', '--site', 'S1', '--note', 'hello'], c.io);
        expect(code).toBe(0);
        expect(c.out).toEqual(['Published version 7']);
        expect(s.calls.map((x) => x.url)).toEqual(['/api/v1/qd/site/sites/S1/bundle', '/api/v1/qd/site/sites/S1/versions']);
        expect(s.calls.every((x) => x.auth === 'Bearer qd_pat_x')).toBe(true);
        expect(s.calls[0].body).toEqual({ publish: [], unpublish: [] });
        const built = buildSite(bundle);
        expect(s.calls[1].body).toEqual({
            stamp: 'abc123',
            publish: [],
            unpublish: [],
            note: 'hello',
            files: built.files,
            routes: built.routes,
        });
    });

    it('prints the error of the server and exits 1 (bundle step and version step)', async () => {
        let s = await start(() => ({ status: 403, body: { error: 'Forbidden', code: 'forbidden' } }));
        let c = io();
        expect(await main(['publish', '--server', s.url, '--token', 't', '--site', 'S1'], c.io)).toBe(1);
        expect(c.err.filter((l) => !l.startsWith('warning: --token'))).toEqual(['Error: Forbidden (forbidden)']);
        await new Promise<void>((r) => server!.close(() => r()));

        s = await start((x) => (x.url.endsWith('/bundle') ? { status: 200, body: { bundle: renderBundles().minimal, stamp: 's' } } : { status: 409, body: { error: 'The site changed', code: 'stale' } }));
        c = io();
        expect(await main(['publish', '--server', s.url, '--token', 't', '--site', 'S1'], c.io)).toBe(1);
        expect(c.err.filter((l) => !l.startsWith('warning: --token'))).toEqual(['Error: The site changed (stale)']);
        expect(c.out).toEqual([]);
    });

    it('takes the token and the server from QD_TOKEN and QD_URL, and sends --publish and --unpublish', async () => {
        const s = await start((c) => (c.url.endsWith('/bundle') ? { status: 200, body: { bundle: renderBundles().minimal, stamp: 's' } } : { status: 201, body: { number: 2 } }));
        const c = io();
        c.io.env = { QD_URL: s.url, QD_TOKEN: 'qd_pat_env' };
        expect(await main(['publish', '--site', 'S1', '--publish', 'A1, B2', '--unpublish', 'C3'], c.io)).toBe(0);
        expect(s.calls.every((x) => x.auth === 'Bearer qd_pat_env')).toBe(true);
        expect(s.calls[0].body).toEqual({ publish: ['A1', 'B2'], unpublish: ['C3'] });
        expect(s.calls[1].body.publish).toEqual(['A1', 'B2']);
        expect(s.calls[1].body.unpublish).toEqual(['C3']);
        const f = io();
        f.io.env = { QD_TOKEN: 'from-env' };
        await main(['publish', '--server', s.url, '--token', 'from-flag', '--site', 'S1'], f.io);
        expect(s.calls[s.calls.length - 1].auth).toBe('Bearer from-flag');
    });

    it('needs --server, --token and --site, and reports an unreachable server', async () => {
        const c = io();
        expect(await main(['publish', '--server', 'http://x'], c.io)).toBe(1);
        expect(await main(['publish', '--server', 'http://127.0.0.1:1', '--token', 't', '--site', 'S'], c.io)).toBe(1);
        expect(c.err.find((l) => l.startsWith('Error: '))).toBeDefined();
    });
});

describe('site-engine publish: the token and the target', () => {
    const okFetch = (async () => new Response('{}', { status: 500 })) as typeof fetch;

    it('warns once when --token is on the command line, not when the token comes from QD_TOKEN or a file', async () => {
        const flag = io();
        await main(['publish', '--server', 'http://127.0.0.1:1', '--token', 't', '--site', 'S'], flag.io);
        expect(flag.err.filter((l) => l.startsWith('warning: --token'))).toHaveLength(1);
        const env = io();
        env.io.env = { QD_TOKEN: 't' };
        await main(['publish', '--server', 'http://127.0.0.1:1', '--site', 'S'], env.io);
        expect(env.err.some((l) => l.includes('process list'))).toBe(false);
        const file = join(dir, 'token');
        writeFileSync(file, 'from-file\n');
        const f = io();
        const calls: string[] = [];
        f.io.fetch = (async (_u: unknown, init: RequestInit) => {
            calls.push(String((init.headers as Record<string, string>).Authorization));
            return new Response('{}', { status: 500 });
        }) as typeof fetch;
        await main(['publish', '--server', 'http://127.0.0.1:1', '--token-file', file, '--site', 'S'], f.io);
        expect(calls[0]).toBe('Bearer from-file');
        expect(f.err.some((l) => l.includes('process list'))).toBe(false);
        const missing = io();
        expect(await main(['publish', '--server', 'http://127.0.0.1:1', '--token-file', join(dir, 'nope'), '--site', 'S'], missing.io)).toBe(1);
        expect(missing.err[0]).toMatch(/Cannot read --token-file/);
    });

    it('refuses http:// except for localhost and 127.0.0.1, and sends nothing', async () => {
        for (const server of ['http://example.com', 'http://10.0.0.5:8047', 'ftp://example.com', 'not a url']) {
            const c = io();
            c.io.env = { QD_TOKEN: 't' };
            c.io.fetch = (async () => {
                throw new Error('must not be called');
            }) as typeof fetch;
            expect(await main(['publish', '--server', server, '--site', 'S'], c.io)).toBe(1);
            expect(c.err.join('\n')).toMatch(/Refusing to send the token over http/);
        }
        for (const server of ['http://localhost:9', 'http://127.0.0.1:9', 'https://example.com']) {
            const c = io();
            c.io.env = { QD_TOKEN: 't' };
            c.io.fetch = okFetch;
            await main(['publish', '--server', server, '--site', 'S'], c.io);
            expect(c.err.join('\n')).not.toMatch(/Refusing/);
        }
    });
});

describe('site-engine theme preview', () => {
    const example = join(__dirname, '..', 'themes', '_example');

    it('writes the built pages and the kitchen sink to --out, plus the media, and says where', async () => {
        const out = join(dir, 'preview');
        const c = io();
        expect(await main(['theme', 'preview', example, '--out', out], c.io)).toBe(0);
        expect(c.out.join('\n')).toContain(`Wrote ${out}`);
        const home = readFileSync(join(out, 'index.html'), 'utf8');
        expect(home).toContain('Hello from the example theme');
        expect(home).toContain('A callout');
        expect(existsSync(join(out, 'kitchen-sink', 'index.html'))).toBe(true);
        expect(existsSync(join(out, 'media', 'logo.svg'))).toBe(true);
        // a second run over its own output works; a folder somebody else owns is never cleared
        expect(await main(['theme', 'preview', example, '--out', out], io().io)).toBe(0);
        const mine = join(dir, 'mine');
        mkdirSync(mine);
        writeFileSync(join(mine, 'notes.txt'), 'keep');
        const refused = io();
        expect(await main(['theme', 'preview', example, '--out', mine], refused.io)).toBe(1);
        expect(refused.err.join('\n')).toContain('not made by "theme preview"');
        expect(readFileSync(join(mine, 'notes.txt'), 'utf8')).toBe('keep');
    });

    it('answers 400 to a malformed % escape and keeps serving', async () => {
        const c = io();
        const run = main(['theme', 'preview', example, '--port', '0'], c.io);
        let url = '';
        for (let i = 0; i < 100 && !url; i++) {
            await new Promise((r) => setTimeout(r, 50));
            url = /Serving (http:\/\/[^/]+)\//.exec(c.out.join('\n'))?.[1] ?? '';
        }
        expect(url).not.toBe('');
        try {
            const raw = await new Promise<string>((resolve, reject) => {
                const net = require('node:net') as typeof import('node:net');
                const sock = net.connect(Number(new URL(url).port), '127.0.0.1', () => sock.write('GET /%E0 HTTP/1.1\r\nHost: x\r\nConnection: close\r\n\r\n'));
                let data = '';
                sock.on('data', (d) => (data += d));
                sock.on('end', () => resolve(data));
                sock.on('error', reject);
            });
            expect(raw).toMatch(/^HTTP\/1\.1 400/);
            expect((await fetch(url + '/')).status).toBe(200);
        } finally {
            process.emit('SIGINT');
            expect(await run).toBe(0);
        }
    });

    it('without --out uses a new temporary folder; a theme with errors builds nothing and lists them', async () => {
        const c = io();
        expect(await main(['theme', 'preview', example], c.io)).toBe(0);
        const path = /Wrote (.+)$/m.exec(c.out.join('\n'))![1];
        expect(existsSync(join(path, 'index.html'))).toBe(true);
        rmSync(path, { recursive: true, force: true });
        const broken = join(dir, 'broken');
        cpSync(example, broken, { recursive: true });
        writeFileSync(join(broken, 'blocks', 'callout.html'), '<script>x</script><h3>{{title}}</h3>');
        const bad = io();
        expect(await main(['theme', 'preview', broken, '--out', join(dir, 'never')], bad.io)).toBe(1);
        expect(bad.err.join('\n')).toMatch(/error blocks\/callout\.html forbidden_element/);
        expect(existsSync(join(dir, 'never'))).toBe(false);
    });
});
