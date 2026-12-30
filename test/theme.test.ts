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
        expect(css).toContain('--qs-container: 1120px;');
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
