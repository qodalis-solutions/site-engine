// The cases of vectors/data/*.json, vectors/markdown-lite.json and vectors/template/*.json. Inputs are written here, the
// expected outputs come from the reference implementation and were read through case by case (see the names).
import { formatNumber, queryRows } from '../src/data';
import type { QueryOptions } from '../src/data';
import { renderMarkdownLite } from '../src/mdlite';
import { encodeSegment, fillTemplate, formatDate } from '../src/template';
import type { FillContext } from '../src/template';
import type { DataRow } from '../src/types';

type Rows = DataRow[];

const ROWS: Rows = [
    { id: 1, title: 'Alpha', n: 10, tags: ['red', 'Blue'], live: true, day: '2026-01-05', note: 'first' },
    { id: 2, title: 'beta', n: 2, tags: [], live: false, day: '2026-03-01', note: '' },
    { id: 3, title: 'Gamma', n: 2.5, tags: ['green'], live: true, day: '2025-12-31', note: null },
    { id: 4, title: 'delta', n: null, tags: ['Red'], live: true, day: null, note: 'fourth' },
    { id: 5, title: 'Épsilon', n: -3, tags: ['blue'], live: false, day: '2026-03-01', note: 'fifth' },
    { id: 6, title: '😀 smile', n: 100, tags: ['x'], live: true, day: '2026-02-02', note: 'six' },
    { id: 7, title: '\uFF21 wide', n: 1e21, tags: ['y'], live: true, day: '2026-02-02', note: '7' },
];

export interface QueryCase { name: string; rows: Rows; options: QueryOptions; items: Rows; total: number }

