import { cssUrl, safeAssetUrl } from './html';
import type { BundleMedia, CustomFont, FontKey, Palette, PaletteColor, ThemeTokens, ValidationError } from './types';
import { codePointLength, isObject } from './util';

export const FONT_KEYS: FontKey[] = ['system-sans', 'system-serif', 'system-mono', 'humanist', 'geometric', 'classic'];
export const SCALES = ['compact', 'regular', 'spacious'] as const;
export const PALETTE_KEYS: Array<keyof Palette> = [
    'background',
    'surface',
    'text',
    'muted',
    'primary',
    'primaryText',
    'border',
];

export const FONT_STACKS: Record<FontKey, string> = {
    'system-sans': 'system-ui,-apple-system,"Segoe UI",Roboto,"Helvetica Neue",Arial,sans-serif',
    'system-serif': '"Iowan Old Style","Palatino Linotype",Palatino,Georgia,"Times New Roman",serif',
    'system-mono': 'ui-monospace,SFMono-Regular,Menlo,Consolas,"Liberation Mono",monospace',
    humanist: 'Seravek,"Gill Sans Nova",Ubuntu,Calibri,"DejaVu Sans","Source Sans Pro",sans-serif',
    geometric: 'Avenir,Montserrat,Corbel,"URW Gothic","Source Sans Pro",system-ui,sans-serif',
    classic: 'Charter,"Bitstream Charter","Sitka Text",Cambria,serif',
};

const SCHEMES = ['auto', 'light', 'dark'] as const;
const BUTTONS = ['solid', 'outline', 'pill'] as const;
export const SHADOWS = ['none', 'sm', 'md', 'lg'] as const;
export const DENSITIES = ['compact', 'normal', 'airy'] as const;
export const HEADING_WEIGHTS = [400, 500, 600, 700, 800] as const;
export const FONT_WEIGHTS = [100, 200, 300, 400, 500, 600, 700, 800, 900] as const;
export const MAX_PALETTE = 12;
export const MAX_CUSTOM_FONTS = 4;
const THEME_ID = /^[a-z0-9-]{1,32}$/;
const FAMILY = /^[A-Za-z0-9 ._-]{1,40}$/;
const CUSTOM_FONT = /^custom:([a-z0-9-]{1,32})$/;
const DENSITY_VALUES = { compact: '.75', normal: '1', airy: '1.3' };

const SCALE_VALUES = {
    compact: { fs: '0.9375rem', scale: '0.8' },
    regular: { fs: '1rem', scale: '1' },
    spacious: { fs: '1.0625rem', scale: '1.25' },
};

export const defaultTheme: ThemeTokens = {
    colors: {
        background: '#ffffff',
        surface: '#f6f7f9',
        text: '#14171f',
        muted: '#5b6472',
        primary: '#2f5bea',
        primaryText: '#ffffff',
        border: '#e3e6ec',
    },
    darkMode: 'auto',
    darkColors: {
        background: '#0f1218',
        surface: '#171b24',
        text: '#eceff5',
        muted: '#9aa4b5',
        primary: '#7b9bff',
        primaryText: '#0b1020',
        border: '#272d3a',
    },
    fontBody: 'system-sans',
    fontHeading: 'system-sans',
    scale: 'regular',
    radius: 10,
    containerWidth: 1120,
    buttonStyle: 'solid',
};

const COLOR = /^#(?:[0-9a-fA-F]{3}|[0-9a-fA-F]{6})$/;

function err(errors: ValidationError[], path: string, code: string, message: string): void {
    errors.push({ path, code, message });
}

function validatePalette(errors: ValidationError[], value: unknown, path: string): void {
    if (value === undefined || value === null) {
        err(errors, path, 'required', 'The palette is required.');
        return;
    }
    if (!isObject(value)) {
        err(errors, path, 'invalid_type', 'The palette must be an object.');
        return;
    }
    for (const k of PALETTE_KEYS) {
        const v = value[k];
        if (v === undefined || v === null || v === '') {
            err(errors, `${path}.${k}`, 'required', `${k} is required.`);
        } else if (typeof v !== 'string' || !COLOR.test(v)) {
            err(errors, `${path}.${k}`, 'invalid_type', `${k} must be a color like #rgb or #rrggbb.`);
        }
    }
}

