export interface PageDocument {
    version: 1;
    blocks: BlockNode[];
}

export interface BlockNode {
    /** Unique in the document, `[A-Za-z0-9_-]{1,32}`. */
    id: string;
    /** A catalogue block type. */
    type: string;
    settings: Record<string, unknown>;
    /** Legacy: `normalizeDocument` turns it into `style` (see the README). Still accepted and rendered. */
    hideOn?: Array<'mobile' | 'tablet' | 'desktop'>;
    /** Enumerated styles: `base` for every width, `tablet` (1024 px and below) and `mobile` (640 px and below) override it key by key. */
    style?: BlockStyle;
    /** A block style id of the site's theme (`blockStyles`): its class goes on the block's root. An id the theme does not have is ignored. */
    variant?: string;
    /** Only for container blocks. */
    children?: BlockNode[];
}

export interface StyleSet {
    paddingTop?: string;
    paddingBottom?: string;
    paddingX?: string;
    marginTop?: string;
    marginBottom?: string;
    gap?: string;
    width?: string;
    align?: string;
    background?: string;
    textColor?: string;
    borderColor?: string;
    /** A media id; `base` only. */
    backgroundImage?: string;
    overlay?: string;
    textSize?: string;
    radius?: string;
    border?: string;
    shadow?: string;
    minHeight?: string;
    hidden?: boolean;
}

export interface BlockStyle {
    base?: StyleSet;
    tablet?: StyleSet;
    mobile?: StyleSet;
}

export type FieldType =
    | 'string'
    | 'text'
    | 'markdown'
    | 'number'
    | 'boolean'
    | 'anchor'
    /** A reference to an anchor of the page (`about`): rendered as `#about`, validated as an anchor name, never declared (a contents list refers to a heading; `anchor` declares it). */
    | 'anchorRef'
    | 'select'
    | 'media'
    | 'link'
    | 'form'
    | 'collection'
    | 'datafield'
    /** The id of a menu of the site. */
    | 'menu'
    /** The id of a shared part of the site. */
    | 'part'
    | 'list';

export interface Field {
    name: string;
    label: string;
    type: FieldType;
    required?: boolean;
    maxLength?: number;
    min?: number;
    max?: number;
    /** `select`. */
    options?: Array<{ value: string; label: string }>;
    default?: unknown;
    /** `list`: the fields of one row. */
    itemFields?: Field[];
    maxItems?: number;
    /** `list`: the field shown as the row title. */
    itemLabel?: string;
    /** `false`: `{{field}}` tokens are never made in this setting, on any page (it holds an address, or a setting the server reads). */
    tokens?: false;
    /** `datafield`: the name of the field of the same block that holds the collection; absent: the collection of the item page. */
    collectionFrom?: string;
    /** `datafield`: only fields of these collection field types are accepted. */
    fieldTypes?: CollectionFieldType[];
    /** The field is required when the select `field` of the same block has one of `values` (its default counts when it is absent). */
    requiredWhen?: { field: string; values: string[] };
    /** The field is kept for old documents and still works, but the Console should not offer it (a newer field replaces it). */
    deprecated?: boolean;
    /** A `markdown` field that holds only a table: at most 100 rows and 12 columns (`too_many_items`), and only the lines with a `|` are rendered. */
    table?: boolean;
}

export type CollectionFieldType = 'text' | 'longtext' | 'markdown' | 'number' | 'boolean' | 'date' | 'url' | 'image' | 'list';

/** One row of a collection. */
export type DataRow = Record<string, string | number | boolean | string[] | null>;

export interface CollectionInfo {
    label?: string;
    /** The field that identifies a row in an item page address; null or absent: no item pages. */
    keyField?: string | null;
    fields: Array<{ name: string; label?: string; type: CollectionFieldType }>;
}

export type BlockCategory = 'layout' | 'content' | 'media' | 'marketing' | 'form';

export interface BlockDefinition {
    type: string;
    title: string;
    category: BlockCategory;
    /** Accepts children. */
    container?: boolean;
    /** Block types; absent = any non-section block. */
    allowedChildren?: string[];
    fields: Field[];
    /** Only valid on an item page. */
    itemPageOnly?: boolean;
    /** The style keys the block takes (the Console shows only these controls; the validator refuses others with `unknown_style`). */
    styles?: string[];
    /** The block styles the theme gives this block (`BlockNode.variant` is one of their ids). Absent: none. */
    variants?: ThemeBlockStyle[];
    /** Own blocks of a theme or a plugin: where the block comes from, and its group name in the palette (the manifest's `category`). */
    source?: { kind: 'theme' | 'pack'; id: string };
    group?: string;
    icon?: string;
    description?: string;
    /** Own blocks: the block keeps data in the visitor's browser (cookies, `localStorage`); see `ThemeBlock.needsStorage`. */
    needsStorage?: boolean;
}

