// Cases of the review of 2026-12-30 (engine-themes-review): hostile SVG files, packs, zip files, built pages. Written by hand;
// `vectors/site-theme/*.json` carries them for the Python and .NET ports, and the tests check that the engine agrees.
import { checkBuiltScripts } from '../src/script-forms';
import { buildSite } from '../src/site';
import { sha256Hex } from '../src/sha256';
import { readThemePackage } from '../src/theme-package';
import { writeZip } from '../src/zip';
import type { BundleTheme, PackageFile, SiteBundle } from '../src/types';
import { block, doc, makeBundle, makePage } from './fixtures';
import { exampleFiles } from './site-theme-cases';

export interface SvgCase {
    name: string;
    svg: string;
    /** True when the file is accepted. */
    ok: boolean;
}

const NS = 'xmlns="http://www.w3.org/2000/svg"';
const svg = (inner: string, attrs = ''): string => `<svg ${NS}${attrs ? ' ' + attrs : ''}>${inner}</svg>`;

export function svgCases(): SvgCase[] {
    const ok = (name: string, s: string): SvgCase => ({ name, svg: s, ok: true });
    const bad = (name: string, s: string): SvgCase => ({ name, svg: s, ok: false });
    return [
        ok('a minimal svg', svg('')),
        ok('shapes, text and a gradient', svg('<defs><linearGradient id="g" x1="0" x2="1"><stop offset="0" stop-color="#fff"/><stop offset="1" stop-color="#000"/></linearGradient></defs><rect width="10" height="10" rx="2" fill="url(#g)"/><text x="1" y="9" font-size="8">Hi &amp; bye &#65;&#x42;</text>', 'viewBox="0 0 10 10" width="10" height="10"')),
        ok('an xml declaration and comments', `<?xml version="1.0" encoding="UTF-8"?>\n<!-- made by hand -->\n${svg('<!-- x --><circle cx="5" cy="5" r="4"/>')}\n`),
        ok('use with a same-file reference and xlink', '<svg xmlns="http://www.w3.org/2000/svg" xmlns:xlink="http://www.w3.org/1999/xlink"><defs><path id="p" d="M0 0h5v5z"/></defs><use xlink:href="#p"/><use href="#p" x="3"/></svg>'),
        ok('clip, mask, pattern, marker and title', svg('<title>T</title><desc>D</desc><clipPath id="c"><rect width="5" height="5"/></clipPath><mask id="m"><rect width="5" height="5" fill="#fff"/></mask><pattern id="pt" width="2" height="2" patternUnits="userSpaceOnUse"><circle r="1"/></pattern><marker id="mk" markerWidth="2" markerHeight="2"><path d="M0 0l2 1-2 1z"/></marker><g clip-path="url(#c)" mask="url(#m)" fill="url(#pt)" marker-end="url(#mk)"><path d="M0 0L9 9" stroke="#000"/></g>')),
        ok('data and aria attributes', svg('<g data-name="a" aria-hidden="true" role="img"/>')),
        ok('xml:space and a BOM', '\uFEFF' + svg('<text xml:space="preserve" x="0" y="5">a  b</text>')),
        ok('C2: zero-padded and hex references in text', svg('<text>&#0000000065;&#x0000042;</text>')),
        ok('C2: a zero-padded reference to # in a use, a same-file address', '<svg xmlns="http://www.w3.org/2000/svg"><defs><path id="p" d="M0 0h5v5z"/></defs><use href="&#0000000035;p"/></svg>'),
        // the review
        bad('H1: a prefixed script', '<svg xmlns="http://www.w3.org/2000/svg" xmlns:x="http://www.w3.org/2000/svg"><x:script>alert(document.domain)</x:script></svg>'),
        bad('H1: a prefixed foreignObject', '<svg xmlns="http://www.w3.org/2000/svg" xmlns:x="http://www.w3.org/2000/svg"><x:foreignObject/></svg>'),
        bad('H1: a prefixed iframe in the xhtml namespace', '<svg xmlns="http://www.w3.org/2000/svg" xmlns:h="http://www.w3.org/1999/xhtml"><h:iframe src="x"/></svg>'),
        bad('H1: javascript: written with a tab reference', svg('<a href="java&#9;script:alert(1)"><text y="20">x</text></a>')),
        bad('H1: javascript: on a use', svg('<use href="java&#9;script:alert(1)"/>')),
        bad('H1: a namespace declaration other than xlink', '<svg xmlns="http://www.w3.org/2000/svg" xmlns:evil="http://www.w3.org/1999/xhtml"></svg>'),
        bad('H1: xmlns:xlink with another value', '<svg xmlns="http://www.w3.org/2000/svg" xmlns:xlink="http://evil.example/"></svg>'),
        bad('H1: xmlns with another value', '<svg xmlns="http://www.w3.org/1999/xhtml"></svg>'),
        bad('H1: no xmlns on the root', '<svg width="1"></svg>'),
        bad('M2: many doctypes (the size is refused first)', '<svg xmlns="http://www.w3.org/2000/svg">' + '<!doctype'.repeat(70000)),
        bad('a script', svg('<script>alert(1)</script>')),
        bad('a script in capitals', svg('<SCRIPT>alert(1)</SCRIPT>')),
        bad('an element that only looks like script', svg('<scr\u0131pt>x</scr\u0131pt>')),
        bad('an event handler on the root', svg('', 'onload="alert(1)"')),
        bad('an event handler in capitals', svg('<rect OnClick="alert(1)"/>')),
        bad('an a element with javascript', svg('<a href="javascript:alert(1)"><text>x</text></a>')),
        bad('an a element at all', svg('<a href="#x"><text>x</text></a>')),
        bad('use with an address of another file', svg('<use href="other.svg#x"/>')),
        bad('use with an address of another site', svg('<use xlink:href="https://evil.example/x.svg#a"/>', 'xmlns:xlink="http://www.w3.org/1999/xlink"')),
        bad('use with a data address', svg('<use href="data:image/svg+xml,x"/>')),
        bad('href with a space before the #', svg('<use href=" #a"/>')),
        bad('href with a new line after the id', svg('<use href="#a&#10;"/>')),
        bad('href that is only a #', svg('<use href="#"/>')),
        bad('a doctype', '<!DOCTYPE svg PUBLIC "-//W3C//DTD SVG 1.1//EN" "http://www.w3.org/Graphics/SVG/1.1/DTD/svg11.dtd">' + svg('')),
        bad('a doctype with an entity', '<!DOCTYPE svg [<!ENTITY x "y">]>' + svg('<text>&x;</text>')),
        bad('an entity that is not declared', svg('<text>&nbsp;</text>')),
        bad('a lone &', svg('<text>a & b</text>')),
        bad('a reference to a control character', svg('<text>&#1;</text>')),
        bad('a reference to 0', svg('<text>&#0;</text>')),
        bad('C1: a zero-padded reference to 0 (10 digits)', svg('<text>&#0000000000;</text>')),
        bad('C1: a reference of 11 digits (the check reads at most 12 characters)', svg('<text>&#00000000065;</text>')),
        bad('C1: use with a zero-padded reference to j', svg('<use href="&#0000000106;avascript:alert(1)"/>')),
        bad('C1: use with zero-padded references to // (another file)', svg('<use href="&#0000000047;&#0000000047;evil.example/x.svg#a"/>')),
        bad('a reference above 10FFFF', svg('<text>&#x110000;</text>')),
        bad('CDATA', svg('<text><![CDATA[x]]></text>')),
        bad('a processing instruction', svg('<?xml-stylesheet href="x.css"?><g/>')),
        bad('an xml declaration that is not at the start', ' ' + '<?xml version="1.0"?>' + svg('')),
        bad('a style element', svg('<style>*{fill:red}</style>')),
        bad('a style attribute', svg('<rect style="fill:url(https://evil.example/x)"/>')),
        bad('foreignObject', svg('<foreignObject><div>x</div></foreignObject>')),
        bad('animate', svg('<rect><animate attributeName="x" to="1"/></rect>')),
        bad('set', svg('<a><set attributeName="href" to="javascript:alert(1)"/></a>')),
        bad('animateTransform', svg('<g><animateTransform attributeName="transform"/></g>')),
        bad('image', svg('<image href="https://evil.example/x.png"/>')),
        bad('feImage in a filter', svg('<filter id="f"><feImage href="https://evil.example/x"/></filter>')),
        bad('handler', svg('<handler type="x">y</handler>')),
        bad('iframe, embed and object', svg('<iframe src="x"/>')),
        bad('switch', svg('<switch><g/></switch>')),
        bad('metadata', svg('<metadata>x</metadata>')),
        bad('html inside a title', svg('<title><img src="x" onerror="alert(1)"/></title>')),
        bad('an url() to another site in fill', svg('<rect fill="url(https://evil.example/x)"/>')),
        bad('an url() in capitals', svg('<rect fill="URL(https://evil.example/x)"/>')),
        bad('an url() with a fallback', svg('<rect fill="url(#a) red"/>')),
        bad('an url() with a space', svg('<rect fill="url( #a )"/>')),
        bad('an url() written with a reference', svg('<rect fill="url&#40;https://evil.example/x)"/>')),
        bad('an url() written with a backslash escape', svg('<rect fill="\\75rl(https://evil.example/x)"/>')),
        bad('an attribute that is not allowed', svg('<rect begin="0s"/>')),
        bad('an attribute with a prefix', svg('<rect xlink:show="new"/>', 'xmlns:xlink="http://www.w3.org/1999/xlink"')),
        bad('the same attribute twice', svg('<rect width="1" width="2"/>')),
        bad('a value without quotes', svg('<rect width=1/>')),
        bad('a < in a value', svg('<rect fill="a<b"/>')),
        bad('a tag that never ends', '<svg xmlns="http://www.w3.org/2000/svg"><rect width="1"'),
        bad('an element that is never closed', '<svg xmlns="http://www.w3.org/2000/svg"><g>'),
        bad('an end tag that closes something else', '<svg xmlns="http://www.w3.org/2000/svg"><g></svg></g>'),
        bad('a second root', svg('') + svg('')),
        bad('content after the root', svg('') + '<script/>'),
        bad('text before the root', 'x' + svg('')),
        bad('the root is not svg', '<html xmlns="http://www.w3.org/1999/xhtml"></html>'),
        bad('not xml at all', 'hello'),
        bad('an empty file', ''),
        bad('elements nested too deep', '<svg xmlns="http://www.w3.org/2000/svg">' + '<g>'.repeat(70) + '</g>'.repeat(70) + '</svg>'),
        // the re-review (R5-R7)
        bad('R5: image-set() in mask', svg('<rect mask="image-set(\'https://evil.example/x.png\' 1x)" width="1" height="1"/>')),
        bad('R5: src() in fill', svg('<rect fill="src(\'https://evil.example/x\')"/>')),
        bad('R5: a function that is not in the list', svg('<rect fill="var(--x)"/><rect width="calc(1px + 2px)"/>')),
        bad('R5: a quote next to a function', svg('<rect fill="rgb(1,2,3)\'"/>')),
        ok('R5: the functions that are in the list', svg('<g transform="translate(1 2) rotate(3) scale(2) skewX(1) skewY(1) matrix(1 0 0 1 0 0)" fill="rgb(1,2,3)" stroke="hsla(1,2%,3%,.5)"/>')),
        ok('R5: a font family in quotes (no function)', svg('<text font-family="\'Open Sans\', sans-serif">x</text>')),
        bad('R6: use elements chained to 10^9 copies', svg('<defs><g id="a0"><path d="M0 0h1v1z"/></g>' + [1, 2, 3, 4, 5, 6, 7, 8, 9].map((k) => `<g id="a${k}">${'<use href="#a' + (k - 1) + '"/>'.repeat(1)}${'<use href="#a' + (k - 1) + '"/>'.repeat(9)}</g>`).join('') + '</defs><use href="#a9"/>')),
        bad('R6: a use inside an element another use points to', svg('<defs><symbol id="s"><use href="#t"/></symbol><g id="t"/></defs><use href="#s"/>')),
        bad('R6: more than 64 use elements', svg('<g id="a"/>' + '<use href="#a"/>'.repeat(65))),
        ok('R6: 64 use elements of one symbol', svg('<defs><symbol id="a"><path d="M0 0h1v1z"/></symbol></defs>' + '<use href="#a"/>'.repeat(64))),
        bad('R7: an xml declaration with Shift_JIS', `<?xml version="1.0" encoding="Shift_JIS"?>${svg('')}`),
        bad('R7: an xml declaration with UTF-16', `<?xml version="1.0" encoding="UTF-16"?>${svg('')}`),
        bad('R7: an xml declaration with an encoding that is not quoted', `<?xml version="1.0" encoding=utf-8?>${svg('')}`),
        ok('R7: an xml declaration with utf-8 in lower case and single quotes', `<?xml version='1.0' encoding='utf-8'?>${svg('')}`),
        bad('a file over 512 KB', svg('<!--' + 'a'.repeat(512 * 1024) + '-->')),
    ];
}

