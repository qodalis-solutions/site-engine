import type { FontKey, Palette, ThemeTokens, ValidationError } from './types';
import { isObject } from './util';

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
 * Checks the tokens: errors with the codes of the document validator, in the order colors, darkMode,
 * darkColors, fontBody, fontHeading, scale, radius, containerWidth, buttonStyle.
 */
export function validateTheme(tokens: unknown): ValidationError[] {
    const errors: ValidationError[] = [];
    if (!isObject(tokens)) {
        err(errors, '', 'invalid_document', 'The theme must be an object.');
        return errors;
    }
    validatePalette(errors, tokens.colors, 'colors');
    enumField(errors, tokens, 'darkMode', ['off', 'auto']);
    validatePalette(errors, tokens.darkColors, 'darkColors');
    enumField(errors, tokens, 'fontBody', FONT_KEYS);
    enumField(errors, tokens, 'fontHeading', FONT_KEYS);
    enumField(errors, tokens, 'scale', [...SCALES]);
    numberField(errors, tokens, 'radius', 0, 24);
    numberField(errors, tokens, 'containerWidth', 960, 1440);
    enumField(errors, tokens, 'buttonStyle', ['solid', 'outline']);
    return errors;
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

/**
 * The tokens with every missing or invalid token replaced by the one of `defaultTheme` (own properties only; a
 * number outside its range is clamped). `compileTheme` and the renderer use it, so a partial theme never crashes.
 */
export function resolveTheme(tokens: unknown): ThemeTokens {
    const d = defaultTheme;
    const t = isObject(tokens) ? tokens : {};
    const get = (k: string): unknown => (hasOwn(t, k) ? (t as Record<string, unknown>)[k] : undefined);
    return {
        colors: resolvePalette(get('colors'), d.colors),
        darkMode: resolveOption(t, 'darkMode', ['off', 'auto'] as const, d.darkMode),
        darkColors: resolvePalette(get('darkColors'), d.darkColors),
        fontBody: resolveOption(t, 'fontBody', FONT_KEYS, d.fontBody),
        fontHeading: resolveOption(t, 'fontHeading', FONT_KEYS, d.fontHeading),
        scale: resolveOption(t, 'scale', SCALES, d.scale),
        radius: resolveNumber(t, 'radius', 0, 24, d.radius),
        containerWidth: resolveNumber(t, 'containerWidth', 960, 1440, d.containerWidth),
        buttonStyle: resolveOption(t, 'buttonStyle', ['solid', 'outline'] as const, d.buttonStyle),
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

function paletteVars(p: Palette, buttonStyle: 'solid' | 'outline', indent: string): string {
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
    const solid = buttonStyle === 'solid';
    const lines: Array<[string, string]> = [
        ['--qs-bg', bg],
        ['--qs-surface', surface],
        ['--qs-text', text],
        ['--qs-muted', muted],
        ['--qs-primary', primary],
        ['--qs-primary-text', primaryText],
        ['--qs-border', border],
        ['--qs-primary-soft', soft],
        ['--qs-primary-hover', hover],
        ['--qs-bg-muted', mix(surface, text, 0.06)],
        ['--qs-field-border', field],
        ['--qs-btn-bg', solid ? primary : 'transparent'],
        ['--qs-btn-fg', solid ? primaryText : primary],
        ['--qs-btn-border', primary],
        ['--qs-btn-hover-bg', solid ? hover : primary],
        ['--qs-btn-hover-fg', primaryText],
        ['--qs-btn-hover-border', solid ? hover : primary],
    ];
    return lines.map(([k, v]) => `${indent}${k}: ${v};`).join('\n');
}

function num(n: number): string {
    return String(Math.round(n * 100) / 100);
}

/**
 * The theme as CSS: `:root` custom properties, and a `prefers-color-scheme: dark` block when `darkMode` is
 * `auto`. Missing or invalid tokens fall back, one by one, to `defaultTheme` (see `resolveTheme`).
 */
export function compileTheme(tokens: ThemeTokens): string {
    const t = resolveTheme(tokens);
    const sc = SCALE_VALUES[t.scale];
    const body = FONT_STACKS[t.fontBody];
    const heading = FONT_STACKS[t.fontHeading];
    const radius = t.radius;
    const width = t.containerWidth;
    const style = t.buttonStyle;
    const auto = t.darkMode === 'auto';
    let css = ':root {\n';
    css += paletteVars(t.colors, style, '  ') + '\n';
    css += `  --qs-font-body: ${body};\n`;
    css += `  --qs-font-heading: ${heading};\n`;
    css += `  --qs-fs: ${sc.fs};\n`;
    css += `  --qs-scale: ${sc.scale};\n`;
    css += `  --qs-radius: ${num(radius)}px;\n`;
    css += `  --qs-cw: ${num(width)}px;\n`;
    css += '  --qs-container: var(--qs-cw);\n';
    css += `  color-scheme: ${auto ? 'light dark' : 'light'};\n`;
    css += '}\n';
    if (auto) {
        css += '@media (prefers-color-scheme: dark) {\n  :root {\n';
        css += paletteVars(t.darkColors, style, '    ') + '\n';
        css += '  }\n}\n';
    }
    return css;
}
