import { describe, expect, it } from 'vitest';
import { compileTheme, contrastRatio, defaultTheme, validateTheme } from '../src';
import type { ThemeTokens } from '../src';

describe('contrastRatio', () => {
    it('follows WCAG', () => {
        expect(contrastRatio('#000000', '#ffffff')).toBeCloseTo(21, 5);
        expect(contrastRatio('#fff', '#fff')).toBeCloseTo(1, 5);
        expect(contrastRatio('#777777', '#ffffff')).toBeCloseTo(4.48, 2);
        expect(contrastRatio('#fff', '#000')).toBeCloseTo(21, 5);
        expect(contrastRatio('#123', '#112233')).toBeCloseTo(1, 5);
    });
    it('is 1 for an invalid color', () => {
        expect(contrastRatio('red', '#fff')).toBe(1);
    });
    it('has an accessible default theme', () => {
        const c = defaultTheme.colors;
        expect(contrastRatio(c.text, c.background)).toBeGreaterThan(7);
        expect(contrastRatio(c.muted, c.background)).toBeGreaterThanOrEqual(4.5);
        expect(contrastRatio(c.muted, c.surface)).toBeGreaterThanOrEqual(4.5);
        expect(contrastRatio(c.primaryText, c.primary)).toBeGreaterThanOrEqual(4.5);
        expect(contrastRatio(c.primary, c.background)).toBeGreaterThanOrEqual(4.5);
        const d = defaultTheme.darkColors;
        expect(contrastRatio(d.text, d.background)).toBeGreaterThan(7);
        expect(contrastRatio(d.muted, d.background)).toBeGreaterThanOrEqual(4.5);
        expect(contrastRatio(d.primaryText, d.primary)).toBeGreaterThanOrEqual(4.5);
        expect(contrastRatio(d.primary, d.background)).toBeGreaterThanOrEqual(4.5);
    });
});

describe('validateTheme', () => {
    it('accepts the default theme', () => {
        expect(validateTheme(defaultTheme)).toEqual([]);
    });
    it('reports each problem with a path and a code', () => {
        const bad = {
            ...defaultTheme,
            colors: { ...defaultTheme.colors, primary: 'blue', text: undefined },
            darkMode: 'always',
            fontBody: 'comic',
            radius: 30,
            containerWidth: 'wide',
            buttonStyle: 'ghost',
        };
        expect(validateTheme(bad).map((e) => [e.path, e.code])).toEqual([
            ['colors.text', 'required'],
            ['colors.primary', 'invalid_type'],
            ['darkMode', 'invalid_option'],
            ['fontBody', 'invalid_option'],
            ['radius', 'out_of_range'],
            ['containerWidth', 'invalid_type'],
            ['buttonStyle', 'invalid_option'],
        ]);
    });
    it('rejects a missing theme or palette', () => {
        expect(validateTheme(null).map((e) => e.code)).toEqual(['invalid_document']);
        const { darkColors: _drop, ...rest } = defaultTheme;
        expect(validateTheme(rest).map((e) => [e.path, e.code])).toEqual([['darkColors', 'required']]);
    });
    it('checks the limits of the radius and the width', () => {
        expect(validateTheme({ ...defaultTheme, radius: 0, containerWidth: 960 })).toEqual([]);
        expect(validateTheme({ ...defaultTheme, radius: 24, containerWidth: 1440 })).toEqual([]);
        expect(validateTheme({ ...defaultTheme, radius: -1, containerWidth: 959 }).map((e) => e.code)).toEqual(['out_of_range', 'out_of_range']);
    });
});

describe('compileTheme', () => {
    it('writes the custom properties and the dark set', () => {
        const css = compileTheme(defaultTheme);
        expect(css).toContain(':root {');
        expect(css).toContain('--qs-primary: #2f5bea;');
        expect(css).toContain('--qs-radius: 10px;');
        expect(css).toContain('--qs-cw: 1120px;');
        expect(css).toContain('color-scheme: light dark;');
        expect(css).toContain('@media (prefers-color-scheme: dark)');
        expect(css).toContain('--qs-bg: #0f1218;');
    });
    it('has no dark set when darkMode is off', () => {
        const css = compileTheme({ ...defaultTheme, darkMode: 'off' });
        expect(css).not.toContain('prefers-color-scheme');
        expect(css).toContain('color-scheme: light;');
    });
    it('expands short colors and applies the button style, fonts and scale', () => {
        const t: ThemeTokens = {
            ...defaultTheme,
            colors: { ...defaultTheme.colors, primary: '#F00', primaryText: '#fff' },
            buttonStyle: 'outline',
            fontHeading: 'classic',
            scale: 'spacious',
        };
        const css = compileTheme(t);
        expect(css).toContain('--qs-primary: #ff0000;');
        expect(css).toContain('--qs-btn-bg: transparent;');
        expect(css).toContain('--qs-btn-fg: #ff0000;');
        expect(css).toContain('--qs-font-heading: Charter');
        expect(css).toContain('--qs-scale: 1.25;');
    });
    it('is deterministic', () => {
        expect(compileTheme(defaultTheme)).toBe(compileTheme(JSON.parse(JSON.stringify(defaultTheme))));
    });
});

