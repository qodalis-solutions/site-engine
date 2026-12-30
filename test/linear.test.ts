import { describe, expect, it } from 'vitest';
import { fillTemplate, renderMarkdownLite } from '../src';

const N = 1_000_000;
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

const run = (mod: string, v: string): number => {
    const started = performance.now();
    const out = fillTemplate(template(mod), { rows: () => ({ rows: [{ v }], fields: ['v'] }) });
    expect(typeof out).toBe('string');
    return performance.now() - started;
};
/** The fastest of three runs: a load spike hits one run, not all three. */
const best = (f: () => number): number => Math.min(f(), f(), f());

describe('linear time on hostile values (no backtracking)', () => {
    for (const mod of ['md', 'text']) {
        for (const [name, v] of Object.entries(INPUTS)) {
            // Linear means doubling the input at most about doubles the time. Compared against a baseline measured in the same
            // run (so machine load cancels out); quadratic behaviour would take 4 times as long, or far more.
            it(`1 MB of ${JSON.stringify(name)} through |${mod}: doubling the input does not more than triple the time`, () => {
                run(mod, v.slice(0, 1000));
                const half = best(() => run(mod, v));
                const double = best(() => run(mod, v + v));
                expect(double).toBeLessThan(3 * half + 100);
                expect(half).toBeLessThan(20_000);
            });
        }
    }

    it('renderMarkdownLite alone is linear too (openers)', () => {
        const time = (n: number) => {
            const started = performance.now();
            renderMarkdownLite('[a]('.repeat(n));
            return performance.now() - started;
        };
        time(1000);
        const half = best(() => time(500_000));
        const double = best(() => time(1_000_000));
        expect(double).toBeLessThan(3 * half + 100);
    });
});