/**
 * Checks the tokens: errors with the codes of the document validator, in the order colors, darkMode, darkColors,
 * fontBody, fontHeading, scale, radius, containerWidth, buttonStyle, then the optional ones: buttons, shadow, density,
 * headingWeight, palette, fonts. An optional token that is absent or null is fine. With `refs`, a font's media must be
 * one of `refs.mediaIds` (`unknown_media`).
 */
export function validateTheme(tokens: unknown, refs?: { mediaIds: Iterable<string> }): ValidationError[] {
    const errors: ValidationError[] = [];
    if (!isObject(tokens)) {
        err(errors, '', 'invalid_document', 'The theme must be an object.');
        return errors;
    }
    validatePalette(errors, tokens.colors, 'colors');
    enumField(errors, tokens, 'darkMode', ['off', 'auto']);
    validatePalette(errors, tokens.darkColors, 'darkColors');
    const fonts = customFonts(tokens.fonts);
    fontField(errors, tokens, 'fontBody', fonts);
    fontField(errors, tokens, 'fontHeading', fonts);
    enumField(errors, tokens, 'scale', [...SCALES]);
    numberField(errors, tokens, 'radius', 0, 24);
    numberField(errors, tokens, 'containerWidth', 960, 1440);
    enumField(errors, tokens, 'buttonStyle', ['solid', 'outline']);
    optionalEnum(errors, tokens, 'scheme', SCHEMES);
    optionalEnum(errors, tokens, 'buttons', BUTTONS);
    optionalEnum(errors, tokens, 'shadow', SHADOWS);
    optionalEnum(errors, tokens, 'density', DENSITIES);
    optionalNumberOption(errors, tokens, 'headingWeight', HEADING_WEIGHTS);
    validatePaletteList(errors, tokens.palette);
    validateFonts(errors, tokens.fonts, refs ? new Set(refs.mediaIds) : null);
    return errors;
}

function absent(v: unknown): boolean {
    return v === undefined || v === null || v === '';
}

function optionalEnum(errors: ValidationError[], o: Record<string, unknown>, name: string, values: readonly string[]): void {
    const v = o[name];
    if (absent(v)) {
        return;
    }
    if (typeof v !== 'string') {
        err(errors, name, 'invalid_type', `${name} must be text.`);
    } else if (!values.includes(v)) {
        err(errors, name, 'invalid_option', `${name} is not one of the options.`);
    }
}

function optionalNumberOption(errors: ValidationError[], o: Record<string, unknown>, name: string, values: readonly number[]): void {
    const v = o[name];
    if (absent(v)) {
        return;
    }
    if (typeof v !== 'number' || !Number.isFinite(v)) {
        err(errors, name, 'invalid_type', `${name} must be a number.`);
    } else if (!values.includes(v)) {
        err(errors, name, 'invalid_option', `${name} is not one of the options.`);
    }
}

/** The ids of `fonts.custom` that are well formed (for `custom:<id>` references). */
function customFonts(fonts: unknown): Set<string> {
    const out = new Set<string>();
    const list = isObject(fonts) && Array.isArray(fonts.custom) ? fonts.custom : [];
    for (const f of list) {
        if (isObject(f) && typeof f.id === 'string' && THEME_ID.test(f.id)) {
            out.add(f.id);
        }
    }
    return out;
}

function fontField(errors: ValidationError[], o: Record<string, unknown>, name: string, custom: Set<string>): void {
    const v = o[name];
    if (absent(v)) {
        err(errors, name, 'required', `${name} is required.`);
    } else if (typeof v !== 'string') {
        err(errors, name, 'invalid_type', `${name} must be text.`);
    } else {
        const m = CUSTOM_FONT.exec(v);
        if (!(FONT_KEYS as string[]).includes(v) && !(m && custom.has(m[1]))) {
            err(errors, name, 'invalid_option', `${name} is not one of the options.`);
        }
    }
}