/** One style key of the catalogue: what values it takes. */
export interface StyleKeyDefinition {
    /** The short name used in class names (`pt` in `qs-pt-lg`). */
    abbr: string;
    /** `enum`: one of `values`; `color`: one of `values` or `palette:<id>` (`paletteRef` is the pattern of the whole value); `media`: a media id of 1 to `maxLength` code points; `boolean`. */
    kind: 'enum' | 'color' | 'media' | 'boolean';
    values?: string[];
    paletteRef?: string;
    maxLength?: number;
    /** `true`: only the `base` set may hold it, not `tablet` or `mobile`. */
    baseOnly?: boolean;
}

export interface Catalog {
    version: 1;
    blocks: BlockDefinition[];
    /** The style system: the breakpoints and, in the order the rules are written, every style key with its values. Which keys a block takes is `BlockDefinition.styles`. */
    styles?: { breakpoints: string[]; keys: Record<string, StyleKeyDefinition> };
    /** The presets of "Site scripts", with their templates (`fillPresetTemplate`). */
    siteScriptPresets?: unknown[];
    /** The scripts of the engine itself (the consent file): address, SHA-256 and body. */
    engineScripts?: Record<string, { address: string; sha256: string; body: string }>;
}

/** A value of an action link taken from the row of the data the button sits in (an item page, or a row of a `data-list`): the field's value when the page is filled. */
export type RowValue = { from: 'row'; field: string };

/**
 * Where a link goes. `action`: a button that starts something on the server ("Buttons that start a flow"): `actionId` is an entry of
 * `site.actions`, `values` the visitor-sendable values the action's `fields` allow. `placeholder` (no `actionId`) is a button a theme ships
 * for an action the owner has not made yet: it is written disabled.
 */
export type LinkValue =
    | { type: 'page'; pageId: string }
    | { type: 'url'; url: string }
    | { type: 'action'; actionId: string; values?: Record<string, string | RowValue> }
    | { type: 'action'; placeholder: string };

/** What the visitor of an action sees afterwards. */
export type SiteActionSuccess = { message: string } | { pageId: string };

/** A thing a button of the site starts (see "Buttons that start a flow" in the design). The engine uses `name`, `enabled`, `flowId` (bound or not), `fields`, `confirm`, `success` and `failure`; `input` and `limit` are the server's. */
export interface SiteAction {
    /** `[A-Za-z0-9_-]{1,32}`, unique in the list. */
    id: string;
    name: string;
    enabled: boolean;
    /** The flow to start; `null` or absent: not bound yet (its buttons are written disabled). */
    flowId?: string | null;
    /** Fixed values handed to the flow (JSON, at most 4 KB). */
    input?: Record<string, unknown>;
    /** The names the visitor may send, with a type and a length limit. */
    fields?: Array<{ name: string; type: 'text' | 'number'; maxLength: number }>;
    /** The question asked before it runs. */
    confirm?: string;
    success?: SiteActionSuccess;
    failure?: string;
    /** Runs per visitor address per hour (default 10) and per site per hour (default 1000). */
    limit?: { perVisitor?: number; perSite?: number };
}

export interface ValidationError {
    path: string;
    blockId?: string;
    code: string;
    message: string;
}

export interface Refs {
    mediaIds: Iterable<string>;
    formIds: Iterable<string>;
    pageIds: Iterable<string>;
    /** Ids of the site's actions (`action` link targets); absent: not checked. */
    actionIds?: Iterable<string>;
    /** Names of the site's texts (`{ bind: { text } }` values); absent: not checked. */
    textNames?: Iterable<string>;
    /** Ids of the site's menus (`menu` fields); absent: not checked. */
    menuIds?: Iterable<string>;
    /** Part id → `{ kind }`: the parts of the site (`part` fields and the `header`/`footer` of a page); absent: not checked. */
    parts?: Record<string, { kind: PartKind }>;
    /** Ids of the theme's palette colours (`palette:<id>` in a style); absent: not checked. */
    paletteIds?: Iterable<string>;
    /** Collection id (`<source>/<collection>`) → what the site may use. A missing object means no collection is known. */
    collections?: Record<string, CollectionInfo>;
    /** Page id → the collection of that item page; only for the `not_an_item_collection` check of a list's item page. */
    itemPages?: Record<string, string>;
}

