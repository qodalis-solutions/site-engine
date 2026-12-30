import { describe, expect, it } from 'vitest';
import { buildSite, renderPreview, validateSiteTexts } from '../src';
import { prepareBundle } from '../src/bundle';
import { textsBuildCases } from '../scripts/site-texts-cases';

const codes = (t: unknown): string[] => validateSiteTexts(t).map((e) => e.code);

describe('site texts', () => {
    it('validates names, values and the count', () => {
        expect(codes({ a: 'x' })).toEqual([]);
        expect(codes({ A: 'x' })).toEqual(['invalid_text_name']);
        expect(codes({ __proto__x: 'x' })).toEqual(['invalid_text_name']);
        expect(codes({ a: 'x'.repeat(2001) })).toEqual(['invalid_text_value']);
        expect(codes([])).toEqual(['invalid_type']);
    });
    it('the build uses valid texts, skips the others with a warning', () => {
        const b = textsBuildCases()[0].bundle;
        (b.site as { texts?: unknown }).texts = { phone: 'ok', Bad: 'x' };
        const { bundle, warnings } = prepareBundle(b);
        expect(Object.keys(bundle.site.texts ?? {})).toEqual(['phone']);
        expect(warnings.join('|')).toContain('site_text_invalid: the text Bad is skipped (invalid_text_name)');
    });
    it('textsUsed lists per page, the header part and the 404 page included; plain pages are absent', () => {
        const out = buildSite(textsBuildCases()[0].bundle);
        expect(out.textsUsed).toEqual({ P1: ['hours', 'phone'], P2: ['about'], '': ['phone'] });
    });
    it('a changed text changes only the pages that use it', () => {
        const a = textsBuildCases()[0].bundle;
        const b = JSON.parse(JSON.stringify(a));
        b.site.texts.about = 'Changed';
        const x = buildSite(a);
        const y = buildSite(b);
        const changed = x.files.filter((f) => y.files.find((g) => g.path === f.path)?.content !== f.content).map((f) => f.path);
        expect(changed).toEqual(['/about']);
    });
    it('the text is escaped like any other text, and markdown fields render markdown', () => {
        const html = buildSite(textsBuildCases()[0].bundle).files.find((f) => f.path === '/about')!.content;
        expect(html).toContain('<strong>Acme</strong>');
        expect(buildSite(textsBuildCases()[0].bundle).files.find((f) => f.path === '/')!.content).toContain('0123 &lt;456&gt;');
    });
    it('previews show the text too', () => {
        expect(renderPreview(textsBuildCases()[0].bundle, 'P2')).toContain('<strong>Acme</strong>');
    });
});
