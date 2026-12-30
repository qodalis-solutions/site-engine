// Block styles: the enumerated `StyleSet`, its validation, the move of `hideOn` into it, the classes a block gets and the
// rules of those classes. Nothing here accepts free CSS: every value is one of a fixed list (or a palette id, a media id).
import { cssUrl } from './html';
import { sha256Hex } from './sha256';
import type { BlockNode, StyleSet } from './types';
import { codePointLength, isObject } from './util';

export const SPACING = ['none', 'xs', 'sm', 'md', 'lg', 'xl', '2xl'] as const;
export const BREAKPOINTS = ['base', 'tablet', 'mobile'] as const;
export type Breakpoint = (typeof BREAKPOINTS)[number];
export const PALETTE_REF = /^palette:[a-z0-9-]{1,32}$/;

export type StyleKind =
    | { kind: 'enum'; values: readonly string[] }
    /** An enum that may also be `palette:<id>`. */
    | { kind: 'color'; values: readonly string[] }
    | { kind: 'media' }
    | { kind: 'boolean' };

/** Every style key, in the order the rules are written (a later rule wins over an earlier one of the same specificity). */
export const STYLE_SPEC: Record<string, StyleKind & { abbr: string }> = {
    paddingTop: { abbr: 'pt', kind: 'enum', values: SPACING },
    paddingBottom: { abbr: 'pb', kind: 'enum', values: SPACING },
    paddingX: { abbr: 'px', kind: 'enum', values: SPACING },
    marginTop: { abbr: 'mt', kind: 'enum', values: SPACING },
    marginBottom: { abbr: 'mb', kind: 'enum', values: SPACING },
    gap: { abbr: 'gp', kind: 'enum', values: SPACING },
    width: { abbr: 'sw', kind: 'enum', values: ['narrow', 'normal', 'wide', 'full'] },
    align: { abbr: 'al', kind: 'enum', values: ['left', 'center', 'right'] },
    background: { abbr: 'bg', kind: 'color', values: ['none', 'default', 'surface', 'muted', 'primary', 'dark', 'gradient'] },
    textColor: { abbr: 'tc', kind: 'color', values: ['default', 'muted', 'primary', 'onPrimary', 'light', 'dark'] },
    textSize: { abbr: 'ts', kind: 'enum', values: ['sm', 'md', 'lg', 'xl'] },
    radius: { abbr: 'rd', kind: 'enum', values: ['none', 'sm', 'md', 'lg', 'full'] },
    border: { abbr: 'bd', kind: 'enum', values: ['none', 'thin', 'thick'] },
    borderColor: { abbr: 'bc', kind: 'color', values: ['default', 'muted', 'primary'] },
    shadow: { abbr: 'sh', kind: 'enum', values: ['none', 'sm', 'md', 'lg'] },
    minHeight: { abbr: 'mh', kind: 'enum', values: ['none', 'sm', 'md', 'lg', 'screen'] },
    overlay: { abbr: 'ov', kind: 'enum', values: ['none', 'light', 'dark'] },
    backgroundImage: { abbr: 'bgi', kind: 'media' },
    hidden: { abbr: 'hide', kind: 'boolean' },
};
export const STYLE_KEYS = Object.keys(STYLE_SPEC);

/** The keys every block takes unless its definition says otherwise: all but `gap` (containers only). */
export const DEFAULT_STYLES = STYLE_KEYS.filter((k) => k !== 'gap');
export const CONTAINER_STYLES = STYLE_KEYS;

const own = (o: object, k: string): boolean => Object.prototype.hasOwnProperty.call(o, k);

/** Whether `v` is a value of the key: `invalid` for the validator, with the palette id for `palette:<id>`. */
export function styleValueOk(key: string, v: unknown): boolean {
    const spec = own(STYLE_SPEC, key) ? STYLE_SPEC[key] : undefined;
    if (!spec) {
        return false;
    }
    switch (spec.kind) {
        case 'enum':
            return typeof v === 'string' && spec.values.includes(v);
        case 'color':
            return typeof v === 'string' && (spec.values.includes(v) || PALETTE_REF.test(v));
        case 'media':
            return typeof v === 'string' && v !== '' && codePointLength(v) <= 64;
        case 'boolean':
            return typeof v === 'boolean';
    }
}

const HIDE_VALUES = ['mobile', 'tablet', 'desktop'];

