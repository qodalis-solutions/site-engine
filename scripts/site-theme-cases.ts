// The cases of vectors/site-theme/*.json: theme packages, templates, stylesheets and script forms. The expected errors are written by
// hand (file and code); the tests check that the engine agrees. The servers that cannot run the engine (Python, .NET) check
// packages with their own code and must give the same answers.
import { readdirSync, readFileSync, statSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import type { Field } from '../src/types';

const HERE = dirname(fileURLToPath(import.meta.url));
export const EXAMPLE_DIR = join(HERE, '..', 'themes', '_example');

export interface VFile {
    path: string;
    /** UTF-8 text, or `base64` for bytes. */
    text?: string;
    base64?: string;
}
export interface Issue {
    path: string;
    code: string;
}
export interface PackageCase {
    name: string;
    /** Applied to the files of `base` in order: set (replace or add; `append` adds even when the path exists) or delete. */
    changes: Array<VFile & { delete?: true; append?: true }>;
    errors: Issue[];
    /** Present only when the case checks the warnings (the other cases may give warnings that are not listed). */
    warnings?: Issue[];
}

function walk(dir: string, base = ''): VFile[] {
    return readdirSync(dir).sort().flatMap((n) => {
        const p = join(dir, n);
        if (statSync(p).isDirectory()) {
            return walk(p, base + n + '/');
        }
        const bytes = readFileSync(p);
        const isText = !n.endsWith('.png');
        return [isText ? { path: base + n, text: bytes.toString('utf8') } : { path: base + n, base64: bytes.toString('base64') }];
    });
}

/** The files of the example theme, as the vectors carry them. */
export function exampleFiles(): VFile[] {
    return walk(EXAMPLE_DIR);
}

const e = (path: string, code: string): Issue => ({ path, code });
const BASE = exampleFiles();
const textOf = (path: string): string => BASE.find((f) => f.path === path)?.text as string;
const jsonOf = (path: string): any => JSON.parse(textOf(path));
const json = (path: string, fn: (j: any) => void): VFile => {
    const j = jsonOf(path);
    fn(j);
    return { path, text: JSON.stringify(j, null, 2) + '\n' };
};
const text = (path: string, t: string): VFile => ({ path, text: t });
const del = (path: string): { path: string; delete: true } => ({ path, delete: true });
const add = (path: string, t: string): VFile & { append: true } => ({ path, text: t, append: true });
const theme = (fn: (m: any) => void): VFile => json('theme.json', fn);
const coverWith = (h: number): VFile => {
    const bytes = Buffer.from(BASE.find((f) => f.path === 'screenshots/cover.png')?.base64 as string, 'base64');
    bytes.writeUInt32BE(h, 20);
    return { path: 'screenshots/cover.png', base64: bytes.toString('base64') };
};
const T = 'theme.json';
const CALLOUT = 'blocks/callout.html';
const tpl = (src: string): VFile => text(CALLOUT, src);
const page = (fn: (j: any) => void): VFile => json('pages/home.json', fn);

export function packageCases(): PackageCase[] {
    const c = (name: string, changes: PackageCase['changes'], errors: Issue[] = [], warnings?: Issue[]): PackageCase => (warnings ? { name, changes, errors, warnings } : { name, changes, errors });
    return [
        c('valid example theme', [], [], []),
        // package.json and theme.json
        c('no package.json', [del('package.json')], [e('package.json', 'missing_file')]),
        c('no theme.json', [del('theme.json')], [e('theme.json', 'missing_file')]),
        c('theme.json is not JSON', [text(T, '{')], [e(T, 'invalid_json')]),
        c('theme.json is not an object', [text(T, '[]')], [e(T, 'invalid_json')]),
        c('package.json says another kind', [json('package.json', (j) => (j.qodalis.kind = 'dashboard'))], [e('package.json', 'invalid_kind')]),
        c('versions disagree', [json('package.json', (j) => (j.version = '1.0.1'))], [e(T, 'version_mismatch')]),
        c('package.json has no keyword', [json('package.json', (j) => delete j.keywords)], [], [e('package.json', 'missing_keyword')]),
        // the alt text of a picture named by a package path (gap 3): <field>Alt next to the media field
        c('L7: a theme page that binds a text of the site', [page((j) => (j.document.blocks[0].settings.title = { bind: { text: 'phone' } }))], [e('pages/home.json', 'text_in_theme')]),
        c('a picture without alt text', [page((j) => delete j.document.blocks[0].settings.imageAlt)], [], [e('pages/home.json', 'missing_alt')]),
        c('a decorative picture (empty alt)', [page((j) => (j.document.blocks[0].settings.imageAlt = ''))], [], []),
        c('an alt that is not text', [page((j) => (j.document.blocks[0].settings.imageAlt = 5))], [e('pages/home.json', 'invalid_alt')]),
        c('an alt that is too long', [page((j) => (j.document.blocks[0].settings.imageAlt = 'x'.repeat(301)))], [e('pages/home.json', 'invalid_alt')]),
        // gap 4: anchor declares, anchorRef refers
        c('two blocks that refer to one anchor (anchorRef)', [theme((m) => m.blocks[0].fields.push({ name: 'target', label: 'Target', type: 'anchorRef' })), page((j) => j.document.blocks.push({ id: 'r1', type: 'example:callout', settings: { title: 'a', target: 'about' } }, { id: 'r2', type: 'example:callout', settings: { title: 'b', target: 'about' } }))], [], []),
        c('two blocks that declare one anchor (anchor)', [theme((m) => m.blocks[0].fields.push({ name: 'target', label: 'Target', type: 'anchor' })), page((j) => j.document.blocks.push({ id: 'r1', type: 'example:callout', settings: { title: 'a', target: 'about' } }, { id: 'r2', type: 'example:callout', settings: { title: 'b', target: 'about' } }))], [e('pages/home.json', 'duplicate_anchor')]),
        c('an anchorRef that is not a name', [theme((m) => m.blocks[0].fields.push({ name: 'target', label: 'Target', type: 'anchorRef' })), page((j) => j.document.blocks.push({ id: 'r1', type: 'example:callout', settings: { title: 'a', target: 'Not a name!' } }))], [e('pages/home.json', 'invalid_anchor')]),
        // files
        c('no cover', [del('screenshots/cover.png')], [e('screenshots/cover.png', 'missing_cover')]),
        c('cover of the wrong size', [coverWith(999)], [e('screenshots/cover.png', 'cover_size')]),
        c('cover that is not an image', [text('screenshots/cover.png', 'not a png')], [e('screenshots/cover.png', 'invalid_file')]),
        c('a README is not part of a package', [add('readme.md', '# x')], [e('readme.md', 'unknown_file')]),
        c('a script in assets', [add('assets/run.js', 'alert(1)')], [e('assets/run.js', 'unknown_file')]),
        c('a file outside the folders', [add('public/index.html', '<p>x</p>')], [e('public/index.html', 'unknown_file')]),
        c('a stylesheet that is not css', [add('css/theme.scss', 'a{b:c}')], [e('css/theme.scss', 'unknown_file')]),
        c('path with ..', [add('assets/../x.svg', '<svg/>')], [e('assets/../x.svg', 'invalid_path')]),
        c('absolute path', [add('/assets/x.svg', '<svg/>')], [e('/assets/x.svg', 'invalid_path')]),
        c('uppercase in a path', [add('assets/Logo.svg', '<svg/>')], [e('assets/Logo.svg', 'invalid_path')]),
        c('empty part in a path', [add('assets//x.svg', '<svg/>')], [e('assets//x.svg', 'invalid_path')]),
        c('hidden file', [add('assets/.x.svg', '<svg/>')], [e('assets/.x.svg', 'invalid_path')]),
        c('backslash in a path', [add('assets\\x.svg', '<svg/>')], [e('assets\\x.svg', 'invalid_path')]),
        c('a non-ASCII path (NFC e with acute)', [add('assets/\u00e9.svg', '<svg/>')], [e('assets/\u00e9.svg', 'invalid_path')]),
        c('a path with a byte-order mark', [add('assets/\ufeffx.svg', '<svg/>')], [e('assets/\ufeffx.svg', 'invalid_path')]),
        c('two licence texts equal when case is ignored', [add('licenses/Geist.txt', 'a'), add('licenses/geist.txt', 'b')], [e('licenses/geist.txt', 'duplicate_path')]),
        c('a file below a file', [add('assets/q.svg', '<svg xmlns="http://www.w3.org/2000/svg"/>'), add('assets/q.svg/r.svg', '<svg xmlns="http://www.w3.org/2000/svg"/>')], [e('assets/q.svg/r.svg', 'path_conflict')]),
        c('a file below a file, the file listed last', [add('assets/q.svg/r.svg', '<svg xmlns="http://www.w3.org/2000/svg"/>'), add('assets/q.svg', '<svg xmlns="http://www.w3.org/2000/svg"/>')], [e('assets/q.svg/r.svg', 'path_conflict')]),
        c('the same path twice', [{ path: 'assets/logo.svg', text: textOf('assets/logo.svg'), append: true }], [e('assets/logo.svg', 'duplicate_path')]),
        c('stylesheet that is not UTF-8', [{ path: 'css/theme.css', base64: Buffer.from([0x61, 0xff, 0xfe]).toString('base64') }], [e('css/theme.css', 'invalid_encoding')]),
        c('control character in a file', [text('js/theme.js', 'a\u0000b')], [e('js/theme.js', 'invalid_character')]),
        c('a png that is not a png', [{ path: 'assets/x.png', text: 'GIF89a nope', append: true }], [e('assets/x.png', 'invalid_file')]),
        c('svg with a script', [text('assets/logo.svg', '<svg xmlns="http://www.w3.org/2000/svg"><script>alert(1)</script></svg>')], [e('assets/logo.svg', 'unsafe_svg')]),
        c('svg with an event handler', [text('assets/dots.svg', '<svg xmlns="http://www.w3.org/2000/svg" onload="alert(1)"></svg>')], [e('assets/dots.svg', 'unsafe_svg')]),
        c('svg with a javascript address written with a character reference', [text('assets/dots.svg', '<svg xmlns="http://www.w3.org/2000/svg"><a href="&#106;avascript:alert(1)"><text>x</text></a></svg>')], [e('assets/dots.svg', 'unsafe_svg')]),
        // theme.json
        c('api newer than the engine', [theme((m) => (m.api = 2))], [e(T, 'unsupported_api')]),
        c('api is not a number', [theme((m) => (m.api = 'one'))], [e(T, 'invalid_api')]),
        c('no id', [theme((m) => delete m.id)], [e(T, 'required'), e(T, 'invalid_block_type'), e(T, 'unknown_block')]),
        c('bad id', [theme((m) => (m.id = 'Bad_Id'))], [e(T, 'invalid_id'), e(T, 'invalid_block_type'), e(T, 'unknown_block')]),
        c('id base is reserved', [theme((m) => (m.id = 'base'))], [e(T, 'reserved_id'), e(T, 'invalid_block_type'), e(T, 'unknown_block')]),
        c('bad version', [theme((m) => (m.version = 'one'))], [e(T, 'invalid_version')]),
        c('no description', [theme((m) => delete m.description)], [e(T, 'required')]),
        c('demo is not https', [theme((m) => (m.demo = 'http://example.com'))], [e(T, 'invalid_url')]),
        c('engine range is not a range', [theme((m) => (m.engine = '$$'))], [e(T, 'invalid_engine')]),
        c('no tokens', [theme((m) => delete m.tokens)], [e(T, 'required')]),
        c('a colour that is not a colour', [theme((m) => (m.tokens.colors.primary = 'blue'))], [e(T, 'invalid_type')]),
        c('low contrast is a warning', [theme((m) => (m.tokens.colors.text = '#dddddd'))], [], [e(T, 'low_contrast')]),
        c('custom fonts belong to sites', [theme((m) => (m.tokens.fonts = { custom: [{ id: 'x', family: 'X', media: 'M1' }] }))], [e(T, 'invalid_tokens')]),
        c('two schemes with one id', [theme((m) => m.schemes.push({ id: 'sand', name: 'Again', tokens: {} }))], [e(T, 'duplicate_id')]),
        c('a scheme with a bad colour', [theme((m) => (m.schemes[0].tokens.colors.text = 'x'))], [e(T, 'invalid_type')]),
        c('a stylesheet that is not in the package', [theme((m) => m.css.push('css/nope.css'))], [e(T, 'missing_file')]),
        c('a script listed as a stylesheet', [theme((m) => (m.css = ['js/theme.js']))], [e(T, 'wrong_file_type')]),
        c('a stylesheet nobody lists', [add('css/extra.css', 'a{color:red}')], [], [e('css/extra.css', 'unused_file')]),
        c('a template nobody uses', [add('blocks/orphan.html', '<p>x</p>')], [], [e('blocks/orphan.html', 'unused_file')]),
        c('a font that is not in the package', [theme((m) => (m.fonts = [{ family: 'F', file: 'fonts/f.woff2', weight: '400', style: 'normal' }]))], [e(T, 'missing_file')]),
        c('a font with a bad weight', [theme((m) => (m.fonts = [{ family: 'F', file: 'fonts/f.woff2', weight: 'bold', style: 'normal' }]))], [e(T, 'invalid_font')]),
        c('part that is not in the package', [theme((m) => m.parts.push('footer'))], [e(T, 'missing_file')]),
        c('page listed twice', [theme((m) => m.pages.push('home'))], [e(T, 'duplicate_path')]),
        c('defaults name a part of the wrong kind', [theme((m) => (m.defaults.footer = 'header'))], [e(T, 'wrong_part_kind')]),
        c('defaults name a page that is not there', [theme((m) => (m.defaults.home = 'nope'))], [e(T, 'unknown_page')]),
        // own blocks
        c('block type of another owner', [theme((m) => (m.blocks[0].type = 'other:callout'))], [e(T, 'invalid_block_type'), e(T, 'unknown_block')]),
        c('two blocks with one type', [theme((m) => m.blocks.push(JSON.parse(JSON.stringify(m.blocks[0]))))], [e(T, 'duplicate_block')]),
        c('a field called children', [theme((m) => (m.blocks[0].fields[0].name = 'children'))], [e(T, 'invalid_field')]),
        c('a field of an unknown type', [theme((m) => (m.blocks[0].fields[0].type = 'video'))], [e(T, 'invalid_field')]),
        c('a list inside a list', [theme((m) => m.blocks[0].fields[5].itemFields.push({ name: 'sub', label: 'Sub', type: 'list', itemFields: [{ name: 'x', label: 'X', type: 'string' }] }))], [e(T, 'invalid_field')]),
        c('template at another path', [theme((m) => (m.blocks[0].template = 'blocks/other.html'))], [e(T, 'invalid_template_path')], [e(CALLOUT, 'unused_file')]),
        c('template file missing', [del(CALLOUT)], [e(T, 'missing_file')]),
        c('a block style for a block that does not exist', [theme((m) => (m.blockStyles.nope = [{ id: 'a', name: 'A', className: 'a' }]))], [e(T, 'unknown_block')]),
        c('a block style with five class names', [theme((m) => (m.blockStyles.hero[0].className = 'a b c d e'))], [e(T, 'invalid_block_style')]),
        c('two block styles with one id', [theme((m) => m.blockStyles.hero.push({ id: 'split', name: 'Again', className: 'again' }))], [e(T, 'duplicate_id')]),
        // templates
        c('template: script element', [tpl('<div>{{title}}</div><script>alert(1)</script>')], [e(CALLOUT, 'forbidden_element')]),
        c('template: event handler', [tpl('<div onclick="x()">{{title}}</div>')], [e(CALLOUT, 'event_handler_attribute')]),
        c('template: style attribute', [tpl('<div style="color:red">{{title}}</div>')], [e(CALLOUT, 'style_attribute')]),
        c('template: javascript address', [tpl('<a href="javascript:alert(1)">{{title}}</a>')], [e(CALLOUT, 'unsafe_url')]),
        c('template: data address on a link', [tpl('<a href="data:text/html,x">{{title}}</a>')], [e(CALLOUT, 'unsafe_url')]),
        c('template: a field as the whole address', [tpl('<a href="{{title}}">x</a>')], [e(CALLOUT, 'unsafe_url_template')]),
        c('template: unknown field', [tpl('<p>{{nope}}</p>')], [e(CALLOUT, 'unknown_field')]),
        c('template: link helper on a text field', [tpl('<a href="{{link title}}">x</a>')], [e(CALLOUT, 'wrong_field_type')]),
        c('template: raw output', [tpl('<p>{{{title}}}</p>')], [e(CALLOUT, 'template_raw_output')]),
        c('template: unclosed if', [tpl('{{#if title}}<p>x</p>')], [e(CALLOUT, 'template_unbalanced')]),
        c('template: comment', [tpl('<!-- x --><p>{{title}}</p>')], [e(CALLOUT, 'template_markup_declaration')]),
        c('template: asset that is not in the package', [tpl('<img src="{{asset "assets/none.svg"}}" alt="">')], [e(CALLOUT, 'missing_file')]),
        c('template: a tag inside an element name', [tpl('<{{title}}>x</{{title}}>')], [e(CALLOUT, 'template_tag_in_markup'), e(CALLOUT, 'template_markup_declaration')]),
        c('template: unbalanced elements are an error', [tpl('<div><span>{{title}}</div>{{children}}')], [e(CALLOUT, 'unbalanced_element')]),
        // stylesheets
        c('css: @import', [text('css/theme.css', '@import url(other.css);')], [e('css/theme.css', 'css_import'), e('css/theme.css', 'css_url_external')]),
        c('css: @import written with an escape', [text('css/theme.css', '@\\69mport "x";')], [e('css/theme.css', 'css_import')]),
        c('css: url to another site', [text('css/theme.css', 'a{background:url(https://evil.example/x.png)}')], [e('css/theme.css', 'css_url_external')]),
        c('css: url written with an escape', [text('css/theme.css', 'a{background:u\\72l(https://evil.example/x.png)}')], [e('css/theme.css', 'css_url_external')]),
        c('css: url to a file that is not in the package', [text('css/theme.css', 'a{background:url(../assets/none.png)}')], [e('css/theme.css', 'css_url_missing')]),
        c('css: expression', [text('css/theme.css', 'a{width:expression(alert(1))}')], [e('css/theme.css', 'css_expression')]),
        c('css: behavior', [text('css/theme.css', 'a{behavior:url(x.htc)}')], [e('css/theme.css', 'css_behavior'), e('css/theme.css', 'css_url_external')]),
        c('css: string that never ends', [text('css/theme.css', 'a{content:"x}')], [e('css/theme.css', 'css_unterminated_string')]),
        // documents
        c('page with a block type nobody has', [page((j) => (j.document.blocks[0].type = 'nope'))], [e('pages/home.json', 'unknown_block')]),
        c('page with a block of another plugin is a warning', [page((j) => (j.document.blocks[0].type = 'shop:grid'))], [], [e('pages/home.json', 'foreign_block')]),
        c('page with an image that is not in the package', [page((j) => (j.document.blocks[0].settings.image = 'assets/none.png'))], [e('pages/home.json', 'unknown_media')]),
        c('page with a link to a page that is not in the package', [page((j) => (j.document.blocks[1].children[0].settings.cta = { type: 'page', pageId: 'gone' }))], [e('pages/home.json', 'unknown_page')]),
        c('page with a bad slug', [page((j) => (j.slug = '/Home'))], [e('pages/home.json', 'invalid_slug')]),
        c('page with a bad block style id', [page((j) => (j.document.blocks[0].variant = 'Not Valid'))], [e('pages/home.json', 'invalid_variant')]),
        c('part of an unknown kind', [json('parts/header.json', (j) => (j.kind = 'sidebar'))], [e('parts/header.json', 'invalid_part'), e(T, 'wrong_part_kind')]),
        c('section with a block that does not fit', [json('sections/features.json', (j) => (j.blocks[0].children[0].settings.columns = '9'))], [e('sections/features.json', 'invalid_option')]),
    ];
}

// ------------------------------------------------------------------ templates

export interface TemplateCheckCase {
    name: string;
    fields: Field[];
    container: boolean;
    template: string;
    /** The package paths the template may name with `{{asset}}`. */
    files: string[];
    errors: Array<{ code: string; line: number }>;
    warnings: string[];
}
export interface TemplateRenderCase {
    name: string;
    fields: Field[];
    container: boolean;
    template: string;
    settings: Record<string, unknown>;
    /** The editor's preview (adds `data-qs-field`). */
    preview: boolean;
    /** Fixed answers of the host: media id → { url, alt }; package path → built address; the text of `{{children}}`; a link `{type:'url'}` is its address, `{type:'page'}` is `/p/<pageId>`. */
    env: { media: Record<string, { url: string; alt: string }>; assets: Record<string, string>; children: string };
    output: string;
}

export const TEMPLATE_FIELDS: Field[] = [
    { name: 'title', label: 'Title', type: 'string' },
    { name: 'note', label: 'Note', type: 'text' },
    { name: 'body', label: 'Body', type: 'markdown' },
    { name: 'count', label: 'Count', type: 'number' },
    { name: 'on', label: 'On', type: 'boolean' },
    { name: 'tone', label: 'Tone', type: 'select', options: [{ value: 'a', label: 'A' }, { value: 'b', label: 'B' }], default: 'a' },
    { name: 'cta', label: 'Link', type: 'link' },
    { name: 'image', label: 'Image', type: 'media' },
    { name: 'items', label: 'Items', type: 'list', itemFields: [{ name: 'label', label: 'Label', type: 'string' }, { name: 'href', label: 'Href', type: 'link' }] },
    { name: 'target', label: 'Target', type: 'anchorRef' },
];

export function templateCheckCases(): TemplateCheckCase[] {
    const c = (name: string, template: string, errors: Array<[string, number]> = [], warnings: string[] = [], container = false): TemplateCheckCase => ({
        name,
        fields: TEMPLATE_FIELDS,
        container,
        template,
        files: ['assets/x.svg'],
        errors: errors.map(([code, line]) => ({ code, line })),
        warnings,
    });
    return [
        c('every construct', '<div class="a {{tone}}" title="{{title}}">{{md body}}<a href="{{link cta}}">x</a><img src="{{media image}}" alt="{{media image "alt"}}"><img src="{{asset "assets/x.svg"}}" alt="">{{#if on}}<b>{{count}}</b>{{else}}<i>{{note}}</i>{{/if}}{{#each items}}<li>{{@index}} {{label}}</li>{{/each}}{{children}}</div>', [], [], true),
        c('plain text and entities', '<p>Fish &amp; chips &lt;3</p>'),
        c('raw output', '<p>{{{title}}}</p>', [['template_raw_output', 1]]),
        c('a helper that does not exist', '<p>{{upper title}}</p>', [['template_syntax', 1]]),
        c('an expression', '<p>{{title + note}}</p>', [['template_syntax', 1]]),
        c('a partial', '{{> header}}', [['template_syntax', 1]]),
        c('unknown field on line 3', '<p>\n</p>\n<p>{{nope}}</p>', [['unknown_field', 3]]),
        c('link helper on a text field', '<a href="{{link title}}">x</a>', [['wrong_field_type', 1]]),
        c('media helper on a link field', '<img src="{{media cta}}" alt="">', [['wrong_field_type', 1]]),
        c('plain value of a list', '{{items}}', [['wrong_field_type', 1]]),
        c('each over a text field', '{{#each title}}x{{/each}}', [['wrong_field_type', 1]]),
        c('@index outside each', '{{@index}}', [['index_outside_each', 1]]),
        c('field of the page inside each', '{{#each items}}{{title}}{{/each}}', [['unknown_field', 1]]),
        c('children in a block that is not a container', '{{children}}', [['children_not_allowed', 1]]),
        c('container without children', '<div></div>', [], ['children_unused'], true),
        c('N1: children in an ul', '<ul>{{children}}</ul>', [['children_in_restricted_element', 1]], [], true),
        c('N1: children in a button', '<button>{{children}}</button>', [['children_in_restricted_element', 1]], [], true),
        c('N1: children in a select', '<select>{{children}}</select>', [['children_in_restricted_element', 1]], [], true),
        c('N1: children in a p, from a branch', '<p>\n{{#if on}}\n{{children}}\n{{/if}}</p>', [['children_in_restricted_element', 3]], [], true),
        c('N1: children in a link', '<a href="/x">{{children}}</a>', [['children_in_restricted_element', 1]], [], true),
        c('N1: children in a td, a li and a section are fine', '<table><tbody><tr><td>{{children}}</td></tr></tbody></table>', [], [], true),
        c('N1: children in a li of an ul is fine', '<ul><li>{{children}}</li></ul>', [], [], true),
        c('N1: a li as the root', '<li>x</li>', [['root_needs_parent', 1]]),
        c('N1: a tr as the root, in a branch', '{{#if on}}<tr><td>x</td></tr>{{else}}<div>y</div>{{/if}}', [['root_needs_parent', 1]]),
        c('N1: an option as the root', '<option>x</option>', [['root_needs_parent', 1]]),
        c('N1: li in an ul is fine', '<ul><li>x</li></ul>'),
        c('N1: md in a p', '<p>{{md body}}</p>', [['markdown_in_restricted_element', 1]]),
        c('N1: md in a ul', '<ul>{{md body}}</ul>', [['markdown_in_restricted_element', 1]]),
        c('N1: md in a div is fine', '<div>{{md body}}</div>'),
        c('A1: button of a link field in a div', '<div>{{button cta}}</div>'),
        c('A1: button in an attribute', '<div class="{{button cta}}"></div>', [['html_tag_outside_content', 1]]),
        c('A1: button in a link', '<div><a href="/x">{{button cta}}</a></div>', [['button_in_restricted_element', 1]]),
        c('A1: button in a paragraph', '<div><p>{{button cta}}</p></div>', [['button_in_restricted_element', 1]]),
        c('L4: button in a link, any depth', '<div><a href="/x"><span>{{button cta}}</span></a></div>', [['button_in_restricted_element', 1]]),
        c('L4: button in a button, any depth', '<div><button type="button"><span>{{button cta}}</span></button></div>', [['button_in_restricted_element', 1]]),
        c('L4: button in a paragraph, any depth', '<div><p><span>{{button cta}}</span></p></div>', [['html_content_model', 1]]),
        c('L4: button in a span in a div is fine', '<div><span>{{button cta}}</span></div>'),
        c('L4: md in a paragraph, any depth', '<p><span>{{md body}}</span></p>', [['html_content_model', 1]]),
        c('L4: children in a span in a paragraph', '<div><p><span>{{children}}</span></p></div>', [['children_in_restricted_element', 1]], [], true),
        c('L4: an end tag left out where the parser closes the open element', '<ul><li>a<li>b</ul>', [['html_content_model', 1]]),
        c('L4: an end tag left out at the end of the parent', '<ul><li>a</li><li>b</ul>'),
        c('L4: a div in a paragraph', '<div><p><div>x</div></p></div>', [['html_content_model', 1]]),
        c('L4: a col in a div', '<div><col></div>', [['html_content_model', 1]]),
        c('L4: a row in a div', '<div><tr><td>x</td></tr></div>', [['html_content_model', 1]]),
        c('L4: a caption in a div', '<div><caption>x</caption></div>', [['html_content_model', 1]]),
        c('L4: a row straight in a table', '<div><table><tr><td>x</td></tr></table></div>', [['html_content_model', 1]]),
        c('L4: a div in a table', '<div><table><div>x</div></table></div>', [['html_content_model', 1]]),
        c('L4: text in a table body', '<div><table><tbody>x<tr><td>y</td></tr></tbody></table></div>', [['html_content_model', 1]]),
        c('L4: a value in a table body', '<div><table><tbody>{{title}}<tr><td>y</td></tr></tbody></table></div>', [['html_content_model', 1]]),
        c('L4: a heading in a heading', '<div><h1><h2>x</h2></h1></div>', [['html_content_model', 1]]),
        c('L4: a link in a link', '<div><a href="/x"><a href="/y">x</a></a></div>', [['html_content_model', 1]]),
        c('L4: a table the parser keeps as written', '<div><table><thead><tr><th>{{title}}</th></tr></thead><tbody>{{#if on}}<tr><td>x</td></tr>{{/if}}</tbody></table></div>'),
        c('L6: a label for an id the template does not define', '<div><label for="contact-consent">Click here</label></div>', [['id_reference_undefined', 1]]),
        c('L6: a list of an input', '<div><input type="text" list="x"></div>', [['id_reference_undefined', 1]]),
        c('L6: aria-owns', '<div><span aria-owns="main">x</span></div>', [['id_reference_undefined', 1]]),
        c('L6: one id of two defined', '<div><span aria-labelledby="a b">x</span><span id="a">y</span></div>', [['id_reference_undefined', 1]]),
        c('L6: itemref', '<div><span itemscope itemref="x">x</span></div>', [['id_reference_undefined', 1]]),
        c('L6: headers of a cell', '<div><table><tbody><tr><td headers="h1">x</td></tr></tbody></table></div>', [['id_reference_undefined', 1]]),
        c('L6: usemap', '<div><img src="/a.png" alt="" usemap="#m"></div>', [['id_reference_undefined', 1]]),
        c('L6: the name of a details group', '<div><details name="faq"><summary>q</summary>a</details></div>', [['id_reference_undefined', 1]]),
        c('L6: a reference built from a field with no id of that form', '<div><label for="a-{{title}}">x</label></div>', [['id_reference_undefined', 1]]),
        c('L6: references to ids of the same template', '<div><input id="a" type="text"><label for="a">x</label><span aria-labelledby="a b" id="b">y</span></div>'),
        c('L6: a reference built from a field, defined in the same form', '<div><input id="n-{{title}}" type="text"><label for="n-{{title}}">x</label></div>'),
        c('L6: a usemap and its map', '<div><map name="m"><area href="/x" alt="x" shape="rect" coords="0,0,1,1"></map><img src="/a.png" alt="" usemap="#m"></div>'),
        c('A1: button of a field that is not a link', '<div>{{button title}}</div>', [['wrong_field_type', 1]]),
        c('N3: attributionsrc on an img', '<img src="/a.png" alt="" attributionsrc="https://evil.example/x">', [['unknown_attribute', 1]]),
        c('N3: attributionsrc on an a', '<a href="/x" attributionsrc="https://evil.example/t">x</a>', [['unknown_attribute', 1]]),
        c('N3: an attribute the engine does not know', '<div foo="1">x</div>', [['unknown_attribute', 1]]),
        c('N3: src on a div', '<div src="https://evil.example/x">x</div>', [['unknown_attribute', 1]]),
        c('N3: imagesrcset on a div', '<div imagesrcset="https://evil.example/x 1x">x</div>', [['unknown_attribute', 1]]),
        c('N3: ping on an a', '<a href="/x" ping="https://evil.example/p">x</a>', [['forbidden_attribute', 1]]),
        c('N3: itemtype and itemid are not fetched', '<div itemscope itemtype="https://schema.org/Product" itemid="https://example.org/p"><span itemprop="name">x</span></div>'),
        c('N3: referrerpolicy that widens', '<a href="/x" referrerpolicy="unsafe-url">x</a>', [['unsafe_attribute_value', 1]]),
        c('N3: referrerpolicy that narrows', '<a href="/x" referrerpolicy="no-referrer">x</a>'),
        c('N3: crossorigin use-credentials', '<img src="/a.png" alt="" crossorigin="use-credentials">', [['unsafe_attribute_value', 1]]),
        c('N3: crossorigin anonymous', '<img src="/a.png" alt="" crossorigin="anonymous">'),
        c('N7: a name on an img', '<img name="getElementById" src="/a.png" alt="">', [['unknown_attribute', 1]]),
        c('N7: an id that is a field', '<div id="{{title}}">x</div>', [['dom_name_needs_prefix', 1]]),
        c('N7: an id with a prefix and a field', '<div id="item-{{title}}">x</div>'),
        c('N7: an id with a prefix without - or _', '<div id="item{{title}}">x</div>', [['dom_name_needs_prefix', 1]]),
        c('N7: the engine prefix qs-', '<div id="qs-{{title}}">x</div>', [['dom_name_needs_prefix', 1]]),
        c('N7: a fixed id that a script reads', '<div id="cookie">x</div>', [['reserved_dom_name', 1]]),
        c('N7: a fixed id that a script reads, in capitals', '<div id="getElementById">x</div>', [['reserved_dom_name', 1]]),
        c('N7: a button name that a script reads', '<button name="location">x</button>', [['reserved_dom_name', 1]]),
        c('N7: a fixed id that nothing reads', '<div id="shop-grid">x</div>'),
        c('N5: a data: svg image with a <', '<img src="data:image/svg+xml,<svg xmlns=%22http://www.w3.org/2000/svg%22/>" alt="">', [['less_than_in_attribute', 1]]),
        c('N5: a < in a title', '<div title="a < b">x</div>', [['less_than_in_attribute', 1]]),
        c('N5: &lt; in a title and a percent-encoded data: svg', '<div title="a &lt; b"><img src="data:image/svg+xml,%3Csvg xmlns=%22http://www.w3.org/2000/svg%22/%3E" alt=""></div>'),
        c('else outside if', '{{else}}', [['template_unbalanced', 1]]),
        c('if never closed', '<p>\n{{#if on}}\n<b>x</b>', [['template_unbalanced', 2]]),
        c('closing the wrong block', '{{#if on}}{{/each}}', [['template_unbalanced', 1], ['template_unbalanced', 1]]),
        c('asset outside assets/', '{{asset "css/theme.css"}}', [['template_asset_path', 1]]),
        c('asset with ..', '{{asset "assets/../x.svg"}}', [['template_asset_path', 1]]),
        c('asset that is not in the package', '{{asset "assets/none.svg"}}', [['missing_file', 1]]),
        c('script element', '<script>alert(1)</script>', [['forbidden_element', 1]]),
        c('script element in capitals', '<SCRIPT>alert(1)</SCRIPT>', [['forbidden_element', 1]]),
        c('style element', '<style>a{}</style>', [['forbidden_element', 1]]),
        c('iframe, object and embed', '<iframe src="/x"></iframe><object data="/x"></object><embed src="/x">', [['forbidden_element', 1], ['forbidden_element', 1], ['forbidden_element', 1]]),
        c('base, meta and link', '<base href="/"><meta charset="x"><link rel="stylesheet" href="/x">', [['forbidden_element', 1], ['forbidden_element', 1], ['forbidden_element', 1]]),
        c('form', '<form action="/x"><input></form>', [['forbidden_element', 1]]),
        c('html, head and body', '<body class="x"></body>', [['forbidden_element', 1]]),
        c('math, svg and svg animation', '<math></math><svg></svg><animate attributeName="href" to="javascript:alert(1)"></animate>', [['forbidden_element', 1], ['forbidden_element', 1], ['forbidden_element', 1]]),
        c('onclick', '<div onclick="x()">x</div>', [['event_handler_attribute', 1]]),
        c('onerror after a slash', '<img src="a.png"/onerror=alert(1)>', [['event_handler_attribute', 1]]),
        c('onload without a value', '<div onload>x</div>', [['event_handler_attribute', 1]]),
        c('style attribute', '<div style="color:red">x</div>', [['style_attribute', 1]]),
        c('srcdoc', '<div srcdoc="x">x</div>', [['forbidden_attribute', 1]]),
        c('javascript address', '<a href="javascript:alert(1)">x</a>', [['unsafe_url', 1]]),
        c('javascript address with a tab', '<a href="java\tscript:alert(1)">x</a>', [['unsafe_url', 1]]),
        c('javascript address with a character reference', '<a href="&#106;avascript:alert(1)">x</a>', [['unsafe_url', 1]]),
        c('javascript address with a named reference', '<a href="javascript&colon;alert(1)">x</a>', [['unsafe_url', 1]]),
        // C1/C2: character references in an address, decoded as a browser decodes them (zero-padded, long, without ;, inside the scheme)
        c('C1: zero-padded decimal reference (10 digits) to j', '<a href="&#0000000106;avascript:alert(1)">x</a>', [['unsafe_url', 1]]),
        c('C1: zero-padded decimal reference (5 digits) to j', '<a href="&#00106;avascript:alert(1)">x</a>', [['unsafe_url', 1]]),
        c('C1: zero-padded hex reference to j', '<a href="&#x000006A;avascript:alert(1)">x</a>', [['unsafe_url', 1]]),
        c('C1: hex reference with a capital X to j', '<a href="&#X6a;avascript:alert(1)">x</a>', [['unsafe_url', 1]]),
        c('C1: decimal reference without ; to j', '<a href="&#106avascript:alert(1)">x</a>', [['unsafe_url', 1]]),
        c('C1: hex reference with ; to j', '<a href="&#x6A;avascript:alert(1)">x</a>', [['unsafe_url', 1]]),
        c('C1: reference to a letter inside the scheme', '<a href="jav&#0000097;script:alert(1)">x</a>', [['unsafe_url', 1]]),
        c('C1: tab reference inside the scheme', '<a href="java&#x0009;script:alert(1)">x</a>', [['unsafe_url', 1]]),
        c('C1: new line reference inside the scheme', '<a href="java&#10;script:alert(1)">x</a>', [['unsafe_url', 1]]),
        c('C1: named tab and new line inside the scheme', '<a href="java&Tab;script:alert(1)">x</a><a href="java&NewLine;script:alert(1)">x</a>', [['unsafe_url', 1], ['unsafe_url', 1]]),
        c('C1: zero-padded decimal reference to // in an img src', '<img src="&#0000000047;&#0000000047;evil.example/x" alt="">', [['unsafe_url', 1]]),
        c('C1: hex and zero-padded hex reference to // in an img src', '<img src="&#x0002F;&#x00002F;evil.example/x" alt="">', [['unsafe_url', 1]]),
        c('C1: decimal reference to // in an img src', '<img src="&#47;&#47;evil.example/x" alt="">', [['unsafe_url', 1]]),
        c('C1: zero-padded decimal reference to // in a link', '<a href="&#0000000047;&#0000000047;evil.example/x">x</a>', [['unsafe_url', 1]]),
        c('C2: hex digits that run on into the letters: &#x6Aa is U+06AA, not j', '<a href="&#x6Aavascript:alert(1)">x</a>'),
        c('C2: a null reference is U+FFFD, a relative address', '<a href="&#0;javascript:alert(1)">x</a>'),
        c('C2: a reference above 10FFFF and a surrogate are U+FFFD', '<a href="&#x110000;javascript:alert(1)">x</a><a href="&#xD800;javascript:alert(1)">x</a>'),
        c('C2: zero-padded reference to h, then https', '<a href="&#0000000104;ttps://example.com/">x</a>'),
        c('C2: zero-padded reference to a path of the site', '<a href="&#0000000047;about">x</a>'),
        c('data address on a link', '<a href="data:text/html;base64,AAAA">x</a>', [['unsafe_url', 1]]),
        c('data address on an image', '<img src="data:image/png;base64,AAAA" alt="">'),
        c('field as the whole address', '<a href="{{title}}">x</a>', [['unsafe_url_template', 1]]),
        c('field after a fixed path', '<a href="/p/{{title}}">x</a><a href="#{{title}}">x</a><a href="https://example.com/?q={{title}}">x</a>'),
        c('field after text that is not a path', '<a href="ja{{title}}">x</a>', [['unsafe_url_template', 1]]),
        c('control tag in an address', '<a href="{{#if on}}/a{{/if}}">x</a>', [['control_tag_outside_content', 1]]),
        c('tag as an element name', '<{{title}}>x</{{title}}>', [['template_tag_in_markup', 1], ['template_markup_declaration', 1]]),
        c('tag as an attribute name', '<div {{title}}>x</div>', [['template_tag_in_markup', 1]]),
        c('tag in an unquoted value', '<div title={{title}}>x</div>', [['template_tag_in_markup', 1]]),
        c('tag right after a <', '<{{title}}', [['template_tag_in_markup', 1]]),
        c('comment', '<!-- x -->', [['template_markup_declaration', 1]]),
        c('region marker of the engine', '<!--qs:list {}-->', [['template_markup_declaration', 1]]),
        c('doctype and cdata', '<!doctype html><![CDATA[x]]>', [['template_markup_declaration', 1], ['template_markup_declaration', 1]]),
        c('attribute written by the engine', '<div data-block-id="x" data-qs-field="y">x</div>', [['reserved_attribute', 1], ['reserved_attribute', 1]]),
        c('control character', '<p>a\u0000b</p>', [['invalid_character', 1]]),
        c('textarea that never ends', '<textarea>x', [['unclosed_element', 1], ['unbalanced_element', 1]]),
        c('elements that do not match', '<div><span>x</div>', [['unbalanced_element', 1]]),
        // the re-review of 2026-12-30 (R1): a bare < is an error, so no part can end inside a tag and join the text after it
        c('R1: a < at the end of a branch makes an img', '<div>{{#if on}}a{{else}}<{{/if}}img src=x onerror=alert(1)></div>', [['bare_less_than', 1]]),
        c('R1: a < at the end of a branch makes a script', '<div>{{#if on}}a{{else}}<{{/if}}script src="/qd/admin/x.js">{{#if on}}a{{else}}<{{/if}}/script></div>', [['bare_less_than', 1], ['bare_less_than', 1]]),
        c('R1: a < at the end of a branch makes a base', '<div>{{#if on}}a{{else}}<{{/if}}base href="https://evil.example/"></div>', [['bare_less_than', 1]]),
        c('R1: a < at the end of a branch makes a meta refresh', '<div>{{#if on}}a{{else}}<{{/if}}meta http-equiv="refresh" content="0;url=https://evil.example/"></div>', [['bare_less_than', 1]]),
        c('R1: a < at the end of a branch opens a comment', '<div>{{#if on}}a{{else}}<{{/if}}!--</div>', [['bare_less_than', 1]]),
        c('R1: a < at the end of a branch closes the wrapper', '<p>{{#if on}}a{{else}}<{{/if}}/div></p>', [['bare_less_than', 1]]),
        c('R1: a < and a value that completes the tag', '<div>{{#if on}}<{{/if}}{{title}}></div>', [['bare_less_than', 1]]),
        c('R1: a < before a space or a digit', '<p>1 < 2</p><p>1<2</p>', [['bare_less_than', 1], ['bare_less_than', 1]]),
        c('R1: a literal less-than sign written as an entity', '<p>1 &lt; 2 &gt; 0 > -1</p>'),
        c('R1: an entity cut by a value', '<p>&{{title}}</p>', [['entity_split', 1]]),
        // gap 6: {{#if (eq field "value")}}
        c('eq on a select', '{{#if (eq tone "a")}}<b>{{title}}</b>{{else}}<i>x</i>{{/if}}'),
        c('eq on a number', '{{#if (eq count 3)}}<b>3</b>{{/if}}'),
        c('eq with an unknown field', '{{#if (eq nope "a")}}<b>x</b>{{/if}}', [['unknown_field', 1]]),
        c('eq on a boolean', '{{#if (eq on "a")}}<b>x</b>{{/if}}', [['wrong_field_type', 1]]),
        c('eq of a number with text', '{{#if (eq count "3")}}<b>x</b>{{/if}}', [['wrong_field_type', 1]]),
        c('eq with a field on the right', '{{#if (eq tone title)}}<b>x</b>{{/if}}', [['template_syntax', 1], ['template_unbalanced', 1]]),
        c('eq inside a tag', '<p {{#if (eq tone "a")}}class="x"{{/if}}>x</p>', [['control_tag_outside_content', 1]]),
        // gap 4: anchorRef is written as #name by the engine and is the whole address
        c('anchorRef as the whole address', '<a href="{{target}}">x</a>'),
        c('anchorRef after a #', '<a href="#{{target}}">x</a>', [['anchor_ref_prefix', 1]]),
        c('anchorRef in a longer address', '<a href="/p/{{target}}">x</a>', [['anchor_ref_prefix', 1]]),
        // R4: references are decoded before every address check, and a srcset is split as the HTML algorithm does
        ...[
            ['&#44;', '/a.png 1x&#44;https://evil.example/x.png 2x'],
            ['&comma;', '/a.png 1x&comma;https://evil.example/x.png 2x'],
            ['&#x2c;', '/a.png 1x&#x2c;https://evil.example/x.png 2x'],
            ['&#44 without a semicolon', '/a.png 1x&#44https://evil.example/x.png 2x'],
            ['&Tab; and &comma;', '/a.png&Tab;1x&comma;https://evil.example/x.png 2x'],
            ['&NewLine; and &comma;', '/a.png&NewLine;1x&comma;https://evil.example/x.png 2x'],
            ['&sol;&sol;', '/a.png 1x&comma;&sol;&sol;evil.example/x.png 2x'],
            ['&colon; and &sol;', '/a.png 1x&comma;https&colon;&sol;&sol;evil.example/x.png 2x'],
            ['a raw comma and a space', '/a.png 1x, https://evil.example/x.png 2x'],
            ['a reference that is not known', '/a.png &unknownref;https://evil.example/x.png'],
        ].map(([name, value]) => c(`R4: srcset with ${name}`, `<img srcset="${value}" alt="">`, [['unsafe_url', 1]])),
        c('R4: a srcset of the site', '<img srcset="/a.png 1x, /b.png 2x" alt=""><img srcset="/a.png 480w,/b.png 800w" alt=""><img srcset="/a.png?x=1&amp;y=2 1x" alt="">'),
        c('R4: a comma with no white space after it is part of the address', '<img srcset="/a.png,https://evil.example/x.png" alt="">'),
        c('R4: src decoded before the check', '<img src="&#104;ttps&colon;&sol;&sol;evil.example/x.png" alt=""><img src="&sol;&bsol;evil.example/x.png" alt="">', [['unsafe_url', 1], ['unsafe_url', 1]]),
        c('R1: an entity cut at the end of a branch', '<p>{{#if on}}&#{{/if}}60;</p>', [['entity_split', 1]]),
    ];
}

export function templateRenderCases(): TemplateRenderCase[] {
    const env = { media: { m1: { url: '/media/m1/a.jpg', alt: 'A "quoted" <alt>' } }, assets: { 'assets/x.svg': '/assets/theme.0123456789ab.svg' }, children: '<i>kids</i>' };
    const c = (name: string, template: string, settings: Record<string, unknown>, output: string, preview = false): TemplateRenderCase => ({ name, fields: TEMPLATE_FIELDS, container: true, template, settings, preview, env, output });
    const evil = '<script>alert(1)</script>"\'&{{x}}';
    return [
        c('text is escaped', '<p title="{{title}}">{{title}}|{{note}}</p>', { title: evil, note: evil }, '<p title="&lt;script&gt;alert(1)&lt;/script&gt;&quot;&#39;&amp;{{x}}">&lt;script&gt;alert(1)&lt;/script&gt;&quot;&#39;&amp;{{x}}|&lt;script&gt;alert(1)&lt;/script&gt;&quot;&#39;&amp;{{x}}</p>'),
        c('numbers and selects', '{{count}}|{{tone}}', { count: 3.5, tone: 'b' }, '3.5|b'),
        c('a select outside its options falls back to the default', '{{tone}}', { tone: '<x>' }, 'a'),
        c('missing values are empty', '[{{title}}][{{count}}]', {}, '[][]'),
        c('link helper writes a checked address', '<a href="{{link cta}}">x</a>|<a href="{{link cta}}">y</a>', { cta: { type: 'url', url: 'https://a.b/?x="1"&y' } }, '<a href="https://a.b/?x=&quot;1&quot;&amp;y">x</a>|<a href="https://a.b/?x=&quot;1&quot;&amp;y">y</a>'),
        c('link helper refuses javascript', '<a href="{{link cta}}">x</a>', { cta: { type: 'url', url: 'javascript:alert(1)' } }, '<a href="">x</a>'),
        c('link to a page', '<a href="{{link cta}}">x</a>', { cta: { type: 'page', pageId: 'P2' } }, '<a href="/p/P2">x</a>'),
        c('media and its alt text', '<img src="{{media image}}" alt="{{media image "alt"}}">', { image: 'm1' }, '<img src="/media/m1/a.jpg" alt="A &quot;quoted&quot; &lt;alt&gt;">'),
        c('media that does not exist', '<img src="{{media image}}" alt="{{media image "alt"}}">', { image: 'gone' }, '<img src="" alt="">'),
        c('asset', '<img src="{{asset "assets/x.svg"}}" alt="">', {}, '<img src="/assets/theme.0123456789ab.svg" alt="">'),
        c('children', '<div>{{children}}</div>', {}, '<div><i>kids</i></div>'),
        c('if and else', '{{#if title}}T{{else}}no{{/if}}|{{#if on}}1{{/if}}|{{#if cta}}L{{else}}-{{/if}}|{{#if image}}I{{else}}-{{/if}}', {}, 'no||-|-'),
        c('if with values', '{{#if title}}T{{else}}no{{/if}}|{{#if on}}1{{/if}}|{{#if cta}}L{{else}}-{{/if}}|{{#if image}}I{{else}}-{{/if}}|{{#if count}}n{{/if}}', { title: 'x', on: true, cta: { type: 'url', url: '/a' }, image: 'm1', count: 0 }, 'T|1|L|I|n'),
        c('white space is not a value', '{{#if title}}x{{else}}empty{{/if}}', { title: '   ' }, 'empty'),
        c('each with @index', '{{#each items}}[{{@index}}:{{label}}{{#if href}}>{{/if}}]{{/each}}', { items: [{ label: 'a', href: { type: 'url', url: '/x' } }, { label: 'b<' }] }, '[0:a>][1:b&lt;]'),
        c('R10: a field cannot climb out of the fixed part of an address', '<img src="/x/{{title}}" alt=""><img src="/x/{{note}}" alt=""><a href="/x/{{count}}/{{title}}">a</a>', { title: '../../api/v1', note: '%2e%2E/api', count: 3 }, '<img src="#" alt=""><img src="#" alt=""><a href="#">a</a>'),
        c('R10: dots inside a name are fine', '<img src="/x/{{title}}" alt="">', { title: 'a..b/c.png' }, '<img src="/x/a..b/c.png" alt="">'),
        c('eq picks the branch (select)', '{{#if (eq tone "b")}}<b>B</b>{{else}}<i>not B</i>{{/if}}', { tone: 'b' }, '<b>B</b>'),
        c('eq picks the else branch', '{{#if (eq tone "b")}}<b>B</b>{{else}}<i>not B</i>{{/if}}', { tone: 'a' }, '<i>not B</i>'),
        c('eq uses the default of a select', '{{#if (eq tone "a")}}<b>A</b>{{/if}}', {}, '<b>A</b>'),
        c('eq on a number', '{{#if (eq count 3)}}<b>3</b>{{else}}<i>no</i>{{/if}}', { count: 3 }, '<b>3</b>'),
        c('eq on a number that differs', '{{#if (eq count 3)}}<b>3</b>{{else}}<i>no</i>{{/if}}', { count: 4 }, '<i>no</i>'),
        c('eq on text', '{{#if (eq title "x y")}}<b>1</b>{{else}}<i>0</i>{{/if}}', { title: 'x y' }, '<b>1</b>'),
        c('anchorRef writes #name', '<a href="{{target}}">x</a>', { target: 'about' }, '<a href="#about">x</a>'),
        c('anchorRef that is not a name writes #', '<a href="{{target}}">x</a>|<a href="{{target}}">y</a>', { target: 'x"><script>' }, '<a href="#">x</a>|<a href="#">y</a>'),
        c('anchorRef that is empty writes #', '<a href="{{target}}">x</a>', {}, '<a href="#">x</a>'),
        c('no private marker leaks', '{{title}}', { title: 'a\u0000b' }, 'a\u0000b'),
        c('preview: marker on an element with one field', '<h2>{{title}}</h2><p>{{title}} more</p><p>{{note}}</p><p class="x" >{{note}}</p><b>{{count}}</b>', { title: 'T', note: 'N', count: 1 }, '<h2 data-qs-field="title">T</h2><p>T more</p><p data-qs-field="note">N</p><p class="x"  data-qs-field="note">N</p><b>1</b>', true),
        c('no marker outside the preview', '<h2>{{title}}</h2>', { title: 'T' }, '<h2>T</h2>'),
    ];
}

// ------------------------------------------------------------------ stylesheets

export interface CssCase {
    name: string;
    css: string;
    baseDir: string;
    /** Package files; a `url()` to one is rewritten to `/built/<path>`. */
    files: string[];
    errors: string[];
    /** Present for valid stylesheets: the exact output. */
    output?: string;
}

export function cssCases(): CssCase[] {
    const files = ['assets/x.svg', 'assets/img/y.png', 'fonts/f.woff2'];
    const bad = (name: string, css: string, ...errors: string[]): CssCase => ({ name, css, baseDir: 'css', files, errors });
    const ok = (name: string, css: string, output: string, baseDir = 'css'): CssCase => ({ name, css, baseDir, files, errors: [], output });
    return [
        ok('plain css is kept', '.a{color:#fff;margin:-1.5rem 0}@media (max-width:600px){.b>.c{width:calc(100% - 2px)}}', '.a{color:#fff;margin:-1.5rem 0}@media (max-width:600px){.b>.c{width:calc(100% - 2px)}}'),
        ok('a package url is rewritten', '.a{background:url(../assets/x.svg) no-repeat}', '.a{background:url("/built/assets/x.svg") no-repeat}'),
        ok('a quoted url with spaces', '.a{background:url( "../assets/img/y.png" )}', '.a{background:url("/built/assets/img/y.png")}'),
        ok('a url with a fragment', '.a{background:url(../assets/x.svg#top)}', '.a{background:url("/built/assets/x.svg#top")}'),
        ok('a font', '@font-face{font-family:"F";src:url(../fonts/f.woff2) format("woff2")}', '@font-face{font-family:"F";src:url("/built/fonts/f.woff2") format("woff2")}'),
        ok('a url relative to another folder', '.a{background:url(../../assets/x.svg)}', '.a{background:url("/built/assets/x.svg")}', 'css/deep'),
        ok('a fragment of the page', '.a{filter:url(#blur)}', '.a{filter:url("#blur")}'),
        ok('comments become /**/', '/* hi */.a{color:red/* x */}', '/**/.a{color:red/**/}'),
        ok('a < inside a string is escaped', '.a::after{content:"</style>"}', '.a::after{content:"\\3c /style>"}'),
        ok('every character that is not a letter, digit, - or _ in a name is written as a hex escape', '.md\\:flex{color:red}', '.md\\3a flex{color:red}'),
        ok('an escaped < or > in a name is hex: the output never holds <', '.a\\3c/style\\3e{color:red}', '.a\\3c /style\\3e {color:red}'),
        ok('an escaped <!-- in a name', '.a\\3c!--{color:red}', '.a\\3c !--{color:red}'),
        ok('a backslash-escaped < in a name', '.a\\<b>.c{color:red}', '.a\\3c b>.c{color:red}'),
        ok('an escaped & in an id', '#a\\&b{color:red}', '#a\\26 b{color:red}'),
        ok('brackets inside strings and comments are not counted', '.a::after{content:"}{)(";}/* { */', '.a::after{content:"}{)(";}/**/'),
        bad('a block that is never closed', '@media print{.a{color:red}', 'css_unbalanced'),
        bad('a block closed too often', '.a{color:red}}', 'css_unbalanced'),
        bad('a parenthesis that is never closed', '.a{width:calc(1px + 2px}', 'css_unbalanced'),
        bad('a bracket closed by a brace', '.a[href}{color:red}', 'css_unbalanced'),
        bad('a stray )', '.a{color:red)}', 'css_unbalanced'),
        bad('@import', '@import url(a.css);', 'css_import', 'css_url_external'),
        bad('R8: a stylesheet that ends in an at-rule prelude', '.a{b:c}\n@media print', 'css_unfinished'),
        bad('R8: a stylesheet that ends in a selector', '.a{b:c}\n.b', 'css_unfinished'),
        bad('R8: a stylesheet that ends in a comment after a prelude', '.a{b:c}@media print /* x */', 'css_unfinished'),
        ok('R8: a stylesheet that ends with a rule, white space and comments', '.a{b:c}\n/* end */\n', '.a{b:c}\n/**/\n'),
        ok('R8: a stylesheet that ends with a statement', '@charset "utf-8";', '@charset "utf-8";'),
        ok('R8: an empty stylesheet and one with only a comment', '/* nothing */', '/**/'),
        bad('N4: a stylesheet that ends in a selector and ;', 'a{b:c}\nhtml body;', 'css_unfinished'),
        bad('N4: a short selector and ;', 'a{b:c}\nb;', 'css_unfinished'),
        bad('N4: a rule, then a selector and ; with no space', 'a{b:c} a{b:c}x;', 'css_unfinished'),
        bad('N4: a lone ;', ';', 'css_unfinished'),
        bad('N4: a ; after a rule starts a prelude', 'a{b:c};', 'css_unfinished'),
        bad('N4: a selector list at the end', 'a{b:c} .x, .y', 'css_unfinished'),
        ok('N4: an at-rule statement after a rule', 'a{b:c}\n@layer x;\n/* c */', 'a{b:c}\n@layer x;\n/**/'),
        bad('@import in capitals', '@IMPORT "a";', 'css_import'),
        bad('@import written with a hex escape', '@\\69mport "a";', 'css_import'),
        bad('@import written with a long hex escape', '@\\000069mport "a";', 'css_import'),
        bad('url to another site', '.a{background:url(https://evil.example/x.png)}', 'css_url_external'),
        bad('url in quotes to another site', '.a{background:url("//evil.example/x.png")}', 'css_url_external'),
        bad('url with an absolute path', '.a{background:url(/assets/x.svg)}', 'css_url_external'),
        bad('javascript url', '.a{background:url(javascript:alert(1))}', 'css_bad_url'),
        bad('javascript url with a line break', '.a{background:url("jav\\a ascript:alert(1)")}', 'css_url_external'),
        bad('data url that is not an image', '.a{background:url(data:text/html;base64,AAAA)}', 'css_url_external'),
        bad('url that leaves the package', '.a{background:url(../../outside.png)}', 'css_url_external'),
        bad('url with a query', '.a{background:url(../assets/x.svg?v=1)}', 'css_url_external'),
        bad('url to a stylesheet', '.a{background:url(../css/other.css)}', 'css_url_external'),
        bad('url to a file the package does not have', '.a{background:url(../assets/none.png)}', 'css_url_missing'),
        bad('url written with an escape', '.a{background:u\\72l(https://evil.example/x)}', 'css_url_external'),
        bad('url in capitals', '.a{background:URL(https://evil.example/x)}', 'css_url_external'),
        bad('comment inside url()', '.a{background:url(/* c */https://evil.example/x)}', 'css_bad_url'),
        bad('comment before the quote of a url', '.a{background:url(/*c*/ "https://evil.example/x")}', 'css_bad_url'),
        bad('url with two strings', '.a{background:url("../assets/x.svg" "y")}', 'css_bad_url'),
        bad('url with a quote inside', '.a{background:url(a"b)}', 'css_bad_url'),
        bad('image-set', '.a{background:image-set("https://evil.example/x.png" 1x)}', 'css_forbidden_function'),
        bad('src()', '.a{background:src("https://evil.example/x")}', 'css_forbidden_function'),
        bad('attr() as an address', '.a{content:attr(data-x url)}', 'css_forbidden_function'),
        bad('expression', '.a{width:expression(alert(1))}', 'css_expression'),
        bad('expression written with an escape', '.a{width:expr\\65 ssion(alert(1))}', 'css_expression'),
        bad('behavior', '.a{behavior:url(x.htc)}', 'css_behavior', 'css_url_external'),
        bad('-moz-binding', '.a{-moz-binding:url(x.xml#y)}', 'css_behavior', 'css_url_external'),
        bad('string that never ends', '.a{content:"abc;color:red}', 'css_unterminated_string'),
        bad('comment that never ends', '.a{color:red}/* @import "x";', 'css_unterminated_comment'),
        bad('a < outside a string', '.a<b{color:red}', 'css_invalid_character'),
        bad('html comment markers', '<!-- .a{color:red} -->', 'css_invalid_character'),
    ];
}

// ------------------------------------------------------------------ script forms

export interface ScriptFormCase {
    name: string;
    html: string;
    /** The addresses of the scripts of the version the page was built with. */
    allowed: string[];
    /** What the site plans for this page (`siteBuiltPlan`): the exact site-script tags per placement and the paths a form may post to; default none. */
    plan?: { head: string[]; bodyEnd: string[]; forms: string[] };
    ok: boolean;
    code?: string;
    /** For an accepted page: the allowed scripts it links, in the order of the page. */
    scripts?: string[];
}

export function scriptFormCases(): ScriptFormCase[] {
    const T = '/site/assets/theme.0123456789abcdef0123.js';
    const P = '/site/assets/pack.shop.abcdefabcdefabcdefab.js';
    const page = (head: string, body = '<p>hi</p>'): string => `<!doctype html><html><head><title>x</title>${head}</head><body>${body}</body></html>`;
    const tag = (a: string): string => `<script src="${a}" defer></script>`;
    const PLAIN = '<script src="https://widget.example.com/w.js"></script>';
    const ok = (name: string, html: string, allowed: string[], scripts: string[] = []): ScriptFormCase => ({ name, html, allowed, ok: true, scripts });
    const no = (name: string, html: string, allowed: string[], code = 'script_not_allowed'): ScriptFormCase => ({ name, html, allowed, ok: false, code });
    const markup = (name: string, html: string, allowed: string[] = [], forms: string[] = []): ScriptFormCase => ({ ...no(name, html, allowed, 'markup_not_allowed'), ...(forms.length > 0 ? { plan: { head: [], bodyEnd: [], forms } } : {}) });
    const okForms = (name: string, forms: string[], html: string, allowed: string[]): ScriptFormCase => ({ ...ok(name, html, allowed), plan: { head: [], bodyEnd: [], forms } });
    return [
        {
            name: 'A1: a form that posts to a path of the server',
            html: page('', '<form class="qs-action" method="post" action="/api/qd/site/public/sites/S1/actions/a1"><button type="submit">x</button></form>'),
            allowed: [],
            plan: { head: [], bodyEnd: [], forms: ['/api/qd/site/public/sites/S1/actions/a1'] },
            ok: true,
            scripts: [],
        },
        { name: 'A1: a form without a method', html: page('', '<form action="/x"></form>'), allowed: [], ok: false, code: 'markup_not_allowed' },
        { name: 'A1: a form that gets', html: page('', '<form method="get" action="/x"></form>'), allowed: [], ok: false, code: 'markup_not_allowed' },
        { name: 'A1: a form without an action', html: page('', '<form method="post"></form>'), allowed: [], ok: false, code: 'markup_not_allowed' },
        { name: 'A1: a form to another site', html: page('', '<form method="post" action="https://evil.example/"></form>'), allowed: [], ok: false, code: 'markup_not_allowed' },
        { name: 'A1: a form to a protocol relative address', html: page('', '<form method="post" action="//evil.example/"></form>'), allowed: [], ok: false, code: 'markup_not_allowed' },
        { name: 'A1: a formaction to another site', html: page('', '<form method="post" action="/x"><button formaction="https://evil.example/">x</button></form>'), allowed: [], ok: false, code: 'markup_not_allowed' },
        {
            name: 'A1: the forms script of the engine, a site script address',
            html: page('<script src="/site/assets/site.0123456789abcdef0123.js" defer></script>'),
            allowed: [],
            plan: { head: ['<script src="/site/assets/site.0123456789abcdef0123.js" defer></script>'], bodyEnd: [], forms: [] },
            ok: true,
            scripts: ['/site/assets/site.0123456789abcdef0123.js'],
        },
        {
            name: 'S1: an absolute address is refused for a theme or pack script',
            html: page('<script src="https://widget.example.com/w.js" defer></script>'),
            allowed: ['https://widget.example.com/w.js'],
            ok: false,
            code: 'invalid_script_address',
        },
        {
            name: 'S1: a site script that the list does not name',
            html: page('<script src="https://widget.example.com/w.js"></script>'),
            allowed: [],
            plan: { head: ['<script src="https://other.example.com/o.js"></script>'], bodyEnd: [], forms: [] },
            ok: false,
            code: 'script_not_allowed',
        },
        {
            name: 'S1: a site script with attributes, after the theme script',
            html: page(tag(T) + '\n<script src="https://widget.example.com/w.js" async crossorigin="anonymous" integrity="sha384-' + 'A'.repeat(64) + '" data-k="a&amp;b"></script>'),
            allowed: [T],
            plan: { head: ['<script src="https://widget.example.com/w.js" async crossorigin="anonymous" integrity="sha384-' + 'A'.repeat(64) + '" data-k="a&amp;b"></script>'], bodyEnd: [], forms: [] },
            ok: true,
            scripts: [T, 'https://widget.example.com/w.js'],
        },
        {
            name: 'S1: a site file script',
            html: page('', '<p>hi</p><script src="/site/assets/site.0123456789abcdef0123.js"></script>'),
            allowed: [],
            plan: { head: [], bodyEnd: ['<script src="/site/assets/site.0123456789abcdef0123.js"></script>'], forms: [] },
            ok: true,
            scripts: ['/site/assets/site.0123456789abcdef0123.js'],
        },
        {
            name: 'S1: a site script with inline code',
            html: page('<script src="https://widget.example.com/w.js">alert(1)</script>'),
            allowed: [],
            plan: { head: [PLAIN], bodyEnd: [], forms: [] },
            ok: false,
            code: 'script_not_allowed',
        },
        {
            name: 'S1: a site script with an event handler',
            html: page('<script src="https://widget.example.com/w.js" onload="x()"></script>'),
            allowed: [],
            plan: { head: [PLAIN], bodyEnd: [], forms: [] },
            ok: false,
            code: 'script_not_allowed',
        },
        {
            name: 'S1: a site script with an attribute that is not on the list',
            html: page('<script src="https://widget.example.com/w.js" nonce="a"></script>'),
            allowed: [],
            plan: { head: [PLAIN], bodyEnd: [], forms: [] },
            ok: false,
            code: 'script_not_allowed',
        },
        {
            name: 'S1: a consent script',
            html: page('<script type="text/plain" data-qs-consent="analytics" data-src="https://widget.example.com/w.js" async></script>'),
            allowed: [],
            plan: { head: ['<script type="text/plain" data-qs-consent="analytics" data-src="https://widget.example.com/w.js" async></script>'], bodyEnd: [], forms: [] },
            ok: true,
            scripts: ['https://widget.example.com/w.js'],
        },
        {
            name: 'S1: a consent script with a category that does not exist',
            html: page('<script type="text/plain" data-qs-consent="ads" data-src="https://widget.example.com/w.js"></script>'),
            allowed: [],
            plan: { head: [PLAIN], bodyEnd: [], forms: [] },
            ok: false,
            code: 'script_not_allowed',
        },
        {
            name: 'S1: a consent script that also has a src',
            html: page('<script type="text/plain" data-qs-consent="analytics" src="https://widget.example.com/w.js"></script>'),
            allowed: [],
            plan: { head: [PLAIN], bodyEnd: [], forms: [] },
            ok: false,
            code: 'script_not_allowed',
        },
        {
            name: 'S1: attributionsrc, ping and a wide referrerpolicy are never in a built page',
            html: page('', '<a href="/x" attributionsrc>x</a>'),
            allowed: [],
            ok: false,
            code: 'markup_not_allowed',
        },
        markup('N3: attributionsrc on an img', page('', '<img src="/a.png" alt="" attributionsrc="https://evil.example/x">')),
        markup('N3: attributionsrc without a value', page('', '<a href="/x" attributionsrc>x</a>')),
        markup('N3: ping', page('', '<a href="/x" ping="https://evil.example/p">x</a>')),
        markup('N3: imagesrcset on a preload link', page('<link rel="preload" as="image" imagesrcset="https://evil.example/a.png 1x">')),
        markup('N3: referrerpolicy unsafe-url', page('', '<a href="/x" referrerpolicy="unsafe-url">x</a>')),
        markup('N3: referrerpolicy in capitals is read like the browser does', page('', '<a href="/x" referrerpolicy="UNSAFE-URL">x</a>')),
        markup('N3: crossorigin use-credentials', page('', '<img src="/a.png" crossorigin="use-credentials" alt="">')),
        ok('N3: referrerpolicy that narrows and crossorigin anonymous', page('', '<a href="/x" referrerpolicy="no-referrer">x</a><img src="/a.png" crossorigin="anonymous" alt=""><img src="/b.png" crossorigin alt="">'), []),
        ok('no script at all', page(''), []),
        ok('the theme script', page(tag(T)), [T], [T]),
        ok('the theme script and a pack script', page(tag(T) + '\n' + tag(P)), [T, P], [T, P]),
        ok('the order of the allowed addresses does not matter', page(tag(T) + '\n' + tag(P)), [P, T], [T, P]),
        ok('the same script twice is listed twice', page(tag(T) + tag(T)), [T], [T, T]),
        ok('an allowed script that the page does not link', page(''), [T]),
        ok('capitals in the tag and its attributes are folded', page(`<SCRIPT SRC="${T}" DEFER></SCRIPT>`), [T], [T]),
        ok('single quotes and defer first', page(`<script defer src='${T}'></script>`), [T], [T]),
        ok('defer with an empty value', page(`<script src="${T}" defer=""></script>`), [T], [T]),
        ok('the word script in text is not a tag', page('', '<p>write &lt;script&gt; to ...</p>'), []),
        ok('a handler-like word in text and in a quoted value', page('', '<p title="onclick=x" class="onload">onerror=1 javascript:x</p>'), []),
        okForms('a link, an image and a form with plain addresses', ['/x'], page('<link rel="stylesheet" href="/site/assets/site.0123456789ab.css">', '<a href="/a?b=1&amp;c=2">x</a><img src="data:image/png;base64,AAAA" alt=""><form method="post" action="/x"></form><link rel="preload" as="style" href="/x.css">'), []),
        ok('meta charset, description and viewport', page('<meta charset="utf-8"><meta name="viewport" content="width=device-width"><meta name="description" content="a b">'), []),
        ok('a < in text that starts no tag', page('', '<p>1 < 2 and 3 <4 and <3 and <= </ x </3</p>'), []),
        ok('an unquoted attribute value', page('', '<p class=a data-x=1>x</p>'), []),
        // the re-review (R11): data:image/ only where a picture is loaded
        no('R11: a data:image address in a use', page('', '<svg><use href="data:image/svg+xml;base64,AAAA"></use></svg>'), []),
        no('R11: a data:image address in a link', page('', '<a href="data:image/svg+xml;base64,AAAA">x</a>'), []),
        no('R11: a data:image address in the poster of a video', page('', '<img src="/a.png"><video poster="data:image/png;base64,AAAA"></video>'), []),
        ok('R11: a data:image address in an img and in a source srcset', page('', '<img src="data:image/png;base64,AAAA" alt=""><picture><source srcset="data:image/png;base64,AAAA"></picture>'), []),
        // the review (M5)
        markup('M5: a script cut by another allowed tag, address order A B', page(`<script src="${T}" de<script src="${P}" defer></script>fer></script>`), [T, P]),
        markup('M5: the same page, address order B A', page(`<script src="${T}" de<script src="${P}" defer></script>fer></script>`), [P, T]),
        no('M5: an event handler', page('', '<img src="/a.png" onerror="alert(1)">'), []),
        no('M5: an event handler in capitals after a slash', page('', '<img/src="x"/OnError="alert(1)">'), []),
        no('M5: an unquoted event handler', page('', '<img src=x onerror=alert(1)>'), []),
        no('M5: an event handler on the body', `<body onload=x>`, []),
        no('M5: a javascript: address', page('', '<a href="javascript:alert(1)">x</a>'), []),
        no('M5: a javascript: address with a tab reference', page('', '<a href="java&#9;script:alert(1)">x</a>'), []),
        no('M5: a javascript: address with new line and a hex reference', page('', '<a href="&#x6A;ava&NewLine;script:alert(1)">x</a>'), []),
        no('C1: zero-padded decimal reference (10 digits) to j', page('', '<a href="&#0000000106;avascript:alert(1)">x</a>'), []),
        no('C1: zero-padded decimal reference (5 digits) to j', page('', '<a href="&#00106;avascript:alert(1)">x</a>'), []),
        no('C1: zero-padded hex reference to j', page('', '<a href="&#x000006A;avascript:alert(1)">x</a>'), []),
        no('C1: hex reference with a capital X to j', page('', '<a href="&#X6a;avascript:alert(1)">x</a>'), []),
        no('C1: decimal reference without ; to j', page('', '<a href="&#106avascript:alert(1)">x</a>'), []),
        no('C1: hex reference with ; to j', page('', '<a href="&#x6A;avascript:alert(1)">x</a>'), []),
        no('C1: reference to a letter inside the scheme', page('', '<a href="jav&#0000097;script:alert(1)">x</a>'), []),
        no('C1: tab reference inside the scheme', page('', '<a href="java&#x0009;script:alert(1)">x</a>'), []),
        no('C1: new line reference inside the scheme', page('', '<a href="java&#10;script:alert(1)">x</a>'), []),
        no('C1: zero-padded reference to j in a form action', page('', '<form method="post" action="&#0000000106;avascript:alert(1)"></form>'), []),
        ok('C2: hex digits that run on into the letters: &#x6Aa is U+06AA, not j', page('', '<a href="&#x6Aavascript:alert(1)">x</a>'), []),
        ok('C2: a null reference is U+FFFD, a relative address', page('', '<a href="&#0;javascript:alert(1)">x</a>'), []),
        ok('C2: a reference above 10FFFF and a surrogate are U+FFFD', page('', '<a href="&#x110000;javascript:alert(1)">x</a><a href="&#xD800;javascript:alert(1)">x</a>'), []),
        ok('C2: zero-padded reference to h, then https', page('', '<a href="&#0000000104;ttps://example.com/">x</a>'), []),
        no('M5: a javascript: address after spaces and control characters', page('', '<a href=" \u0001javascript:alert(1)">x</a>'), []),
        no('M5: a vbscript: address', page('', '<a href="VBScript:x">x</a>'), []),
        no('M5: a data page', page('', '<a href="data:text/html;base64,PGI+eDwvYj4=">x</a>'), []),
        markup('M5: a data page in an iframe is refused as an iframe', page('', '<iframe src="data:text/html,x"></iframe>')),
        markup('M5: an iframe to another site', page('', '<iframe src="https://evil.example/embed/aaaaaaaaaaa"></iframe>')),
        markup('M5: an iframe that only starts like the embed', page('', '<iframe src="https://www.youtube-nocookie.com/embed/aaaaaaaaaaa/../../x"></iframe>')),
        markup('M5: an iframe without a src', page('', '<iframe></iframe>')),
        no('M5: an iframe to the embed with a handler', page('', '<iframe src="https://www.youtube-nocookie.com/embed/aaaaaaaaaaa" onload="x()"></iframe>'), []),
        markup('M5: an iframe to the embed with srcdoc', page('', '<iframe src="https://www.youtube-nocookie.com/embed/aaaaaaaaaaa" srcdoc="x"></iframe>')),
        ok('the embed the video block writes', page('', '<figure><div class="qs-video-frame"><iframe src="https://www.youtube-nocookie.com/embed/dQw4w9WgXcQ" title="a &amp; b" loading="lazy" referrerpolicy="strict-origin-when-cross-origin" allowfullscreen></iframe></div></figure><iframe src="https://player.vimeo.com/video/12345"></iframe>'), []),
        no('M5: a javascript: srcset candidate', page('', '<img srcset="/a.png 1x, javascript:alert(1) 2x" alt="">'), []),
        no('M5: a javascript: action', page('', '<form action="javascript:alert(1)"></form>'), []),
        no('M5: an xlink:href in svg', page('', '<svg><a xlink:href="javascript:alert(1)"><text>x</text></a></svg>'), []),
        markup('M5: base', page('<base href="https://evil.example/">')),
        markup('M5: meta http-equiv refresh', page('<meta http-equiv="refresh" content="0;url=javascript:x">')),
        markup('M5: iframe with srcdoc', page('', '<iframe srcdoc="&lt;script&gt;alert(1)&lt;/script&gt;"></iframe>')),
        markup('M5: object', page('', '<object data="/x"></object>')),
        markup('M5: embed', page('', '<embed src="/x">')),
        markup('M5: link rel modulepreload', page('<link rel="modulepreload" href="/x.js">')),
        markup('M5: link rel import', page('<link rel="import" href="/x.html">')),
        markup('M5: link rel preload as script', page('<link rel="Preload" as="SCRIPT" href="/x.js">')),
        markup('M5: link rel with several tokens', page('<link rel="stylesheet  modulepreload" href="/x.js">')),
        markup('M5: svg animation sets a href', page('', '<svg><a><set attributeName="href" to="javascript:alert(1)"/></a></svg>')),
        markup('M5: srcdoc on any element', page('', '<div srcdoc="x"></div>')),
        markup('M5: noscript', page('', '<noscript><p title="</noscript><script>alert(1)</script>"></noscript>')),
        no('M5: a script hidden in a comment-like text is still seen', page('<!-- <script>alert(1)</script> -->'), []),
        no('M5: a script after a comment that ends with --!>', page('<!-- x --!><script>alert(1)</script>'), []),
        no('M5: a script after <![CDATA[', page('<svg><![CDATA[ <!-- ]]><script>alert(1)</script>'), []),
        no('M5: a script after a raw text close', page('<style><a title="</style><script>alert(1)</script>"></style>'), [], 'markup_not_allowed'),
        no('M5: a script inside svg', page('', '<svg><script>alert(1)</script></svg>'), []),
        no('M5: a script inside title in svg', page('', '<svg><title><script>alert(1)</script></title></svg>'), []),
        // the form of the script tag
        no('a script nobody allowed', page(tag(T)), []),
        no('a script of another hash', page(tag('/site/assets/theme.ffffffffffffffffffff.js')), [T]),
        no('a script with the old 12 character hash', page(tag('/site/assets/theme.0123456789ab.js')), [T]),
        no('an inline script', page('<script>alert(1)</script>'), [T]),
        no('an inline script next to the right one', page(tag(T) + '<script>alert(1)</script>'), [T]),
        no('async instead of defer', page(`<script src="${T}" async></script>`), [T]),
        no('no defer: the form has it', page(`<script src="${T}"></script>`), [T]),
        no('another attribute', page(`<script src="${T}" defer onload="x()"></script>`), [T]),
        no('type module', page(`<script type="module" src="${T}" defer></script>`), [T]),
        no('defer with a value', page(`<script src="${T}" defer="defer"></script>`), [T]),
        no('src twice', page(`<script src="${T}" src="${T}" defer></script>`), [T]),
        no('a slash in the tag', page(`<script/src="${T}" defer></script>`), [T]),
        no('self-closing', page(`<script src="${T}" defer/>`), [T]),
        no('a space before the end tag is more than the form', page(`<script src="${T}" defer> </script>`), [T]),
        no('a script from another site', page('<script src="https://evil.example/x.js" defer></script>'), [T]),
        no('a script at another path', page('<script src="/site/api/x.js" defer></script>'), [T]),
        no('a script address written with a reference', page(`<script src="/site/assets/theme.0123456789abcdef0123.js&#x3f;x" defer></script>`), [T]),
        no('a script inside the body', page('', `<p>x</p><script>alert(1)</script>`), []),
        no('a script that is not closed', page('<script src="' + T + '" defer>'), [T]),
        no('a closing tag alone', page('</script>'), []),
        no('a closing tag alone in capitals', page('</SCRIPT >'), []),
        markup('a tag that never ends', '<p>x</p><a href="x'),
        markup('a tag with a name that is not plain', '<img src="a.png" "onerror"=x>'),
        markup('a quote in an unquoted value', '<img src=a"b>'),
        markup('a < in a value', '<a title="<b>">x</a>'),
        { name: 'an allowed address that is not a script address', html: page(''), allowed: ['/site/x.js'], ok: false, code: 'invalid_script_address' },
        { name: 'an allowed address with a quote in it', html: page(''), allowed: ['/site/assets/theme.0123456789abcdef0123.js" onload="x'], ok: false, code: 'invalid_script_address' },
        { name: 'an allowed address with the old 12 character hash', html: page(''), allowed: ['/site/assets/theme.0123456789ab.js'], ok: false, code: 'invalid_script_address' },
        { name: 'an allowed address of a pack in the old form', html: page(''), allowed: ['/site/assets/pack-shop.abcdefabcdefabcdefab.js'], ok: false, code: 'invalid_script_address' },
        ...planCases(),
    ];
    function planCases(): ScriptFormCase[] {
        const W = 'https://cdn.example.com/widget.js';
        const F = 'https://free.example.com/f.js';
        const FILE = '/assets/site.0123456789abcdef0123.js';
        const CONSENT = '/assets/site.fedcba9876543210fedc.js';
        const FORMS = '/assets/site.aaaaaaaaaaaaaaaaaaaa.js';
        const gated = `<script type="text/plain" data-qs-consent="marketing" data-src="${W}" integrity="sha384-${'A'.repeat(64)}" crossorigin="anonymous"></script>`;
        const free = `<script src="${F}" async></script>`;
        const file = `<script src="${FILE}"></script>`;
        const banner = `<script src="${CONSENT}" defer data-qs-text="This site uses scripts. Do you accept them?" data-qs-accept="Accept" data-qs-reject="Reject"></script>`;
        const formsTag = `<script src="${FORMS}" defer></script>`;
        const plan = { head: [gated, free], bodyEnd: [formsTag, file, banner], forms: ['/api/qd/site/public/sites/S1/actions/a1', '/api/qd/site/public/sites/S1/forms/f'] };
        const body = (...tags: string[]): string => page('', '<p>x</p>' + tags.join('\n'));
        const planned = (name: string, html: string, ok: boolean, scripts: string[] = [], code = 'script_not_allowed'): ScriptFormCase => ({ name: 'M1: ' + name, html, allowed: [], plan, ok, ...(ok ? { scripts } : { code }) });
        const form = (extra: string, inner = ''): string => `<form method="post" action="/api/qd/site/public/sites/S1/actions/a1"${extra}>${inner}</form>`;
        const m2 = (name: string, html: string, okay = false): ScriptFormCase => ({ name: 'M2: ' + name, html, allowed: [], plan, ok: okay, ...(okay ? { scripts: [] } : { code: 'markup_not_allowed' }) });
        return [
            planned('every planned tag, each in its placement', page(gated + '\n' + free, '<p>x</p>' + formsTag + file + banner), true, [W, F, FORMS, FILE, CONSENT]),
            planned('a planned tag is optional', page(free), true, [F]),
            planned('the order of the tags does not matter', page(free + gated), true, [F, W]),
            planned('the gated script as a plain script', page(`<script src="${W}"></script>`), false),
            planned('the gated script with another category', page(gated.replace('marketing', 'analytics')), false),
            planned('the gated script without its integrity', page(gated.replace(/ integrity="[^"]*"/, '')), false),
            planned('the banner with another text', body(banner.replace('This site uses scripts. Do you accept them?', 'We use no cookies, press OK')), false),
            planned('a head tag in the body', body(free), false),
            planned('a body tag in the head', page(file), false),
            planned('a planned tag twice', page(free + free), false),
            planned('a planned tag in the head and in the body', page(free, free), false),
            planned('a tag that differs by case', page(free.toUpperCase()), false),
            planned('a tag with single quotes', page(free.replace(/"/g, "'")), false),
            planned('a tag with attributes in another order', page(free.replace('src="' + F + '" async', 'async src="' + F + '"')), false),
            planned('a tag with a space more', page(free.replace('<script ', '<script  ')), false),
            planned('a tag with the end tag in capitals', page(free.replace('</script>', '</SCRIPT>')), false),
            planned('a planned tag with something between the tags', page(free.replace('></script>', '>x</script>')), false),
            planned('a site tag that the plan of this page does not name', page(`<script src="${FILE.replace('0123', '9999')}"></script>`), false),
            { name: 'M1: no plan: no site script', html: page(free), allowed: [], ok: false, code: 'script_not_allowed' },
            { name: 'M1: no plan: a page without a site script', html: page(''), allowed: [], ok: true, scripts: [] },
            m2('an action of the site', body(form(' class="qs-action"')), true),
            m2('a form of the site', body('<form class="qs-form-el" method="post" action="/api/qd/site/public/sites/S1/forms/f"></form>'), true),
            m2('a path of the server that is not the site\'s', body('<form method="post" action="/api/v1/qd/tokens"></form>')),
            m2('an action of another site', body('<form method="post" action="/api/qd/site/public/sites/OTHER/actions/a1"></form>')),
            m2('a method that is not exactly post', body(form('').replace('method="post"', 'method="POST"'))),
            m2('enctype', body(form(' enctype="text/plain"'))),
            m2('enctype with the default', body(form(' enctype="application/x-www-form-urlencoded"'))),
            m2('target on a form', body(form(' target="_blank"'))),
            m2('formaction on a button', body(form('', '<button formaction="/api/qd/site/public/sites/S1/actions/a1">x</button>'))),
            m2('formenctype on a button', body(form('', '<button formenctype="text/plain">x</button>'))),
            m2('formmethod on a button', body(form('', '<button formmethod="get">x</button>'))),
            m2('formtarget on a button', body(form('', '<button formtarget="_blank">x</button>'))),
            m2('formnovalidate on a button', body(form('', '<button formnovalidate>x</button>'))),
            m2('a link with target _blank is not a form', body('<a href="/x" target="_blank" rel="noopener">x</a>'), true),
        ];
    }
}
