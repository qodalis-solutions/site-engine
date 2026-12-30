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
    hideOn?: Array<'mobile' | 'tablet' | 'desktop'>;
    /** Only for container blocks. */
    children?: BlockNode[];
}

export type FieldType =
    | 'string'
    | 'text'
    | 'markdown'
    | 'number'
    | 'boolean'
    | 'select'
    | 'media'
    | 'link'
    | 'form'
    | 'list';

export interface Field {
    name: string;
    label: string;
    type: FieldType;
    required?: boolean;
    maxLength?: number;
    min?: number;
    max?: number;
    /** `string` fields: a regular expression (source, matched against the whole value). */
    pattern?: string;
    /** `select`. */
    options?: Array<{ value: string; label: string }>;
    default?: unknown;
    /** `list`: the fields of one row. */
    itemFields?: Field[];
    maxItems?: number;
    /** `list`: the field shown as the row title. */
    itemLabel?: string;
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
}

export interface Catalog {
    version: 1;
    blocks: BlockDefinition[];
}

export type LinkValue = { type: 'page'; pageId: string } | { type: 'url'; url: string };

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

export interface ThemeTokens {
    colors: Palette;
    darkMode: 'off' | 'auto';
    darkColors: Palette;
    fontBody: FontKey;
    fontHeading: FontKey;
    scale: 'compact' | 'regular' | 'spacious';
    /** 0..24 px. */
    radius: number;
    /** 960..1440 px. */
    containerWidth: number;
    buttonStyle: 'solid' | 'outline';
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
    };
    /** The pages to render. */
    pages: BundlePage[];
    menus: Array<{ id: string; items: MenuItem[] }>;
    forms: BundleForm[];
    media: Record<string, BundleMedia>;
}

export interface SiteFile {
    /** URL path below the site's base: '/about', '/404', '/sitemap.xml', '/assets/site.<hash>.css'. */
    path: string;
    contentType: string;
    content: string;
    status?: 404;
}

export interface BuildResult {
    files: SiteFile[];
    routes: Array<{ pageId: string; path: string }>;
    warnings: string[];
}

export interface PageTemplate {
    id: string;
    name: string;
    description: string;
    document: PageDocument;
}
