# @qodalis/site-engine

The rendering engine of the Qodalis site builder. A framework-free TypeScript library that validates block
documents and renders pages to static HTML and CSS. It runs in browsers and in Node: the library entry imports no
Node built-in and touches no DOM (only the `site-engine` command line uses Node). The one runtime dependency is
`markdown-it`.

- One implementation of every block: servers store and serve, the engine renders.
- Output is HTML first, **no JavaScript of its own** (`faq` and the phone menu use `<details>`, the form is a plain
  `<form method="post">`), no `style` attributes and no inline `<style>` in built pages. The engine emits only
  `<script src defer>` tags for the script files of a site theme and of block packs (see "Site themes"); a site
  without a theme or pack script has none and can be served with `script-src 'none'; style-src 'self'`, and one
  with them with `script-src 'self'`.
- Deterministic: the same bundle gives the same bytes; the order of object keys in the input does not matter.

```sh
npm install @qodalis/site-engine
```

## API

Everything is exported from the package root (ESM and CJS), plus `@qodalis/site-engine/catalog.json`.

```ts
import {
    ENGINE, ENGINE_VERSION,                         // 1, the package version
    catalog, templates, newBlock,                   // the block catalogue, page templates, a fresh block
    normalizeDocument, validateDocument,            // documents
    validateTheme, compileTheme, contrastRatio, defaultTheme,   // themes
    buildSite, renderPreview, renderPreviewBlock,   // rendering
    sha256Hex,                                      // pure-JS SHA-256 (also used for the stylesheet name)
} from '@qodalis/site-engine';

const doc = normalizeDocument(input, catalog);
const errors = validateDocument(doc, catalog, { mediaIds, formIds, pageIds });   // [] when valid

const { files, routes, warnings } = buildSite(bundle);   // every file of the site
const html = renderPreview(bundle, pageId);               // one document, stylesheet inline, data-block-id on blocks
```

| Function | |
|---|---|
| `normalizeDocument(doc, catalog)` | Copy without settings keys the catalogue does not define (also inside list rows) and without NUL characters. Applies nothing else. |
| `validateDocument(doc, catalog, refs?)` | `ValidationError[]`: `{ path, blockId?, code, message }`. `refs` (`{ mediaIds, formIds, pageIds }`, arrays or sets) switches on the `unknown_*` checks. |
| `validateTheme(tokens)` | `ValidationError[]` for `ThemeTokens`. |
| `compileTheme(tokens)` | The `:root` custom properties (and the `prefers-color-scheme: dark` set when `scheme` and `darkMode` are `auto`) as CSS; with `scheme: 'dark'` `darkColors` is the only set and `color-scheme` is `dark`. |
| `contrastRatio(a, b)` | WCAG contrast ratio of two `#rgb` / `#rrggbb` colors (1 for an invalid color). |
| `buildSite(bundle)` | `{ files: SiteFile[]; routes; warnings }`. Throws an `Error` for an unusable bundle (see below). |
| `renderPreview(bundle, pageId)` | One HTML document for the page. Every block has an element with `data-block-id`: a block that renders nothing in a build (a missing form or image, an unknown type) shows a small placeholder saying what is missing ("Form: choose a form"). Throws when the page is not in the bundle. |
| `renderPreviewBlock(bundle, pageId, blockId, options?)` | The HTML of one block's root element, **equal to the element `renderPreview` has for it** (the page is rendered the same way and the block is cut out, so `loading` attributes and filled data regions agree). `options` are those of `renderPreview` plus `partId`: the block is in the document of that part (a header, footer or shared part), not in the page's (ids may repeat between a page and its parts). Throws when the page or the block does not exist. |
| `newBlock(type)` | `{ id, type, settings: <catalogue defaults>, children?: [] }` with a fresh id. |
| `templates` | `blank`, `landing`, `about`, `pricing`, `contact`, `faq`: `{ id, name, description, document }`. All are valid. |

### The site bundle and the build

`buildSite` takes a `SiteBundle` (see `src/types.ts`: `site`, `pages`, `menus`, `forms`, `media`) and returns files
keyed by URL path below the site's base:

| path | content type | |
|---|---|---|
| each page's `path` (`/`, `/about`, ...) | `text/html` | sorted by path |
| `/404` | `text/html`, `status: 404` | built-in "page not found" page with the site's header and footer |
| `/sitemap.xml` | `application/xml` | pages with `inSitemap` and without `noindex`; only when `baseUrl` is set (else a warning) |
| `/robots.txt` | `text/plain` | `Disallow: /` when the site is not indexable, else `Allow: /`; a `Sitemap:` line when `baseUrl` is set |
| `/assets/site.<hash>.css` | `text/css` | theme, base styles and the styles of the block types the site uses; `<hash>` = first 12 hex of its SHA-256 |

Pages link the stylesheet as `basePath + /assets/site.<hash>.css`. `warnings` lists everything the renderer
skipped (a link to a page that is not in the bundle, a missing media id, an unknown block, validation problems of a
document...), without repeats. `routes` is `[{ pageId, path }]` sorted by path.

Rendering rules in short: every text value is HTML-escaped; markdown goes through `markdown-it` with `html: false`,
without images, headings shifted one level down (one `h1` per page), and the link rule below; external links get
`rel="noopener"`; `page` links resolve to the page's path (the home page, `/`, to `basePath` or `/`) with `basePath`
in front, root-relative URLs get `basePath` in front; images carry `width`, `height`, `loading="lazy"`, the first
image of a page is `loading="eager" fetchpriority="high"`; videos are embedded only for YouTube
(`youtube-nocookie.com/embed/<id>`) and Vimeo (`player.vimeo.com/video/<id>`), anything else is a link; the form block
posts to the bundle form's `action` with a honeypot `website`, hidden `_page` (the page path) and `_block` (the block
id), and `<blockId>-sent` / `<blockId>-error` messages shown with `:target`.

### Incomplete bundles

`buildSite` and `renderPreview` accept an incomplete bundle: a missing or partial `site.theme` falls back to
`defaultTheme` token by token (own properties only; a number outside its range is clamped), missing `media`, `menus`
and `forms` are empty, missing texts are `''`. They throw an `Error` with a clear message when the bundle is
unusable: not an object, `engine !== 1`, no `site` object, no `pages` list, or a `basePath` that does not match
`^(/[a-z0-9][a-z0-9-]{0,62}){0,3}$` (it is never "cleaned"). A `baseUrl` that is not an absolute http(s) address
without whitespace or control characters is treated as `''` with a warning (a trailing `/` is removed). A form whose
`action` is not a root-relative path (one leading `/`, not `//`, no backslash, no whitespace or control characters)
renders nothing in a build, with a warning; media URLs must be root-relative (same rule, no backslash) or http(s).
Form fields whose `name` is not `[a-z][a-z0-9_]{0,39}` (or is `website`, `_page`, `_block`, `_consent`) are skipped
with a warning; text controls get `maxlength` 2000 (`textarea` 5000) when the field has none.

### Command line

```sh
site-engine build bundle.json --out ./site
QD_TOKEN=qd_pat_... site-engine publish --server https://example.com --site <siteId> [--note "text"] [--publish id,id] [--unpublish id,id]
```

`build` writes `/` as `index.html`, `/about` as `about/index.html`, `/404` as `404.html` and every other file at its
path. `publish` is what the Console does on a server that cannot render (Python, .NET): `POST
/api/v1/qd/site/sites/{id}/bundle`, `buildSite`, `POST /api/v1/qd/site/sites/{id}/versions` with `{ stamp, publish,
unpublish, note, files, routes }`; it prints `Published version <n>` or the server's error and exits 1.
`--publish` and `--unpublish` take comma-separated page ids and are sent in both requests. The token comes from the
environment variable `QD_TOKEN` or from a file (`--token-file <file>`); `--server` may come from `QD_URL`. A `--token`
flag still works, but prints a warning because it is visible in the process list and in shell history. The server must be
`https://`; `http://` is accepted only for `localhost`, `127.0.0.1` and `[::1]`. `build` refuses to write through an existing symbolic link below the output folder.

## The document

```ts
interface PageDocument { version: 1; blocks: BlockNode[] }
interface BlockNode {
    id: string;                 // unique in the document, [A-Za-z0-9_-]{1,32}
    type: string;               // a catalogue block type
    settings: Record<string, unknown>;
    hideOn?: Array<'mobile' | 'tablet' | 'desktop'>;
    children?: BlockNode[];     // only for container blocks
}
```

Limits: 500 blocks in all (nested ones count), nesting depth 6 (a `section`, then up to four `container`, `grid` or `columns` blocks, then a leaf), a stored size of 512 KB.