/** What the validator needs to know about the page that holds the document. */
export interface PageContext {
    /** The document is the document of a part of this kind, not of a page: a `shared` block is then `shared_in_part`. */
    part?: PartKind;
    /** `page` (default) or `item`. */
    kind?: 'page' | 'item';
    itemCollection?: string | null;
}

export type FontKey =
    | 'system-sans'
    | 'system-serif'
    | 'system-mono'
    | 'humanist'
    | 'geometric'
    | 'classic';

export interface Palette {
    background: string;
    surface: string;
    text: string;
    muted: string;
    primary: string;
    primaryText: string;
    border: string;
}

/** A named colour of the site (`palette:<id>` in a style): one value for light and one for dark mode. */
export interface PaletteColor {
    /** `[a-z0-9-]{1,32}`, unique. */
    id: string;
    /** 1 to 40 characters. */
    name: string;
    light: string;
    dark: string;
}

/** A font the site uploaded (a `woff2` media). */
export interface CustomFont {
    /** `[a-z0-9-]{1,32}`, unique; `fontBody` and `fontHeading` use it as `custom:<id>`. */
    id: string;
    /** The CSS family name: `[A-Za-z0-9 ._-]{1,40}`. */
    family: string;
    /** The id of a `font/woff2` media. */
    media: string;
    /** 100 to 900 in steps of 100; default 400. */
    weight?: number;
}

export interface ThemeTokens {
    colors: Palette;
    darkMode: 'off' | 'auto';
    darkColors: Palette;
    /** A `FontKey`, or `custom:<id>` of `fonts.custom`. */
    fontBody: FontKey | string;
    fontHeading: FontKey | string;
    scale: 'compact' | 'regular' | 'spacious';
    /** 0..24 px. */
    radius: number;
    /** 960..1440 px. */
    containerWidth: number;
    buttonStyle: 'solid' | 'outline';
    /** `auto` (default): follow the visitor's `prefers-color-scheme` as `darkMode` says; `light`: always the light colours; `dark`: always `darkColors`. */
    scheme?: 'auto' | 'light' | 'dark';
    /** Absent: `buttonStyle`. */
    buttons?: 'solid' | 'outline' | 'pill';
    /** Elevation of cards and panels; default `md`. */
    shadow?: 'none' | 'sm' | 'md' | 'lg';
    /** Vertical rhythm; default `normal`. */
    density?: 'compact' | 'normal' | 'airy';
    /** 400, 500, 600, 700 (default) or 800. */
    headingWeight?: number;
    /** Up to 12 named colours. */
    palette?: PaletteColor[];
    fonts?: { custom?: CustomFont[] };
}

export interface MenuItem {
    label: string;
    link: LinkValue;
    newTab?: boolean;
    /** One level only. */
    children?: MenuItem[];
}

export type FormFieldType =
    | 'text'
    | 'email'
    | 'tel'
    | 'url'
    | 'number'
    | 'date'
    | 'textarea'
    | 'select'
    | 'checkbox';

export interface FormField {
    name: string;
    label: string;
    type: FormFieldType;
    required: boolean;
    maxLength?: number;
    options?: string[];
    placeholder?: string;
}

export interface BundleForm {
    id: string;
    action: string;
    fields: FormField[];
    submitLabel: string;
    successMessage: string;
    errorMessage: string;
    consentLabel: string | null;
}

export interface BundleMedia {
    url: string;
    alt: string;
    width: number | null;
    height: number | null;
    contentType: string;
}

export type PartKind = 'header' | 'footer' | 'shared';

/** A header, a footer or a shared piece of page: a document the site renders on its pages. */
export interface BundlePart {
    /** `[A-Za-z0-9_-]{1,64}`. */
    id: string;
    kind: PartKind;
    name?: string;
    document: PageDocument;
}