function colorField(errors: ValidationError[], o: Record<string, unknown>, name: string, path: string): void {
    const v = o[name];
    if (absent(v)) {
        err(errors, path, 'required', `${name} is required.`);
    } else if (typeof v !== 'string' || !COLOR.test(v)) {
        err(errors, path, 'invalid_type', `${name} must be a color like #rgb or #rrggbb.`);
    }
}

function idField(errors: ValidationError[], o: Record<string, unknown>, path: string, seen: Set<string>): void {
    const v = o.id;
    if (absent(v)) {
        err(errors, `${path}.id`, 'required', 'id is required.');
    } else if (typeof v !== 'string') {
        err(errors, `${path}.id`, 'invalid_type', 'id must be text.');
    } else if (!THEME_ID.test(v)) {
        err(errors, `${path}.id`, 'invalid_id', 'An id has 1 to 32 characters of a-z, 0-9 and -.');
    } else if (seen.has(v)) {
        err(errors, `${path}.id`, 'duplicate_id', `The id "${v}" is used twice.`);
    } else {
        seen.add(v);
    }
}

function validatePaletteList(errors: ValidationError[], value: unknown): void {
    if (absent(value)) {
        return;
    }
    if (!Array.isArray(value)) {
        err(errors, 'palette', 'invalid_type', 'The palette colours must be a list.');
        return;
    }
    if (value.length > MAX_PALETTE) {
        err(errors, 'palette', 'too_many_items', `A theme has at most ${MAX_PALETTE} palette colours.`);
        return;
    }
    const seen = new Set<string>();
    value.forEach((c, i) => {
        const p = `palette[${i}]`;
        if (!isObject(c)) {
            err(errors, p, 'invalid_type', 'A palette colour must be an object.');
            return;
        }
        idField(errors, c, p, seen);
        if (absent(c.name)) {
            err(errors, `${p}.name`, 'required', 'name is required.');
        } else if (typeof c.name !== 'string') {
            err(errors, `${p}.name`, 'invalid_type', 'name must be text.');
        } else if (codePointLength(c.name) > 40) {
            err(errors, `${p}.name`, 'too_long', 'name has at most 40 characters.');
        }
        colorField(errors, c, 'light', `${p}.light`);
        colorField(errors, c, 'dark', `${p}.dark`);
    });
}

function validateFonts(errors: ValidationError[], value: unknown, media: Set<string> | null): void {
    if (absent(value)) {
        return;
    }
    if (!isObject(value)) {
        err(errors, 'fonts', 'invalid_type', 'fonts must be an object.');
        return;
    }
    const list = value.custom;
    if (absent(list)) {
        return;
    }
    if (!Array.isArray(list)) {
        err(errors, 'fonts.custom', 'invalid_type', 'The custom fonts must be a list.');
        return;
    }
    if (list.length > MAX_CUSTOM_FONTS) {
        err(errors, 'fonts.custom', 'too_many_items', `A theme has at most ${MAX_CUSTOM_FONTS} custom fonts.`);
        return;
    }
    const seen = new Set<string>();
    list.forEach((f, i) => {
        const p = `fonts.custom[${i}]`;
        if (!isObject(f)) {
            err(errors, p, 'invalid_type', 'A custom font must be an object.');
            return;
        }
        idField(errors, f, p, seen);
        if (absent(f.family)) {
            err(errors, `${p}.family`, 'required', 'family is required.');
        } else if (typeof f.family !== 'string' || !FAMILY.test(f.family)) {
            err(errors, `${p}.family`, 'invalid_type', 'family has 1 to 40 characters of letters, digits, space, . _ and -.');
        }
        if (absent(f.media)) {
            err(errors, `${p}.media`, 'required', 'media is required.');
        } else if (typeof f.media !== 'string') {
            err(errors, `${p}.media`, 'invalid_type', 'media must be an id.');
        } else if (codePointLength(f.media) > 64) {
            err(errors, `${p}.media`, 'too_long', 'media is not a valid id.');
        } else if (media && !media.has(f.media)) {
            err(errors, `${p}.media`, 'unknown_media', 'The font file does not exist.');
        }
        optionalNumberOption(errors, f, 'weight', FONT_WEIGHTS);
        const last = errors[errors.length - 1];
        if (last && last.path === 'weight') {
            last.path = `${p}.weight`;
        }
    });
}