/** `hideOn` as a `style` (the normal form): desktop is `base.hidden`, tablet and mobile override it when they differ from the width above. Null when `hideOn` is not a list of the three names. */
export function hideOnToStyle(hideOn: unknown): { base?: StyleSet; tablet?: StyleSet; mobile?: StyleSet } | null {
    if (!Array.isArray(hideOn) || !hideOn.every((v) => typeof v === 'string' && HIDE_VALUES.includes(v))) {
        return null;
    }
    const d = hideOn.includes('desktop');
    const t = hideOn.includes('tablet');
    const m = hideOn.includes('mobile');
    const out: { base?: StyleSet; tablet?: StyleSet; mobile?: StyleSet } = {};
    if (d) {
        out.base = { hidden: true };
    }
    if (t !== d) {
        out.tablet = { hidden: t };
    }
    if (m !== t) {
        out.mobile = { hidden: m };
    }
    return out;
}

/** The style of a block as the renderer sees it: `style`, with the keys of a valid `hideOn` added where `style` does not set `hidden` itself. */
export function effectiveStyle(node: BlockNode): Partial<Record<Breakpoint, Record<string, unknown>>> {
    const out: Partial<Record<Breakpoint, Record<string, unknown>>> = {};
    const style = isObject(node.style) ? node.style : {};
    for (const bp of BREAKPOINTS) {
        const s = own(style, bp) ? (style as Record<string, unknown>)[bp] : undefined;
        if (isObject(s)) {
            out[bp] = { ...s };
        }
    }
    const legacy = hideOnToStyle(node.hideOn);
    for (const bp of BREAKPOINTS) {
        const h = legacy?.[bp];
        if (h && !(out[bp] && own(out[bp] as object, 'hidden'))) {
            out[bp] = { ...(out[bp] ?? {}), hidden: h.hidden };
        }
    }
    return out;
}

const BP_PREFIX: Record<Breakpoint, string> = { base: '', tablet: 't:', mobile: 'm:' };

/** The short, stable class name of a media id (the stylesheet is shared by every page). */
export const bgiClass = (mediaId: string): string => `qs-bgi-${sha256Hex(mediaId).slice(0, 10)}`;

export interface StyleUse {
    /** Class names for the block root. */
    classes: string[];
    /** Media ids used as background images (their rules are written by the stylesheet builder). */
    media: string[];
    /** Palette ids named by the classes. */
    palette: string[];
}

/**
 * The classes of a block's style. Invalid or unknown values and keys that do not apply to the block type are skipped
 * (the validator reports them). `hidden` becomes the range classes `qs-hide-desktop`, `qs-hide-tablet` and
 * `qs-hide-mobile` after the cascade (base, then tablet, then mobile).
 */
export function styleClasses(node: BlockNode, allowed: readonly string[]): StyleUse {
    const eff = effectiveStyle(node);
    const classes: string[] = [];
    const media: string[] = [];
    const palette: string[] = [];
    const hidden: Record<Breakpoint, boolean | undefined> = { base: undefined, tablet: undefined, mobile: undefined };
    for (const bp of BREAKPOINTS) {
        const set = eff[bp];
        if (!set) {
            continue;
        }
        for (const key of STYLE_KEYS) {
            if (!own(set, key) || !allowed.includes(key) || !styleValueOk(key, set[key])) {
                continue;
            }
            const spec = STYLE_SPEC[key];
            const v = set[key] as string | boolean;
            if (key === 'hidden') {
                hidden[bp] = v as boolean;
            } else if (key === 'backgroundImage') {
                if (bp === 'base') {
                    classes.push(bgiClass(v as string));
                    media.push(v as string);
                }
            } else {
                const value = String(v).replace(':', '-');
                if (typeof v === 'string' && v.startsWith('palette:')) {
                    palette.push(v.slice(8));
                }
                classes.push(`qs-${BP_PREFIX[bp]}${spec.abbr}-${value}`);
            }
        }
    }
    const d = hidden.base === true;
    const t = hidden.tablet ?? d;
    const m = hidden.mobile ?? t;
    if (d) classes.push('qs-hide-desktop');
    if (t) classes.push('qs-hide-tablet');
    if (m) classes.push('qs-hide-mobile');
    return { classes, media, palette };
}

/**
 * What changes inside a block with a coloured background, so every text in it keeps its contrast: the text, muted, accent and
 * border colours and the button colours are redefined for the block and everything in it. The background itself uses
 * `--qs-brand` (the theme's primary, never redefined) so the redefinition does not reach back into it.
 */
export const ON_PRIMARY =
    '--qs-text:var(--qs-primary-text);--qs-muted:var(--qs-primary-text);--qs-primary:var(--qs-primary-text);--qs-border:var(--qs-primary-text);--qs-primary-soft:rgba(127,127,127,.2);' +
    '--qs-btn-bg:var(--qs-primary-text);--qs-btn-fg:var(--qs-brand);--qs-btn-border:var(--qs-primary-text);--qs-btn-hover-bg:transparent;--qs-btn-hover-fg:var(--qs-primary-text);--qs-btn-hover-border:var(--qs-primary-text)';
