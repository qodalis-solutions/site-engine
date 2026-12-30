import { describe, expect, it } from 'vitest';
import { fillTemplate, renderMarkdownLite } from '../src';

const N = 1_000_000;
/** The inputs the review named stay under 200 ms; the others make many blocks, so output building counts for more (600 ms). */
const NAMED = ['[', '![', '[a](', 'a, spaces, b', '`', '*'];
const INPUTS: Record<string, string> = {
    '[': '['.repeat(N),
    '![': '!['.repeat(N / 2),
    '[a](': '[a]('.repeat(N / 4),
    '[a](x ': '[a](x '.repeat(N / 6),
    '[a]': '[a]'.repeat(N / 3),
    'a, spaces, b': 'a' + ' '.repeat(N) + 'b',
    'tabs and spaces': ' \t'.repeat(N / 2) + 'x',
    '`': '`'.repeat(N),
    '`a ': '`a '.repeat(N / 3),
    '*': '*'.repeat(N),
    '*a ': '*a '.repeat(N / 3),
    '**a ': '**a '.repeat(N / 4),
    '\\': '\\'.repeat(N),
    '# lines': '# a\n'.repeat(N / 4),
    '- lines': '- a\n'.repeat(N / 4),
    '> lines': '> a\n'.repeat(N / 4),
    'blank lines': ' \n'.repeat(N / 2),
    '<': '<'.repeat(N),
};

const template = (mod: string): string => `<!--qs:list {"collection":"c/a","filters":[],"sort":null,"size":1,"paged":false}--><!--qs:each-->{{v|${mod}}}<!--/qs:each--><!--/qs:list-->`;

describe('linear time on hostile values (no backtracking)', () => {
    for (const mod of ['md', 'text']) {
        for (const [name, v] of Object.entries(INPUTS)) {
            const budget = NAMED.includes(name) ? 200 : 600;
            it(`1 MB of ${JSON.stringify(name)} through |${mod} in under ${budget} ms`, () => {
                const started = performance.now();
                const out = fillTemplate(template(mod), { rows: () => ({ rows: [{ v }], fields: ['v'] }) });
                expect(performance.now() - started).toBeLessThan(budget);
                expect(typeof out).toBe('string');
            });
        }
    }

    it('renderMarkdownLite alone is linear too (4 MB of openers)', () => {
        const started = performance.now();
        renderMarkdownLite('[a]('.repeat(1_000_000));
        expect(performance.now() - started).toBeLessThan(800);
    });
});
