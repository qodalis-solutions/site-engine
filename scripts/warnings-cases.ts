// The cases of vectors/warnings.json: `buildSite(bundle).warnings` must equal `warnings` (exact strings, in order).
// Only the warnings that name a rule of the parts are pinned here: the others are free text.
import { block, doc, makeBundle, makePage, FORM } from './fixtures';
import { buildSite } from '../src';
import type { BundlePart, SiteBundle } from '../src';

export interface WarningsCase {
    name: string;
    bundle: SiteBundle;
    warnings: string[];
}

const form: BundlePart = { id: 'FP', kind: 'shared', document: doc(block('f', 'container', {}, [block('fb', 'form', { form: FORM.id })])) };
const plain: BundlePart = { id: 'PP', kind: 'shared', document: doc(block('r', 'richText', { body: 'Hi' })) };

export function warningsCases(): WarningsCase[] {
    const mk = (name: string, parts: BundlePart[], pages: ReturnType<typeof makePage>[], site: Partial<SiteBundle['site']> = {}): WarningsCase => {
        const bundle = makeBundle(site, pages, { parts, forms: [FORM] });
        return { name, bundle, warnings: buildSite(bundle).warnings };
    };
    const use = (id: string, part: string) => block(id, 'shared', { part });
    const manyPages = (n: number): ReturnType<typeof makePage>[] => Array.from({ length: n }, (_, i) => makePage(`P${i + 1}`, i === 0 ? '/' : `/p${i}`, `Page ${i}`, doc(...Array.from({ length: 20 }, (_, k) => block(`s${k}`, 'shared', { part: 'BIG' })))));
    const big: BundlePart = { id: 'BIG', kind: 'shared', document: doc(...Array.from({ length: 150 }, (_, i) => block(`h${i}`, 'heading', { text: `H${i}`, level: '2' }))) };
    const fat: BundlePart = { id: 'FAT', kind: 'shared', document: doc(...Array.from({ length: 6 }, (_, i) => block(`f${i}`, 'richText', { body: 'a'.repeat(19000) }))) };
    return [
        mk('page_too_large: 20 shared uses of a part of 150 blocks, 2000 blocks are rendered, one warning per page', [big], manyPages(2)),
        mk('page_too_large: 13 uses of 150 blocks plus the shared blocks themselves are exactly under the budget (13 x 151 = 1963)', [big], [makePage('P1', '/', 'Home', doc(...Array.from({ length: 13 }, (_, k) => block(`s${k}`, 'shared', { part: 'BIG' }))))]),
        mk('page_too_large: past 2 MB of block HTML the rest of the page is left out, one warning', [fat], [makePage('P1', '/', 'Home', doc(...Array.from({ length: 20 }, (_, k) => block(`s${k}`, 'shared', { part: 'FAT' }))))]),
        mk('page_too_large: under 2 MB nothing is left out and there is no warning', [fat], [makePage('P1', '/', 'Home', doc(...Array.from({ length: 10 }, (_, k) => block(`s${k}`, 'shared', { part: 'FAT' }))))]),
        mk('a shared part with a form used once: no warning', [form], [makePage('P1', '/', 'Home', doc(use('a', 'FP')))]),
        mk('a shared part with a form used twice on a page: repeated_form_part, once, at the second use', [form], [makePage('P1', '/', 'Home', doc(use('a', 'FP'), use('b', 'FP'), use('c', 'FP')))]),
        mk('the same on two pages: one warning for each page', [form], [makePage('P1', '/', 'Home', doc(use('a', 'FP'), use('b', 'FP'))), makePage('P2', '/two', 'Two', doc(use('a', 'FP'), use('b', 'FP')))]),
        mk('a shared part without a form used twice: no warning', [plain], [makePage('P1', '/', 'Home', doc(use('a', 'PP'), use('b', 'PP')))]),
        mk('a form in a shared part used on two pages, once each: no warning', [form], [makePage('P1', '/', 'Home', doc(use('a', 'FP'))), makePage('P2', '/two', 'Two', doc(use('a', 'FP')))]),
        mk('an unknown header part falls back to the built-in one', [], [makePage('P1', '/', 'Home', doc(), { header: 'NOPE' })]),
        mk('a part of the wrong kind as a footer', [plain], [makePage('P1', '/', 'Home', doc(), { footer: 'PP' })]),
    ];
}