export const ON_DARK =
    '--qs-text:#fff;--qs-muted:#d5dae6;--qs-primary:#fff;--qs-border:rgba(255,255,255,.35);--qs-primary-soft:rgba(127,127,127,.25);' +
    '--qs-btn-bg:#fff;--qs-btn-fg:#101420;--qs-btn-border:#fff;--qs-btn-hover-bg:transparent;--qs-btn-hover-fg:#fff;--qs-btn-hover-border:#fff';
const onPalette = (id: string): string =>
    `--qs-text:var(--qs-pal-${id}-on);--qs-muted:var(--qs-pal-${id}-on);--qs-primary:var(--qs-pal-${id}-on);--qs-border:var(--qs-pal-${id}-on);--qs-primary-soft:rgba(127,127,127,.2);` +
    `--qs-btn-bg:var(--qs-pal-${id}-on);--qs-btn-fg:var(--qs-pal-${id});--qs-btn-border:var(--qs-pal-${id}-on);--qs-btn-hover-bg:transparent;--qs-btn-hover-fg:var(--qs-pal-${id}-on);--qs-btn-hover-border:var(--qs-pal-${id}-on)`;

const SP: Record<string, string> = {
    none: '0',
    xs: 'var(--qs-s-xs)',
    sm: 'var(--qs-s-sm)',
    md: 'var(--qs-s-md)',
    lg: 'var(--qs-s-lg)',
    xl: 'var(--qs-s-xl)',
    '2xl': 'var(--qs-s-2xl)',
};
const COLOR_BG: Record<string, string> = {
    none: 'background:none',
    default: 'background:var(--qs-bg)',
    surface: 'background:var(--qs-surface)',
    muted: 'background:var(--qs-bg-muted)',
    primary: `background:var(--qs-brand);color:var(--qs-primary-text);${ON_PRIMARY}`,
    dark: `background:var(--qs-dark);color:#fff;${ON_DARK}`,
    gradient: `background:linear-gradient(135deg,var(--qs-brand),var(--qs-brand-hover));color:var(--qs-primary-text);${ON_PRIMARY}`,
};
const COLOR_TEXT: Record<string, string> = {
    default: 'color:var(--qs-text)',
    muted: 'color:var(--qs-muted)',
    primary: 'color:var(--qs-primary)',
    onPrimary: 'color:var(--qs-primary-text)',
    light: 'color:#fff',
    dark: 'color:var(--qs-dark)',
};
const COLOR_BORDER: Record<string, string> = {
    default: 'border-color:var(--qs-border)',
    muted: 'border-color:var(--qs-field-border)',
    primary: 'border-color:var(--qs-primary)',
};
const SHADOWS: Record<string, string> = { none: 'none', sm: 'var(--qs-shadow-sm)', md: 'var(--qs-shadow-md)', lg: 'var(--qs-shadow-lg)' };

/** The declarations of a style value for the block root (`top` = a top-level block, whose side padding centres its content). */
function declarations(key: string, value: string, top: boolean): string | null {
    const sp = SP[value];
    switch (key) {
        case 'paddingTop':
            return `padding-top:${sp}`;
        case 'paddingBottom':
            return `padding-bottom:${sp}`;
        case 'paddingX':
            return top
                ? `padding-inline:calc(max(var(--qs-gutter),calc((100% - var(--qs-container))/2)) + ${sp})`
                : `padding-inline:${sp}`;
        case 'marginTop':
            return `margin-top:${sp}`;
        case 'marginBottom':
            return `margin-bottom:${sp}`;
        case 'gap':
            return `gap:${sp}`;
        case 'width':
            if (top) {
                return `--qs-container:${{ narrow: '46rem', normal: 'var(--qs-cw)', wide: 'calc(var(--qs-cw)*1.2)', full: '100vw' }[value]}`;
            }
            return { narrow: 'max-width:46rem;margin-inline:auto', normal: 'max-width:var(--qs-cw);margin-inline:auto', wide: 'max-width:calc(var(--qs-cw)*1.2);margin-inline:auto', full: 'max-width:none' }[value] ?? null;
        case 'align':
            return `text-align:${value}`;
        case 'background':
            return value.startsWith('palette-') ? `background:var(--qs-pal-${value.slice(8)});color:var(--qs-pal-${value.slice(8)}-on);${onPalette(value.slice(8))}` : COLOR_BG[value] ?? null;
        case 'textColor':
            return value.startsWith('palette-') ? `color:var(--qs-pal-${value.slice(8)})` : COLOR_TEXT[value] ?? null;
        case 'borderColor':
            return value.startsWith('palette-') ? `border-color:var(--qs-pal-${value.slice(8)})` : COLOR_BORDER[value] ?? null;
        case 'textSize':
            return `font-size:${{ sm: '.875rem', md: 'var(--qs-fs)', lg: '1.2rem', xl: '1.45rem' }[value]}`;
        case 'radius':
            return `border-radius:${{ none: '0', sm: 'calc(var(--qs-radius)*.5)', md: 'var(--qs-radius)', lg: 'calc(var(--qs-radius)*2)', full: '9999px' }[value]}`;
        case 'border':
            return { none: 'border:0', thin: 'border:1px solid var(--qs-border)', thick: 'border:3px solid var(--qs-border)' }[value] ?? null;
        case 'shadow':
            return `box-shadow:${SHADOWS[value]}`;
        case 'minHeight':
            return `min-height:${{ none: '0', sm: '12rem', md: '24rem', lg: '36rem', screen: '100vh' }[value]}`;
        case 'overlay':
            return value === 'none' ? null : 'position:relative;isolation:isolate';
        default:
            return null;
    }
}