// ---- packs (`checkBlockPack`) ----
export interface PackCase {
    name: string;
    pack: unknown;
    /** The codes of the errors, in order. */
    errors: string[];
}

export function packCases(): PackCase[] {
    const okPack = (over: Record<string, unknown> = {}): Record<string, unknown> => ({
        id: 'shop',
        name: 'Shop',
        blocks: [{ type: 'shop:grid', name: 'Grid', category: 'Shop', template: 'blocks/grid.html', fields: [{ name: 'title', label: 'Title', type: 'string' }] }],
        css: ['css/shop.css'],
        js: ['js/shop.js'],
        files: [
            { path: 'blocks/grid.html', content: '<h2>{{title}}</h2>' },
            { path: 'css/shop.css', content: '.shop-x{color:red}' },
            { path: 'js/shop.js', content: 'void 0;' },
            { path: 'assets/a.svg', content: `<svg ${NS}><rect width="1" height="1"/></svg>` },
        ],
        ...over,
    });
    const withFile = (path: string, content: string): Record<string, unknown> => {
        const p = okPack();
        (p.files as Array<{ path: string; content: string }>).push({ path, content });
        return p;
    };
    return [
        { name: 'a valid pack', pack: okPack(), errors: [] },
        { name: 'a pack with a non-ASCII path', pack: withFile('assets/\u00e9.svg', `<svg ${NS}><rect width="1" height="1"/></svg>`), errors: ['invalid_path'] },
        { name: 'a pack with a file below a file', pack: withFile('assets/a.svg/b.svg', `<svg ${NS}><rect width="1" height="1"/></svg>`), errors: ['path_conflict'] },
        { name: 'a pack with a script svg', pack: withFile('assets/b.svg', `<svg ${NS}><script>alert(1)</script></svg>`), errors: ['unsafe_svg'] },
        { name: 'a pack with an svg that has a handler', pack: withFile('assets/b.svg', `<svg ${NS} onload="x()"/>`), errors: ['unsafe_svg'] },
        { name: 'a pack with an svg that loads another file', pack: withFile('assets/b.svg', `<svg ${NS}><image href="https://evil.example/x.png"/></svg>`), errors: ['unsafe_svg'] },
        { name: 'a pack with a png that is not a png', pack: withFile('assets/b.png', 'not a png'), errors: ['invalid_file'] },
        { name: 'a pack with a path that goes up', pack: withFile('../x.svg', '<svg/>'), errors: ['invalid_path'] },
        { name: 'a pack with a block template that nests svg', pack: okPack({ files: [{ path: 'blocks/grid.html', content: '<svg></svg>' }, { path: 'css/shop.css', content: '.a{}' }, { path: 'js/shop.js', content: 'void 0;' }] }), errors: ['forbidden_element'] },
        { name: 'a pack with a template that has a control block in an attribute', pack: okPack({ files: [{ path: 'blocks/grid.html', content: '<div {{#if title}}hidden{{/if}}>x</div>' }, { path: 'css/shop.css', content: '.a{}' }, { path: 'js/shop.js', content: 'void 0;' }] }), errors: ['control_tag_outside_content'] },
        { name: 'a pack with a stylesheet that imports', pack: okPack({ files: [{ path: 'blocks/grid.html', content: '<p>x</p>' }, { path: 'css/shop.css', content: '@import url("https://evil.example/x.css");' }, { path: 'js/shop.js', content: 'void 0;' }] }), errors: ['css_import', 'css_url_external'] },
        { name: 'a pack with an unbalanced stylesheet', pack: okPack({ files: [{ path: 'blocks/grid.html', content: '<p>x</p>' }, { path: 'css/shop.css', content: '.a{color:red' }, { path: 'js/shop.js', content: 'void 0;' }] }), errors: ['css_unbalanced'] },
        { name: 'a pack with public routes that are not paths', pack: okPack({ publicRoutes: ['/api/ok', 'no-slash', '/a b'] }), errors: ['invalid_route'] },
        { name: 'a pack with more than 8 public routes', pack: okPack({ publicRoutes: ['/a', '/b', '/c', '/d', '/e', '/f', '/g', '/h', '/i'] }), errors: ['invalid_route'] },
        { name: 'a pack with a block whose container is not a boolean', pack: okPack({ blocks: [{ type: 'shop:grid', name: 'Grid', category: 'Shop', template: 'blocks/grid.html', container: 'yes', fields: [{ name: 'title', label: 'Title', type: 'string' }] }] }), errors: ['invalid_block'] },
        { name: 'a pack with an id that is not valid', pack: okPack({ id: 'Bad Id' }), errors: ['invalid_id'] },
    ];
}