export function queryCases(): QueryCase[] {
    const out: QueryCase[] = [];
    const q = (name: string, options: QueryOptions, rows: Rows = ROWS): void => {
        const r = queryRows(rows, options);
        out.push({ name, rows, options, items: r.items, total: r.total });
    };
    const f = (field: string, op: string, value?: string) => ({ field, op, value });
    q('no options returns every row in order', {});
    q('no rows', {}, []);
    q('eq on a string is exact (case matters)', { filters: [f('title', 'eq', 'beta')] });
    q('eq on a string, other case does not match', { filters: [f('title', 'eq', 'BETA')] });
    q('ne on a string', { filters: [f('title', 'ne', 'beta')] });
    q('eq on a number parses the value', { filters: [f('n', 'eq', '2')] });
    q('eq on a number with decimals', { filters: [f('n', 'eq', '2.5')] });
    q('eq on a number: 2.0 is the same number as 2', { filters: [f('n', 'eq', '2.0')] });
    q('eq on a number with a value that is not a number matches nothing', { filters: [f('n', 'eq', 'two')] });
    q('eq on a number with an exponent value matches nothing (only -?digits[.digits] is a number)', { filters: [f('n', 'eq', '1e1')] });
    q('ne on a number with a value that is not a number matches every row', { filters: [f('n', 'ne', 'two')] });
    q('eq on a number: a plus sign is not a number', { filters: [f('n', 'eq', '+10')] });
    q('eq on a boolean true', { filters: [f('live', 'eq', 'true')] });
    q('eq on a boolean false', { filters: [f('live', 'eq', 'false')] });
    q('eq on a boolean with another text matches nothing', { filters: [f('live', 'eq', 'True')] });
    q('eq on a list matches when one item is equal (case matters)', { filters: [f('tags', 'eq', 'red')] });
    q('eq on a list, an empty list matches nothing', { filters: [f('tags', 'eq', '')] });
    q('ne on a list is not eq', { filters: [f('tags', 'ne', 'red')] });
    q('eq on null equals nothing, not even the empty value', { filters: [f('n', 'eq', '')] });
    q('ne on null matches', { filters: [f('day', 'ne', '2026-03-01')] });
    q('contains folds ASCII capitals', { filters: [f('title', 'contains', 'ALPH')] });
    q('contains does not fold other letters (É is not é)', { filters: [f('title', 'contains', 'épsilon')] });
    q('contains matches the capital É as written', { filters: [f('title', 'contains', 'Épsi')] });
    q('contains on a list matches inside an item, folded', { filters: [f('tags', 'contains', 'RE')] });
    q('contains on a number uses its text', { filters: [f('n', 'contains', '.5')] });
    q('contains on a boolean uses true and false', { filters: [f('live', 'contains', 'tru')] });
    q('contains with an empty value matches every non-null value', { filters: [f('note', 'contains', '')] });
    q('contains on null matches nothing', { filters: [f('n', 'contains', '1')] , }, [{ n: null }, { n: 12 }]);
    q('gt on numbers compares as numbers (10 is above 2)', { filters: [f('n', 'gt', '2')] });
    q('lt on numbers', { filters: [f('n', 'lt', '2.5')] });
    q('gt on numbers with a negative value', { filters: [f('n', 'gt', '-3')] });
    q('gt with a value that is not a number matches nothing', { filters: [f('n', 'gt', 'x')] });
    q('gt on strings compares by code point', { filters: [f('title', 'gt', 'Z')] });
    q('lt on strings compares by code point (capitals before lower case)', { filters: [f('title', 'lt', 'a')] });
    q('gt on dates compares the ISO text', { filters: [f('day', 'gt', '2026-02-01')] });
    q('lt on dates', { filters: [f('day', 'lt', '2026-01-01')] });
    q('gt on a boolean matches nothing', { filters: [f('live', 'gt', 'false')] });
    q('gt on a list matches nothing', { filters: [f('tags', 'gt', 'a')] });
    q('gt compares by code point, not by UTF-16 unit (U+FF21 is below U+1F600)', { filters: [f('title', 'gt', '\uFF21')] });
    q('empty matches null, the empty string and the empty list', { filters: [f('note', 'empty')] });
    q('empty on a list', { filters: [f('tags', 'empty')] });
    q('empty: a number zero and false are values', { filters: [f('v', 'empty')] }, [{ v: 0 }, { v: false }, { v: '' }, { v: null }, { v: [] }, { v: ' ' }, {}]);
    q('notEmpty', { filters: [f('note', 'notEmpty')] });
    q('notEmpty on a field no row has', { filters: [f('missing', 'notEmpty')] });
    q('empty on a field no row has matches every row', { filters: [f('missing', 'empty')] });
    q('filters are ANDed', { filters: [f('live', 'eq', 'true'), f('n', 'gt', '5')] });
    q('an unknown operator matches no row', { filters: [f('title', 'like', 'a')] });
    q('one unknown operator among others still matches no row', { filters: [f('live', 'eq', 'true'), f('title', 'regex', 'a')] });
    q('a filter value that is absent counts as the empty text', { filters: [{ field: 'note', op: 'eq' }] });
    q('a filter on an inherited name reads nothing (toString)', { filters: [f('toString', 'notEmpty')] });
    q('a filter on __proto__ reads nothing', { filters: [f('__proto__', 'empty')] });
    q('a filter on a field outside fields matches no row', { fields: ['id', 'title'], filters: [f('note', 'notEmpty')] });
    q('a filter on a field inside fields works', { fields: ['id', 'title'], filters: [f('title', 'eq', 'beta')] });
    q('sort ascending by a string, by code point (capitals first)', { sort: { field: 'title', dir: 'asc' } });
    q('sort descending by a string', { sort: { field: 'title', dir: 'desc' } });
    q('sort by a number, null last', { sort: { field: 'n', dir: 'asc' } });
    q('sort descending by a number, null still last', { sort: { field: 'n', dir: 'desc' } });
    q('sort by a date: equal dates keep the original order (stable), null last', { sort: { field: 'day', dir: 'asc' } });
    q('sort descending by a date: equal dates keep the original order', { sort: { field: 'day', dir: 'desc' } });
    q('sort by a boolean puts false first', { sort: { field: 'live', dir: 'asc' } });
    q('sort by a list uses the first item, an empty list sorts last', { sort: { field: 'tags', dir: 'asc' } });
    q('sort by a field no row has keeps the order', { sort: { field: 'missing', dir: 'asc' } });
    q('sort values of different types: numbers, booleans, strings', { sort: { field: 'v', dir: 'asc' } }, [{ v: 'b' }, { v: true }, { v: 3 }, { v: null }, { v: 'a' }, { v: false }, { v: -1 }]);
    q('the empty string is a value, not null: it sorts first ascending', { sort: { field: 'v', dir: 'asc' } }, [{ v: 'b' }, { v: '' }, { v: null }, { v: 'a' }]);
    q('sort on a field outside fields is not applied', { fields: ['id', 'title'], sort: { field: 'n', dir: 'asc' } });
    q('sort null means no sort', { sort: null });
    q('filters then sort then skip and take; total counts before skip and take', { filters: [f('live', 'eq', 'true')], sort: { field: 'n', dir: 'desc' }, skip: 1, take: 2 });
    q('skip', { skip: 5 });
    q('skip past the end', { skip: 50 });
    q('take', { take: 2 });
    q('take 0', { take: 0 });
    q('a negative skip counts as 0', { skip: -4, take: 1 });
    q('a negative take counts as 0', { take: -1 });
    q('skip and take as decimals are rounded down', { skip: 1.9, take: 1.9 });
    q('fields keep exactly these fields, in this order, a missing field is null', { fields: ['title', 'missing', 'id'], take: 2 });
    q('fields with no names give empty rows', { fields: [], take: 2 });
    q('fields hide the other fields of the rows', { fields: ['title'], take: 1 }, [{ title: 'a', secret: 'x' }]);
    q('values that are not strings, numbers, booleans or lists of strings are null', { fields: ['a', 'b', 'c', 'd'] }, [{ a: { x: 1 }, b: [1, 'x', null], c: undefined, d: 1e999 }] as unknown as Rows);
    q('a list keeps only its string items', { filters: [f('v', 'eq', 'x')] }, [{ v: [1, 'x'] }, { v: [2] }] as unknown as Rows);
    q('a huge number is a number', { filters: [f('n', 'gt', '1000000')] });
    // ASCII-only folding and exact number syntax: a port's regex flags must not change these.
    q('contains: the Kelvin sign is not k', { filters: [f('v', 'contains', 'k')] }, [{ v: '\u212a' }, { v: 'K' }]);
    q('contains: a dotted capital I is not i', { filters: [f('v', 'contains', 'i')] }, [{ v: '\u0130' }, { v: 'I' }]);
    q('contains: the long s is not s', { filters: [f('v', 'contains', 's')] }, [{ v: '\u017f' }, { v: 'S' }]);
    q('eq on a number: a value with a final line feed is not a number', { filters: [f('n', 'eq', '5\n')] }, [{ n: 5 }]);
    q('eq on a number: a value with surrounding spaces is not a number', { filters: [f('n', 'eq', ' 5')] }, [{ n: 5 }]);
    q('gt on a number: Arabic-Indic digits are not digits', { filters: [f('n', 'gt', '\u0661')] }, [{ n: 5 }]);
    q('a lone surrogate in a needle is U+FFFD: half of an emoji does not match the whole one', { filters: [f('v', 'contains', '\ud83d')] }, [{ v: '\ud83d\ude00' }, { v: 'x' }]);
    q('a lone surrogate in a value is U+FFFD: it matches U+FFFD', { filters: [f('v', 'contains', '\ufffd')] }, [{ v: 'a\ud83dz' }, { v: 'x' }]);
    q('a lone surrogate in a value is U+FFFD in the rows returned', { fields: ['v'] }, [{ v: 'a\udc00b' }]);
    q('a lone surrogate in a list item', { filters: [f('v', 'eq', '\ufffd')] }, [{ v: ['\ud800'] }, { v: ['x'] }]);
    return out;
}

