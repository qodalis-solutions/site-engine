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