function enumField(errors: ValidationError[], o: Record<string, unknown>, name: string, values: string[]): void {
    const v = o[name];
    if (v === undefined || v === null || v === '') {
        err(errors, name, 'required', `${name} is required.`);
    } else if (typeof v !== 'string') {
        err(errors, name, 'invalid_type', `${name} must be text.`);
    } else if (!values.includes(v)) {
        err(errors, name, 'invalid_option', `${name} is not one of the options.`);
    }
}

function numberField(errors: ValidationError[], o: Record<string, unknown>, name: string, min: number, max: number): void {
    const v = o[name];
    if (v === undefined || v === null || v === '') {
        err(errors, name, 'required', `${name} is required.`);
    } else if (typeof v !== 'number' || !Number.isFinite(v)) {
        err(errors, name, 'invalid_type', `${name} must be a number.`);
    } else if (v < min || v > max) {
        err(errors, name, 'out_of_range', `${name} must be between ${min} and ${max}.`);
    }
}

function parseColor(c: string): [number, number, number] | null {
    if (!COLOR.test(c)) {
        return null;
    }
    let h = c.slice(1).toLowerCase();
    if (h.length === 3) {
        h = h[0] + h[0] + h[1] + h[1] + h[2] + h[2];
    }
    return [parseInt(h.slice(0, 2), 16), parseInt(h.slice(2, 4), 16), parseInt(h.slice(4, 6), 16)];
}

function toHex(rgb: number[]): string {
    return '#' + rgb.map((n) => Math.max(0, Math.min(255, Math.round(n))).toString(16).padStart(2, '0')).join('');
}

function normalizeColor(c: string): string {
    const rgb = parseColor(c);
    return rgb ? toHex(rgb) : '#000000';
}

/** `t` of `b` mixed into `a` (t = 0 gives a). */
function mix(a: string, b: string, t: number): string {
    const x = parseColor(a) ?? [0, 0, 0];
    const y = parseColor(b) ?? [0, 0, 0];
    return toHex(x.map((v, i) => v + (y[i] - v) * t));
}

function channel(v: number): number {
    const s = v / 255;
    return s <= 0.03928 ? s / 12.92 : Math.pow((s + 0.055) / 1.055, 2.4);
}

/** WCAG contrast ratio of two #rgb / #rrggbb colors (1 to 21; 1 when a color is invalid). */
export function contrastRatio(a: string, b: string): number {
    const x = parseColor(a);
    const y = parseColor(b);
    if (!x || !y) {
        return 1;
    }
    const lum = (c: number[]) => 0.2126 * channel(c[0]) + 0.7152 * channel(c[1]) + 0.0722 * channel(c[2]);
    const l1 = lum(x);
    const l2 = lum(y);
    return (Math.max(l1, l2) + 0.05) / (Math.min(l1, l2) + 0.05);
}

const hasOwn = (o: unknown, k: string): boolean => isObject(o) && Object.prototype.hasOwnProperty.call(o, k);

function ownString(o: unknown, k: string): string | undefined {
    return hasOwn(o, k) && typeof (o as Record<string, unknown>)[k] === 'string' ? ((o as Record<string, unknown>)[k] as string) : undefined;
}

function resolvePalette(value: unknown, fallback: Palette): Palette {
    const out = {} as Palette;
    for (const k of PALETTE_KEYS) {
        const v = ownString(value, k);
        out[k] = v !== undefined && COLOR.test(v) ? v : fallback[k];
    }
    return out;
}

function resolveNumber(value: unknown, key: string, min: number, max: number, fallback: number): number {
    const v = hasOwn(value, key) ? (value as Record<string, unknown>)[key] : undefined;
    return typeof v === 'number' && Number.isFinite(v) ? Math.max(min, Math.min(max, v)) : fallback;
}

