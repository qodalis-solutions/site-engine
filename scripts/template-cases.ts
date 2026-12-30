// The cases of vectors/template/*.json: `{ name, html, context, output }`. `context.collections` maps a collection id to
// `{ fields, rows }` (the fields the region may read) or null (unavailable); a collection that is not listed is
// unavailable too. The expected output comes from the reference implementation and was read through case by case.
import type { DataRow } from '../src/types';
import { runTemplate } from './data-cases';
import type { TemplateCase } from './data-cases';

const j = (o: unknown): string => JSON.stringify(o).replace(/-/g, '\\u002d').replace(/>/g, '\\u003e');
const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
const RO = ['ianuarie', 'februarie', 'martie', 'aprilie', 'mai', 'iunie', 'iulie', 'august', 'septembrie', 'octombrie', 'noiembrie', 'decembrie'];
const spec = (extra: Record<string, unknown> = {}) => ({ collection: 'c/a', filters: [], sort: null, size: 10, paged: false, months: MONTHS, unavailable: 'Not available', ...extra });
const list = (extra: Record<string, unknown>, body: string): string => `<!--qs:list ${j(spec(extra))}-->${body}<!--/qs:list-->`;
const item = (extra: Record<string, unknown> = {}): string => `<!--qs:item ${j({ collection: 'c/a', months: MONTHS, ...extra })}-->`;

const FIELDS = ['title', 'n', 'tags', 'day', 'body', 'link', 'img', 'slug', 'note', 'live'];
const rows = (...r: DataRow[]) => ({ fields: FIELDS, rows: r });
const ROWS: DataRow[] = [
    { title: 'First', n: 3, tags: ['a', 'b'], day: '2026-01-05', slug: 'first', link: '/one', note: 'n1', live: true },
    { title: 'Second', n: 1.5, tags: [], day: '2026-03-09T23:30:00-05:00', slug: 'second post', link: 'https://example.org/2', note: '', live: false },
    { title: 'Third', n: 0, tags: ['c'], day: null, slug: 'third', link: 'javascript:alert(1)', note: null, live: true },
    { title: 'Fourth', n: 100000000000000000000000, tags: ['d'], day: 'soon', slug: 'fourth', link: '//evil.example/x', note: 'n4', live: true },
    { title: 'Fifth', n: 5, tags: ['e'], day: '2026-12-30', slug: 'fifth', link: '/five', note: 'n5', live: true },
];
const many = (n: number): DataRow[] => Array.from({ length: n }, (_, i) => ({ title: `Row ${i + 1}`, n: i + 1, slug: `row-${i + 1}` }));
const EACH = '<li><!--qs:each-->X<!--/qs:each--></li>';
const ROW = '<!--qs:each--><li>{{title}}</li><!--/qs:each-->';

