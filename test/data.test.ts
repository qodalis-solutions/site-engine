import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { dataVectorFiles } from '../scripts/vector-files';
import { runTemplate } from '../scripts/data-cases';
import type { MarkdownCase, QueryCase, TemplateCase } from '../scripts/data-cases';
import { encodeSegment, fillTemplate, formatDate, formatNumber, queryRows, renderMarkdownLite } from '../src';

const dir = join(__dirname, '..', 'vectors');
const read = <T>(name: string): T => JSON.parse(readFileSync(join(dir, name), 'utf8')) as T;

describe('data vectors are up to date', () => {
    for (const [name, text] of Object.entries(dataVectorFiles())) {
        it(name, () => {
            expect(readFileSync(join(dir, name), 'utf8')).toBe(text);
        });
    }
});

describe('queryRows', () => {
    const cases = read<QueryCase[]>('data/query.json');
    it('has many cases', () => expect(cases.length).toBeGreaterThanOrEqual(70));
    for (const c of cases) {
        it(c.name, () => {
            const r = queryRows(c.rows, c.options);
            expect(r.total).toBe(c.total);
            expect(r.items).toEqual(c.items);
        });
    }
    it('does not change its input', () => {
        const rows = [{ a: 2 }, { a: 1 }];
        const copy = JSON.stringify(rows);
        queryRows(rows, { sort: { field: 'a', dir: 'asc' }, filters: [{ field: 'a', op: 'gt', value: '0' }], fields: ['a'] });
        expect(JSON.stringify(rows)).toBe(copy);
    });
});

describe('formatNumber, formatDate, encodeSegment', () => {
    for (const c of read<Array<{ name: string; json?: string; value: number; text: string }>>('data/numbers.json')) {
        it(`number: ${c.name}`, () => {
            expect(formatNumber(c.value)).toBe(c.text);
            if (c.json !== undefined) {
                expect(formatNumber(JSON.parse(c.json) as number)).toBe(c.text);
            }
        });
    }
    it('a number that is not finite is empty', () => {
        expect(formatNumber(Infinity)).toBe('');
        expect(formatNumber(NaN)).toBe('');
        expect(formatNumber(-0)).toBe('0');
    });
    for (const c of read<Array<{ name: string; value: string; months?: string[]; text: string | null }>>('data/dates.json')) {
        it(`date: ${c.name}`, () => expect(formatDate(c.value, c.months as string[])).toBe(c.text));
    }
    for (const c of read<Array<{ name: string; value: string; text: string }>>('data/segments.json')) {
        it(`segment: ${c.name}`, () => expect(encodeSegment(c.value)).toBe(c.text));
    }
});

describe('renderMarkdownLite', () => {
    const cases = read<MarkdownCase[]>('markdown-lite.json');
    it('has many cases', () => expect(cases.length).toBeGreaterThanOrEqual(100));
    for (const c of cases) {
        it(c.name, () => expect(renderMarkdownLite(c.markdown)).toBe(c.html));
    }

    // Everything it writes is its own tags and escaped text.
    const TAG = /<(?:\/?(?:p|h[2-6]|strong|em|code|pre|ul|ol|li|blockquote)|hr|br)>|<a href="[^"<>]*"(?: rel="noopener")?>|<\/a>|<img src="[^"<>]*" alt="[^"<>]*" loading="lazy" decoding="async">/g;
    const URL_OK = /^(?:https?:\/\/[^\s\\]+|mailto:[^\s\\]+|\/(?![/\\])[^\s\\]*)$/i;
    const unescape = (s: string): string => s.replace(/&quot;/g, '"').replace(/&#39;/g, "'").replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&#123;/g, '{').replace(/&amp;/g, '&');
    const check = (html: string): void => {
        const rest = html.replace(TAG, '');
        expect(rest).not.toMatch(/[<>"]/);
        for (const m of html.matchAll(/<(?:a href|img src)="([^"]*)"/g)) {
            expect(unescape(m[1])).toMatch(URL_OK);
            expect(unescape(m[1]).toLowerCase()).not.toMatch(/^(javascript|data|vbscript):/);
        }
    };

    it('writes only its own tags, whatever the input (random input)', () => {
        let seed = 12345;
        const rnd = (n: number): number => {
            seed = (seed * 1103515245 + 12345) & 0x7fffffff;
            return seed % n;
        };
        const parts = ['[', ']', '(', ')', '!', '*', '**', '`', '```', '#', '> ', '- ', '1. ', '---', '\\', '<script>', '<', '>', '"', "'", '&', '{{', '}}', '|md', '--', '-->', '<!--', ':', '/', '//', 'javascript:', 'http://a.b/', 'https://', 'mailto:', 'x', 'onerror=', 'é', '😀', '\n', '\n\n', ' ', '\t', '\r'];
        for (let i = 0; i < 4000; i++) {
            let s = '';
            for (let k = rnd(30); k >= 0; k--) {
                s += parts[rnd(parts.length)];
            }
            check(renderMarkdownLite(s));
        }
    });

    it('writes only its own tags for the hostile cases too', () => {
        for (const c of cases) {
            check(c.html);
        }
    });
});

describe('fillTemplate', () => {
    for (const file of ['regions', 'tokens', 'pager', 'item', 'security']) {
        describe(file, () => {
            for (const c of read<TemplateCase[]>(`template/${file}.json`)) {
                it(c.name, () => expect(runTemplate(c)).toBe(c.output));
            }
        });
    }

    it('never leaves a raw angle bracket or brace from a value (random values)', () => {
        let seed = 99;
        const rnd = (n: number): number => {
            seed = (seed * 1103515245 + 12345) & 0x7fffffff;
            return seed % n;
        };
        const parts = ['<', '>', '"', "'", '&', '{{', '}}', '<script>', '<!--', '-->', '<!--qs:each-->', '{{title|md}}', 'javascript:', '/', '//', '\\', '\n', ' ', 'a', '[x](javascript:1)', '**', '`'];
        for (let i = 0; i < 1500; i++) {
            let v = '';
            for (let k = rnd(12); k >= 0; k--) {
                v += parts[rnd(parts.length)];
            }
            const html = '<!--qs:item {"collection":"c/a"}--><p title="{{t}}">{{t}}</p><i>{{t|text}}</i><b>{{t|md}}</b><a href="{{t|url}}">{{t|seg}}</a>[{{t|date}}]';
            const out = fillTemplate(html, { row: { t: v } });
            // Remove the tags the template and the filler write; nothing else may hold < > or {.
            const rest = out
                .replace(/<p title="[^"<>]*">|<\/p>|<i>|<\/i>|<b>|<\/b>|<a href="[^"<>]*">|<\/a>/g, '')
                .replace(/<\/?(?:p|h[2-6]|strong|em|code|pre|ul|ol|li|blockquote)>|<hr>|<br>|<a href="[^"<>]*"(?: rel="noopener")?>|<img src="[^"<>]*" alt="[^"<>]*" loading="lazy" decoding="async">/g, '');
            expect(rest).not.toMatch(/[<>"{]/);
            expect(out).not.toContain('{{');
        }
    });
});