| limit | value | what happens |
|---|---|---|
| blocks in a document | 500 | `too_many_blocks` |
| nesting depth (a part's document counts from its own root: its first level is depth 1 wherever the `shared` block stands) | 6 | `too_deep` |
| rows and columns of a `table` block (counted over the lines holding a `|`; over the limit: `too_many_items` at the body, and a build leaves the table out with a warning) | 100 rows, 12 columns | only the lines with a `|` are rendered |
| `shared` blocks in one document | 20 | `too_many_shared` at `blocks` (the other errors are still reported) |
| block HTML on one page (UTF-8 bytes, parts included) | 2 MB | once a page has passed it no further block is rendered; the same single `page_too_large` warning as the block budget |
| blocks rendered on one page, the blocks of its header, footer and shared parts included | 2000 | the rest is left out, one warning per page: `Page <path>: page_too_large: ...` (`vectors/warnings.json`) |

(Version 3.1.x had 300 and depth 3: documents that were valid stay valid.)

## The catalogue

`catalog` (also `dist/catalog.json`, equal to it: a test checks) is `{ version: 1, blocks: BlockDefinition[], styles }` (`styles`: see "Themes"):

```ts
interface BlockDefinition { type; title; category: 'layout'|'content'|'media'|'marketing'|'form';
                            container?: boolean; allowedChildren?: string[]; fields: Field[];
                            styles?: string[] /* the style keys the block takes, see "Styles" */ }
interface Field { name; label; type: 'string'|'text'|'markdown'|'number'|'boolean'|'anchor'|'select'|'media'|'link'|'form'|'list';
                  required?; maxLength?; min?; max?; options?: {value,label}[]; default?;
                  itemFields?: Field[]; maxItems?; itemLabel?;
                  deprecated?: boolean /* kept for old documents, the Console should not offer it */ }
```

`anchor` (used by `section.anchor` and `heading.anchor`) is the type of an element id a visitor can link to. The blocks, in catalogue order: `section`, `columns`, `spacer`, `hero`, `richText`, `image`, `gallery`,
`video`, `cards`, `features`, `cta`, `pricing`, `faq`, `testimonials`, `logos`, `stats`, `heading`, then (version 3.2) `container`,
`grid`, `buttons`, `divider`, `iconList`, `quote`, `table`, `tabs`, `carousel`, `steps`, `team`, `banner`, `breadcrumbs`,
`social`, the data blocks and `form`. Containers (`container: true`) are `section`, `columns`, `container` and `grid`.

**Designs (variants).** `hero`, `cards`, `features`, `cta`, `pricing`, `testimonials`, `logos`, `stats`, `faq` and `gallery` have
a `variant` select as their first field (`quote`, `tabs`, `steps` and `team` have one too). A design changes markup and
classes (`qs-v-<design>` on the block), never the fields. The first value is the default and a document without
`variant` renders as it:
hero `centered`, `image-left`, `image-right`, `image-behind`, `minimal`; cards `grid`, `horizontal`, `overlay`; features `grid`, `list`, `boxed`; cta `centered`, `split`, `minimal` (its `style` band/card stays);
pricing `cards`, `minimal`, `compact`; testimonials `cards`, `quote`, `minimal`; logos `row`, `grid`, `boxed`; stats `row`, `cards`, `divided`;
faq `accordion`, `plain` (every question open), `columns`; gallery `grid`, `masonry`, `rows`; quote `plain`, `bar`, `large`; tabs `underline`, `pills`;
steps `vertical`, `horizontal`; team `cards`, `minimal`. The old `hero.layout` is `deprecated: true`: a hero without a `variant`
still reads it (`split` is `image-right`, `image-background` is `image-behind`), so old documents look the same.

**New blocks.** `container` (direction, align, justify, wrap) and `grid` (1 to 6 columns, tablet and mobile counts) hold other blocks;
`buttons` (up to 6, primary/secondary/link), `divider` (line, dashed, dots, optional label), `iconList`, `quote`, `table` (a Markdown table),
`tabs` (up to 8, written with radio inputs and labels: no script, keyboard-usable, every panel shows when there is no CSS),
`carousel` (a scroll-snap region you can focus and scroll with the keyboard, no script), `steps`, `team`, `banner`,
`breadcrumbs` (computed from the page's address and the pages of the site: nothing is shown on the home page) and `social` (simple marks, labelled links).
`list` fields can be `required` (an empty list is `required`). The texts the engine writes itself (`Breadcrumb`, `Carousel`, `Social links`, `Home`) are translated like the pager's.
**Select values are always strings**, also for numbers (`columns.count` is `"2"`, `"3"` or `"4"`).

## Validation rules

Everything a validator in another language needs. Errors are `{ path, code }` (+ `blockId`, `message` in the
engine); the order is the order below, which is **document order, then field order of the catalogue**.
`vectors/validation.json` pins all of it (see "Vectors").

**Every pattern below is a full match.** Anchor the whole value: use `\A...\z` in .NET (`\z`, not `$`: `$` also matches before a final `\n`) and `re.fullmatch` in Python (not `re.match` with `$`, which also accepts a trailing `\n`). Block ids, anchors and URLs are tested like this: `"ab\n"` is an invalid id. JavaScript's `$` (no `m` flag) is already strict.

**Strings count Unicode code points**, not UTF-16 code units (an emoji is 1 character), for `maxLength` and every
other length. JSON numbers are compared as numbers.

**Absent** means `undefined`, `null` or the empty string `''` (for a list: also `[]` when the list is `required`).
An absent value is an error `required` only when the field is `required`; otherwise it is fine and nothing else is
checked.

Paths: `blocks[2].children[0].settings.items[1].title`; document level `version`, `blocks`, or `''` for the whole
document; inside a link `...settings.link.url`, `...settings.link.pageId`, `...settings.link.type`.

### Document

1. Not an object → `invalid_document` at `''`, stop.
2. `version !== 1` → `invalid_document` at `version` (and go on).
3. `blocks` not an array → `invalid_document` at `blocks`, stop.
4. Each implementation refuses a document whose own stored JSON is over 512 KB → `too_long` at `''`, stop. The exact byte count near the limit may differ between implementations (the engine counts the UTF-8 bytes of the compact JSON: 524288). No vector.
5. More than 500 blocks counting every nested block → `too_many_blocks` at `blocks`, stop (no block is checked).
6. More than 20 blocks of type `shared` at any depth → `too_many_shared` at `blocks` (and go on).
7. Every top-level block, in order, is validated as below.

### One block (depth 1 at the top level)

In this order:

1. Not an object (`null`, a string, a number, a boolean, a list) → `invalid_document` at the block's path (`blocks[i]` or `...children[k]`), nothing else for it. Such an entry still counts as one of the 500 blocks. The children of a leaf are never looked at, so `[null]` there is only `not_container`.
2. `id` not a string matching `^[A-Za-z0-9_-]{1,32}$` → `invalid_id` at `.id`. A valid id already used by an earlier
   block (document order, parents before children) → `duplicate_id` at `.id`. Invalid ids are not remembered.
3. `type` not a string of the catalogue → `unknown_block` at `.type`, and **nothing else is checked for the block**
   (neither settings nor children).
4. When the block is a child: not in the parent's `allowedChildren`, or, when the parent has none, the type is
   `section` → `child_not_allowed` at `.type` (the block is still validated).
5. `hideOn` present (any value but a missing key, **`null` included**): not an array → `invalid_type` at `.hideOn`; each entry not `mobile`, `tablet` or `desktop` →
   `invalid_option` at `.hideOn[k]`.
6. `settings` not an object → `invalid_document` at `.settings`. Else every field of the catalogue, in catalogue
   order, at `.settings.<name>`. Keys the catalogue does not define are ignored.
7. `children` present (**`null` included**, on a leaf as well as on a container): not an array → `invalid_type` at `.children` (also on a leaf: `not_container` is only for a list); empty → fine; non-empty and the block is not a
   `container` → `not_container` at `.children` (children not checked); non-empty at depth 6 → `too_deep` at
   `.children` (children not checked); otherwise each child is validated as a block at depth + 1, path
   `.children[k]`.

### Fields

| type | rule |
|---|---|
| `string` | must be a string (else `invalid_type`), without `\n` or `\r` (else `invalid_type`), at most `maxLength` code points, default 300 (else `too_long`) |
| `anchor` | a string (else `invalid_type`); must fully match `[a-z0-9-]{1,64}`, not be `main` and not end with `-sent` or `-error` (else `invalid_anchor`); a valid anchor already used by an earlier field of the document (document order, then field order) → `duplicate_anchor`. Invalid anchors are not remembered. |
| `text` | string, `maxLength` default 2000, line breaks allowed |
| `markdown` | string, `maxLength` default 20000, line breaks allowed |
| `number` | a finite number (else `invalid_type`); below `min` or above `max` → `out_of_range` |
| `boolean` | `true` or `false` (else `invalid_type`) |
| `select` | a string (else `invalid_type`) equal to the `value` of one option (else `invalid_option`) |
| `media`, `form` | a string (else `invalid_type`) of at most 64 code points (else `too_long`); with `refs`, in `mediaIds` / `formIds` (else `unknown_media` / `unknown_form`) |
| `collection` | a string (else `invalid_type`) that fully matches `[a-z][a-z0-9-]{0,31}/[a-z0-9][a-z0-9-]{0,63}` (else `unknown_collection`); with `refs`, a key of `refs.collections` (else `unknown_collection`) |
| `datafield` | a string (else `invalid_type`) that fully matches `[A-Za-z][A-Za-z0-9_]{0,63}` (else `unknown_field`); with `refs`, a field of the collection it reads from (else `unknown_field`), and of one of the field's `fieldTypes` when it has them (also `unknown_field`). The collection is the one in the setting named by `collectionFrom`, or, without `collectionFrom`, the `itemCollection` of an item page; when that collection cannot be told (no `refs`, an unknown or missing collection, an ordinary page) the name is only checked for form |
| `link` | see below |
| `list` | an array (else `invalid_type`) of at most `maxItems` items, default 24 (else `too_many_items`, items not checked); each item an object (else `invalid_type` at `[i]`) whose `itemFields` are checked in order at `[i].<name>` |

**Links.** Not an object → `invalid_type` at the link. Then by `type`: `'page'`: `pageId` must be a non-empty string
(else `invalid_link` at `.pageId`); with `refs`, in `pageIds` (else `unknown_page`, path `<link path>.pageId`, e.g.
`blocks[0].settings.items[1].link.pageId`; not reported when `pageId` is already `invalid_link`). `'url'`: `url`
must be a string that is a valid address (else `invalid_link` at `.url`, also when it is missing); only a *valid*
address is then checked for length: more than 2000 code points → `too_long` at `.url` (so an address that is both
invalid and too long is just `invalid_link`; exactly 2000 is fine). Any other `type`, **a missing or `null` one
included** → `invalid_type` at `.type`.

**Numbers.** A JSON number only (a numeric string like `"5"` or a boolean is `invalid_type`;
`''` is absent). There is no integer rule: `2.5` is valid unless `min`/`max` say otherwise. A huge finite value such as
`1e300` is compared like any other (`out_of_range` above `max`). Non-finite values (`1e999`, `NaN`) cannot be written
in JSON and are not pinned; treat a number that overflows to infinity as `invalid_type`.

**Required.** A field is required when `required` is set, or when it has `requiredWhen: { field, values }` and the
setting `field` of the same block (its default when it is absent) is one of `values`. Absent means undefined, null,
'' or an empty list.

**Refs.** `refs` switches the `unknown_*` checks on. A kind missing from a `refs` object (`mediaIds`, `formIds` or
`pageIds` absent or `null`) is an **empty list**: every id of that kind is unknown. Only a missing `refs` skips the
checks.

A valid address (so `#` and `/` alone are valid; U+2028 and U+00A0 inside are fine) contains no character at or below U+0020 and no U+007F, and: starts with `#`; or starts with `/` and
the next character is neither `/` nor `\`; or starts, in any letter case, with `http://`, `https://`, `mailto:` or
`tel:` followed by at least one character.

### All codes

`invalid_document`, `unknown_block`, `duplicate_id`, `invalid_id`, `not_container`, `child_not_allowed`, `too_deep`,
`too_many_blocks`, `too_many_shared`, `required`, `invalid_type`, `too_long`, `out_of_range`, `invalid_option`, `invalid_link`,
`too_many_items`, `unknown_media`, `unknown_form`, `unknown_page`, `invalid_anchor`, `duplicate_anchor`,
`unknown_style`, `invalid_style`, `unknown_collection`, `unknown_field`, `multiple_paged_lists`, `item_block_outside_item_page`, `not_an_item_collection`.

### Normalization (run it before validating)

Servers run `normalizeDocument` first and validate its result. It has two steps, in this order:

1. **Clean.** Every string (values, and every object key at every level, block `id` and `type` included) loses its
   NUL characters (U+0000). A key is cleaned first and the cleaned key is then checked: `__proto__`, `constructor`
   and `prototype` are never copied, at any level (so `"__pro\u0000to__"` is dropped too). Keys are repaired, not
   dropped: `"ti\u0000tle"` is the key `title`; when two keys become equal the **later one in the input's key order
   wins**. So `"sma\u0000ll"` is the valid option `small` and `"he\u0000ro"` is the block type `hero`.
2. **Pick.** For every block of a catalogue type (decided by the cleaned `type`) the `settings` keep only the keys of
   the catalogue's fields (list rows only the keys of `itemFields`; everything inside a value, for instance a link
   object, is kept as is). Other keys of a block (`id`, `type`, `hideOn`, `children`, unknown ones) are kept, and
   `children` are normalized the same way; a block of an unknown type keeps all its settings.

3. **Move `hideOn` into `style`.** A `hideOn` that is a list of `mobile`, `tablet` and `desktop` (any order, duplicates
   allowed) is removed and written as `style` (see "Styles"); one that is not such a list stays for the validator.

4. **Move a hero's `layout` into `variant`.** A `hero` with the deprecated `layout` (`centered`, `split`, `image-background`)
   and no `variant` (absent, `null` or `''`) gets `variant` `centered`, `image-right` or `image-behind` and loses `layout`.
   A hero that has a `variant` keeps its `layout` as it is (the variant wins); a `layout` that is not an option stays for
   the validator. Validation still accepts `layout` (deprecated), so a document that was not normalized stays valid.

Nothing else is changed: invalid values stay for the validator. `vectors/normalize.json` pins all of this; keys that become
equal after cleaning are resolved by sorting the raw keys by code point (the last wins), see "Portability rules".

### Themes

`validateTheme(tokens)` → errors in the order `colors.<key>` (`background`, `surface`, `text`, `muted`, `primary`,
`primaryText`, `border`), `darkMode`, `darkColors.<key>`, `fontBody`, `fontHeading`, `scale`, `radius`,
`containerWidth`, `buttonStyle`. A missing value is `required`, a wrong type or a color that is not `#rgb` /
`#rrggbb` is `invalid_type`, a value outside the options `invalid_option`, `radius` outside 0..24 or
`containerWidth` outside 960..1440 `out_of_range`; not an object → `invalid_document` at `''`.

**Optional tokens** (absent, `null` or `''` is fine, so every older theme stays valid; `resolveTheme` gives each its default):

| token | values | default |
|---|---|---|
| `scheme` | `auto` (follow the visitor's `prefers-color-scheme` as `darkMode` says), `light` (always `colors`), `dark` (always `darkColors`, whatever the visitor's setting) | `auto` |
| `buttons` | `solid`, `outline`, `pill` | `buttonStyle` |
| `shadow` | `none`, `sm`, `md`, `lg` (elevation of cards and panels) | `md` |
| `density` | `compact`, `normal`, `airy` (vertical rhythm: x0.75, x1, x1.3) | `normal` |
| `headingWeight` | 400, 500, 600, 700, 800 | 700 |
| `palette` | up to 12 `{ id, name, light, dark }`; id `[a-z0-9-]{1,32}` unique, name up to 40 characters, colours `#rgb`/`#rrggbb` | none |
| `fonts.custom` | up to 4 `{ id, family, media, weight? }`; id as above, family `[A-Za-z0-9 ._-]{1,40}`, `media` a `font/woff2` media id, weight 100..900 (default 400) | none |

`fontBody` and `fontHeading` may also be `custom:<id>` of a font in `fonts.custom`. Errors come after `buttonStyle`, in
the order scheme, buttons, shadow, density, headingWeight, palette, fonts: `invalid_type` / `invalid_option` as above,
`too_many_items` at `palette` or `fonts.custom`, `invalid_id` and `duplicate_id` at `<entry>.id`, `required`, `too_long`
(palette name, media longer than 64), `unknown_media` at `fonts.custom[i].media` when `validateTheme(tokens, { mediaIds })`
is given the media ids (not checked without it). A palette colour is used in styles as `palette:<id>` and is written as
`--qs-pal-<id>` and `--qs-pal-<id>-on` (black or white, whichever reads better) in the light set and in the dark set.
The presets `midnight` and `mono` have `scheme: 'dark'`, so they are dark for every visitor; every pair of presets differs in at least two non-colour tokens (tested).
A custom catalogue block without `styles` allows no style key at all, in validation and in rendering.
`catalog.json` carries `styles`: the breakpoints and, for every style key, its short name, kind, the full list of values (`color` keys also `paletteRef`, the pattern of a `palette:<id>` value), the media id's `maxLength` and `baseOnly`. Ports and the Console read the values from there; `validation.json` has a case for every value of every key.
`vectors/theme.json` pins all of this (`{ name, theme, mediaIds?, errors }`).

**Custom fonts** are written as `@font-face{font-family:"<family>";src:url("<media address>") format("woff2");font-display:swap}` at
the start of the site stylesheet, with the address of the media in the bundle. A font whose media is not in the bundle is
left out and the stack falls back to the system one. **Content-Security-Policy:** pages that use a custom font need
`font-src 'self'` in addition to the policy of earlier versions (nothing else changes: still no script, inline style or
external host). The media type `font/woff2` (`woff2` joins the media types; a server should sniff it by the signature `wOF2`
and accept at most 2 MB) is the one a server must allow for uploads.

**Presets.** `themePresets` is a list of at least eight `{ id, name, description, theme }` (`default`, `editorial`, `forest`,
`midnight`, `sunset`, `mono`, `ocean`, `rose`, `slate`); the first one is the default theme, every one is valid and meets WCAG AA
(4.5:1) for text, muted text, links and button text, on the background and the surface, in light and in dark mode. They use only
system font stacks.

**The default look** (type scale with fluid headings, spacing rhythm from the density token, buttons with the pill option,
cards with hover elevation, form controls with hover and focus states, a translucent sticky header, dark mode) changed with
this version, so every render vector's hashes changed.

## Dynamic data

A site can show rows of collections (articles, data sets, form submissions, anything a server source offers). The page
stays a text file: the build writes **regions** that the server fills on every request with `fillTemplate`. The engine
exports the reference implementation of the three functions every server must reproduce (the vectors pin them):

| function | |
|---|---|
| `queryRows(rows, { filters, sort, skip, take, fields })` | `{ items, total }` |
| `renderMarkdownLite(text)` | HTML |
| `fillTemplate(html, { rows, row, page, url })` | the file with its regions filled; `rows(collection)` gives `{ rows, fields }` or `null` (unavailable) |

Also exported: `formatNumber`, `formatDate(value, months)`, `encodeSegment`, `pagerUrl`.

### The bundle and the document

- `SiteBundle.collections`: `{ "<source>/<collection>": { label?, keyField: string | null, fields: [{ name, label?, type }] } }`, the
  collections the site may use with their **public** fields (field types `text`, `longtext`, `markdown`, `number`,
  `boolean`, `date`, `url`, `image`, `list`; names match `[A-Za-z][A-Za-z0-9_]{0,63}`; other fields are dropped, a
  `keyField` that is not a field becomes `null`). Pages have `kind` (`page`, the default, or `item`) and `itemCollection`.
- Blocks `data-list`, `data-text` (item pages only) and `data-image` (item pages only); the field types `collection` and
  `datafield`; `BlockDefinition.itemPageOnly`; `Field.collectionFrom`, `fieldTypes` and `requiredWhen`.
- `validateDocument(doc, catalog, refs?, page?)`: `refs.collections` is `{ id: { keyField?, fields: [{ name, type }] } }` and
  `refs.itemPages` (page id → collection) is only used to check a list's item page. A `refs` without `collections` knows
  no collection. `page` is the page that holds the document (absent: an ordinary page); when it is given, its own errors
  come first: `kind` not `page`/`item` → `invalid_option` at `kind`; an item page: no `itemCollection` → `required`, not a
  string → `invalid_type`, a bad form or one that `refs.collections` does not know → `unknown_collection`, one without a
  key field → `not_an_item_collection`, all at `itemCollection` (`itemCollection` of an ordinary page is ignored).
- New codes: `unknown_collection`, `unknown_field`, `multiple_paged_lists` (at `<block>.settings.paged` of the second and
  later paged lists of the document, counted in document order, nested blocks included, also when the list has other
  errors), `item_block_outside_item_page` (at `<block>.type` of a `data-text` or `data-image` on a page that is not an
  item page; its fields are still checked), `not_an_item_collection` (also at `<list>.settings.itemPage.pageId` when
  `linkTo` is `item`, `refs.itemPages` is given and the page is not an item page of the list's collection).
- A `{{field}}` in a `string`, `text` or `markdown` setting (list rows included), and in the SEO title and description, of
  an **item page** is a token when `field` is a field of the page's collection (a date is written as `|date`, anything
  else as plain escaped text); any other `{{...}}` there, `{{name|mod}}` included, and every `{{` on any other page and in
  any other place (menus, titles, media text...) is plain text, written as `&#123;&#123;`. No validation error for either.
  Tokens in a link or select setting do not exist (those fields are not text).
- **Where tokens exist.** Only in settings that are prose. A catalogue field with `tokens: false` is never tokenized, on
  any page: `{{...}}` there is literal text. The flag is on every `string` that ends up in an address or that the server
  reads: `video.url`, and in `data-list` the `heading`, `emptyText`, the `value` of a filter and the `label` of a column.
  (A test walks the catalogue and fails when a tokenizable field can reach an `href`, `src` or `action`.) In a **markdown**
  setting a `{{name}}` inside the address of a link or an image (`](` up to the next `)`), inside `<...>` or on a line that
  defines a reference (`[label]: address`) is not a token either: it stays text, and markdown writes the address with the
  literal characters (`/p/%7B%7Bslug%7D%7D`); the label and the rest of the text keep their tokens.
- The canonical address of an item page is `<baseUrl><parent>/{{key|seg}}` (see "Where an item page lives") (no `<link rel="canonical">` when the site has no
  `baseUrl`); the page's own `seo.canonicalUrl` is ignored on item pages, since one file serves every row.
- A build fails with an error when a private placeholder character (U+E000, U+E001) is left in any output file.

### Regions in a built file

**Where an item page lives.** An item page is addressed under its **parent**, never under its own path: the parent is the
page path without its last segment (`/blog/post` → `/blog`; a page at the top, such as `/article`, has the home page as
parent, `/`). The last segment is only the page's name in the tree and appears in no address. The file is `<parent>/[key]`
(`/blog/[key]`, or `/[key]` for a parent of `/`), nothing is built at the page's own path, `routes` list it with the path
`<parent>/[key]`, and the addresses of its rows (a list's `linkTo: item` links, the canonical and `og:url`, the sitemap
region) are `<parent>/{{key|seg}}`, so a list page at `/blog` and its items at `/blog/<key>` work together. `buildSite`
throws when two item pages have the same parent (their rows would share one address). The home page cannot be an item
page (it is skipped with a warning). The file **starts with**
`<!--qs:item {json}-->` (`collection`, `months`). The sitemap holds a
list region per item page of the sitemap (`size` 1000, empty `unavailable`).

A list is `<!--qs:list {json}-->` ... `<!--/qs:list-->`, with `collection`, `filters` (`{ field, op, value }`), `sort`
(`{ field, dir }` or `null`), `size` (1-1000; blocks write 1-50), `paged`, `months` (12 names in the site language) and
`unavailable` (text). In JSON, `-`, `>` and `<` are written as `\u002d`, `\u003e` and `\u003c`. Inside: `<!--qs:each-->row<!--/qs:each-->`,
`<!--qs:empty-->...<!--/qs:empty-->`, `<!--qs:pager-->...<!--/qs:pager-->` and any other text.

`fillTemplate` rules (all pinned by `vectors/template`):

- A file that does not start with the item marker keeps the text outside list regions exactly as it is; an item file
  has the marker removed and the same text filled with `row` (no row: every token is empty).
- A list: invalid JSON or an invalid spec (no collection, `size` not an integer from 1 to 1000, more than 5 filters, a
  bad `sort`, `paged` or `unavailable` of another type) gives nothing. `rows(collection)` returning `null` gives
  `<p class="qs-data-unavailable">` + the escaped `unavailable` text + `</p>`, or nothing when the text is empty.
  `months` that are not 12 strings are the English names.
- The rows are `queryRows` with the filters, the sort and `fields`; `total` is the count after the filters. Not paged:
  the first `size` rows. Paged: `pages = max(1, ceil(total / size))`, the page is `context.page` (an integer from 1,
  else 1) limited to `pages`; the pager shows only when `paged` and `pages > 1`. In the pager `{{page}}`, `{{pages}}`,
  `{{prevUrl}}` and `{{nextUrl}}` (empty on the first and last page) are the only tokens.
- `each` is written once per row of the page; `empty` when there are no rows; the sub-regions are found in order, only
  the first of each kind counts and the later ones stay as text; one without its closing marker stays as text and the
  scan goes on after it; a list without its closing marker leaves the rest of the file as it is; lists do not nest (the
  first closing marker ends the list; a list marker inside a list is text).
- Tokens (in `each`, `pager` and an item file): `{{name}}` with `name` matching `[A-Za-z][A-Za-z0-9_]{0,63}`, optionally
  `|mod`. Anything else with braces is text. A field the row lacks (or that is not in `fields`) is null. Plain: null is
  empty, text escaped, a number as `formatNumber`, a boolean `true`/`false`, a list joined with `, ` (each item
  escaped). `|date` (a string that `formatDate` accepts, else empty), `|url` (a string that is a root-relative path, not
  `//` or `/\`, or an http(s) address, without spaces, control characters or backslashes; else empty; **no base path is
  added**), `|seg` (the text, as `encodeSegment`), `|text` (`<p>` paragraphs and `<br>`: runs of two or more line feeds
  separate paragraphs, spaces, tabs and line feeds at the ends are cut, a line with only spaces is not a break), `|md`
  (`renderMarkdownLite` of the text). An unknown modifier gives an empty text. A value is written once and never read
  again as a template, and every `{` of a written value is `&#123;`, so the output holds no token.
- `<!--qs:if name-->...<!--/qs:if-->`: kept when the value is not null, `''`, `false` or an empty list (the number 0 and
  a text of spaces are kept); it tests the value, not what a modifier makes of it. It does not nest: the first closing
  marker ends it, a second opening marker inside is text; one without a closing marker, a closing marker alone, or a
  name with a bad form or a modifier is text.
- `pagerUrl`: the request's path with `p` set (page 1 has no `p`). A path that does not start with one `/`, or has a
  backslash, space or control character, is `/`; a fragment is cut; other parameters are kept in order unless empty, named
  `p`, or holding a character outside `A-Z a-z 0-9 . _ ~ % + , ; : @ / = ! $ ' ( ) * -`.

### Portability rules for ports

The vectors pin the results; these rules say how to get them in Python or C# without surprises.

- **Linear time.** Every function is a single forward scan: no regular expression that can backtrack over the rest of the
  line or the text (`[^\]]*` from every `[`, `^[ \t]+|[ \t]+$`, nested quantifiers). `renderMarkdownLite` finds the end
  of a label and of an address once and remembers it for the next opener; trimming is two plain loops. A value of 1 MB
  of `[`, `![`, `[a](`, `a` + spaces + `b`, backticks or `*` must be filled through `|md` and `|text` in well under 200 ms
  (`test/linear.test.ts` holds the reference to it; hold a port to the same inputs).
- **Characters are explicit and ASCII.** Blank = U+0020 and U+0009 (and the line feed between lines); no other character is
  white space (not U+00A0, U+FEFF, U+2028, U+2029, U+3000 or U+001C..U+001F). Digits are `0-9`, letters of schemes, names
  and escapes `A-Z a-z` (no Unicode `\d`, `\w`, `\s`). `.` means any character but a line feed (U+2028 and U+2029 are
  ordinary characters). Case folding is ASCII only: `A-Z` become `a-z`, nothing else changes case (the Kelvin sign U+212A,
  U+0130 and the long s U+017F are not letters of the ASCII alphabet, so `[a](httpſ://x)` is no link and `contains`
  `k` does not match U+212A). No flag such as `re.I`, `RegexOptions.IgnoreCase` or `CultureInfo`.
- **Order of errors never depends on the order a language keeps object keys in.** JavaScript lists integer-like keys first,
  Python and .NET keep the document's order, so an error list that follows keys must sort them. Style errors come in the order
  `base`, `tablet`, `mobile` (those present), then every other top-level key sorted by code point; inside a set the keys are
  sorted by code point (`"10"` before `"2"`, U+FFFD before U+1F600: by code point, not by UTF-16 unit). The warnings of a bundle
  that follow a map (`media`, `collections`) are in the same sorted order. Vectors with integer-like, shuffled and astral keys pin it.
- **Normalization does not depend on key order either.** When two keys become equal after NUL removal, the raw keys are
  sorted by code point and the last one wins (`"ti\u0000tle"` sorts before `"title"`, so `title` wins, whatever order the
  input lists them in). The output lists its keys in that order. Vectors with integer-like, shuffled and astral keys pin it.
- **Every length limit counts code points**, never UTF-16 units: ids, labels, a style's `backgroundImage` (64), a font's `media`
  (64), a palette name (40). `validateTheme` and `resolveTheme` count the same way, so an emoji-only id of 64 characters is valid in both.
- **Ports implement `validateDocument`, `validateTheme`, `validateChrome`, `validateParts` and `normalizeDocument` only.** Rendering,
  `resolveTheme`, `compileTheme` and the presets stay in the engine. `validateTheme` is strict (it refuses a palette of 13 colours, a
  41-character palette name), `resolveTheme` is lenient (it keeps what it can: 12 colours, a name cut to 40 code points) and counts
  with the same limits.
- **Line breaks.** The only line break is `\n`, after `\r\n` and a lone `\r` have been turned into `\n`. A regular
  expression that matches a whole text must match to the very end (`\Z` in Python, `\z` in .NET: not `$`, which also
  matches before a final line feed; `"5\n"` is not a number, `"2026-01-05\n"` is not a date).
- **Surrogates.** A lone surrogate (a high one without a low one after it, or a low one without a high one before it) in a
  row value, a list item, a filter value or any text given to `renderMarkdownLite`, `plainTextHtml` or `encodeSegment` is
  replaced by U+FFFD before anything else happens. So `contains` with half of a pair never matches a whole emoji, and
  `encodeSegment` of it is `%EF%BF%BD`. (Python and .NET strings cannot hold one when read from UTF-8; JSON `\ud800` can
  produce one: scrub it the same way.) Strings are compared by code point.
- **Numbers are IEEE doubles.** A port must convert every JSON number to a double before anything else, an integer
  too: `-0.0` and `-0` are `0`, `1.0` is `1`, `1e2` is `100`, `12345678901234567890` is `12345678901234567000` (the shortest digits that read back as
  the same double, padded with zeros, never an exponent), `9007199254740993` is `9007199254740992`. Python must not keep
  an `int` of arbitrary size nor print `-0.0`, .NET must not use `decimal`. A filter value is a number only when it is
  exactly `-?[0-9]+(\.[0-9]+)?`; `5\n`, ` 5`, `1e1` and Arabic-Indic digits are not numbers.
- **Dates.** Integer division floors (an offset can move a date to the day before; C# `/` truncates toward zero: use
  floor division). Years 1 to 9999 only, also after the offset is applied.

`queryRows`: filters are ANDed; `eq`, `ne`, `contains`, `gt`, `lt`, `empty` (null, '' or an empty list), `notEmpty`. Strings
compare by code point, numbers as numbers (a filter value is a number only when it is `-?digits[.digits]`), dates are
ISO text. `contains` folds ASCII letters only. `eq` on a list matches an item, `contains` an item that contains the text,
`ne` is not `eq`; `eq` on a boolean takes `true` or `false`; `gt`/`lt` work on strings and numbers only. An unknown
operator, or a filter on a field outside `fields`, matches no row; a sort on a field outside `fields` is ignored. Null
and an empty list sort last in both directions, a list sorts by its first item, values of different types order number,
boolean, string, the sort is stable. `skip` and `take` below 0 are 0, decimals are rounded down. With `fields` the rows
returned hold exactly those fields, in that order (null when missing). A value that is not a string, a finite number, a
boolean or a list of strings is null; fields are read as own properties only.

`formatNumber`: the shortest decimal digits that read back as the same number, never with an exponent. `formatDate`:
`YYYY-MM-DD`, optionally `T` or one space and `HH:MM[:SS[.fraction]]` and `Z` or an offset `+HH:MM`, `-HH:MM`, `+HHMM`,
`-HHMM`; valid dates only (leap years, hours 0-23, minutes and seconds 0-59, years 0001-9999, also after the offset is
applied); written `D Month YYYY` in UTC from the 12 `months`. ASCII digits only (a regular expression's `\d` must not
match other digits), the whole text must match.

`renderMarkdownLite`: paragraphs (a line break inside one stays a line feed), `#`..`######` headings as h2..h6, `---`
`***` `___` rules, `>` quotes (paragraphs only), `-`/`*`/`+` and `1.` lists (one-line items, no nesting), fenced
code, and inline `code`, `**strong**`, `*em*`, links (`http`, `https`, `mailto`, root-relative), images (`http`, `https`,
root-relative) and `\` escapes. Everything else, raw HTML included, is escaped text, and a link or an image with a
refused address stays text. It never writes anything but its own tags and escaped text.

`renderPreview(bundle, pageId, { data })` fills the regions with sample rows (`data` by collection id; an item page
shows the first row; a collection without rows is "not available").

## Styles

`BlockNode.style` is `{ base?, tablet?, mobile? }`, each a `StyleSet`. `base` applies at every width, `tablet` at 1024 px
and below, `mobile` at 640 px and below; a narrower set overrides a wider one key by key. A set holds only the keys
below, each with a value of a fixed list (never CSS):

| key | values |
|---|---|
| `paddingTop`, `paddingBottom`, `paddingX`, `marginTop`, `marginBottom`, `gap` | `none xs sm md lg xl 2xl` |
| `width` | `narrow normal wide full` |
| `align` | `left center right` (text alignment) |
| `background` | `none default surface muted primary dark gradient`, or `palette:<id>` |
| `textColor` | `default muted primary onPrimary light dark`, or `palette:<id>` |
| `borderColor` | `default muted primary`, or `palette:<id>` |
| `backgroundImage` | a media id, in `base` only |
| `overlay` | `none light dark` (over the background image) |
| `textSize` | `sm md lg xl` |
| `radius` | `none sm md lg full` |
| `border` | `none thin thick` |
| `shadow` | `none sm md lg` |
| `minHeight` | `none sm md lg screen` |
| `hidden` | `true` or `false` |

A palette id is `[a-z0-9-]{1,32}`.

**Which block takes which key.** `BlockDefinition.styles` lists the keys of the block (the Console shows only those
controls): every key for containers, every key but `gap` for the other blocks, and `marginTop`, `marginBottom`,
`hidden` for `spacer`.

**Validation** (at `blocks[i].style`, after `hideOn` and before the settings): not an object → `invalid_type`; a key that is
not `base`, `tablet` or `mobile` → `unknown_style` at `.style.<key>`; a set that is not an object → `invalid_type` (`null` is
absent); in a set, a key that is not a style key or that the block does not take → `unknown_style` at
`.style.<set>.<key>`; a value that is `null` or `''` is absent; any other value that the key does not take →
`invalid_style` (a `backgroundImage` in `tablet` or `mobile` is `invalid_style`; one that is not a media id the site
has, with `refs`, is `unknown_media`; with `refs.paletteIds` given, a `palette:<id>` the theme does not have is
`invalid_style`). Keys are checked in the order of the object, sets in the order of the object.

**`hideOn`** stays accepted. `normalizeDocument` writes it as `style` with the cascade base (desktop), tablet, mobile: `base.hidden: true`
when `desktop` is listed, `tablet.hidden` when `tablet` differs from `desktop`, `mobile.hidden` when `mobile` differs from `tablet`.
So `["mobile"]` is `{ mobile: { hidden: true } }`, `["tablet"]` is `{ tablet: { hidden: true }, mobile: { hidden: false } }`, `["desktop"]` is
`{ base: { hidden: true }, tablet: { hidden: false } }`, all three is `{ base: { hidden: true } }`. A `hidden` the style already
sets wins; an empty list is just removed. The renderer reads an un-normalized `hideOn` the same way, so both render alike.
**Breakpoints** are one set for the whole stylesheet (`BREAKPOINT_WIDTHS` in `src/styles.ts`): mobile up to 640 px, tablet 641 to
1024 px, desktop 1025 px and up. Every media query (columns, galleries, the header menu, hero, the `qs-t:` / `qs-m:` classes and the
`hidden` ranges) uses only the widths 640, 641, 1024 and 1025, so a block never collapses at one width while a style class
switches at another; a test checks the generated stylesheet. (The older widths 640/760/900/959/960 are gone.)

**Output** is classes only: `qs-pt-lg` (base), `qs-t:pt-md` (tablet), `qs-m:pt-sm` (mobile), `qs-bg-palette-<id>`,
`qs-bgi-<10 hex>` (a background image), and for `hidden` after the cascade `qs-hide-desktop`, `qs-hide-tablet`, `qs-hide-mobile`.
No inline style and no per-page stylesheet: the site stylesheet gets the rules of the classes the site uses (only those),
and a background image is a rule with the media address.

## Looking at it: the gallery

`npx tsx scripts/look.ts <outDir>` writes, for every theme preset, three pages with `renderPreview` and the pictures they use (generated SVG files in `<outDir>/look-media/`, made relative to the page; `loading="lazy"` is dropped so full-page screenshots show every picture): `<preset>-showcase.html` (one long marketing page of a fictional product, composed with the new blocks: header part, banner, hero, logos, features, steps, stats, tabs, pricing, testimonials, faq, cta and a footer part with menu and social links), `<preset>-landing.html` (the `landing` template with the built-in header menu and footer) and `<preset>-designs.html` (every block in every design with realistic content, each preceded by a label naming block and variant), plus an `index.html`. The content is in `scripts/look-content.ts`.

**Columns never exceed the items.** In `cards`, `features`, `testimonials`, `team`, `stats` and `gallery` the column count is the setting but at most the number of items, and a single item is centred (max width 32 rem), so a lone testimonial or card does not leave half a row empty.

**Parts of the bundle.** `bundle.parts` holds only `header`, `footer` and `shared` parts. Snippets and page templates are library items that the servers and the Console keep and never send to the engine (`validateParts` refuses any other kind with `invalid_option`, and `buildSite` skips it with a warning). Block ids starting with `builtin-` are reserved for the built-in header and footer: validation refuses them (`invalid_id`), and `renderPreviewBlock` without `partId` only returns a block of the page itself.

**Navigation names.** Every `<nav>` of a page has its own accessible name: the header's menu is "Main", the footer's "Footer", other menu blocks are named by their menu (`menus[].name`, else its id); a name already used on the page gets a number (`Main 2`). Carousels are "Carousel 1", "Carousel 2" in the language of the site.

**Element ids.** Tab sets write ids that no anchor and no other block can equal: `qs_t_<scope>_<block id>_<n>` and the radio group `qs_t_<scope>_<block id>_g`, where the scope is `p` (the page), `h` (header), `f` (footer) or `s<n>` (the n-th use of a shared part on the page). Anchors are `[a-z0-9-]` and never hold `_`. An author anchor inside a shared part is written on the first use only; later uses of the part on the same page leave it out.

## Preview hooks

For the visual editor (`renderPreview` and `renderPreviewBlock` only; **none of these attributes is ever in a real build**, a test checks
every render vector):

- `data-block-id="<id>"` on the root element of every block, also inside parts. The built-in header and footer's blocks have none.
- `data-qs-part="<part id>"` on the root of a part: the `<header>` / `<footer>` of a header or footer part, and the `div.qs-shared` of a
  shared block (which also has its own `data-block-id`). The built-in ones are `data-qs-part="builtin-header"` / `"builtin-footer"`.
- `data-qs-field="<settings path>"` on every element that shows a plain `string` or `text` setting as its whole content: `title`,
  `eyebrow`, `primaryLabel`, and for list items `items.2.title` (the index is the item's place in the stored list). Markdown settings (`body`,
  `answer`...) and the text of the built-in header and footer have none.
- `data-qs-media="<settings path>"` on the `<img>` of a media setting (`image`, `items.1.image`, `photo`).

## Parts: headers, footers and shared blocks

`SiteBundle.parts` is a list of `{ id, kind: 'header' | 'footer' | 'shared', name?, document }`. The document of a part is a
page document (same blocks, styles and limits). A part is rendered where it is used:

- `site.header` / `site.footer`: the id of the header / footer part every page uses; `null` or absent: the **built-in** one.
- `BundlePage.header` / `.footer`: `default` (the site's, or the built-in one; also when absent), `none`, or the id of a part of that kind.
  A page with `layout: 'landing'` never has a header or a footer.
- The **built-in header** is the document `container(row, between) [ logo, menu(site.headerMenuId, bar) ]` (no menu block when
  `headerMenuId` is null); the **built-in footer** is `container(column) [ menu(site.footerMenuId, inline), richText(site.footerText) ]`,
  each only when there is something to show, and nothing at all when there is neither a footer menu nor a footer text. The
  footer text is escaped, so it keeps being plain text (line breaks stay line breaks). Both have the content of the fixed header
  and footer the engine wrote before, with the markup of blocks.
- The element is `<header class="qs-header">` / `<footer class="qs-footer">` and holds the part's blocks as top-level blocks.
- A part that is not in the bundle, or is of another kind, is replaced by the built-in one with a warning.
- Prepared bundles drop parts with an unknown kind or without an id (and a repeated id) with a warning.

**Blocks.** `shared` (field `part`, type `part`: a part of kind `shared`) renders that part's blocks where it stands, as a
`div.qs-shared` that keeps the block's `data-block-id` in the preview. `menu` (field `menu`, type `menu`: a menu id; `layout`
`bar` = the desktop list that collapses to a button below 1025 px, `vertical`, `inline`; `align`) and `logo` (`image`, default the
site logo; `text`, default the site title; `size`) are blocks too, so a header is built from them. A block used in a part keeps
its `data-block-id` in the preview; element ids a block writes (`tabs`) are prefixed per part (`h-`, `f-`, `s1-`, `s2-`...), so a shared
part used twice on a page never repeats an id. A form inside a shared part should be used once per page: its message anchors
are the block's id, which the server redirects to.

**Validation.** `validateDocument(doc, catalog, refs, page)` takes `refs.menuIds` (`unknown_menu` at a `menu` field, only when
given), `refs.parts` (`{ id: { kind } }`: `unknown_part` and `wrong_part_kind` at a `part` field, only when given) and
`page.part` (`'header' | 'footer' | 'shared'`: the document is the document of a part, so a `shared` block is `shared_in_part`
at `<block>.type`, which comes before the other errors of the block). `validateChrome({ header, footer }, parts?, { site? })` checks the
`header` and `footer` of a page (`default` and `none` allowed) or, with `site: true`, of the site: not text → `invalid_type`,
longer than 64 → `too_long`, not a part → `unknown_part`, a part of another kind → `wrong_part_kind`, at `header` or `footer`;
`null` and `''` are absent. `validateParts(parts)` checks the list (`invalid_type`, `required`, `invalid_id` for an id outside
`[A-Za-z0-9_-]{1,64}`, `duplicate_id`, `invalid_option` for a kind). `vectors/parts.json` pins `validateChrome` and `validateParts`
(`fn`: `page`, `site` or `parts`).

**Build warnings of parts.** A shared part that holds a `form` and is used more than once on a page warns (does not fail)
`Page <path>, block <id>: repeated_form_part: ...` at the second use, once per page: the form's message anchor is the block id and
repeats. `vectors/warnings.json` (`[{ name, bundle, warnings }]`) pins `buildSite(bundle).warnings` for it and for the fallback of an unknown part.
A part's own document is validated once per build (or preview call), however often it is used.

## Site themes

A **theme package** (a folder or `.zip`) brings tokens, colour schemes, block styles, own blocks (a template language),
a stylesheet, scripts and ready-made parts, pages and sections. The contract is in the site themes design document
(`2026-12-30-site-themes-design.md`); this section lists what the engine does with it.

```ts
import {
    readThemePackage, checkBlockPack, PACKAGE_LIMITS,           // packages
    compileTemplate, renderTemplate, parseTemplate,             // the template language of own blocks
    processCss,                                                 // the CSS checker and rewriter
    catalogFor, baseTheme,                                      // catalogue with the own blocks; the built-in theme
    checkBuiltScripts,                                          // the one script form of a built page (takes siteBuiltPlan)
    siteBuiltPlan, siteScriptTags, siteFormTargets,             // what the site plans for a page: exact script tags, form targets
} from '@qodalis/site-engine';
```

- `readThemePackage(files: PackageFile[], { packedSize? }): { manifest, errors, warnings, theme }`. `files` are
  `{ path, content: Uint8Array | string }`. Issues are `{ path, code, message, field?, line? }` with the stable codes the vectors
  pin (`unknown_file`, `invalid_path`, `missing_cover`, `forbidden_element`, `css_import`, ...). `theme` is the `BundleTheme` to put in
  `SiteBundle.theme`, `null` when there are errors. Unknown files are errors; so is a file outside the folders of the spec.
- `checkBlockPack(pack: BlockPack): { errors, warnings }`: the same rules for the pack a plugin registers.
- `SiteBundle.theme?: BundleTheme`, `SiteBundle.packs?: BlockPack[]`, `BlockNode.variant?: string` (the id of a block style).
  `catalogFor(theme?, packs?)` returns `catalog` itself without them; otherwise the catalogue with `variants` on the blocks that
  have styles and the own blocks (`<theme id>:<name>`, `<plugin id>:<name>`) appended, theme first, then packs by id.
- Documents that name an own block the bundle does not provide stay **valid** (checked for structure only). The preview shows
  a placeholder, the build leaves the block out and warns `block_unavailable: ...`. A block style id that is unknown is ignored
  when rendering; one that is not `[a-z][a-z0-9-]{0,31}` is `invalid_variant`.
- **Building.** The site stylesheet is `/assets/site.<hash12>.css` (the engine's rules, then the theme's). The CSS of a plugin is a file of its
  own, `/assets/pack.<id>.<hash20>.css`, linked by the pages that use one of the pack's blocks only (links in the head after the site stylesheet, packs
  sorted by id). Scripts: `/assets/theme.<hash20>.js` on every page (404 included) and `/assets/pack.<id>.<hash20>.js` on the pages that use one of the
  pack's blocks, as `<script src="<basePath>/assets/..." defer></script>` in the head after the links. Referenced assets and fonts are hashed
  files that carry their owner, `/assets/theme.<hash20>.<ext>` and `/assets/pack.<id>.<hash20>.<ext>`; the hash is the first 20 hex characters of the
  SHA-256 of the content. Two different files with one address are a build error (`asset_collision: ...`). Binary files are `SiteFile`s with
  `encoding: 'base64'`. The same bundle gives the same bytes. Build warnings: `block_unavailable`, `block_template_invalid`, `theme_css_invalid`
  (the stylesheet is left out), `theme_invalid`, `pack_invalid`, `asset_missing`, `needs_storage` (a pack block that keeps data in the browser on a
  site with theme scripts). A bundle without `theme` and `packs` is byte-identical to the bundles of earlier versions. A block or a page that
  exceeds the work budget (see "Limits") is a build error that names the block (`template_output_limit`, `template_iteration_limit`,
  `site_render_limit`); the build never hangs and never leaves a block empty silently.
- **Previewing.** `renderPreview(bundle, pageId, { assets })` and `renderPreviewBlock(...)` take `assets: (ref: AssetRef) => string | null`
  (`ref` = `{ owner: 'theme' | 'pack', id, path, kind: 'asset' | 'script' }`), which gives the address of a file of the package; the CSS is
  inline. Without a resolver images and fonts of at most 2 MB become `data:` addresses and no script is linked. Own blocks carry
  `data-block-id` on their root and `data-qs-field="<field>"` on an element whose only content is one `{{field}}` of a `string` or
  `text` field (top level, not in `{{#each}}`), in the preview only.
  **`renderPreviewDocument(bundle, pageId, options): { html, csp, sandbox }`** is `renderPreview` plus what the host must apply to the frame that shows it.
  **The frame is `<iframe sandbox="<sandbox>" srcdoc="...">` (or a blob URL), where `sandbox` is the returned value, and NEVER has `allow-same-origin`;
  never load the preview from a same-origin `src`.** `sandbox` is `'allow-scripts'` when the page carries a script of the theme or of a plugin and `''` (everything
  sandboxed) when it carries none; **it never holds `allow-top-navigation`, `allow-popups`, `allow-forms`, `allow-modals` or `allow-same-origin`** (a host that writes its own value must leave them out too: `allow-scripts` alone). Why: a script of a theme is allowed by design; in a frame on the Console's origin it could read the Console's storage
  (`localStorage`, the session token) and call its API as the administrator. A `<meta http-equiv="Content-Security-Policy">` cannot sandbox (browsers ignore the
  `sandbox` directive there), so the attribute is the only way, and `csp` does not repeat it. `csp` is the policy (as a response header, or in the `<meta>` of a
  `srcdoc`, which cannot carry `frame-ancestors`): `default-src 'none'`; `script-src` the **exact addresses** the `assets` resolver gave for scripts (`'self'` for a
  relative one, `blob:` for a blob URL, `'none'` without a resolver); fonts only from the origins of the resolved addresses; styles inline; frames only the YouTube
  and Vimeo embeds; `connect-src 'none'`, `form-action 'none'`, `base-uri 'none'`, `frame-ancestors 'self'`. **When scripts run, images and media may come only from
  `data:`, `blob:` and the origins of the resolved addresses, never from any `https:` host** (a script could send data out in an image address); a page with no script
  keeps `img-src 'self' data: https:` for the site's own pictures. `previewCsp(origins, { scripts?, scriptSources? })` builds the same string (the default is the
  strict one). Every page of a preview and of a build of a site with a theme or plugins is also scanned once by `checkBuiltScripts` and each own block's output is
  read again (see "Defence in depth" below); a failure throws.
  **What a preview shows to the theme's code, and the limit that stays.** The preview document holds the page as drawn (the editor's draft text, the media addresses, the fields of the sample rows
  that a block shows; no other field of a row, no comment, no token, no setting the page does not draw) and the engine never puts a token or a credential in it; do not add one in the frame's URL or in `data`. A script that runs in
  the frame can still read everything the frame shows and **navigate the frame itself** (`location = 'https://other/?' + document.body.innerText`): `sandbox` without `allow-top-navigation` keeps it from moving the Console, and
  `connect-src 'none'`, `form-action 'none'`, `base-uri 'none'` and the image/media policy close every other way out, but CSP has no reliable directive for a navigation of the frame itself (`navigate-to` is not supported by browsers).
  So treat the draft and the sample rows as visible to the theme's code. For a theme you have not reviewed, preview **without its scripts**: give an `assets` resolver that returns `null` for `ref.kind === 'script'`
  (the document then links no script and `sandbox` is `''`), or serve previews from an origin of their own that holds nothing.
- `baseTheme`: the built-in theme `base` (`ThemeManifest`: the tokens of `defaultTheme`, the eight presets as schemes). No files; a
  package cannot use the id `base`.

### For theme authors

- **Colours inside a coloured section.** `.qs-on-primary`, `.qs-on-dark` and a palette background redefine `--qs-text`, `--qs-muted`, `--qs-primary`, `--qs-border`
  and the button variables for what is inside them. The root also publishes the palette's originals, which no section class touches: `--qs-brand` (the primary colour),
  `--qs-brand-hover`, `--qs-brand-text` (text on `--qs-brand`), `--qs-root-text` and `--qs-root-bg` (the page's text and background). Use them to reach the brand colour
  inside such a section, e.g. `.qs-on-dark .my-badge { background: var(--qs-brand); color: var(--qs-brand-text) }`.
- **Base styles.** `figure` has no default margin (the image, table, video and quote blocks are `figure`s).
  The margin reset of those blocks (`:where(.qs-table){margin-block:0}`, also image, video, quote, data-image) has zero specificity, so the block spacing settings (`.qs-b.qs-mt-*`) and your own
  block-style rules always win over it, whatever the order of the stylesheets.
- **Alt text of a picture named by a package path.** A site's picture has its alt text on the media item; a package's picture has no media item, so the alt is a setting
  next to the media field: the field `image` has `imageAlt` (also inside list items). `""` marks a decoration. `theme check` warns `missing_alt` for a picture without one and
  fails `invalid_alt` for a value that is not text, longer than 300 characters or has control characters. `packageMediaAlt(settings, 'image')` gives the declared alt
  (`null`: none). Whoever applies the theme (the server, `scripts/preview-theme.mjs`) copies it to the media item it makes from the file.
- **Name of a navigation.** The `menu` block has an optional field `label` (at most 60 characters): the `aria-label` of its `<nav>`; without it the menu's name is used (the header and
  footer chrome keep "Main" and "Footer"). A name used twice on a page is numbered ("Sidebar 2"), so a sidebar that reuses the footer menu is not announced "Footer".
- **Field types for own blocks** are those of the catalogue; `anchor` *declares* an anchor on the page (twice is `duplicate_anchor`), `anchorRef` *refers* to one: the value is
  validated as an anchor name (`invalid_anchor`), never declared, and `{{target}}` writes `#name` (`#` when empty or invalid), so a contents list writes `<a href="{{target}}">`
  (`#{{target}}` is `anchor_ref_prefix`).

### Template language (own blocks)

`{{field}}` (escaped), `{{md f}}`, `{{link f}}`, `{{media f}}`, `{{media f "alt"}}`, `{{asset "assets/x.svg"}}`, `{{children}}`,
`{{#if f}}...{{else}}...{{/if}}`, `{{#if (eq f "text")}}...{{else}}...{{/if}}` (or a number: `(eq f 3)`), `{{#each list}}...{{/each}}`, `{{@index}}` (0-based). Nothing else: no `{{{raw}}}`, no expressions,
no partials. Inside `{{#each}}` only the fields of the row are visible; `{{children}}` is not allowed there. The engine writes
`<div class="qs-b qs-x-<id>-<name> ..." data-block-id>` around the template's output, so the editor markers and block styles work whatever the template is.

**Equality.** `{{#if (eq field "value")}}` is true when a `select`, `string` or `text` field equals the literal (a `select` that is unset uses its default), or when a `number` field equals a number
literal (`(eq count 3)`, `(eq ratio 2.5)`). Only a literal on the right, in quotes for text, bare for a number; no other helper, no expression, no field on the right, no `ne`/`and`/`or`
(`template_syntax`). The text holds no `"`, `\`, `<`, `>`, `&` or control character and at most 64 characters. A boolean, list, link or media field, text compared with a number field or a number
with a string field is `wrong_field_type`. It stands where `{{#if}}` stands and each branch is checked on its own, so use it to write only the variant a select chose instead of
writing every variant and hiding them with CSS.

**Where a tag may stand (the template is checked per run).**
- `{{#if}}`, `{{#each}}`, `{{else}}` and their closers stand **only in element content** (the data state): never inside a tag, an attribute name or value, a
  comment, or the text of `<textarea>`/`<title>`/raw-text elements. A conditional attribute cannot be written (there is no helper for it); put the
  condition around a whole element.
- `{{children}}` and `{{md f}}` stand only in element content, never in a tag or attribute or in `<title>`/`<textarea>`. `{{children}}` is allowed once per template.
- Each **run** is checked on its own: the top level, every `{{#if}}` branch and every `{{#each}}` body. In a run, every element opened is closed (the end
  tags that HTML may omit: `p li dt dd tr td th thead tbody tfoot option optgroup colgroup caption rt rp` may stay open at the end of a run); an end tag with
  no start, a mis-nested end tag, a void element with an end tag (`</br>`) and a self-closing non-void (`<div/>`) are errors (`unbalanced_element`). Element nesting is at most 64.
- `<svg>` and `<math>` (any case, any prefix) are not allowed; icons are files in `assets/` used with `<img src="{{asset "assets/x.svg"}}" alt="">`.
- `<title>` and `<textarea>` hold no `<` (`rcdata_markup`).
- **A `<` in text must start a complete start tag or end tag inside the same run, or be written `&lt;`** (`bare_less_than`: `<` before a space, a digit, `=`, the end of the run,
  or anything that is not a letter or `/` + letter). Otherwise a `<` at the end of one `{{#if}}` branch could join the text after the block and make a tag nobody checked.
  A `>` needs no rule. A run may not end inside a character reference, nor have a value tag directly after `&...` (`entity_split`: write `&amp;`). No value tag may stand
  where it would supply or complete an element or attribute name (`template_tag_in_markup`).

- **Content model (round 3).** The HTML parser, not tag balance, decides what a browser builds, so: `{{children}}` stands only directly inside `div section article li td figure main aside header footer nav fieldset details blockquote`
  (`children_in_restricted_element`; also from an `{{#if}}` branch, where the parent is the element around the block); `{{md f}}` not directly inside `p h1-h6 ul ol menu dl table thead tbody tfoot tr colgroup select optgroup datalist option button summary caption`
  (`markdown_in_restricted_element`); the outermost elements of a template may not be `li dt dd tr td th thead tbody tfoot colgroup col caption option optgroup rt rp` (`root_needs_parent`: the block's wrapper is a `div`, where a parser drops or moves them). At build time the output of every own block is
  also read with the parser's tree rules (implied end tags, `li`/`dd`/`dt`/`option` closing the open one through a `div`, `p` closed by blocks, nested `a`/`button`/`form`/headings, table foster parenting and implied `tbody`, select content, mis-nested formatting elements, foreign content of `<svg>`); anything the parser would change is `block_output_unsafe`.
  **Since round 4 the check reads the same tree rules at every depth**: each start tag of the static markup is tested with the parser model of the build (inside the wrapper `<div>`, or the elements around an `{{#if}}`/`{{#each}}` run), and the slots stand where their output may: `{{button f}}` as a `<form>` (so not in a `p` at any depth, and never inside an `a`, `button`, `label` or `form` at any depth: `button_in_restricted_element`), `{{md f}}` as a `<p>`, `{{children}}` as a `<div>`; text or a value directly inside `table`, `thead`, `tbody`, `tfoot`, `tr` or `colgroup` is refused too. Everything else the parser would change is `html_content_model` (a `col`, `tr`, `td` or `caption` outside its table parent, a `div` in a `p` or a `table`, a second `li` in an open `li`: an end tag may be left out only where the parser keeps the tree, at the end of the parent). A template the check accepts is never refused by the build's re-read of its output. **References to ids** (`for`, `list`, `headers`, `itemref`, `usemap`, `aria-labelledby`, `-describedby`, `-controls`, `-owns`, `-activedescendant`, `-details`, `-errormessage`, `-flowto`, and the `name` of a `<details>` group) may only name an `id` (or the `name` of a `<map>`) that the same template defines, in any of its `{{#if}}`/`{{#each}}` runs, written the same way (`for="n-{{x}}"` pairs with `id="n-{{x}}"`): else `id_reference_undefined`, so a theme cannot aim a label at a control of the site's own forms or tie its `<details>` to another block's.
- **Attributes are an allow-list** (`unknown_attribute`): the global ones (`class id title lang dir role tabindex hidden translate inert itemscope itemprop itemtype itemid itemref`, `aria-*`, `data-*`) and the usual ones of each element (see `ELEMENT_ATTRIBUTES` in `src/block-template.ts`; an element that is not listed has the global ones only).
  `referrerpolicy` is `no-referrer`, `same-origin`, `strict-origin` or `strict-origin-when-cross-origin`, and `crossorigin` is empty or `anonymous`, written out (`unsafe_attribute_value`). A raw `<` in an attribute value is `less_than_in_attribute` (write `&lt;`; a `data:` svg image is written percent-encoded, `%3Csvg ...`).
  `id` and `name`: a fixed value may not be a name that scripts read from `document` or `window` (`RESERVED_DOM_NAMES`, e.g. `getElementById`, `cookie`, `location`, `name`, `top`, `dataLayer`) nor start with `qs-`, `qd-` or `__` (`reserved_dom_name`); a value built from a field starts with a fixed prefix of letters and digits ending in `-` or `_`, `id="item-{{x}}"` (`dom_name_needs_prefix`).
  The engine writes no script of its own, so its list is the names theme and pack scripts, the editor and the Console read.

**Refused elements and attributes** (denylist): script, style, iframe, object, embed, form, base, meta, link, html/head/body, math, svg, SVG animation, `on*`, `style`,
`srcdoc`, `form`, `formaction`, `formtarget`, `formmethod`, `formenctype`, `ping`; `data-block-id` and `data-qs-*` are reserved; comments and `<!`/`<?` are refused (they
could forge the engine's region markers); a helper tag may not make an element or attribute name; `target` is `_blank` (the engine adds
`rel="noopener noreferrer"` right after the tag name) or `_self`.

**Addresses.** A URL attribute is either one `{{link}}`/`{{media}}`/`{{asset}}` tag or text that starts with `/` (not `//` and not `/\`), `#`, `?` or an
allowed scheme. Character references (named, with or without the `;`, and numeric) are decoded **first**, for every address and for `srcset`; then tabs, line breaks and
control characters are removed. A `srcset` is split the way the HTML algorithm does it (white space and commas; a comma with no white space after it belongs to the address) and every address in it is
checked; a named reference the checker does not know makes the value `unsafe_url`. A static address may have no scheme except:
`http:`, `https:`, `mailto:`, `tel:` and only as the `href` of an `<a>`; `data:` only for `<img src>` (an image type); everything else is refused. An address built
from a template (`{{link}}`, ...) is normalised after substitution; a result that starts with `//` or `/\` or has a scheme other than `http`, `https`, `mailto`, `tel`,
or a relative address with a `..` segment (also `%2e%2e`), is replaced by `#` with a warning. `{{link}}` etc. wrap the whole value, so the normalised text is what is written.

**Limits.** 64 KB template, each depth 3, nesting 6, at most 2000 iterations per `{{#each}}` (and the rows of the data, checked), 256 KB of own output per
template (the output of `{{children}}` is not counted twice), and a work budget **per page** (header, footer and every block of that page): 200,000 nodes visited and 32 MB
produced, reset for each page. One ceiling for the whole build (50,000,000 nodes, 1 GB) bounds what a hostile theme can make a build do (a few seconds of CPU at most; hosts still run `buildSite` off the request path); a 20,000-page site with its own header and footer uses about half of it.
Exceeding one is a build error (`template_output_limit`, `template_iteration_limit`, `site_render_limit`) naming the block; nothing is cut silently.
A port must keep every pass over a template or package input linear in its size.

**Intended refusals since the review of 2026-12-30.** Constructs that were accepted before and are now refused: a control tag
(`{{#if}}`/`{{#each}}`/`{{else}}`) inside a tag, attribute or comment; `{{md}}`/`{{children}}` in an attribute or `<title>`/`<textarea>`; `<svg>` and `<math>`;
unbalanced or mis-nested elements and `<div/>`; `{{children}}` twice; `http(s)`/`mailto`/`tel` addresses outside `<a href>`; `//host` addresses; `data:` addresses
outside `<img src>`; a `target` other than `_blank`/`_self`; `ping`, `form`, `formtarget`, `formmethod`, `formenctype`; `<` in `<title>`/`<textarea>`; nesting deeper than 64.
Since the re-review: a bare `<` (`bare_less_than`), a run that ends inside a character reference (`entity_split`), a `srcset` whose decoded value holds an address of another
site, `#{{anchorRef}}` (`anchor_ref_prefix`).
Since round 4 (2026-12-31): `html_content_model`, `id_reference_undefined`. Since round 3 (2026-12-31): `children_in_restricted_element`, `markdown_in_restricted_element`, `root_needs_parent`, `unknown_attribute`, `unsafe_attribute_value`, `less_than_in_attribute`, `reserved_dom_name`, `dom_name_needs_prefix`; a stylesheet that ends in a selector followed by `;` or in `};` (`css_unfinished`).

**Defence in depth.** Even if a template check had a hole, the engine reads what it wrote: (1) the output of every own block, `<div ...>...</div>`, is re-read with the tokenizer of
`checkBuiltScripts` (`checkBlockMarkup`): one balanced element with the wrapper the engine wrote, closed once at the very end, no comment but the engine's `<!--qs:...-->` markers,
nothing that `checkBuiltScripts` refuses; (2) when the bundle has a theme or plugins, every page a build writes (404 included) and every preview is scanned by `checkBuiltScripts` once
more with the page's own script addresses. A failure throws: `block_output_unsafe: the block <type> (<id>) on page <path> ...` or `built_page_unsafe: the page <path> ...`.

### CSS

`processCss(css, { baseDir, resolve }): { css, errors }`. A real tokenizer (comments, strings, escapes, `url()`); the output is written again
from tokens, so what the checker sees is what the browser sees. Refused: `@import`, any `url()` that is not a package file under
`assets/` or `fonts/` (resolved from `baseDir`, rewritten with `resolve`), a `#fragment` or a `data:image/...`, `expression()`,
`behavior`, `-moz-binding`, `image-set()`, `src()`, `image()`, `cross-fade()`, `<` outside strings, unterminated strings and comments.
Escapes are decoded first (`@\69mport`, `u\72l(`). Each stylesheet must be balanced **by itself** (`( [ {` and their closers; `css_unbalanced`), so a stylesheet cannot
swallow what the engine writes after it. The written CSS never contains `<`: every character of a name that is not `[A-Za-z0-9_-]` or non-ASCII is a hex
escape with a closing space (`.md\3a flex`, `\3c `), and the engine writes `<` in the inline preview CSS as `\3c `. A stylesheet must end **between rules**: after a rule's `}` or after an at-rule statement's `;` (`@layer a;`; comments and white space after it do not count). One that ends inside a selector, an at-rule prelude (`@media print`) or after a lone `;` (also `a{b:c};`, since a `;` at the top level belongs to the next prelude) would swallow the first rule of the next stylesheet in the preview (`css_unfinished`). Limits: 512 KB per file.

### Package limits

400 files, 5 MB a file, 512 KB a stylesheet or script (at most 8 of each), 40 MB unpacked, 20 MB packed; paths `[a-z0-9._/-]`, at most 160
characters, no `..`, no hidden or empty segments. Fonts are `fonts/*.woff2` (a font has a valid family, a weight `100`..`900` or two of them, and a style
`normal` or `italic`), scripts `js/<name>.js`, images in `assets/` are png, jpeg, webp, gif, avif or svg
(png/jpeg/webp are checked by their signature; svg by the allow-list below). The cover `screenshots/cover.png` is 1600x1000. A package may also hold
`README.md`, `LICENSE`, `LICENSE.md` and `licenses/<name>.txt` (UTF-8 text, at most 64 KB each): accepted and never built. `theme check` and `theme pack` on a
folder skip every entry whose name starts with `.`, `node_modules` and `*.zip`, and say which.

**Serving the files of a theme or pack (required of every server).** The engine cannot enforce this, the servers must: every file under `/assets/` that a theme or a
pack brought (and above all `.svg`) is served with `Content-Type` of its type, **`X-Content-Type-Options: nosniff`** and
**`Content-Security-Policy: sandbox; default-src 'none'; style-src 'unsafe-inline'`**. The policy keeps an SVG that someone opens directly from running script
(and gives no origin to its links), whatever the checker missed.

**The SVG allow-list** (`svgProblem(text)`, one pass over the characters, no regular expression over the file): UTF-8; an optional `<?xml ...?>` only at the start;
comments only; no doctype, CDATA or other processing instruction; references: the five predefined and numeric ones (never 0, controls, surrogates, above U+10FFFF); at
most 512 KB and depth 64. The root is `svg` with `xmlns="http://www.w3.org/2000/svg"`. Elements (no prefix): `svg g defs symbol use title desc marker path rect circle
ellipse line polyline polygon text tspan textPath linearGradient radialGradient stop pattern clipPath mask`. Attributes: a fixed list of presentation and geometry
attributes (`SVG_ATTRIBUTES` in `src/svg-check.ts`) plus `data-*` and `aria-*`; never `on*` (any ASCII case), never `style`; the only prefixed names are `xlink:href`,
`xml:space`, `xmlns:xlink`; no duplicates; values quoted, no `<`, no backslash. `href`/`xlink:href` is exactly `#id`; any value that contains `url(` (ASCII case-folded) is exactly
`url(#id)`; a value with `(` calls only `url(#id)`, `rgb`, `rgba`, `hsl`, `hsla`, `matrix`, `translate`, `scale`, `rotate`, `skewX`, `skewY` and has no quote
(so no `image-set(`, `src(`, `var(`, `calc(`); the XML declaration names no encoding but UTF-8; at most 64 `<use>` and none inside an element another `<use>` points to
(no chains); `id` and the target of a reference match `[A-Za-z_][A-Za-z0-9_.-]{0,63}` **anchored at both ends (`\z`/full match; Python `$` matches before a final newline)**.
Case folding is ASCII only in every check (`A-Z` to `a-z`, nothing else). The same checks run on the SVG files of packs (`checkBlockPack`).

### The script form of a built page

`checkBuiltScripts(html, allowedAddresses, plan?): { ok, code?, message?, scripts }` is the check a server that cannot render runs on the HTML it stores. It is **one
left-to-right pass over the characters**, the same in every language; the specification is the comment at the top of `src/script-forms.ts` and the cases are
`vectors/site-theme/script-forms.json` (60+). In short: ASCII case folding only; a tag starts at `<` followed by an ASCII letter; the start tag is read the way a
browser reads it (name, attributes with quoted or unquoted values, `/`), and anything it cannot read is `markup_not_allowed`; **nothing is skipped** (comments, raw text,
CDATA and svg content are scanned like text, so no state of a browser can hide a tag from the pass). Refused: every `<script` that is not exactly
`<script src="<allowed address>" defer></script>` (`src` once, `defer` once without a value, nothing else, `</script>` right after) and any `</script`; any attribute
starting with `on`, `srcdoc`, `attributionsrc`, `ping` and `imagesrcset`, a `referrerpolicy` that is not `no-referrer`, `same-origin`, `strict-origin` or `strict-origin-when-cross-origin`, a `crossorigin` with a value other than empty or `anonymous`; `base`, `frame`, `frameset`, `object`, `embed`, `applet`, `portal`, `fencedframe`, `noscript`, `xmp` and the SVG animation elements;
`<iframe>` unless its `src` is the YouTube (no-cookie) or Vimeo embed the `video` block writes; `<meta http-equiv>`; `<link>` whose `rel` has `import` or `modulepreload`, or `preload`
with `as=script`; `javascript:`, `vbscript:` and `data:` (a `data:image/` address is allowed only in the `src` and `srcset` of `img` and `source`) in `href src srcset action formaction poster data cite background longdesc ping manifest codebase usemap icon
dynsrc lowsrc xlink:href attributionsrc imagesrcset profile archive classid` after decoding character references and removing every character up to U+0020 and U+007F. The result does not depend on the order of the
allowed addresses. An allowed address is `<basePath>/assets/theme.<16-64 hex>.js` or `<basePath>/assets/pack.<id>.<16-64 hex>.js` (else `invalid_script_address`).
Codes: `script_not_allowed`, `markup_not_allowed`, `invalid_script_address`.

The third argument is the **plan of the page**: `siteBuiltPlan(bundle, pageId)` = `{ head: string[], bodyEnd: string[], forms: string[] }`, built from the same code the build writes
the page with (`siteScriptTags(site, pageId)` gives `head` and `bodyEnd`, `siteFormTargets(bundle)` gives `forms`). `head` and `bodyEnd` are the **exact `<script>…</script>` strings** the engine writes
for the site's own scripts on that page: the plain tag, the consent-gated `<script type="text/plain" data-qs-consent="…" data-src="…" …></script>` (with its `integrity`, `crossorigin`, `data-*`),
and, at `bodyEnd`, the engine's forms script (`<script src="<basePath>/assets/site.<hash>.js" defer></script>`) and the consent file with its banner texts
(`<script src="…" defer data-qs-site="<site id>" data-qs-text="…" data-qs-accept="…" data-qs-reject="…"></script>`), which is last. A `<script` that is not a theme or pack script is accepted only when the characters
from its `<` to the end of its `</script>` equal one planned tag **byte for byte** (case, quotes, attribute order and spaces included), the tag is not used up yet (each planned tag counts once;
every planned tag is optional on a page: a server need not require it), and it stands in its placement: a `head` tag before the first `</head` (followed by white space, `/` or `>`, ASCII case folded),
a `bodyEnd` tag after it. A tag planned only for another page is therefore `script_not_allowed`. The addresses these tags load (`data-src` of a consent-gated tag, else `src`) are in `scripts`,
in page order. Without a plan the page may hold no script of the site's own list. The uploader of a built page can thus neither drop a consent gate or an `integrity` hash, nor change the category
or the banner text, nor put a script on a page the owner left out. An absolute `https` address is accepted only inside such a tag: the second argument (theme and pack scripts) still refuses one
with `invalid_script_address`.

**Forms.** `<form>` needs `method="post"` (exactly, lower case) and an `action` that is a path of this server (one `/`, not `//`, no backslash or white space) **that is in `plan.forms`**: the `action` of
each form of the bundle and `<actionsPath>/<id>` of each action that is enabled and has a `flowId` (none with `site.flows === false`). Anything else is `markup_not_allowed`: another path of the server,
another site's action, an action that is off. In a built page no element has `formaction`, `formenctype`, `formmethod`, `formtarget` or `formnovalidate`, and a `<form>` has no `enctype` and no `target`
(the engine writes none of them). A block's output (`checkBlockMarkup`, the own blocks of themes and plugins) is scanned without a plan: it is only checked for the shape of the action and for the
attributes above; a template may not write `enctype` or `formnovalidate` either (`forbidden_attribute`).

## Site scripts

The owner of a site can add analytics and similar scripts. They are trusted as the owner is (a script has the whole page), so they are kept apart from the theme and the
blocks: **`bundle.site.scripts`** is a list of at most 20 entries `{ id, name, enabled, kind, placement, pages, consent, … }`:

| field | |
|---|---|
| `kind` | `preset` (`preset` + `values`), `external` (`src`, `attributes`) or `code` (`code`, at most 64 KB) |
| `src` | an absolute `https` address (host with a dot, no credentials, no white space, quote or angle bracket, at most 2000 characters) |
| `attributes` | `async`, `defer` (no value), `type: 'module'`, `crossorigin` (empty or `anonymous`), `integrity` (sha256/384/512), `data-*` (not `data-qs-*`, `data-src`, `data-type`: the engine writes those) |
| `placement` | `head` or `bodyEnd` |
| `pages` | `'all'`, `{ only: [pageId] }` or `{ except: [pageId] }` |
| `consent` | `none`, or `analytics`, `marketing`, `preferences` |

`validateSiteScripts(scripts, { pageIds? })` returns `{ path, code, message }[]` (`path` like `scripts[2].values.measurementId`); codes: `invalid_type`, `too_many_scripts`,
`invalid_script`, `invalid_script_id`, `duplicate_script_id`, `invalid_script_name`, `invalid_placement`, `invalid_consent`, `invalid_pages`, `unknown_page`, `invalid_kind`,
`unexpected_field`, `unknown_preset`, `unknown_preset_value`, `missing_preset_value`, `invalid_preset_value`, `invalid_src`, `invalid_script_attribute`, `invalid_integrity`,
`invalid_code`, `code_too_large`. `code`, names, attribute values and the site's texts and action names may hold no lone surrogate (half of a UTF-16 pair: it has no UTF-8 form, so the hash of the file would differ between languages), and `code` does not start with a byte order mark. A host should run it when it saves the list. The build itself is lenient: an invalid entry is skipped with the warning
`site_script_invalid: scripts[i] is skipped (<code>)`.

**`siteScriptPresets`** (catalogue): `{ id, label, description, values: [{ name, label, pattern, example, required, default? }], hosts, hostFrom?, suggestedConsent }` for Google
Analytics 4 (`ga4`), Google Tag Manager (`gtm`), Plausible, Matomo, Umami, Fathom, Microsoft Clarity (`clarity`), Meta Pixel (`meta-pixel`), Hotjar and Cloudflare Web Analytics
(`cloudflare`). Every value must match its `pattern` as a **whole value, with no line break: `$` stands for the end of the text** (a port uses `\A…\z` or `fullmatch`; Python's `$` would let a trailing `\n` through, which is a vector case), which is what makes it safe to write into the vendor's snippet. `hostFrom` names the value that is an `https` address
whose host is added to the hosts (a self-hosted Matomo or Umami).

**Rendering** (`buildSite`): a built page never holds an inline script. An `external` script is a `<script src>`; `code` and the inline part of a preset are written to
**one file per entry**, `/assets/site.<first 20 hex of the SHA-256 of the body>.js`, loaded with `<script src>`. The body of a `code` entry is exactly its `code`; the body of a preset
is its `inline` template with every `{{name}}` replaced, in one left-to-right pass and without reading the result again, by the value of `name` (valid by its pattern, or its default); the
`external` template (`src` and attribute values) is filled the same way. The templates are in `siteScriptPresets` (and in `dist/catalog.json`, with `engineScripts`). **`siteScriptFiles({ scripts })`**
returns `[{ address, body, entryId }]` (address without `basePath`; the engine's consent file has `entryId: 'qs-consent'`): a host serves these and a server that does not run the engine refuses
every `/assets/site.<hash>.js` of an uploaded version that is not in that list or in `engineScripts`. The tags come after the theme's and the packs' script tags,
in list order, in the `<head>` (`head`) or just before `</body>` (`bodyEnd`), on the pages the filter selects (the 404 page counts as a page without an id: `all` and `except`
apply). `BuildResult.scriptHosts` is the sorted list of the hosts of the enabled scripts (their `src` and what each preset talks to); a server adds them to its `script-src`,
`connect-src` and `img-src`. Every built page is checked with `checkBuiltScripts` and the plan of the page (see "The script form of a built page"); a **server that accepts a built page from a client** must check it with `siteBuiltPlan` of the same bundle, never with a list of addresses.

**Consent**: a script with a `consent` category is written as `<script type="text/plain" data-qs-consent="<category>" data-src="<address>" …>` (a browser does not run it), and the
engine's consent file (**fixed**: `engineScripts.consent` has its address, SHA-256 and body; it is linked with `defer` last at the end of the body, and the site id and the banner texts are the `data-qs-site`, `data-qs-text`, `data-qs-accept` and `data-qs-reject` attributes of that tag) is added only on pages that have such a script. It shows a banner (texts:
`bundle.site.consent` `{ text, accept, reject }`, else the default of the site's language, 11 languages), keeps the answers in `localStorage` under the key `qs-consent:<site id>` as `{ v: 2, a: { <category>: true|false } }` (a category the visitor never answered, for example one the owner added later, shows the banner again; earlier answers stay and their scripts run; the answer given then covers only the new categories, while `data-qs-consent-open` asks about all of them) (sites that share an origin do not share a choice), and on consent turns the
scripts of the accepted categories into real scripts; an element with `data-qs-consent-open` shows the banner again. It uses no `innerHTML` and no `eval`. Without a categorised
script there is no banner and no file.

The banner is built with class names only (no `style` attribute, so a `style-src 'self'` policy holds); its look is in the engine's base stylesheet, in `:where()` rules a theme may restyle
(it uses the theme's tokens, so dark mode follows; it is hidden in print and its entrance animation is off with `prefers-reduced-motion`). Classes: `qs-consent` (the card, `role="dialog"`,
`aria-live="polite"`, `aria-label` = the text), `qs-consent-text`, `qs-consent-actions`, `qs-consent-accept` (primary) and `qs-consent-reject` (secondary). Focus moves to the accept button only
when `data-qs-consent-open` opened the banner; Escape does nothing.

**Previews** (`renderPreview`, `renderPreviewDocument`, `renderPreviewBlock`) never include site scripts.

Presets are the vendors' documented loaders as of December 2026; **Meta Pixel, Hotjar and Clarity** use the vendors' standard minified loader and track only the page view, **Matomo** the
standard async loader (`trackPageView`, `enableLinkTracking`), and GTM omits the `<noscript>` iframe (not allowed in a built page). Vectors: `vectors/site-scripts/{validation,presets,build}.json`.

### Site texts

`bundle.site.texts` is an object of named texts (at most 100; name `[a-z][a-z0-9_]{0,39}`; text up to 2,000 characters, new lines allowed, no other control character): a phone number, opening hours, a
slogan that appears on many pages. **Any field of type `string`, `text` or `markdown`** (also in the rows of a list, and in own blocks of themes and plugins, which get it through their fields) may hold
`{ "bind": { "text": "<name>" } }` instead of text: the build writes the site's text there, as it would write the field's own (a `markdown` field renders it as markdown, a `string` field escapes it).
The text is taken **as the field takes its own**: a `string` is one line (line breaks become one space), a text longer than the field's `maxLength` (default 300 / 2,000 / 20,000) is cut there, and a `table` field gets no table of more than 100 rows or 12 columns (nothing is written); each change is the warning `site_text_fitted`. A `hero` whose title is bound is the page's `h1` when the text is not empty. A theme package may not bind a text (`text_in_theme`): it cannot know the names a site uses. A name the site does not have gives an empty text and the warning `site_text_missing`. `validateSiteTexts(texts)` returns `{ path, code, message }[]` (codes `invalid_type`, `too_many_texts`,
`invalid_text_name`, `invalid_text_value`); the build skips an invalid text with `site_text_invalid`; `validateDocument` with `refs.textNames` answers `unknown_text` for a binding to a text that is not in the list
(a field value that is an object with anything but `bind.text` is `invalid_type` as before). `BuildResult.textsUsed` is `{ <page id>: [names] }` (sorted; only pages that use any, the 404 page has the id `''`;
the header, footer and shared parts of a page count for that page): when a text changes a host rebuilds only those pages, because the other files do not change byte for byte. Vectors: `vectors/site-texts/{validation,bindings,build}.json`.

### Buttons that start a flow

`bundle.site.actions` is a list of at most 50 **actions** (`{ id, name, enabled, flowId?, input?, fields?, confirm?, success?, failure?, limit? }`, see `SiteAction`). A visitor never names a flow:
a button's link is `{ type: 'action', actionId, values? }` (a third kind beside `page` and `url`, valid in every `link` field; `refs.actionIds` makes an unknown id `unknown_action`).
`validateSiteActions(actions, { pageIds? })` returns `{ path, code, message }[]` (codes: `invalid_type`, `too_many_actions`, `invalid_action`, `invalid_action_id`, `duplicate_action_id`,
`invalid_action_name`, `invalid_flow_id`, `invalid_input`, `input_too_large`, `too_many_fields`, `invalid_field_name`, `duplicate_field_name`, `invalid_field_type`, `invalid_field_length`,
`invalid_confirm`, `invalid_success`, `unknown_page`, `invalid_failure`, `invalid_limit`); the build skips an invalid entry with `site_action_invalid: actions[i] is skipped (<code>)`.
`input` and `limit` belong to the server; the engine reads `name`, `enabled`, `flowId`, `fields`, `confirm`, `success` and `failure`. A field name is `[a-z][a-z0-9_]{0,31}` and not one of `RESERVED_ACTION_FIELDS`: the names the form uses itself (`website`, `_page`, `_block`, `_t`, `_consent`, `_action`) and every lower case property of a form or an element (`action`, `method`, `target`, `submit`, `elements`, `length`, `name`, `id`, …), because a browser lets a control of that name take the property over; all give `invalid_field_name`.

**Rendering.** Only a *button* can be an action (the `button` of `hero`, `cta`, `pricing`, `buttons`, … all go through one function); a link field that is written as an `<a>` (an image,
a card title, a menu item, a social icon) cannot hold a form, so an action there writes no link. A button with a usable action is

```html
<form class="qs-action" method="post" action="<actionsPath>/<actionId>" data-qs-confirm="…" data-qs-ok="…" data-qs-fail="…">
  <input type="hidden" name="<field>" value="…"> (only the values the action's `fields` allow, text of at most `maxLength`, numbers as numbers)
  <div class="qs-hp">…<input name="website">…</div> <input type="hidden" name="_page"> <input type="hidden" name="_block">
  <button type="submit" class="qs-btn qs-btn-…">label</button>
</form>
```

`<actionsPath>` is `site.actionsPath` (a path of the server, no trailing slash) else `/api/qd/site/public/sites/<site id>/actions`. An action that is off, not bound (`flowId` empty), unknown, a
theme's placeholder (`{ type: 'action', placeholder: '<name>' }`) or whose route is not a safe path is a **plain disabled button**; with `site.flows === false` (the host has no flows plugin) the button is
**left out**. The page then links the engine's **forms script** (`engineScripts.forms`, one fixed file `/assets/site.<hash20>.js`, only on pages that have such a form; a host accepts exactly that file): it
asks `data-qs-confirm` with `confirm()`, adds `_t` (milliseconds since the page opened: the time check for the server; without the script there is no `_t`, so a server must treat a missing `_t` as a
visitor without script), posts with `fetch` (`Accept: application/json`, no credentials), shows `message` of the answer (else `data-qs-ok` / `data-qs-fail`) in a `span` beside the form, and follows
`redirect` only when it is a path of this site: one `/` followed by a character that is not `/`, `\`, white space or a control character (or nothing), no control character anywhere, and `new URL(redirect, location.origin)` has the page's origin. It reads the address of the form with `getAttribute('action')`. Without the script the form posts the usual way (the server answers with a redirect) and **the confirmation question is not asked** (no inline script is
allowed, so the engine cannot do better).

**Values from a data row.** A value of an action link is text or `{ "from": "row", "field": "<field of the collection>" }`. Where the data is known (any button on an item page, and the
button every `data-list` can write on its rows with `rowActionLabel` + `rowAction`) a row value is written as a hidden input holding the field's token (`value="{{title}}"`), which the data fill
replaces and escapes like any token; only names in the action's `fields` are written, the field must be a `text` or `number` field of the data around the button (else the warning `action_row_field` and the input is
left out), and the server applies the type and length limits on the press (the fill happens after the build, so the engine cannot).

**Own blocks of a theme or a plugin.** `{{link f}}` of an action is empty and `{{#if f}}` is false for it (a link that cannot be an address); `{{button f}}` writes the form above for an action (its
label is the action's `name`) and nothing for any other link. A theme writes `{{#if cta}}<a href="{{link cta}}">…</a>{{/if}}{{button cta}}`. `{{button f}}` stands in the content of an element, never in an
attribute, `a`, `p`, `label`, `button` and the other elements that restrict their children (`button_in_restricted_element`).

**Themes and export.** A theme's pages may carry `{ type: 'action', placeholder: '<name>' }` (a disabled button until the owner binds an action); an action id in a theme package is `action_in_theme`.
`placeholderActionLinks(document, actions)` returns a copy of a document in which every action link is a placeholder named after its action: what an export uses, so it carries no action.

**The check of a built page** (`checkBuiltScripts`): every `<form>` needs `method="post"` and an `action` that is a form or action route of this site (`plan.forms`, see "The script form of a built page"), and
no element has a `formaction`; a form to another site is `markup_not_allowed`. Vectors: `vectors/site-actions/{validation,links,build}.json` and the `A1:` cases of `site-theme/script-forms.json` and `template-check.json`.

### Bundled themes (Node only)

The ten product themes ship inside the package (`themes/<id>/`, `_example` excluded; about 2.1 MB packed). `import { listBundledThemes, bundledThemeDir } from '@qodalis/site-engine/themes'`:
`listBundledThemes()` gives `[{ id, version, dir }]` sorted by id, `bundledThemeDir(id)` the absolute folder or `null`. Read a folder with `readThemePackage` (or zip it with `writeThemeZip`
from `/zip`), so a server bundles the themes without a sibling checkout.

### Zip packages for hosts (Node only)

`import { readThemeZip, writeThemeZip, readZip, writeZip, ZipError } from '@qodalis/site-engine/zip'`. The main entry stays free of `node:zlib` (it also runs in a browser); this
one is Node only. `readThemeZip(bytes)` runs the zip reader (traversal, symbolic links, overlap, zip-bomb, trailing-byte and header checks) and then `readThemePackage`; it
**never throws** for a bad archive: the result is `{ manifest, theme, errors, warnings, files }` with one error whose code is the `ZipError` code (`invalid_archive`,
`package_too_large`, ...). `writeThemeZip(files)` checks the files as a package and returns `{ ..., zip }`, the same bytes for the same files, or `zip: null` with the errors.
A server uploads with the first and downloads with the second, so it never assembles the steps itself.

### Command line

```sh
site-engine theme check <folder|file.zip>       # prints errors and warnings, exit code 1 on errors (hidden entries, node_modules and zips are skipped and named)
site-engine theme pack <folder> [--out <dir>]   # writes <id>-<version>.zip
```

`theme pack` writes a zip that is the same for the same folder: sorted entries, stored (not compressed), the timestamp 1980-01-01, mode 0644.
Reading a zip refuses symbolic links, `..` and absolute paths, encrypted or zip64 entries, entries that are larger than they say, a local header whose name or method differs from
the directory's, entries whose byte ranges overlap, bytes after the end record (its comment must run exactly to the end of the file), a directory that is not where the end record says,
and archives in several parts. The
example theme `themes/_example` is a fixture of the tests, not a product theme. `theme dev` (a watching preview server) is **not** part of the engine; it
belongs to the Console.


## Vectors

`vectors/` is committed and shipped in the package.

- `validation.json`: `[{ name, document, refs?, catalog?, errors: [{ path, code }] }]`, 465 cases: every code, every
  field type, containers and nesting, refs present and absent, valid documents (each template and one of every
  block). A case without `catalog` runs against `dist/catalog.json`; the few with `catalog` carry their own (to test
  `number`, required lists and `allowedChildren`, which the standard catalogue does not use). Compare `path` and
  `code` of every error, in order.
- `normalize.json`: `[{ name, document, normalized, errors }]`: `normalizeDocument(document)` must equal `normalized`
  (compare as JSON; some `document`s hold a plain `__proto__` key, so read the file with a parser that keeps it
  as an ordinary key), and validating `normalized` against the standard catalogue without refs gives `errors`.
- `validation.json` cases of dynamic data also carry `page` (`{ kind?, itemCollection? }`, the page that holds the
  document) and `refs.collections` / `refs.itemPages`; see "Dynamic data".
- `data/query.json` `[{ name, rows, options, items, total }]`: `queryRows(rows, options)`; `data/numbers.json`
  `[{ name, json?, value, text }]`: `formatNumber` (when `json` is present it is the number as written in the JSON text: read it as a double and compare, `value` is what JavaScript read); `data/dates.json` `[{ name, value, months?, text }]`: `formatDate(value, months)`
  (`text` is `null` for a refused date; no `months` means the English names); `data/segments.json` `[{ name, value, text }]`:
  `encodeSegment`; `markdown-lite.json` `[{ name, markdown, html }]`: `renderMarkdownLite`;
  `template/{regions,tokens,pager,item,security}.json` `[{ name, html, context, output }]`: `fillTemplate(html, ...)`
  where `context` is `{ collections?, row?, page?, url? }` and `collections` maps a collection id to `{ fields, rows }`
  (what the region may read) or `null` (unavailable); a collection that is not listed is unavailable too. Compare the
  output byte for byte. Nothing in them depends on a locale, a time zone or the runtime: month names are in the marker.
- `render/*.json`: `{ bundle, files: { "<path>": "<sha256 hex of the file content as UTF-8>" } }` for the bundles
  (minimal, every block, a site under `/site` with menus and a form, a non-indexable site without `baseUrl`, and `dynamic`:
  the three list layouts, a paged list at `/blog`, an item page `/blog/post` with tokens, `data-text` and `data-image`, and the sitemap region; and `dynamic-root`: an item page at the top, so its file is `/[key]`; and, from Phase 4, `designs`: every variant, styles with tablet/mobile overrides, `hideOn` in normalized form, palette colours and a dark-preset theme with custom tokens; `parts`: a header part, a footer part, a shared part used twice, a page with `header: 'none'`, a landing page and a theme with `buttons: 'outline'`).
- `warnings.json`: see "Parts". `theme.json` (46 cases): `validateTheme(tokens, { mediaIds? })` errors, see "Theme". `parts.json`: `validateChrome` / `validateParts` cases (`fn`: `page`, `site`, `parts`; `parts` = the site's parts, id → `{ kind }`); see "Parts". `validation.json` also has the cases of the Phase 4 styles, blocks, variants, `menu` / `part` fields (`refs.menuIds`, `refs.parts`), `shared_in_part` (`page: { part }`) and the limits (500 blocks, depth 6); `normalize.json` the `hideOn` → style cases.

- `site-texts/validation.json` `[{ name, texts, errors }]`; `bindings.json` `[{ name, value, textNames, errors }]` (the value as the `title` of a `hero`, `refs.textNames`); `build.json` `[{ name, bundle, html: { '/', '/about' }, textsUsed, warnings }]`.
- `site-actions/validation.json` `[{ name, actions, pageIds?, errors: [{ path, code }] }]` (`validateSiteActions`); `links.json` `[{ name, link, actionIds, errors }]` (the link in the `primaryLink` of a `hero`, `validateDocument` with `refs.actionIds`);
  `build.json` `[{ name, bundle, html, formsScript, warnings }]` (one case has the buttons with row values: list, table, item page) (the page `/` byte for byte, whether the forms script file is written, and the warnings).
- `site-theme/*.json` (from `scripts/site-theme-cases.ts`): `packages.json` `{ base: [{ path, text | base64 }], cases: [{ name, changes, errors, warnings? }] }`
  (the files of the example theme, and per case the changes to apply: a file with `text`/`base64` replaces or adds, `delete: true` removes,
  `append: true` adds even when the path exists; `errors` are `{ path, code }`, compared as sets; `warnings` only when present);
  `template-check.json` `[{ name, fields, container, template, files, errors: [{ code, line }], warnings }]`; `template-render.json`
  `[{ name, fields, container, template, settings, preview, env, output }]` (`env`: fixed media, asset addresses and children text; a url
  link is its address, a page link is `/p/<pageId>`; markdown is the identity); `css.json` `[{ name, css, baseDir, files, errors, output? }]`
  (a `url()` to a package file becomes `/built/<path>`; errors compared as sets of codes); `script-forms.json`
  `[{ name, html, allowed, ok, code? }]`: which `<script>` forms a server must accept and which refuse.
  `script-forms.json` cases may carry `plan` (`{ head, bodyEnd, forms }`, the third argument of `checkBuiltScripts`; the `M1:` and `M2:` cases are the plan rules).
  `vectors/site-scripts/validation.json` `[{ name, scripts, pageIds?, errors: [{ path, code }] }]` (`validateSiteScripts`, compare in order); `presets.json` `{ presets, cases: [{ id, values, hosts, parts }] }`
  (the catalogue with the templates, `engineScripts`, what each preset writes for its example values: `parts` are `{ kind: 'external', src, attributes }` or `{ kind: 'code', code }`); `build.json` `[{ name, bundle, scriptHosts,
  scriptFiles: [{ path, sha256 }], pages: [{ path, html }], plans: { <page id>: { head, bodyEnd, forms } } }]` (a build must write exactly these script files and pages, byte for byte, and `siteBuiltPlan` must give these plans; every page must pass `checkBuiltScripts` with its plan).
  `block-markup.json` `[{ name, html, ok }]`: `checkBlockMarkup(html)` (the output of an own block, wrapper included) is null exactly when `ok`: the read of a block's output with the tree rules of the HTML parser.

`npm run vectors` regenerates all of them from `scripts/` (`fixtures.ts`, `validation-cases.ts`: the expected
validation errors are written by hand; the render hashes come from the engine). A test fails when the files on disk
are out of date or the engine disagrees with them.

## Development

```sh
npm ci
npm run typecheck
npm test          # builds, then runs vitest (validation and render vectors, snapshots per block, security, CLI)
npm run build     # tsup (CJS, ESM, d.ts, bin) and dist/catalog.json
```

## License and fonts

Code, templates, styles and pictures: MIT, see `LICENSE`.

Fonts: the bundled themes carry self-hosted font files in `themes/<theme>/fonts/`, all under the SIL Open Font License 1.1. The licence of each font is next to it in `themes/<theme>/licenses/` and ships in the package, and each theme's `README.md` lists its fonts. That is why `package.json` says `MIT AND OFL-1.1`.

| Theme | Font families |
|---|---|
| atlas | Atlas Sans (IBM Plex Sans subset), Atlas Serif (Source Serif 4 subset) |
| ember | Bricolage Grotesque, Caveat, Figtree |
| folio | Inter Tight, JetBrains Mono, Unbounded |
| harbor | Fraunces, Hanken Grotesk |
| lumen | Geist, Geist Mono |
| manual | Manual Sans (Source Sans 3 subset), Manual Mono (Source Code Pro subset) |
| market | DM Sans, Outfit |
| quill | Instrument Sans, Newsreader |
| summit | Big Shoulders Display, Public Sans |
| verde | Atkinson Hyperlegible Next, Nunito |

IBM Plex Sans, Source Serif 4, Source Sans 3 and Source Code Pro reserve the font names "Plex" and "Source". The files here are Latin subsets, which the licence counts as modified versions, so they are renamed (in the font files and in the themes) and carry their original copyright notices.