function resolveOption<T extends string>(value: unknown, key: string, options: readonly T[], fallback: T): T {
    const v = ownString(value, key);
    return v !== undefined && (options as readonly string[]).includes(v) ? (v as T) : fallback;
}

/** The theme with every token present: the optional ones at their defaults. */
export interface ResolvedTheme extends Required<Omit<ThemeTokens, 'fonts' | 'palette' | 'buttons' | 'scheme'>> {
    scheme: 'auto' | 'light' | 'dark';
    buttons: 'solid' | 'outline' | 'pill';
    palette: PaletteColor[];
    fonts: { custom: CustomFont[] };
}

function resolveList<T>(value: unknown, max: number, ok: (v: Record<string, unknown>, seen: Set<string>) => T | null): T[] {
    if (!Array.isArray(value)) {
        return [];
    }
    const seen = new Set<string>();
    const out: T[] = [];
    for (const v of value) {
        if (out.length >= max) {
            break;
        }
        const r = isObject(v) ? ok(v, seen) : null;
        if (r) {
            out.push(r);
        }
    }
    return out;
}

function resolveId(v: Record<string, unknown>, seen: Set<string>): string | null {
    if (typeof v.id !== 'string' || !THEME_ID.test(v.id) || seen.has(v.id)) {
        return null;
    }
    seen.add(v.id);
    return v.id;
}

/**
 * The tokens with every missing or invalid token replaced by the one of `defaultTheme` (own properties only; a
 * number outside its range is clamped). `compileTheme` and the renderer use it, so a partial theme never crashes.
 * Invalid palette colours and custom fonts are left out; a font that names a custom font that is not there is the default.
 */
export function resolveTheme(tokens: unknown): ResolvedTheme {
    const d = defaultTheme;
    const t = isObject(tokens) ? tokens : {};
    const get = (k: string): unknown => (hasOwn(t, k) ? (t as Record<string, unknown>)[k] : undefined);
    const buttonStyle = resolveOption(t, 'buttonStyle', ['solid', 'outline'] as const, d.buttonStyle);
    const fontsObj = get('fonts');
    const custom = resolveList<CustomFont>(isObject(fontsObj) ? fontsObj.custom : undefined, MAX_CUSTOM_FONTS, (v, seen) => {
        const id = resolveId(v, seen);
        if (id === null || typeof v.family !== 'string' || !FAMILY.test(v.family) || typeof v.media !== 'string' || v.media === '' || codePointLength(v.media) > 64) {
            return null;
        }
        const weight = typeof v.weight === 'number' && (FONT_WEIGHTS as readonly number[]).includes(v.weight) ? v.weight : 400;
        return { id, family: v.family, media: v.media, weight };
    });
    const customIds = new Set(custom.map((f) => f.id));
    const font = (k: 'fontBody' | 'fontHeading'): string => {
        const v = get(k);
        if (typeof v === 'string') {
            const m = CUSTOM_FONT.exec(v);
            if ((FONT_KEYS as string[]).includes(v) || (m && customIds.has(m[1]))) {
                return v;
            }
        }
        return d[k];
    };
    const palette = resolveList<PaletteColor>(get('palette'), MAX_PALETTE, (v, seen) => {
        if (typeof v.name !== 'string' || typeof v.light !== 'string' || typeof v.dark !== 'string' || !COLOR.test(v.light) || !COLOR.test(v.dark)) {
            return null;
        }
        const id = resolveId(v, seen);
        return id === null ? null : { id, name: [...v.name].slice(0, 40).join(''), light: normalizeColor(v.light), dark: normalizeColor(v.dark) };
    });
    return {
        colors: resolvePalette(get('colors'), d.colors),
        darkMode: resolveOption(t, 'darkMode', ['off', 'auto'] as const, d.darkMode),
        darkColors: resolvePalette(get('darkColors'), d.darkColors),
        fontBody: font('fontBody'),
        fontHeading: font('fontHeading'),
        scale: resolveOption(t, 'scale', SCALES, d.scale),
        radius: resolveNumber(t, 'radius', 0, 24, d.radius),
        containerWidth: resolveNumber(t, 'containerWidth', 960, 1440, d.containerWidth),
        buttonStyle,
        scheme: resolveOption(t, 'scheme', SCHEMES, 'auto'),
        buttons: resolveOption(t, 'buttons', BUTTONS, buttonStyle),
        shadow: resolveOption(t, 'shadow', SHADOWS, 'md'),
        density: resolveOption(t, 'density', DENSITIES, 'normal'),
        headingWeight: (() => {
            const w = get('headingWeight');
            return typeof w === 'number' && (HEADING_WEIGHTS as readonly number[]).includes(w) ? w : 700;
        })(),
        palette,
        fonts: { custom },
    };
}