import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { themeCases } from '../scripts/theme-cases';
import { themeVectorFile } from '../scripts/vector-files';
import { buildSite, themePresets } from '../src';
import { resolveTheme } from '../src/theme';
import { block, doc, makeBundle, makePage, MEDIA } from '../scripts/fixtures';

describe('vectors/theme.json', () => {
    const file = join(__dirname, '..', 'vectors', 'theme.json');
    const cases = JSON.parse(readFileSync(file, 'utf8')) as ReturnType<typeof themeCases>;
    it('is up to date (run `npm run vectors`)', () => {
        expect(readFileSync(file, 'utf8')).toBe(themeVectorFile());
        expect(cases.length).toBeGreaterThanOrEqual(30);
    });
    for (const c of cases) {
        it(c.name, () => {
            const errors = validateTheme(c.theme, c.mediaIds ? { mediaIds: c.mediaIds } : undefined).map((e) => ({ path: e.path, code: e.code }));
            expect(errors).toEqual(c.errors);
        });
    }
});

describe('themePresets', () => {
    it('has at least eight, with unique ids, all valid', () => {
        expect(themePresets.length).toBeGreaterThanOrEqual(8);
        expect(new Set(themePresets.map((p) => p.id)).size).toBe(themePresets.length);
        expect(themePresets[0].theme).toMatchObject(defaultTheme);
        for (const p of themePresets) {
            expect(validateTheme(p.theme), p.id).toEqual([]);
            expect(p.name.length).toBeGreaterThan(0);
            expect(p.description.length).toBeGreaterThan(0);
        }
    });
    it('meet WCAG AA in light and dark mode', () => {
        for (const p of themePresets) {
            for (const set of [p.theme.colors, p.theme.darkColors]) {
                for (const [fg, bg] of [[set.text, set.background], [set.text, set.surface], [set.muted, set.background], [set.muted, set.surface], [set.primary, set.background], [set.primary, set.surface], [set.primaryText, set.primary]]) {
                    expect(contrastRatio(fg, bg), `${p.id} ${fg} on ${bg}`).toBeGreaterThanOrEqual(4.5);
                }
            }
        }
    });
    it('compile and build a page', () => {
        for (const p of themePresets) {
            const b = makeBundle({ theme: p.theme }, [makePage('P1', '/', 'Home', doc(block('a', 'hero', { title: 'T' })))]);
            expect(buildSite(b).files.some((f) => f.contentType === 'text/css'), p.id).toBe(true);
        }
    });
});