/** `json`, when present, is how the number is written in the JSON text of a row (a port reads it as an IEEE double first). */
export interface NumberCase { name: string; json?: string; value: number; text: string }
export function numberCases(): NumberCase[] {
    const values: Array<[string, number]> = [
        ['zero', 0], ['one', 1], ['negative', -7], ['a fraction', 0.5], ['0.1 + 0.2 shows the shortest digits that read back', 0.1 + 0.2],
        ['one third', 1 / 3], ['an integer with no .0', 100], ['2.50 is 2.5', 2.5], ['a million', 1000000], ['1e21 has no exponent', 1e21],
        ['1e22', 1e22], ['1.5e21', 1.5e21], ['1e-7 has no exponent', 1e-7], ['1.5e-7', 1.5e-7], ['negative 1e-7', -1e-7],
        ['the largest safe integer', 9007199254740991], ['a number beyond that', 12345678901234567890], ['2 to the 53', 9007199254740992],
        ['1e300 written out', 1e300], ['the smallest positive', 5e-324], ['0.000001', 0.000001], ['123456.789', 123456.789],
        ['-123456.789', -123456.789], ['100000000000000000000', 1e20], ['1.7976931348623157e308 written out', 1.7976931348623157e308],
    ];
    const written: Array<[string, string]> = [
        ['minus zero is 0', '-0.0'], ['minus zero written -0', '-0'], ['1.0 is 1', '1.0'], ['1e2 is 100', '1e2'], ['an integer beyond 2^53 has the digits of the nearest double', '12345678901234567890'],
        ['an integer beyond 2^53, odd', '9007199254740993'], ['2.50 is 2.5', '2.50'], ['1E+21', '1E+21'], ['0.1e-6', '0.1e-6'],
    ];
    return [...values.map(([name, value]) => ({ name, value, text: formatNumber(value) })), ...written.map(([name, json]) => ({ name, json, value: JSON.parse(json) as number, text: formatNumber(JSON.parse(json)) }))];
}