export interface BundlePage {
    id: string;
    /** '/', '/about', '/about/team'. */
    path: string;
    title: string;
    layout: 'default' | 'narrow' | 'landing';
    document: PageDocument;
    seo: {
        title: string;
        description: string;
        ogImageMediaId: string | null;
        canonicalUrl: string;
        noindex: boolean;
    };
    inSitemap: boolean;
    updatedAt: string;
    /** `page` (default) or `item`: an item page is served once per row of `itemCollection`, at `<path>/<key>`. */
    kind?: 'page' | 'item';
    itemCollection?: string | null;
    /** `default` (the site's header, or the built-in one), `none` or the id of a part of kind `header`. */
    header?: string;
    /** `default`, `none` or the id of a part of kind `footer`. */
    footer?: string;
}

export type ConsentCategory = 'analytics' | 'marketing' | 'preferences';

/** A script the site's owner added: analytics, a tag manager, a widget, their own code. Trusted as the owner is; see "Site scripts" in the README. */
export interface SiteScript {
    /** `[A-Za-z0-9_-]{1,32}`, unique in the list. */
    id: string;
    /** The label in the list, 1 to 80 characters. */
    name: string;
    /** Off keeps the entry without sending it. */
    enabled: boolean;
    kind: 'preset' | 'external' | 'code';
    /** `kind: 'preset'`: the id of an entry of `siteScriptPresets` and the values it asks for. */
    preset?: string;
    values?: Record<string, string>;
    /** `kind: 'external'`: an absolute `https` address, and the attributes `async`, `defer`, `type` (`module`), `crossorigin`, `integrity` and `data-*`. */
    src?: string;
    attributes?: Record<string, string | true>;
    /** `kind: 'code'`: JavaScript, at most 64 KB. It is written to a file, never inline. */
    code?: string;
    placement: 'head' | 'bodyEnd';
    /** `all`, only the listed pages, or all pages except the listed ones (page ids). */
    pages: 'all' | { only: string[] } | { except: string[] };
    /** `none`, or the category the visitor must accept first. */
    consent: 'none' | ConsentCategory;
}

/** The texts of the consent banner (present only when a script has a consent category); a missing text is the default in the site's language. */
export interface SiteConsentTexts {
    text?: string;
    accept?: string;
    reject?: string;
}

export interface SiteBundle {
    engine: 1;
    site: {
        id: string;
        name: string;
        /** BCP-47. */
        language: string;
        /** Absolute origin + prefix, no trailing slash; '' when unknown. */
        baseUrl: string;
        /** '' or '/prefix'. */
        basePath: string;
        title: string;
        description: string;
        logoMediaId: string | null;
        faviconMediaId: string | null;
        headerMenuId: string | null;
        footerMenuId: string | null;
        footerText: string;
        indexable: boolean;
        theme: ThemeTokens;
        homePageId: string;
        /** The id of the header part pages use by default; null or absent: the built-in header (the logo and the header menu). */
        header?: string | null;
        /** The id of the footer part pages use by default; null or absent: the built-in footer (the footer menu and text). */
        footer?: string | null;
        /** The scripts the owner added (at most 20), in the order they are written. */
        scripts?: SiteScript[];
        /** The banner texts for the scripts that need consent. */
        consent?: SiteConsentTexts;
        /** Named texts of the site (at most 100) that any text field can show: `{ bind: { text: '<name>' } }`. */
        texts?: Record<string, string>;
        /** The actions buttons start (at most 50). */
        actions?: SiteAction[];
        /** `false`: the host has no flows plugin, and buttons that start a flow are left out of the page. Absent: available. */
        flows?: boolean;
        /** The route the actions post to (root-relative, no trailing slash); default `/api/qd/site/public/sites/<site id>/actions`. */
        actionsPath?: string;
    };
    /** The pages to render. */
    pages: BundlePage[];
    menus: Array<{ id: string; name?: string; items: MenuItem[] }>;
    forms: BundleForm[];
    media: Record<string, BundleMedia>;
    /** Headers, footers and shared pieces; absent: none. */
    parts?: BundlePart[];
    /** The collections the site may use, by id (`<source>/<collection>`), with their public fields. */
    collections?: Record<string, CollectionInfo>;
    /** The theme the site was built with (its CSS, scripts, own blocks, block styles, files). Absent: the built-in theme `base`. */
    theme?: BundleTheme;
    /** The block packs of server plugins whose blocks the site may use. Absent: none. */
    packs?: BlockPack[];
}