/** A border for form controls: `muted`, moved towards `text` until it has at least 3:1 contrast with the background. */
function fieldBorder(muted: string, text: string, bg: string): string {
    for (let i = 0; i <= 10; i++) {
        const c = mix(muted, text, i / 10);
        if (contrastRatio(c, bg) >= 3) {
            return c;
        }
    }
    return text;
}

/** Black or white, whichever reads better on `bg`. */
function onColor(bg: string): string {
    return contrastRatio('#ffffff', bg) >= contrastRatio('#000000', bg) ? '#ffffff' : '#000000';
}

function paletteVars(p: Palette, buttons: 'solid' | 'outline' | 'pill', indent: string, extra: PaletteColor[], dark: boolean): string {
    const bg = normalizeColor(p.background);
    const surface = normalizeColor(p.surface);
    const text = normalizeColor(p.text);
    const muted = normalizeColor(p.muted);
    const primary = normalizeColor(p.primary);
    const primaryText = normalizeColor(p.primaryText);
    const border = normalizeColor(p.border);
    const soft = mix(bg, primary, 0.12);
    const field = fieldBorder(muted, text, bg);
    const hover = mix(primary, text, 0.18);
    const solid = buttons !== 'outline';
    const lines: Array<[string, string]> = [
        ['--qs-bg', bg],
        ['--qs-surface', surface],
        ['--qs-text', text],
        ['--qs-muted', muted],
        ['--qs-primary', primary],
        ['--qs-brand', primary],
        ['--qs-brand-hover', hover],
        // the originals of the palette: the sections that sit on a colour (`.qs-on-primary`, `.qs-on-dark`, a palette background)
        // redefine --qs-text, --qs-primary and the button variables, and never these
        ['--qs-brand-text', primaryText],
        ['--qs-root-text', text],
        ['--qs-root-bg', bg],
        ['--qs-primary-text', primaryText],
        ['--qs-border', border],
        ['--qs-primary-soft', soft],
        ['--qs-primary-hover', hover],
        ['--qs-bg-muted', mix(surface, text, 0.06)],
        ['--qs-dark', dark ? mix(bg, '#000000', 0.5) : '#101420'],
        ['--qs-field-border', field],
        ['--qs-btn-bg', solid ? primary : 'transparent'],
        ['--qs-btn-fg', solid ? primaryText : primary],
        ['--qs-btn-border', primary],
        ['--qs-btn-hover-bg', solid ? hover : primary],
        ['--qs-btn-hover-fg', primaryText],
        ['--qs-btn-hover-border', solid ? hover : primary],
    ];
    for (const c of extra) {
        const value = normalizeColor(dark ? c.dark : c.light);
        lines.push([`--qs-pal-${c.id}`, value], [`--qs-pal-${c.id}-on`, onColor(value)]);
    }
    return lines.map(([k, v]) => `${indent}${k}: ${v};`).join('\n');
}

function num(n: number): string {
    return String(Math.round(n * 100) / 100);
}