// ---- zip archives (the command line reads them; the store's servers read them too) ----
export interface ZipCase {
    name: string;
    /** The archive, base64. */
    zip: string;
    /** The code of the refusal, or null: the archive is read and `files` are its paths. */
    code: string | null;
    files?: string[];
}

export function zipCases(): ZipCase[] {
    const b64 = (b: Uint8Array): string => Buffer.from(b).toString('base64');
    const one = (): Uint8Array => writeZip([{ path: 'a.txt', content: 'hello world' }]);
    const patch = (z: Uint8Array, signature: number, at: number, bytes: number, value: number): Uint8Array => {
        const c = z.slice();
        const dv = new DataView(c.buffer);
        for (let i = 0; i < c.length - 4; i++) {
            if (dv.getUint32(i, true) === signature) {
                if (bytes === 4) dv.setUint32(i + at, value >>> 0, true);
                else dv.setUint16(i + at, value, true);
            }
        }
        return c;
    };
    const CD = 0x02014b50;
    const LOCAL = 0x04034b50;
    const EOCD = 0x06054b50;
    const refused = (name: string, z: Uint8Array, code: string): ZipCase => ({ name, zip: b64(z), code });
    const big = (n: number): Uint8Array => writeZip([{ path: 'a.txt', content: 'x' }, ...Array.from({ length: n }, (_, i) => ({ path: `f${i}.txt`, content: '' }))]);
    return [
        { name: 'a plain archive', zip: b64(one()), code: null, files: ['a.txt'] },
        { name: 'two files', zip: b64(writeZip([{ path: 'b/c.txt', content: '1' }, { path: 'a.txt', content: '2' }])), code: null, files: ['a.txt', 'b/c.txt'] },
        refused('a symbolic link (unix mode 0120777)', patch(one(), CD, 38, 4, 0o120777 << 16), 'invalid_path'),
        refused('an entry that says it is smaller than it is', patch(one(), CD, 24, 4, 3), 'invalid_archive'),
        refused('an entry that says it is larger than it is', patch(one(), CD, 24, 4, 20), 'invalid_archive'),
        refused('a wrong checksum', patch(one(), CD, 16, 4, 1), 'invalid_archive'),
        refused('an encrypted entry', patch(one(), CD, 8, 2, 0x0801), 'invalid_archive'),
        refused('a compression method that is not supported (bzip2)', patch(one(), CD, 10, 2, 12), 'invalid_archive'),
        refused('an entry that claims to be bigger than 5 MB', patch(one(), CD, 24, 4, 6 * 1024 * 1024), 'file_too_large'),
        refused('a local header that is not where the directory says', patch(one(), CD, 42, 4, 5), 'invalid_archive'),
        refused('a local header with a wrong signature', patch(one(), LOCAL, 0, 4, 0), 'invalid_archive'),
        refused('a central directory that is damaged', patch(one(), CD, 0, 4, 0x12345678), 'invalid_archive'),
        refused('a zip64 marker in the end record (entries)', patch(one(), EOCD, 10, 2, 0xffff), 'invalid_archive'),
        refused('a zip64 marker in the end record (offset)', patch(one(), EOCD, 16, 4, 0xffffffff), 'invalid_archive'),
        refused('an archive that is not a zip', new TextEncoder().encode('not a zip at all, just text of some length so the end record is searched'), 'invalid_archive'),
        refused('too many entries in the end record', patch(big(0), EOCD, 10, 2, 5000), 'too_many_files'),
        refused('a name that is not utf-8', patch(one(), CD, 46, 2, 0xffff), 'invalid_path'),
        refused('a non-ASCII file name (e with acute, UTF-8)', writeZip([{ path: '\u00e9.txt', content: 'x' }]), 'invalid_path'),
        refused('a backslash in a file name', writeZip([{ path: 'a\\b.txt', content: 'x' }]), 'invalid_path'),
        refused('a file name that starts with a byte-order mark (EF BB BF)', writeZip([{ path: '\uFEFFstyles/x.css', content: 'x' }]), 'invalid_path'),
        // the re-review (R9)
        refused('R9: a local header with another name than the directory', patch(one(), LOCAL, 30, 2, 0x4242), 'invalid_archive'),
        refused('R9: a local header with another method than the directory', patch(one(), LOCAL, 8, 2, 8), 'invalid_archive'),
        refused('R9: bytes after the end record', (() => { const z = one(); const c = new Uint8Array(z.length + 3); c.set(z); c.set([1, 2, 3], z.length); return c; })(), 'invalid_archive'),
        refused('R9: an end record that says it has a comment that is not there', patch(one(), EOCD, 20, 2, 5), 'invalid_archive'),
        refused('R9: two entries that share one local header', (() => {
            const z = writeZip([{ path: 'a.txt', content: 'hello' }, { path: 'a.txt', content: 'world' }]);
            const dv = new DataView(z.buffer);
            let second = -1;
            let first = -1;
            for (let i = 0; i < z.length - 4; i++) {
                if (dv.getUint32(i, true) === CD) {
                    if (first === -1) first = i;
                    else second = i;
                }
            }
            dv.setUint32(second + 42, dv.getUint32(first + 42, true), true);
            return z;
        })(), 'invalid_archive'),
        refused('R9: an end record that does not point at the directory it says', patch(one(), EOCD, 12, 4, 7), 'invalid_archive'),
        { name: 'R9: a comment in the end record that is long enough is fine', zip: b64((() => { const z = one(); const c = new Uint8Array(z.length + 3); c.set(z); c.set([1, 2, 3], z.length); new DataView(c.buffer).setUint16(z.length - 2, 3, true); return c; })()), code: null, files: ['a.txt'] },
    ];
}

