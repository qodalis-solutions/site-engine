import { describe, expect, it } from 'vitest';
import { block, doc, makeBundle, makePage } from '../scripts/fixtures';
import { buildSite } from '../src';

const siteCss = (): string => {
    const out = buildSite(makeBundle({ homePageId: 'P1' }, [makePage('P1', '/', 'Home', doc(block('i', 'image', {}), block('q', 'quote', { text: 'x' })))]));
    return out.files.find((f) => /^\/assets\/site\.[0-9a-f]{12}\.css$/.test(f.path))!.content;
};

describe('gap 1: the base stylesheet resets the default margin of figure', () => {
    it('figure{margin:0} is in the base CSS, before the block rules', () => {
        const css = siteCss();
        expect(css).toContain('\nfigure{margin:0}\n');
        expect(css.indexOf('figure{margin:0}')).toBeLessThan(css.indexOf('.qs-image'));
    });
});

import { ON_DARK, ON_PRIMARY } from '../src/styles';

describe('gap 2: the originals of the palette survive .qs-on-dark and .qs-on-primary', () => {
    it('the root publishes --qs-brand, --qs-brand-text, --qs-root-text and --qs-root-bg, and no section class redefines them', () => {
        const css = siteCss();
        const root = css.slice(css.indexOf(':root'), css.indexOf('}', css.indexOf(':root')));
        for (const name of ['--qs-brand', '--qs-brand-text', '--qs-root-text', '--qs-root-bg']) {
            expect(css, name).toContain(`${name}:`);
        }
        expect(css).toMatch(/--qs-root-bg: #[0-9a-f]{6};/);
        expect(root).toBeTruthy();
        for (const rule of [ON_DARK, ON_PRIMARY]) {
            for (const name of ['--qs-brand:', '--qs-brand-text:', '--qs-root-text:', '--qs-root-bg:']) {
                expect(rule, name).not.toContain(name);
            }
        }
        // every place that sets --qs-text on a class leaves them alone
        for (const m of css.matchAll(/\.[^{}]+\{[^{}]*--qs-text:[^{}]*\}/g)) {
            expect(m[0]).not.toMatch(/--qs-(brand|root-text|root-bg|brand-text):/);
        }
    });
    it('--qs-root-text is the text colour of the palette and --qs-brand-text its primaryText', () => {
        const css = siteCss();
        const get = (n: string): string => new RegExp(`${n}: (#[0-9a-f]{6});`).exec(css)![1];
        expect(get('--qs-root-text')).toBe(get('--qs-text'));
        expect(get('--qs-brand-text')).toBe(get('--qs-primary-text'));
        expect(get('--qs-brand')).toBe(get('--qs-primary'));
    });
});

import { exampleFiles } from '../scripts/site-theme-cases';
import { packageMediaAlt, readThemePackage } from '../src';
import type { PackageFile } from '../src/types';

const files = (edit: (page: any) => void): PackageFile[] => {
    const all: PackageFile[] = exampleFiles().map((f) => ({ path: f.path, content: f.base64 !== undefined ? new Uint8Array(Buffer.from(f.base64, 'base64')) : (f.text as string) }));
    const home = all.find((f) => f.path === 'pages/home.json')!;
    const page = JSON.parse(home.content as string);
    edit(page);
    return all.map((f) => (f === home ? { path: f.path, content: JSON.stringify(page) } : f));
};
const heroOf = (page: any): any => page.document.blocks[0];
const issues = (edit: (page: any) => void) => {
    const r = readThemePackage(files(edit));
    return { errors: r.errors.map((e) => e.code), warnings: r.warnings.map((w) => `${w.code}@${w.path}`) };
};

describe('gap 3: a picture named by a package path carries its alt text as <field>Alt', () => {
    it('the example theme has its alt and gives no warning', () => {
        expect(issues(() => undefined)).toEqual({ errors: [], warnings: [] });
        expect(heroOf(JSON.parse(files(() => undefined).find((f) => f.path === 'pages/home.json')!.content as string)).settings.imageAlt).toBeTruthy();
    });
    it('a picture without alt is a warning (missing_alt), not an error', () => {
        const r = issues((p) => delete heroOf(p).settings.imageAlt);
        expect(r.errors).toEqual([]);
        expect(r.warnings).toEqual(['missing_alt@pages/home.json']);
    });
    it('an explicit empty alt marks the picture as decorative: no warning', () => {
        expect(issues((p) => (heroOf(p).settings.imageAlt = ''))).toEqual({ errors: [], warnings: [] });
    });
    it('an alt that is not text, is too long or holds a control character is an error (invalid_alt)', () => {
        for (const alt of [5, null, ['a'], 'x'.repeat(301), 'a\u0000b']) {
            expect(issues((p) => (heroOf(p).settings.imageAlt = alt)).errors, String(alt)).toContain('invalid_alt');
        }
    });
    it('the alt of a picture in a list item and in a section', () => {
        const r = readThemePackage(files((p) => (p.document.blocks[0].settings.image = 'assets/logo.svg')));
        expect(r.errors).toEqual([]);
        expect(packageMediaAlt({ image: 'assets/logo.svg', imageAlt: 'A logo' }, 'image')).toBe('A logo');
        expect(packageMediaAlt({ image: 'assets/logo.svg', imageAlt: '' }, 'image')).toBe('');
        expect(packageMediaAlt({ image: 'assets/logo.svg' }, 'image')).toBeNull();
        expect(packageMediaAlt({ imageAlt: 5 }, 'image')).toBeNull();
    });
});