describe('the new tokens', () => {
    it('resolve to their defaults when absent', () => {
        const r = resolveTheme(defaultTheme);
        expect(r).toMatchObject({ buttons: 'solid', shadow: 'md', density: 'normal', headingWeight: 700, palette: [], fonts: { custom: [] } });
        expect(resolveTheme({ ...defaultTheme, buttonStyle: 'outline' }).buttons).toBe('outline');
    });
    it('write palette colours for light and dark, with a readable text colour', () => {
        const css = compileTheme({ ...defaultTheme, palette: [{ id: 'brand', name: 'Brand', light: '#fff1e6', dark: '#3a1a08' }] });
        expect(css).toMatch(/--qs-pal-brand: #fff1e6;\n\s+--qs-pal-brand-on: #000000;/);
        expect(css).toMatch(/--qs-pal-brand: #3a1a08;\n\s+--qs-pal-brand-on: #ffffff;/);
    });
    it('write density, heading weight, shadows and the pill radius', () => {
        const css = compileTheme({ ...defaultTheme, density: 'airy', headingWeight: 800, shadow: 'none', buttons: 'pill' });
        expect(css).toContain('--qs-density: 1.3;');
        expect(css).toContain('--qs-heading-weight: 800;');
        expect(css).toContain('--qs-shadow-md: none;');
        expect(css).toContain('--qs-btn-radius: 9999px;');
        expect(css).toContain('--qs-btn-bg: #2f5bea;');
    });
    it('write @font-face with the media address, and fall back when the media is missing', () => {
        const theme = { ...defaultTheme, fontBody: 'custom:f', fonts: { custom: [{ id: 'f', family: 'My Font', media: 'F1', weight: 500 }] } };
        const css = compileTheme(theme, { F1: '/media/f1.woff2' });
        expect(css).toContain('@font-face{font-family:"My Font";src:url("/media/f1.woff2") format("woff2");font-weight:500;font-style:normal;font-display:swap}');
        expect(css).toContain('--qs-font-body: "My Font", system-ui');
        const missing = compileTheme(theme, {});
        expect(missing).not.toContain('@font-face');
        expect(missing).toContain('--qs-font-body: system-ui');
    });
    it('build a site with a custom font from the bundle media', () => {
        const media = { ...MEDIA, F1: { ...MEDIA.M1, id: 'F1', url: '/media/f1.woff2' } };
        const b = makeBundle({ theme: { ...defaultTheme, fontHeading: 'custom:f', fonts: { custom: [{ id: 'f', family: 'My Font', media: 'F1' }] } } }, [makePage('P1', '/', 'Home', doc(block('a', 'hero', { title: 'T' })))], { media });
        const css = buildSite(b).files.find((f) => f.contentType === 'text/css')!.content;
        expect(css).toContain('@font-face{font-family:"My Font";src:url("/media/f1.woff2")');
    });
    it('ignore invalid palette colours and fonts while compiling', () => {
        const css = compileTheme({ ...defaultTheme, palette: [{ id: 'Bad', name: 'x', light: 'red', dark: '#000' }], fonts: { custom: [{ id: 'f', family: 'a;b', media: 'F1' }] } } as ThemeTokens, { F1: '/f.woff2' });
        expect(css).not.toContain('Bad');
        expect(css).not.toContain('@font-face');
    });
});

describe('presets differ in more than colour', () => {
    const strip = (p: (typeof themePresets)[number]) => {
        const { colors, darkColors, ...rest } = p.theme;
        void colors;
        void darkColors;
        return JSON.stringify(rest);
    };
    it('no two presets are equal in everything but colours', () => {
        const seen = new Set(themePresets.map(strip));
        expect(seen.size).toBe(themePresets.length);
    });
    it('every pair of presets differs in at least two non-colour tokens', () => {
        const keys = ['fontBody', 'fontHeading', 'scale', 'radius', 'containerWidth', 'buttonStyle', 'buttons', 'shadow', 'density', 'headingWeight'] as const;
        for (let i = 0; i < themePresets.length; i++) {
            for (let j = i + 1; j < themePresets.length; j++) {
                const a = themePresets[i].theme;
                const b = themePresets[j].theme;
                const diff = keys.filter((k) => a[k] !== b[k]);
                expect(diff.length, `${themePresets[i].id} / ${themePresets[j].id}`).toBeGreaterThanOrEqual(2);
            }
        }
    });
    it('at least two presets have scheme dark (midnight is one) and are dark under both prefers-color-scheme values', () => {
        const dark = themePresets.filter((p) => p.theme.scheme === 'dark');
        expect(dark.length).toBeGreaterThanOrEqual(2);
        expect(dark.map((p) => p.id)).toContain('midnight');
        for (const p of dark) {
            const css = compileTheme(p.theme);
            expect(css, p.id).not.toContain('prefers-color-scheme');
            expect(css, p.id).toContain('color-scheme: dark;');
            expect(css, p.id).toContain(`--qs-bg: ${p.theme.darkColors.background}`);
        }
    });
    it('radius, buttons, shadow, density and heading weight each take at least 3 different values', () => {
        for (const k of ['radius', 'buttons', 'shadow', 'density', 'headingWeight'] as const) {
            expect(new Set(themePresets.map((p) => p.theme[k])).size, k).toBeGreaterThanOrEqual(3);
        }
    });
});

describe('scheme', () => {
    it('light never writes the dark set, dark writes it as the only set, auto follows darkMode', () => {
        expect(compileTheme({ ...defaultTheme, scheme: 'light' })).not.toContain('prefers-color-scheme');
        const dark = compileTheme({ ...defaultTheme, scheme: 'dark' });
        expect(dark).toContain(`--qs-bg: ${defaultTheme.darkColors.background}`);
        expect(dark).not.toContain(defaultTheme.colors.background);
        expect(compileTheme({ ...defaultTheme, scheme: 'auto' })).toContain('prefers-color-scheme: dark');
        expect(compileTheme({ ...defaultTheme, scheme: 'auto', darkMode: 'off' })).not.toContain('prefers-color-scheme');
        expect(compileTheme({ ...defaultTheme, scheme: 'bogus' as never })).toContain('prefers-color-scheme: dark');
    });
});

describe('contrast on coloured backgrounds', () => {
    const vars = (block: string): Record<string, string> => Object.fromEntries([...block.matchAll(/--qs-([a-z0-9-]+):\s*([^;]+);/g)].map((m) => [m[1], m[2].trim()]));
    const sets = (css: string): Array<[string, Record<string, string>]> => {
        const root = /:root \{([\s\S]*?)\n\}/.exec(css)![1];
        const dark = /prefers-color-scheme: dark\) \{\s*:root \{([\s\S]*?)\n\s*\}/.exec(css);
        return dark ? [['light', vars(root)], ['dark', { ...vars(root), ...vars(dark[1]) }]] : [['light', vars(root)]];
    };
    const PALETTE = [
        { id: 'a', name: 'A', light: '#b3400a', dark: '#ff9a5c' },
        { id: 'b', name: 'B', light: '#777777', dark: '#767676' },
        { id: 'c', name: 'C', light: '#2e8b57', dark: '#8fd9b0' },
        { id: 'd', name: 'D', light: '#ffd400', dark: '#5c4b00' },
        { id: 'e', name: 'E', light: '#7a7a7a', dark: '#757575' },
    ];
    for (const preset of themePresets) {
        it(`${preset.id}: text on primary, gradient, dark and palette backgrounds passes AA in every colour set`, () => {
            const css = compileTheme({ ...preset.theme, palette: PALETTE });
            for (const [mode, v] of sets(css)) {
                const label = `${preset.id} ${mode}`;
                // primary and gradient: text, muted, links and border are all --qs-primary-text
                expect(contrastRatio(v['primary-text'], v['brand']), `${label} primary`).toBeGreaterThanOrEqual(4.5);
                expect(contrastRatio(v['primary-text'], v['brand-hover']), `${label} gradient end`).toBeGreaterThanOrEqual(4.5);
                // dark: #fff and the muted #d5dae6
                expect(contrastRatio('#ffffff', v['dark']), `${label} dark text`).toBeGreaterThanOrEqual(4.5);
                expect(contrastRatio('#d5dae6', v['dark']), `${label} dark muted`).toBeGreaterThanOrEqual(4.5);
                for (const p of PALETTE) {
                    expect(contrastRatio(v[`pal-${p.id}-on`], v[`pal-${p.id}`]), `${label} palette ${p.id}`).toBeGreaterThanOrEqual(4.5);
                }
            }
        });
    }
    it('a coloured background redefines the text, muted, accent, border and button colours for what is inside', async () => {
        const { styleCss } = await import('../src/styles');
        void styleCss;
        const { buildSite } = await import('../src');
        const { makeBundle, makePage, doc, block } = await import('../scripts/fixtures');
        const mk = (style: Record<string, unknown>) => ({ ...block('a', 'richText', { body: 'x' }), style });
        const b = makeBundle({ theme: { ...defaultTheme, palette: [PALETTE[0]] } }, [makePage('P1', '/', 'Home', doc(mk({ base: { background: 'primary' }, tablet: { background: 'palette:a' }, mobile: { background: 'dark' } }) as never))]);
        const sheet = buildSite(b).files.find((f) => f.path.endsWith('.css'))!.content;
        for (const re of [/\.qs-bg-primary\{[^}]*--qs-muted:var\(--qs-primary-text\)/, /qs-t\\:bg-palette-a\{[^}]*--qs-muted:var\(--qs-pal-a-on\)/, /qs-m\\:bg-dark\{[^}]*--qs-muted:#d5dae6/]) {
            expect(sheet).toMatch(re);
        }
        // the background itself uses --qs-brand, which is never redefined
        expect(sheet).toMatch(/background:var\(--qs-brand\)/);
    });
});