// ---- one build with a theme and a pack: what a port must produce byte for byte ----
export interface BuildCase {
    /** The input of `buildSite`. */
    bundle: SiteBundle;
    /** Every file of the build: path, content type and the SHA-256 of its content (hex). */
    files: Array<{ path: string; contentType: string; sha256: string }>;
    /** The `<script>` and `<link rel="stylesheet">` lines of the head of each page, in order. */
    heads: Record<string, string[]>;
    /** The scripts `checkBuiltScripts` finds in each page, given the addresses of all the scripts of the build. */
    scripts: Record<string, string[]>;
    /** The addresses given to `checkBuiltScripts`. */
    allowed: string[];
}

export function buildCase(): BuildCase {
    const files: PackageFile[] = exampleFiles().map((f) => ({ path: f.path, content: f.base64 !== undefined ? new Uint8Array(Buffer.from(f.base64, 'base64')) : (f.text as string) }));
    const theme = readThemePackage(files).theme as BundleTheme;
    const pack = {
        id: 'shop',
        name: 'Shop',
        blocks: [{ type: 'shop:grid', name: 'Grid', category: 'Shop', template: 'blocks/grid.html', fields: [{ name: 'title', label: 'Title', type: 'string' as const }] }],
        css: ['css/shop.css'],
        js: ['js/shop.js'],
        files: [
            { path: 'blocks/grid.html', content: '<h2>{{title}}</h2>' },
            { path: 'css/shop.css', content: '.shop-x{color:red}' },
            { path: 'js/shop.js', content: 'void 0;' },
        ],
    };
    const bundle = makeBundle(
        { homePageId: 'P1', basePath: '/site' },
        [makePage('P1', '/', 'Home', doc(block('a', 'shop:grid', { title: 'Shelf' }))), makePage('P2', '/about', 'About', doc(block('b', 'hero', { title: 'About' })))],
        { theme, packs: [pack] },
    );
    const built = buildSite(bundle);
    const allowed = built.files.filter((f) => f.path.endsWith('.js')).map((f) => '/site' + f.path);
    const heads: Record<string, string[]> = {};
    const scripts: Record<string, string[]> = {};
    for (const f of built.files.filter((x) => x.contentType === 'text/html')) {
        heads[f.path] = (f.content.match(/<(?:script|link rel="stylesheet")[^>]*>(?:<\/script>)?/g) ?? []).slice();
        const r = checkBuiltScripts(f.content, allowed);
        scripts[f.path] = r.scripts;
    }
    return { bundle, files: built.files.map((f) => ({ path: f.path, contentType: f.contentType, sha256: sha256Hex(f.content) })), heads, scripts, allowed };
}