export interface DateCase { name: string; value: string; months?: string[]; text: string | null }
export function dateCases(): DateCase[] {
    const out: DateCase[] = [];
    const d = (name: string, value: string, months?: string[]): void => {
        out.push({ name, value, ...(months ? { months } : {}), text: formatDate(value, months ?? (undefined as never)) });
    };
    const RO = ['ianuarie', 'februarie', 'martie', 'aprilie', 'mai', 'iunie', 'iulie', 'august', 'septembrie', 'octombrie', 'noiembrie', 'decembrie'];
    d('a date', '2026-12-30');
    d('the day is not padded', '2026-01-05');
    d('the year has four digits', '0500-03-04');
    d('year 1', '0001-01-01');
    d('year 9999', '9999-12-31');
    d('year 0 is refused', '0000-01-01');
    d('leap day', '2024-02-29');
    d('29 February in a year that is not a leap year', '2026-02-29');
    d('29 February 1900 (not a leap year)', '1900-02-29');
    d('29 February 2000 (a leap year)', '2000-02-29');
    d('month 13', '2026-13-01');
    d('month 0', '2026-00-10');
    d('day 31 in a 30-day month', '2026-04-31');
    d('day 0', '2026-04-00');
    d('a date and time without an offset is UTC', '2026-12-30T10:20:30');
    d('time with Z', '2026-12-30T23:59:59Z');
    d('time without seconds', '2026-12-30T10:20');
    d('a fraction of a second', '2026-12-30T10:20:30.123456789Z');
    d('a space instead of T', '2026-12-30 10:20:30');
    d('an offset moves the day forward (UTC)', '2026-12-30T23:30:00-05:00');
    d('an offset moves the day back', '2026-12-01T00:30:00+02:00');
    d('an offset moves the month back', '2026-03-01T00:30:00+01:00');
    d('an offset moves the year back', '2026-01-01T00:10:00+01:00');
    d('an offset moves the year forward', '2026-12-31T23:30:00-01:00');
    d('an offset without a colon', '2026-12-30T23:30:00-0500');
    d('an offset with minutes', '2026-12-30T10:00:00+05:30');
    d('the offset moves 29 February', '2024-03-01T00:30:00+01:00');
    d('year 1 moved before year 1 is refused', '0001-01-01T00:00:00+01:00');
    d('year 9999 moved past 9999 is refused', '9999-12-31T23:30:00-01:00');
    d('hour 24', '2026-12-30T24:00:00');
    d('minute 60', '2026-12-30T10:60:00');
    d('second 60 (no leap seconds)', '2026-12-30T10:20:60');
    d('offset hours 24', '2026-12-30T10:20:00+24:00');
    d('offset minutes 60', '2026-12-30T10:20:00+01:60');
    d('a date alone takes no offset', '2026-12-30Z');
    d('a lower case t', '2026-12-30t10:20:30');
    d('a lower case z', '2026-12-30T10:20:30z');
    d('an offset with only hours', '2026-12-30T10:20:30+05');
    d('a comma as the decimal sign', '2026-12-30T10:20:30,5Z');
    d('a fraction without digits', '2026-12-30T10:20:30.Z');
    d('a date with slashes', '2026/12/30');
    d('a date with one-digit parts', '2026-1-5');
    d('a compact date', '20261230');
    d('text before the date', ' 2026-12-30');
    d('text after the date', '2026-12-30 ');
    d('a line feed at the end', '2026-12-30\n');
    d('an empty string', '');
    d('not a date', 'tomorrow');
    d('a number as text', '1767052800');
    d('Arabic-Indic digits are not digits here', '٢٠٢٦-١٢-٣٠');
    d('with month names of another language', '2026-03-09', RO);
    d('an offset that crosses the month start goes back a day (floor, not truncation)', '2024-03-01T00:30+01:00');
    d('an offset that crosses the year start', '2026-01-01T00:10+01:00');
    d('an offset that crosses the month end', '2026-02-28T23:30-01:00');
    d('the year before 0001 is refused', '0001-01-01T00:00+00:01');
    d('the year 0001 is fine', '0001-01-01T00:01+00:01');
    d('year 9999 end is fine', '9999-12-31T23:59Z');
    d('year 9999 pushed over by an offset is refused', '9999-12-31T23:59-00:01');
    d('the long s does not make T', '2026-01-01\u017f00:00');
    d('Arabic-Indic digits are refused', '\u0662\u0660\u0662\u0666-01-01');
    d('month names are escaped', '2026-03-09', ['j', 'f', '<b>', 'a', 'm', 'j', 'j', 'a', 's', 'o', 'n', 'd']);
    d('twelve names are needed: eleven fall back to English', '2026-03-09', RO.slice(0, 11));
    d('names must be strings: a number falls back to English', '2026-03-09', [...RO.slice(0, 11), 5 as unknown as string]);
    return out;
}