const BY_ABBR = new Map(Object.entries(STYLE_SPEC).map(([key, s]) => [s.abbr, key]));
/**
 * The one set of breakpoints of the site stylesheet: mobile is up to 640 px, tablet 641 to 1024 px, desktop 1025 px and up.
 * Every media query in `css.ts`, `theme.ts` and here uses only these four widths (640, 641, 1024, 1025); a test checks it.
 */
export const BREAKPOINT_WIDTHS = { mobileMax: 640, tabletMin: 641, tabletMax: 1024, desktopMin: 1025 } as const;
const BREAKPOINT_QUERY: Record<string, string> = { t: `@media(max-width:${BREAKPOINT_WIDTHS.tabletMax}px)`, m: `@media(max-width:${BREAKPOINT_WIDTHS.mobileMax}px)` };
const CLASS = /^qs-(?:(t|m):)?([a-z]+)-([A-Za-z0-9-]+)$/;

/**
 * The rules of the style classes in `classes` (the classes of every block of the site), sorted by breakpoint, then by key
 * order of `STYLE_SPEC`, then by name; plus the rules of the background images (`media`: class name → address).
 */
export function styleCss(classes: Iterable<string>, bgImages: Map<string, string>): string {
    const groups: Record<string, Array<[number, string, string]>> = { '': [], t: [], m: [] };
    const order = STYLE_KEYS;
    for (const name of new Set(classes)) {
        const m = CLASS.exec(name);
        if (!m) {
            continue;
        }
        const bp = m[1] ?? '';
        if (m[2] === 'bgi') {
            continue;
        }
        const key = BY_ABBR.get(m[2]);
        if (!key || key === 'hidden') {
            continue;
        }
        const sel = `.qs-b.${name.replace(':', '\\:')}`;
        const top = declarations(key, m[3], true);
        const nested = declarations(key, m[3], false);
        const idx = order.indexOf(key);
        if (key === 'width' || key === 'paddingX') {
            if (top) groups[bp].push([idx, name, `.qs-top.${name.replace(':', '\\:')}{${top}}`]);
            if (nested) groups[bp].push([idx, name, `.qs-nested.${name.replace(':', '\\:')}{${nested}}`]);
        } else if (top) {
            groups[bp].push([idx, name, `${sel}{${top}}`]);
            if (key === 'overlay' && m[3] !== 'none') {
                const colour = m[3] === 'dark' ? 'rgba(0,0,0,.5)' : 'rgba(255,255,255,.6)';
                groups[bp].push([idx, name, `.qs-b.${name.replace(':', '\\:')}::before{content:"";position:absolute;inset:0;z-index:-1;background:${colour}}`]);
            }
            if (key === 'align') {
                groups[bp].push([idx, name, `.qs-b.${name.replace(':', '\\:')} .qs-actions{justify-content:${m[3] === 'left' ? 'flex-start' : m[3] === 'right' ? 'flex-end' : 'center'}}`]);
            }
        }
    }
    let css = '';
    for (const bp of ['', 't', 'm']) {
        const rules = groups[bp]
            .sort((a, b) => a[0] - b[0] || (a[1] < b[1] ? -1 : a[1] > b[1] ? 1 : 0))
            .map((r) => r[2])
            .join('\n');
        if (rules) {
            css += bp ? `${BREAKPOINT_QUERY[bp]}{\n${rules}\n}\n` : rules + '\n';
        }
    }
    for (const [name, url] of [...bgImages].sort((a, b) => (a[0] < b[0] ? -1 : 1))) {
        css += `.qs-b.${name}{background-image:url("${cssUrl(url)}");background-size:cover;background-position:center}\n`;
    }
    return css;
}