export interface BlockMarkupCase {
    name: string;
    /** The whole output of an own block: the engine's wrapper `div` and what the template wrote. */
    html: string;
    /** True when the output is read by an HTML parser as written (`checkBlockMarkup` returns null). */
    ok: boolean;
}

/** `checkBlockMarkup` (the read of an own block's output with the rules of the HTML parser). Written by hand, round 3 (N1, N2). */
export function blockMarkupCases(): BlockMarkupCase[] {
    const w = (inner: string): string => `<div class="qs-b qs-x-shop-outer" data-block-id="b1">${inner}</div>`;
    const ok = (name: string, inner: string): BlockMarkupCase => ({ name, html: w(inner), ok: true });
    const bad = (name: string, inner: string): BlockMarkupCase => ({ name, html: w(inner), ok: false });
    return [
        ok('a list of lists', '<ul class="o"><li>a</li><li>b<ul><li>c</li></ul></li></ul>'),
        ok('a definition list', '<dl><dt>a</dt><dd>b</dd></dl>'),
        ok('a table with head and body, a block in a cell', '<table><thead><tr><th>a</th></tr></thead><tbody><tr><td><div>x</div></td></tr></tbody></table>'),
        ok('paragraphs, formatting and a link', '<p>a <b>b</b> <a href="/x">c</a></p><div><p>d</p></div>'),
        ok('a select with a group', '<select><option>a</option><optgroup><option>b</option></optgroup></select>'),
        ok('a button and a link next to each other', '<button>a</button><a href="/x"><span>x</span></a>'),
        ok('headings one after the other', '<h2>a</h2><h3>b</h3>'),
        ok('a block of the engine inside a list item', '<ul><li><div class="qs-b"><b>x</b></div></li></ul>'),
        ok('N2: inline svg with self-closing shapes', '<svg viewBox="0 0 1 1"><path d="M0 0"/><g><circle r="1"/></g></svg>'),
        ok('N2: svg in a link in a list item', '<ul><li><a href="/x"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M1 1h2"/></svg>Home</a></li></ul>'),
        ok('an engine marker', '<!--qs:region-->x<!--/qs:region-->'),
        // block markup checks the tree only; addresses are checked by the template check and the built-page scan
        ok('C2: zero-padded references in text', '<p>&#0000000065;&#x00042;</p>'),
        ok('end tags of optional elements left out', '<ul><li>a</ul>'),
        bad('N1: an li inside a li through the wrapper div', '<ul><li><div class="qs-b"><li>x</li></div></li></ul>'),
        bad('N1: a dd inside a dd through a div', '<dl><dd><div><dd>x</dd></div></dd></dl>'),
        bad('N1: a button in a button', '<button><div><button>x</button></div></button>'),
        bad('N1: a div in a p', '<p>a<div>b</div></p>'),
        bad('N1: a list in a p', '<p>a<ul><li>b</li></ul></p>'),
        bad('N1: a link in a link', '<a href="/x"><div><a href="/y">x</a></div></a>'),
        bad('N1: a div in a select', '<select><div></div></select>'),
        bad('N1: a div in a table', '<table><div>x</div></table>'),
        bad('N1: a row straight in the table (a tbody is implied)', '<table><tr><td>x</td></tr></table>'),
        bad('N1: text in a table', '<table>text<tbody><tr><td>x</td></tr></tbody></table>'),
        bad('N1: li closes the open li', '<ul><li>a<li>b</ul>'),
        bad('N1: dd closes the open dt', '<dl><dt>a<dd>b</dl>'),
        bad('N1: option closes the open option', '<select><option>a<option>b</select>'),
        bad('N1: a heading in a heading', '<h1>a<h2>b</h2></h1>'),
        bad('N1: a form in a form', '<form><form></form></form>'),
        bad('N1: a row outside a table', '<tr><td>x</td></tr>'),
        bad('N1: a cell outside a row', '<td>x</td>'),
        bad('N1: image is renamed img', '<image src="/a.png">'),
        bad('N1: misnested formatting (adoption agency)', '<b><p>x</b></p>'),
        bad('N1: an element that leaves the svg', '<svg><g><div>x</div></g></svg>'),
        bad('N1: self-closing outside svg', '<span/>'),
        bad('N1: a style element', '<style>a{}</style>'),
    ];
}
