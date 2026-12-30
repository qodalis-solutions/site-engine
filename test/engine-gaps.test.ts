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