export function templateFiles(): Record<string, TemplateCase[]> {
    const files: Record<string, TemplateCase[]> = {};
    const group = (file: string) => {
        const arr: TemplateCase[] = (files[file] = []);
        return (name: string, html: string, context: TemplateCase['context'] = {}): void => {
            arr.push({ name, html, context, output: runTemplate({ html, context }) });
        };
    };
    const C = (r: ReturnType<typeof rows>) => ({ collections: { 'c/a': r } });

    // ---- regions
    let t = group('regions');
    t('a file without regions is left as it is, tokens included', '<p>{{title}} <!--qs:if a-->x<!--/qs:if--></p>', C(rows(ROWS[0])));
    t('an empty string', '', {});
    t('a list with rows', `<ul>${list({}, ROW)}</ul>`, C(rows(ROWS[0], ROWS[1])));
    t('text around the sub-regions of a list is kept', list({}, `<h2>News</h2><ul>${ROW}</ul><!--qs:empty--><p>None</p><!--/qs:empty-->`), C(rows(ROWS[0])));
    t('the empty region shows when there are no rows', list({}, `<ul>${ROW}</ul><!--qs:empty--><p>None</p><!--/qs:empty-->`), C(rows()));
    t('the each region is dropped when there are no rows', list({}, `A${ROW}B`), C(rows()));
    t('every row of the region body is filled in order', list({}, `<!--qs:each-->[{{title}}/{{n}}]<!--/qs:each-->`), C(rows(...ROWS)));
    t('size limits the rows when the list is not paged', list({ size: 2 }, ROW), C(rows(...ROWS)));
    t('a list that is not paged ignores the page number', list({ size: 2 }, ROW), { ...C(rows(...ROWS)), page: 2 });
    t('filters of the region are applied', list({ filters: [{ field: 'live', op: 'eq', value: 'true' }] }, ROW), C(rows(...ROWS)));
    t('the sort of the region is applied', list({ sort: { field: 'title', dir: 'desc' } }, ROW), C(rows(...ROWS)));
    t('filters, sort and size together', list({ filters: [{ field: 'n', op: 'gt', value: '0' }], sort: { field: 'n', dir: 'desc' }, size: 2 }, '<!--qs:each-->{{n}};<!--/qs:each-->'), C(rows(...ROWS)));
    t('a field outside the fields the region may read is empty, a filter on it matches nothing', list({ filters: [{ field: 'note', op: 'notEmpty' }] }, ROW), { collections: { 'c/a': { fields: ['title'], rows: ROWS } } });
    t('a field outside the fields is empty in the row', list({}, '<!--qs:each-->[{{title}}|{{note}}]<!--/qs:each-->'), { collections: { 'c/a': { fields: ['title'], rows: ROWS.slice(0, 2) } } });
    t('a source that is unavailable gives its text', list({}, ROW), { collections: { 'c/a': null } });
    t('a collection the context does not list is unavailable', list({ collection: 'c/zzz' }, ROW), C(rows(ROWS[0])));
    t('the unavailable text is escaped', list({ unavailable: '<b>"x" & y' }, ROW), { collections: {} });
    t('an empty unavailable text gives nothing', list({ unavailable: '' }, ROW), { collections: {} });
    t('a missing unavailable text gives nothing', `<!--qs:list ${j({ collection: 'c/a', size: 5 })}-->${ROW}<!--/qs:list-->`, { collections: {} });
    t('a minimal spec is enough', `<!--qs:list ${j({ collection: 'c/a', size: 5 })}-->${ROW}<!--/qs:list-->`, C(rows(ROWS[0])));
    t('two lists in one file', `${list({}, ROW)}<hr>${list({ collection: 'c/b' }, ROW)}`, { collections: { 'c/a': rows(ROWS[0]), 'c/b': rows(ROWS[1]) } });
    t('text outside regions is left as it is: even tokens', `{{title}}${list({}, ROW)}{{title}}`, C(rows(ROWS[0])));
    t('an invalid JSON gives nothing for the region', '<!--qs:list {oops-->X<!--/qs:list-->after', {});
    t('a spec without a collection gives nothing', `<!--qs:list ${j({ size: 3 })}-->X<!--/qs:list-->after`, {});
    t('a spec with a size of 0 gives nothing', `<!--qs:list ${j(spec({ size: 0 }))}-->X<!--/qs:list-->after`, C(rows(ROWS[0])));
    t('a spec with a size above 1000 gives nothing', `<!--qs:list ${j(spec({ size: 1001 }))}-->X<!--/qs:list-->after`, C(rows(ROWS[0])));
    t('a size of 1000 is allowed', list({ size: 1000 }, ROW), C(rows(ROWS[0])));
    t('a size that is not an integer gives nothing', `<!--qs:list ${j(spec({ size: 2.5 }))}-->X<!--/qs:list-->after`, C(rows(ROWS[0])));
    t('more than five filters give nothing', `<!--qs:list ${j(spec({ filters: Array.from({ length: 6 }, () => ({ field: 'title', op: 'empty' })) }))}-->X<!--/qs:list-->after`, C(rows(ROWS[0])));
    t('a sort with a bad direction gives nothing', `<!--qs:list ${j(spec({ sort: { field: 'title', dir: 'up' } }))}-->X<!--/qs:list-->after`, C(rows(ROWS[0])));
    t('an unknown filter operator matches no row', list({ filters: [{ field: 'title', op: 'like', value: 'F' }] }, `${ROW}<!--qs:empty-->none<!--/qs:empty-->`), C(rows(...ROWS)));
    t('an unterminated list leaves the rest of the file as it is', `before<!--qs:list ${j(spec())}-->${ROW}after`, C(rows(ROWS[0])));
    t('an unterminated list marker leaves the rest as it is', 'before<!--qs:list {"collection":"c/a"', C(rows(ROWS[0])));
    t('an unterminated each is left as text', list({}, `<!--qs:each-->{{title}}`), C(rows(ROWS[0])));
    t('an unterminated each does not stop a later region', list({}, `<!--qs:each-->{{title}}<!--qs:empty-->none<!--/qs:empty-->`), C(rows()));
    t('only the first each counts, the second stays as text', list({}, `<!--qs:each-->A<!--/qs:each-->|<!--qs:each-->B<!--/qs:each-->`), C(rows(ROWS[0])));
    t('regions do not nest: the first closing marker ends the list', `${list({}, `1${ROW}<!--qs:list ${j(spec())}-->2`)}3<!--/qs:list-->4`, C(rows(ROWS[0])));
    t('sub-regions in another order', list({}, `<!--qs:empty-->none<!--/qs:empty--><!--qs:each-->{{title}}<!--/qs:each-->`), C(rows(ROWS[0])));
    t('an each inside an empty region is not filled by itself', list({}, `<!--qs:empty-->a<!--qs:each-->b<!--/qs:each-->c<!--/qs:empty-->`), C(rows()));
    t('a list inside an item file keeps item tokens outside it', `${item()}<h1>{{title}}</h1>${list({}, ROW)}<p>{{title}}</p>`, { ...C(rows(ROWS[1], ROWS[2])), row: { title: 'The item' } });

    // ---- tokens
    t = group('tokens');
    const one = (tpl: string, row: DataRow, months: string[] = MONTHS): [string, TemplateCase['context']] => [
        list({ months }, `<!--qs:each-->${tpl}<!--/qs:each-->`),
        C({ fields: Object.keys(row), rows: [row] }),
    ];
    const tok = (name: string, tpl: string, row: DataRow, months?: string[]): void => t(name, ...one(tpl, row, months));
    tok('plain text is escaped', '{{title}}', { title: '<b>"Tom" & \'Jerry\'</b>' });
    tok('url: the long s is not an s in a scheme', '[{{u|url}}]', { u: 'http\u017f://x.com' });
    tok('url: the scheme is matched without case', '[{{u|url}}]', { u: 'HTTPS://x.com/a' });
    tok('url: mailto is not allowed', '[{{u|url}}]', { u: 'mailto:a@b.c' });
    tok('minus zero prints 0', '{{n}}', { n: -0 });
    tok('1.0 prints 1', '{{n}}', { n: 1.0 });
    tok('an integer beyond 2^53 prints the digits of the nearest double', '{{n}}', { n: 12345678901234567890 });
    tok('a lone surrogate in a value is U+FFFD, as text and as a segment', '{{title}}|{{title|seg}}|{{title|text}}|{{title|md}}', { title: 'a\ud83db' });
    tok('a lone surrogate in a list item', '{{tags}}', { tags: ['\udc00'] });
    tok('text: lines made of spaces are not breaks', '{{title|text}}', { title: 'a\n \nb' });
    tok('text: U+2028 and U+00A0 are not blanks', '{{title|text}}', { title: '\u00a0a\u2028\n\n\u00a0' });
    tok('text: a long run of spaces', '{{title|text}}', { title: ' '.repeat(30) + 'a' + ' '.repeat(30) + 'b' + ' '.repeat(30) });
    tok('a number is its shortest decimal text', '{{n}}', { n: 0.1 + 0.2 });
    tok('a large number has no exponent', '{{n}}', { n: 1e21 });
    tok('a small number has no exponent', '{{n}}', { n: 1e-7 });
    tok('an integer has no decimals', '{{n}}', { n: 3 });
    tok('a boolean is true or false', '{{live}}/{{x}}', { live: true, x: false });
    tok('a list is joined with a comma and a space, every item escaped', '{{tags}}', { tags: ['<a>', 'b & c', 'd'] });
    tok('an empty list is empty', '[{{tags}}]', { tags: [] });
    tok('null is empty', '[{{title}}]', { title: null });
    tok('a missing field is empty', '[{{nope}}]', { title: 'x' });
    tok('a field name is case sensitive', '[{{Title}}]', { title: 'x' });
    tok('a name with an underscore and digits', '{{a_1}}', { a_1: 'ok' });
    tok('a name that starts with a digit is not a token', '{{1a}}', { '1a': 'no' });
    tok('a name that starts with an underscore is not a token', '{{_a}}', { _a: 'no' });
    tok('spaces inside the braces make it text', '{{ title }}', { title: 'x' });
    tok('a name over 64 characters is not a token', `{{${'a'.repeat(65)}}}`, { [`${'a'.repeat(65)}`]: 'x' });
    tok('a name of 64 characters is a token', `{{${'a'.repeat(64)}}}`, { ['a'.repeat(64)]: 'x' });
    tok('an inherited name is empty (constructor)', '[{{constructor}}][{{toString}}][{{__proto__}}]', { title: 'x' });
    tok('an own field named like an object method is read', '{{toString}}', { toString: 'mine' });
    tok('three braces: the inner token is filled, the outer braces stay', '{{{title}}}', { title: 'x' });
    tok('a single brace is text', '{title} {{title}', { title: 'x' });
    tok('the same token twice', '{{title}}-{{title}}', { title: 'x' });
    tok('a token in an attribute', '<a href="{{link|url}}" title="{{title}}">', { link: '/a?b=1&c=2', title: 'say "hi"' });
    tok('an unknown modifier is empty', '[{{title|nope}}]', { title: 'x' });
    tok('a modifier with capitals is unknown', '[{{title|MD}}]', { title: 'x' });
    tok('a modifier with digits is not a token', '{{title|md2}}', { title: 'x' });
    tok('an empty modifier is not a token', '{{title|}}', { title: 'x' });
    tok('two modifiers are not a token', '{{title|text|md}}', { title: 'x' });
    // date
    tok('date', '{{day|date}}', { day: '2026-01-05' });
    tok('date with a time and an offset (UTC)', '{{day|date}}', { day: '2026-03-09T23:30:00-05:00' });
    tok('date uses the month names of the file', '{{day|date}}', { day: '2026-03-09' }, RO);
    tok('date of a text that is not a date is empty', '[{{day|date}}]', { day: 'soon' });
    tok('date of a number is empty', '[{{day|date}}]', { day: 20260101 });
    tok('date of null is empty', '[{{day|date}}]', { day: null });
    tok('date of a list is empty', '[{{day|date}}]', { day: ['2026-01-01'] });
    // url
    tok('url keeps an https address, escaped', '{{link|url}}', { link: 'https://example.org/a?b=1&c="2"' });
    tok('url keeps a root-relative path', '{{link|url}}', { link: '/a/b' });
    tok('url drops javascript:', '[{{link|url}}]', { link: 'javascript:alert(1)' });
    tok('url drops a protocol-relative address', '[{{link|url}}]', { link: '//evil.example' });
    tok('url drops /\\', '[{{link|url}}]', { link: '/\\evil.example' });
    tok('url drops mailto and tel', '[{{link|url}}][{{x|url}}]', { link: 'mailto:a@b.c', x: 'tel:123' });
    tok('url drops data: and a relative path', '[{{link|url}}][{{x|url}}]', { link: 'data:text/html,x', x: 'a/b' });
    tok('url drops an address with a space or a control character', '[{{link|url}}][{{x|url}}]', { link: 'https://a.b/c d', x: 'https://a.b/\u0007' });
    tok('url drops an address with a backslash', '[{{link|url}}]', { link: 'https://a.b/c\\d' });
    tok('url drops the scheme alone', '[{{link|url}}]', { link: 'https://' });
    tok('url takes the scheme in any case', '{{link|url}}', { link: 'HtTpS://a.b' });
    tok('url of a number is empty', '[{{link|url}}]', { link: 5 });
    // seg
    tok('seg encodes a text', '/blog/{{slug|seg}}', { slug: 'a b/c?d' });
    tok('seg keeps the unreserved characters', '{{slug|seg}}', { slug: 'a-B_9.~' });
    tok('seg encodes UTF-8 with capital hex', '{{slug|seg}}', { slug: 'café 😀' });
    tok('seg of a number uses its text', '{{n|seg}}', { n: 1.5 });
    tok('seg of a list joins it', '{{tags|seg}}', { tags: ['a', 'b'] });
    tok('seg of null is empty', '[{{slug|seg}}]', { slug: null });
    // text
    tok('text makes paragraphs and line breaks, escaped', '{{body|text}}', { body: 'One\ntwo\n\nThree <b>\n\n\n\nFour' });
    tok('text trims spaces, tabs and line feeds at the ends of a paragraph', '{{body|text}}', { body: '  \n a \t\n\n \n b \n ' });
    tok('text with only blank lines is empty', '[{{body|text}}]', { body: '\n\n  \n\n' });
    tok('text: CRLF is a line feed', '{{body|text}}', { body: 'a\r\nb\r\n\r\nc' });
    tok('text: a blank line with spaces is not a paragraph break', '{{body|text}}', { body: 'a\n \nb' });
    // md
    tok('md renders markdown-lite', '{{body|md}}', { body: '# T\n\n**b** [l](/x)' });
    tok('md escapes raw HTML', '{{body|md}}', { body: '<script>alert(1)</script>' });
    tok('md of null is empty', '[{{body|md}}]', { body: null });
    tok('md of a number', '{{n|md}}', { n: 5 });
    tok('a brace in a value is written as &#123; so that no token can be made', '{{title}}|{{body|text}}|{{body|md}}|{{tags}}', { title: '{', body: '{{x}}', tags: ['{{y}}'] });
    tok('md output is not read again as a template', '{{body|md}}', { body: '{{title}} <!--qs:each-->' , title: 'LEAK' });
    // if
    tok('if keeps its content for a non-empty text', '<!--qs:if note-->[{{note}}]<!--/qs:if-->', { note: 'x' });
    tok('if drops its content for the empty text', 'a<!--qs:if note-->[{{note}}]<!--/qs:if-->b', { note: '' });
    tok('if drops its content for null', 'a<!--qs:if note-->X<!--/qs:if-->b', { note: null });
    tok('if drops its content for a missing field', 'a<!--qs:if note-->X<!--/qs:if-->b', {});
    tok('if drops its content for false', 'a<!--qs:if live-->X<!--/qs:if-->b', { live: false });
    tok('if keeps its content for true', 'a<!--qs:if live-->X<!--/qs:if-->b', { live: true });
    tok('if keeps its content for the number zero', 'a<!--qs:if n-->X<!--/qs:if-->b', { n: 0 });
    tok('if drops its content for an empty list', 'a<!--qs:if tags-->X<!--/qs:if-->b', { tags: [] });
    tok('if keeps its content for a list with an item', 'a<!--qs:if tags-->X<!--/qs:if-->b', { tags: ['t'] });
    tok('if keeps its content for a text of spaces', 'a<!--qs:if note-->X<!--/qs:if-->b', { note: ' ' });
    tok('if tests the value, not what a modifier makes of it', 'a<!--qs:if link-->[{{link|url}}]<!--/qs:if-->b', { link: 'javascript:x' });
    tok('two ifs in a row', '<!--qs:if title-->A<!--/qs:if--><!--qs:if note-->B<!--/qs:if-->', { title: 't' });
    tok('if does not nest: the first closing marker ends it (kept)', '<!--qs:if title--><!--qs:if note-->[{{note}}]<!--/qs:if-->Z<!--/qs:if-->', { title: 't', note: 'n' });
    tok('if does not nest: the first closing marker ends it (dropped)', '<!--qs:if note-->[<!--qs:if title-->T<!--/qs:if-->]<!--/qs:if-->', { title: 't' });
    tok('an if without a closing marker is text and the rest is still filled', '<!--qs:if title-->{{title}}', { title: 'x' });
    tok('a closing marker alone is text', '{{title}}<!--/qs:if-->', { title: 'x' });
    tok('an if with a bad name is text', '<!--qs:if 1a-->X<!--/qs:if-->', { title: 'x' });
    tok('an if with no name is text', '<!--qs:if -->X<!--/qs:if-->', { title: 'x' });
    tok('an if with a modifier in the name is text', '<!--qs:if title|md-->X<!--/qs:if-->', { title: 'x' });

    // ---- hostile values
    t = group('security');
    const hostile = ['<script>alert(1)</script>', '"onload="alert(1)', "'><img src=x onerror=alert(1)>", '--><!--qs:each-->', '<!--qs:list {}-->', '{{title}}', '{{other|md}}', '</title></head><body>', '<!--/qs:each-->', 'javascript:alert(1)', '\u0000\u001f', '&lt;b&gt;', '<!--qs:if title-->x<!--/qs:if-->'];
    hostile.forEach((v, i) => {
        tok(`hostile value ${i + 1} as text, in an attribute and as md and text`, '<p title="{{title}}">{{title}}</p>{{title|md}}{{title|text}}[{{title|url}}][{{title|seg}}][{{title|date}}]', { title: v, other: 'LEAK' });
    });
    tok('a value with a token is inserted once and never read again', '{{title}}|{{other}}', { title: '{{other}}', other: 'LEAK' });
    tok('a value with a list region is not read as a region', '{{title}}', { title: '<!--qs:list {"collection":"c/a","size":5}--><!--qs:each-->{{other}}<!--/qs:each--><!--/qs:list-->', other: 'LEAK' });
    tok('a hostile list item', '{{tags}}', { tags: ['<script>', '{{other}}'], other: 'LEAK' });
    tok('md: links with hostile addresses stay text', '{{body|md}}', { body: '[a](javascript:alert(1)) [b](data:text/html,x) [c](vbscript:x) [d](//e.example) [e](/\\e.example) ![f](javascript:x) ![g](data:image/svg+xml,x)' });
    tok('md: an attribute break in an address is escaped', '{{body|md}}', { body: '[a](https://e.example/"onmouseover="x) ![b](/x"onerror="y)' });
    tok('md: raw html in labels and alt text is escaped', '{{body|md}}', { body: '[<img src=x onerror=1>](/a) ![<b>](/b.png)' });
    tok('md: a closing comment and an each marker are escaped', '{{body|md}}', { body: '--> <!--qs:each--> <!--/qs:list-->' });
    tok('date month names are escaped when they come from the file', '{{day|date}}', { day: '2026-01-05' }, ['<script>', 'f', 'm', 'a', 'm', 'j', 'j', 'a', 's', 'o', 'n', 'd']);
    t('the item row is escaped', `${item()}<title>{{title}}</title><div>{{body|md}}</div>`, { row: { title: '</title><script>alert(1)</script>', body: '<script>alert(1)</script>' } });

    // ---- pager
    t = group('pager');
    const PAGER = '<!--qs:pager--><nav>[{{page}}/{{pages}}]<!--qs:if prevUrl--><a href="{{prevUrl}}">prev</a><!--/qs:if--><!--qs:if nextUrl--><a href="{{nextUrl}}">next</a><!--/qs:if--></nav><!--/qs:pager-->';
    const pg = (name: string, rowsN: number, ctx: Partial<TemplateCase['context']>, extra: Record<string, unknown> = {}): void =>
        t(name, list({ paged: true, size: 3, ...extra }, `${ROW}${PAGER}`), { collections: { 'c/a': { fields: FIELDS, rows: many(rowsN) } }, ...ctx });
    pg('page 1 of 3', 7, { page: 1, url: '/blog' });
    pg('page 2 of 3', 7, { page: 2, url: '/blog' });
    pg('page 3 of 3 (the last, a short page)', 7, { page: 3, url: '/blog' });
    pg('the page number defaults to 1', 7, { url: '/blog' });
    pg('a page past the last is the last', 7, { page: 99, url: '/blog' });
    pg('page 0 is page 1', 7, { page: 0, url: '/blog' });
    pg('a negative page is page 1', 7, { page: -2, url: '/blog' });
    pg('a page that is not an integer is page 1', 7, { page: 1.5, url: '/blog' });
    pg('a single page has no pager', 3, { page: 1, url: '/blog' });
    pg('exactly size rows is a single page', 3, { page: 2, url: '/blog' });
    pg('no rows: the empty text and no pager', 0, { page: 1, url: '/blog' });
    pg('the other parameters are kept and p is replaced', 7, { page: 2, url: '/blog?tag=a&p=2&x=1' });
    pg('the pager adds p to the existing query', 7, { page: 1, url: '/blog?tag=a' });
    pg('page 2 goes back to page 1 without p', 7, { page: 2, url: '/blog?p=2' });
    pg('a fragment in the request is dropped', 7, { page: 1, url: '/blog?x=1#top' });
    pg('empty parameters are dropped', 7, { page: 1, url: '/blog?&&x=1&' });
    pg('a parameter with unsafe characters is dropped', 7, { page: 1, url: '/blog?a=<b>&c=d&e="x"' });
    pg('a parameter named p without a value is replaced too', 7, { page: 1, url: '/blog?p&p=3' });
    pg('a parameter whose name starts with p is kept', 7, { page: 1, url: '/blog?page=3&pp=1' });
    pg('percent-encoded values are kept', 7, { page: 1, url: '/blog?q=a%20b' });
    pg('a url that does not start with a slash becomes /', 7, { page: 1, url: 'blog?x=1' });
    pg('a protocol-relative url becomes /', 7, { page: 1, url: '//evil.example/a' });
    pg('a url with a backslash becomes /', 7, { page: 1, url: '/\\evil.example' });
    pg('a url with a space becomes /', 7, { page: 1, url: '/a b' });
    pg('an absolute url becomes /', 7, { page: 1, url: 'https://evil.example/a' });
    pg('a missing url is /', 7, { page: 1 });
    pg('a quote in the path is escaped in the attribute', 7, { page: 1, url: '/a"onmouseover="x' });
    pg('a path with a quote in it is escaped in the attribute', 7, { page: 2, url: "/it's" });
    pg('a pager on a list that is not paged shows nothing', 7, { page: 1, url: '/blog' }, { paged: false });
    pg('size 1 with 3 rows', 3, { page: 2, url: '/x' }, { size: 1 });
    t('a pager in a list without paged is dropped', list({ paged: false, size: 1 }, `${ROW}${PAGER}`), { collections: { 'c/a': { fields: FIELDS, rows: many(5) } }, page: 2, url: '/x' });
    t('prevUrl and nextUrl exist only in the pager', list({ paged: true, size: 1 }, `<!--qs:each-->[{{prevUrl}}{{nextUrl}}{{page}}]<!--/qs:each-->`), { collections: { 'c/a': { fields: FIELDS, rows: many(3) } }, page: 2, url: '/x' });
    t('a row field named page is the row field in each', list({ paged: true, size: 1 }, `<!--qs:each-->[{{page}}]<!--/qs:each-->${PAGER}`), { collections: { 'c/a': { fields: ['page'], rows: [{ page: 'row-page' }, { page: 'two' }] } }, page: 1, url: '/x' });

    // ---- item files
    t = group('item');
    const row: DataRow = { title: 'Hello <World>', body: '# Head\n\nSome *text*.', day: '2026-12-30T12:00:00Z', slug: 'hello world', tags: ['a', 'b'], img: '/media/a.png', note: '', n: 12.5 };
    const it = (name: string, html: string, r: DataRow | null | undefined = row, extra: Record<string, unknown> = {}): void => t(name, html, { row: r, ...extra });
    it('the marker is removed and the tokens are filled', `${item()}<h1>{{title}}</h1><p>{{n}}</p>`);
    it('every modifier on an item', `${item()}{{day|date}}|{{slug|seg}}|{{body|md}}|{{body|text}}|{{img|url}}|{{tags}}`);
    it('the months come from the marker', `${item({ months: RO })}{{day|date}}`);
    it('without months in the marker the names are English', `<!--qs:item {"collection":"c/a"}-->{{day|date}}`);
    it('with months that are not twelve strings the names are English', `<!--qs:item ${j({ collection: 'c/a', months: ['a'] })}-->{{day|date}}`);
    it('an invalid marker JSON still removes the marker and uses English', `<!--qs:item {nope-->{{day|date}}|{{title}}`);
    it('if on an item', `${item()}<!--qs:if note-->[{{note}}]<!--/qs:if--><!--qs:if img--><img src="{{img|url}}"><!--/qs:if-->`);
    it('a missing field is empty', `${item()}[{{nope}}]`);
    it('without a row every token is empty', `${item()}[{{title}}]<!--qs:if title-->X<!--/qs:if-->`, null);
    t('with no row in the context every token is empty', `${item()}[{{title}}]`, {});
    it('a marker that is not at the start is just a comment: tokens stay', `<p>{{title}}</p>${item()}`);
    it('a marker after a space is not an item file', ` ${item()}{{title}}`);
    it('a file without the marker is not filled even with a row', '<p>{{title}}</p>');
    it('the doctype after the marker is kept', `${item()}<!doctype html><html><head><title>{{title}}</title></head><body>{{body|md}}</body></html>`);
    it('hostile item values', `${item()}<title>{{title}}</title><a href="{{img|url}}">{{title}}</a>`, { title: '</title><script>alert(1)</script>', img: 'javascript:alert(1)' });
    it('item values are never read again as templates', `${item()}{{title}}|{{note}}`, { title: '{{note}}', note: 'LEAK' });
    return files;
}