export interface SegmentCase { name: string; value: string; text: string }
export function segmentCases(): SegmentCase[] {
    const values: Array<[string, string]> = [
        ['unreserved characters stay', 'AZaz09-._~'], ['a space', 'a b'], ['a slash', 'a/b'], ['reserved characters', ":/?#[]@!$&'()*+,;="],
        ['a percent sign', '50%'], ['a quote and angle brackets', '"<>'], ['non-ASCII letters (UTF-8, capital hex)', 'café'],
        ['a character beyond the first plane', '😀'], ['the empty string', ''], ['a backslash', 'a\\b'], ['a line feed', 'a\nb'],
        ['a dot segment is kept as it is', '..'], ['a plus sign', 'a+b'], ['Cyrillic', 'Привет'], ['a tilde and a dash', '~-'], ['a lone high surrogate is U+FFFD', '\ud800'], ['a lone low surrogate is U+FFFD', 'a\udc00b'], ['a pair is one character', '\ud83d\ude00'], ['a reversed pair is two replacements', '\ude00\ud83d'],
    ];
    return values.map(([name, value]) => ({ name, value, text: encodeSegment(value) }));
}

export interface MarkdownCase { name: string; markdown: string; html: string }
export function markdownCases(): MarkdownCase[] {
    const out: MarkdownCase[] = [];
    const m = (name: string, markdown: string): void => {
        out.push({ name, markdown, html: renderMarkdownLite(markdown) });
    };
    m('empty', '');
    m('only blank lines', '\n  \n\t\n');
    m('a paragraph', 'Hello world');
    m('two paragraphs', 'One\n\nTwo');
    m('a line break inside a paragraph stays a line feed', 'a\nb');
    m('lines lose leading and trailing spaces and tabs', '  a  \n\tb\t');
    m('CRLF and CR are line feeds', 'a\r\nb\r\rc');
    m('many blank lines are one break', 'a\n\n\n\nb');
    m('h1 becomes h2', '# Title');
    m('h2 becomes h3', '## Title');
    m('h5 becomes h6', '##### Title');
    m('h6 stays h6', '###### Title');
    m('seven hashes are a paragraph', '####### Title');
    m('a heading needs a space after the hashes', '#Title');
    m('a heading with nothing after the hashes is a paragraph', '# ');
    m('a heading with inline markup', '# A **bold** [link](/x)');
    m('trailing hashes stay', '# Title ##');
    m('a heading interrupts a paragraph', 'text\n# Title\nmore');
    m('a rule with dashes', '---');
    m('a rule with stars', '***');
    m('a rule with underscores', '_____');
    m('two dashes are a paragraph', '--');
    m('a rule with trailing spaces', '---  ');
    m('a rule between paragraphs', 'a\n---\nb');
    m('a bullet list', '- a\n- b\n- c');
    m('bullet markers can differ', '- a\n* b\n+ c');
    m('a numbered list', '1. a\n2. b\n10. c');
    m('a numbered list always starts at one in the output', '5. a\n6. b');
    m('a list ends at a blank line', '- a\n\n- b');
    m('a bullet list followed by a numbered list', '- a\n1. b');
    m('a list item with inline markup', '- **a** and `b`');
    m('a dash without a space is a paragraph', '-a');
    m('an empty list item', '- \n- b');
    m('a list does not nest: indented items are paragraph text after the list', '- a\n  - b');
    m('a paragraph is interrupted by a list', 'text\n- a\n- b');
    m('a number without a dot space is text', '1986 was a year');
    m('a quote', '> hello');
    m('a quote without the space', '>hello');
    m('a quote of two lines', '> a\n> b');
    m('a quote with two paragraphs', '> a\n>\n> b');
    m('an empty quote', '>');
    m('a quote with inline markup', '> **a** [b](/c)');
    m('a quote does not nest: a second > is text', '> > a');
    m('a quote with a list is text', '> - a');
    m('a quote then a paragraph', '> a\nb');
    m('fenced code', '```\nconst a = 1;\n<b>x</b>\n```');
    m('fenced code with an info string on the opening line is still code', '```js\nx\n```');
    m('unterminated fenced code runs to the end', '```\nx\ny');
    m('fenced code keeps blank lines and markdown as text', '```\n# no\n\n**no**\n```');
    m('a closing fence needs only backticks and spaces', '```\nx\n``` y\n```');
    m('empty fenced code', '```\n```');
    m('fenced code is closed by the first closing fence', '```\na\n```\nb\n```\nc\n```');
    m('code interrupts a paragraph', 'text\n```\ncode\n```');
    m('inline code', 'Use `a < b` here');
    m('inline code keeps markdown as text', '`**no**`');
    m('an unterminated backtick is text', 'a ` b');
    m('empty backticks are text', 'a `` b');
    m('strong', 'a **b** c');
    m('em', 'a *b* c');
    m('em inside strong', '**a *b* c**');
    m('strong with spaces inside is text', '** a **');
    m('a star and a space at the start of a line is a bullet', '* a *');
    m('em with spaces inside is text', 'x * a * y');
    m('an unterminated strong is text', '**a');
    m('an unterminated em is text', '*a');
    m('a star between words', '2 * 3 * 4');
    m('underscores are not emphasis', 'snake_case_name and _x_');
    m('strong then em', '**a** *b*');
    m('markup nested too deep falls back to text', '**a **b **c **d** c** b** a**');
    m('a link to https', '[site](https://example.org/a?b=1&c=2)');
    m('a link to http', '[site](http://example.org)');
    m('a link with a capital scheme', '[site](HTTPS://example.org)');
    m('a link to mailto', '[mail](mailto:a@example.org)');
    m('a root-relative link has no rel', '[page](/about)');
    m('a link with markup in the label', '[a **b**](/x)');
    m('the label of a link ends at the first closing bracket, so a link cannot hold a link', '[a [b](/y) c](/x)');
    m('a link with a javascript address stays text', '[x](javascript:alert(1))');
    m('a link with a data address stays text', '[x](data:text/html;base64,AAAA)');
    m('a link with a protocol-relative address stays text', '[x](//evil.example/a)');
    m('a link with /\\ stays text', '[x](/\\evil.example)');
    m('a link with a backslash stays text', '[x](/a\\b)');
    m('a link to tel stays text', '[x](tel:123)');
    m('a link with an empty address stays text', '[x]()');
    m('a link with an empty label stays text', '[](/x)');
    m('a link with a space in the address stays text', '[x](/a b)');
    m('a link with only the scheme stays text', '[x](https://)');
    m('a link with quotes in the address is escaped', '[x](/a"onmouseover="y)');
    m('an unclosed link is text', '[x](/a');
    m('brackets alone are text', '[a] (b)');
    m('an image', '![alt text](https://example.org/a.png)');
    m('a root-relative image', '![](/media/a.png)');
    m('an image with a mailto address stays text', '![x](mailto:a@b.c)');
    m('an image with a javascript address stays text', '![x](javascript:alert(1))');
    m('an image with quotes in the alt text', '![a "b" <c>](/x.png)');
    m('an image inside a link label is not supported: the label ends at the first closing bracket', '[![a](/i.png)](/x)');
    m('a lone exclamation mark', 'Hello! [not a link]');
    m('raw HTML is escaped', '<script>alert(1)</script> <b>x</b>');
    m('raw HTML attributes are escaped', '<img src=x onerror="alert(1)">');
    m('an HTML comment is escaped', '<!-- c -->');
    m('an ampersand and quotes are escaped', 'a & b "c" \'d\'');
    m('entities are not decoded', '&lt;b&gt; &amp;');
    m('a backslash escapes a star', '\\*not em\\*');
    m('a backslash escapes brackets', '\\[x\\](/y)');
    m('a backslash escapes a backtick', '\\`a\\`');
    m('a backslash escapes a backslash', 'a\\\\b');
    m('a backslash before a letter stays', 'a\\b');
    m('a backslash at the end stays', 'a\\');
    m('a table is a paragraph', '| a | b |\n|---|---|\n| 1 | 2 |');
    m('an autolink is text', 'see <https://example.org> or https://example.org');
    m('a template token in the text is text', '{{title}} <!--qs:each--> {{body|md}}');
    m('a comment close inside the text is escaped', 'a --> b <!-- c');
    m('unicode is kept', 'Привет 😀 **мир**');
    // Character classes: only the ASCII space, tab and line feed are blanks; `.` is any character but a line feed.
    m('a heading text may hold U+2028', '# a\u2028b');
    m('a bullet text may hold U+2028', '- a\u2028b');
    m('a numbered item may hold U+2029', '1. a\u2029b');
    m('U+001C is not a blank after the hashes', '# \u001cx');
    m('U+FEFF is not a blank after the hashes', '# \ufeffx');
    m('U+00A0 is not a blank after the hashes', '# \u00a0x');
    m('U+00A0 is not a space for a bullet', '-\u00a0a');
    m('U+3000 is not trimmed from a line', '\u3000a\u3000');
    m('a tab after the hashes is not a space', '#\tx');
    m('a tab and spaces before the text', '#  \t x');
    m('a line made of U+00A0 is not blank', '\u00a0');
    m('only ASCII digits make a numbered list', '\u0661. a');
    m('ten digits are not a numbered list', '1234567890. a');
    m('nine digits are', '123456789. a');
    m('the scheme is matched without case', '[a](HTTPS://x.com) [b](HtTp://x.com) [c](MAILTO:a@b.c)');
    m('the long s is not an s in a scheme', '[a](http\u017f://x.com)');
    m('the Kelvin sign is not a k', '[a](mailto\u212a:x)');
    m('an image scheme is matched without case', '![a](HTTP://x.com/a.png)');
    m('a lone surrogate is U+FFFD', 'a\ud800b \udc00 \ud83d');
    m('a pair is kept', '\ud83d\ude00');
    m('a link needs text', '[](/x)');
    m('a link address may not hold a space', '[a](/x y)');
    m('a link label ends at the first closing bracket', '[a]b](/x)');
    m('an opening bracket in a label is text', '[[a](/x)');
    m('an empty address is refused: the text stays', '[a]()');
    m('only a scheme is refused', '[a](https://) [b](mailto:)');
    m('a long unclosed link opener is text', '[a](' + 'x'.repeat(50));
    m('many openers', '[[[[[[ ![![![ [a](');
    m('a long run of spaces inside a paragraph is kept', 'a' + ' '.repeat(40) + 'b');
    m('a long run of tabs and spaces around a line', ' \t '.repeat(20) + 'a' + ' \t '.repeat(20));
    m('a long mixed document', '# Title\n\nIntro with **bold**, *em*, `code` and [a link](https://example.org).\n\n- one\n- two\n\n1. first\n2. second\n\n> quote\n\n```\ncode\n```\n\n---\n\n![pic](/a.png)');
    return out;
}

export interface TemplateCase {
    name: string;
    html: string;
    context: { collections?: Record<string, { fields: string[]; rows: Rows } | null>; row?: DataRow | null; page?: number; url?: string };
    output: string;
}

export function runTemplate(c: Pick<TemplateCase, 'html' | 'context'>): string {
    const cols = c.context.collections ?? {};
    const ctx: FillContext = {
        rows: (id) => (Object.prototype.hasOwnProperty.call(cols, id) ? cols[id] : null),
        row: c.context.row,
        page: c.context.page,
        url: c.context.url,
    };
    return fillTemplate(c.html, ctx);
}