export interface SiteFile {
    /** URL path below the site's base: '/about', '/404', '/sitemap.xml', '/assets/site.<hash>.css'. */
    path: string;
    contentType: string;
    /** The text of the file; with `encoding: 'base64'` the bytes of a binary file (an image or a font of a theme) as base64. */
    content: string;
    encoding?: 'base64';
    status?: 404;
}

export interface BuildResult {
    files: SiteFile[];
    routes: Array<{ pageId: string; path: string }>;
    warnings: string[];
    /** The outside hosts the site's scripts use (their `src`, and what each preset talks to), sorted: a server that sends a Content-Security-Policy adds them to `script-src`, `connect-src` and `img-src`. */
    scriptHosts: string[];
    /** Page id → the names of the site's texts (`site.texts`) the page uses, sorted; only pages that use any. The 404 page has the id `''`. A host that changes a text rebuilds just these pages. */
    textsUsed: Record<string, string[]>;
}

export interface PageTemplate {
    id: string;
    name: string;
    description: string;
    document: PageDocument;
}

/** A block style of a theme: choosing it puts `className` on the root element of the block. */
export interface ThemeBlockStyle {
    /** `[a-z][a-z0-9-]{0,31}`. */
    id: string;
    name: string;
    /** One to four class names, separated by one space. */
    className: string;
}

export interface ThemeScheme {
    id: string;
    name: string;
    tokens: Partial<ThemeTokens>;
}

export interface ThemeFont {
    family: string;
    /** `fonts/<name>.woff2`. */
    file: string;
    /** `400` or a range `300 700`. */
    weight: string;
    style: 'normal' | 'italic';
}

/** An own block type of a theme or of a block pack. */
export interface ThemeBlock {
    /** `<theme id>:<name>` (`<plugin id>:<name>` in a pack), so it can never collide with the catalogue. */
    type: string;
    name: string;
    category: string;
    icon?: string;
    description?: string;
    /** `blocks/<name>.html`. */
    template: string;
    /** The catalogue's own field types. */
    fields: Field[];
    /** Takes child blocks (`{{children}}`). */
    container?: boolean;
    /** Packs: the block keeps data in the visitor's browser (cookies, `localStorage`), which a sandboxed page cannot do. */
    needsStorage?: boolean;
}

export interface ThemeManifest {
    /** The `siteThemeApi` this theme is written for; a server refuses a higher number. */
    api: 1;
    /** `[a-z][a-z0-9-]{1,39}`, not `base`. */
    id: string;
    name: string;
    version: string;
    author: string;
    description: string;
    license?: string;
    homepage?: string;
    demo?: string;
    /** The range of `@qodalis/site-engine` versions the theme was made for. */
    engine: string;
    tokens: ThemeTokens;
    schemes?: ThemeScheme[];
    fonts?: ThemeFont[];
    css?: string[];
    js?: string[];
    blockStyles?: Record<string, ThemeBlockStyle[]>;
    blocks?: ThemeBlock[];
    parts?: string[];
    pages?: string[];
    sections?: string[];
    defaults?: { header?: string; footer?: string; home?: string };
}

/** One file of a package, held in memory. Text files may be strings or UTF-8 bytes. */
export interface PackageFile {
    path: string;
    content: Uint8Array | string;
}

/** What a plugin registers with the site plugin to add blocks (`site.blocks`): the format of a theme's own blocks without the look. */
export interface BlockPack {
    /** The plugin id: `[a-z][a-z0-9-]{1,39}`. */
    id: string;
    name: string;
    blocks: ThemeBlock[];
    /** Paths of stylesheets in `files`. */
    css?: string[];
    /** Paths of scripts in `files`. */
    js?: string[];
    /** The templates (`blocks/<name>.html`) and the assets the CSS and templates refer to. */
    files: PackageFile[];
    /** Public routes the pack's scripts call (`/api/qd/<plugin>/public/`); servers put them in `connect-src`. */
    publicRoutes?: string[];
}

/** The theme of a site, as the engine builds with it. */
export interface BundleTheme {
    id: string;
    version: string;
    /** The contents of the stylesheets in order; their `url()` are relative to the package folder `css/`. */
    css: string[];
    /** The scripts in order. */
    js: Array<{ path: string; content: string }>;
    /** Package files the build may need: the templates (`blocks/<name>.html`), images and fonts. */
    files: PackageFile[];
    blocks: ThemeBlock[];
    blockStyles: Record<string, ThemeBlockStyle[]>;
    fonts?: ThemeFont[];
}