const SHADOW_VALUES: Record<string, [string, string, string]> = {
    none: ['none', 'none', 'none'],
    sm: ['0 1px 2px rgba(15,18,30,.06)', '0 1px 3px rgba(15,18,30,.08)', '0 2px 6px rgba(15,18,30,.1)'],
    md: ['0 1px 2px rgba(15,18,30,.08)', '0 1px 2px rgba(15,18,30,.06),0 8px 24px rgba(15,18,30,.08)', '0 4px 8px rgba(15,18,30,.08),0 24px 56px rgba(15,18,30,.16)'],
    lg: ['0 2px 4px rgba(15,18,30,.1)', '0 4px 8px rgba(15,18,30,.08),0 16px 40px rgba(15,18,30,.14)', '0 8px 16px rgba(15,18,30,.1),0 32px 72px rgba(15,18,30,.24)'],
};

function fontValue(key: string, custom: CustomFont[]): string {
    const m = CUSTOM_FONT.exec(key);
    if (m) {
        const f = custom.find((c) => c.id === m[1]);
        if (f) {
            return `"${f.family}", ${FONT_STACKS['system-sans']}`;
        }
    }
    return FONT_STACKS[key as FontKey] ?? FONT_STACKS['system-sans'];
}

/**
 * The theme as CSS: `@font-face` rules for custom fonts, `:root` custom properties, and a `prefers-color-scheme: dark`
 * block when `scheme` is `auto` and `darkMode` is `auto`; `scheme` `dark` writes `darkColors` as the `:root` set, `light` only the light one. Missing or invalid tokens fall back, one by one, to `defaultTheme` (see
 * `resolveTheme`). `mediaUrls` maps media ids to their addresses (a custom font whose media has none is left out and
 * the family falls back to the system stack).
 */
export function compileTheme(tokens: ThemeTokens, mediaUrls: Record<string, string> = {}): string {
    const t = resolveTheme(tokens);
    const sc = SCALE_VALUES[t.scale];
    const radius = t.radius;
    const width = t.containerWidth;
    const forceDark = t.scheme === 'dark';
    const auto = t.scheme === 'auto' && t.darkMode === 'auto';
    const shadows = SHADOW_VALUES[t.shadow];
    const faces = t.fonts.custom.filter((f) => Object.prototype.hasOwnProperty.call(mediaUrls, f.media));
    let css = '';
    for (const f of faces) {
        const url = cssUrl(mediaUrls[f.media]);
        css += `@font-face{font-family:"${f.family}";src:url("${url}") format("woff2");font-weight:${f.weight ?? 400};font-style:normal;font-display:swap}\n`;
    }
    const usable = { ...t, fonts: { custom: faces } };
    const body = fontValue(usable.fontBody, usable.fonts.custom);
    const heading = fontValue(usable.fontHeading, usable.fonts.custom);
    css += ':root {\n';
    css += paletteVars(forceDark ? t.darkColors : t.colors, t.buttons, '  ', t.palette, forceDark) + '\n';
    css += `  --qs-font-body: ${body};\n`;
    css += `  --qs-font-heading: ${heading};\n`;
    css += `  --qs-fs: ${sc.fs};\n`;
    css += `  --qs-scale: ${sc.scale};\n`;
    css += `  --qs-radius: ${num(radius)}px;\n`;
    css += `  --qs-btn-radius: ${t.buttons === 'pill' ? '9999px' : 'var(--qs-radius)'};\n`;
    css += `  --qs-heading-weight: ${t.headingWeight};\n`;
    css += `  --qs-density: ${DENSITY_VALUES[t.density]};\n`;
    css += `  --qs-shadow-sm: ${shadows[0]};\n`;
    css += `  --qs-shadow-md: ${shadows[1]};\n`;
    css += `  --qs-shadow-lg: ${shadows[2]};\n`;
    css += `  --qs-cw: ${num(width)}px;\n`;
    css += '  --qs-container: var(--qs-cw);\n';
    css += `  color-scheme: ${auto ? 'light dark' : forceDark ? 'dark' : 'light'};\n`;
    css += '}\n';
    if (auto) {
        css += '@media (prefers-color-scheme: dark) {\n  :root {\n';
        css += paletteVars(t.darkColors, t.buttons, '    ', t.palette, true) + '\n';
        css += '  }\n}\n';
    }
    return css;
}
