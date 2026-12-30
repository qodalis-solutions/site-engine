// The cases of vectors/normalize.json: `normalizeDocument` against the standard catalogue, then validation of the
// result (without refs). Servers run the normalization first and validate its result.
import { block, doc } from './fixtures';

export interface NormalizeCase {
    name: string;
    /** May contain keys that JavaScript treats specially (`__proto__`): read it with a parser that keeps them as plain keys. */
    document: unknown;
    normalized: unknown;
    /** `validateDocument(normalized)`, standard catalogue, no refs. */
    errors: Array<{ path: string; code: string }>;
}

const parse = (json: string): unknown => JSON.parse(json);

export function normalizeCases(): NormalizeCase[] {
    return [
        {
            name: 'a valid document is unchanged',
            document: doc(block('a', 'spacer', { size: 'small' })),
            normalized: doc(block('a', 'spacer', { size: 'small' })),
            errors: [],
        },
        {
            name: 'unknown settings keys are dropped',
            document: doc(block('a', 'spacer', { size: 'small', bogus: 1, other: { x: 1 } })),
            normalized: doc(block('a', 'spacer', { size: 'small' })),
            errors: [],
        },
        {
            name: 'unknown keys of list rows are dropped, known ones kept',
            document: doc(block('a', 'cards', { title: 'T', items: [{ title: 'x', evil: true, link: { type: 'url', url: '/a', extra: 1 } }] })),
            normalized: doc(block('a', 'cards', { title: 'T', items: [{ title: 'x', link: { type: 'url', url: '/a', extra: 1 } }] })),
            errors: [],
        },
        {
            name: 'NUL characters are removed from every string, then the document validates',
            document: doc(block('a\u0000b', 'heading', { text: 'He\u0000llo\u0000', level: '2' })),
            normalized: doc(block('ab', 'heading', { text: 'Hello', level: '2' })),
            errors: [],
        },
        {
            name: 'NUL is removed before the checks: a select value with NUL becomes valid',
            document: doc(block('a', 'spacer', { size: 'sma\u0000ll' })),
            normalized: doc(block('a', 'spacer', { size: 'small' })),
            errors: [],
        },
        {
            name: 'NUL inside a list row and a link',
            document: doc(block('a', 'cards', { items: [{ title: 'x\u0000', link: { type: 'url', url: '/a\u0000b' } }] })),
            normalized: doc(block('a', 'cards', { items: [{ title: 'x', link: { type: 'url', url: '/ab' } }] })),
            errors: [],
        },
        {
            name: 'a string made only of NUL becomes empty, which counts as absent',
            document: doc(block('a', 'hero', { title: '\u0000\u0000' })),
            normalized: doc(block('a', 'hero', { title: '' })),
            errors: [{ path: 'blocks[0].settings.title', code: 'required' }],
        },
        {
            name: 'nothing else is applied: invalid values stay for the validator',
            document: doc(block('a', 'spacer', { size: 'huge', divider: 'yes' })),
            normalized: doc(block('a', 'spacer', { size: 'huge', divider: 'yes' })),
            errors: [{ path: 'blocks[0].settings.size', code: 'invalid_option' }, { path: 'blocks[0].settings.divider', code: 'invalid_type' }],
        },
        {
            name: 'children and hideOn are kept, nested settings are normalized',
            document: parse('{"version":1,"blocks":[{"id":"s","type":"section","settings":{"zzz":1},"hideOn":["mobile"],"children":[{"id":"b","type":"spacer","settings":{"q":1,"size":"small"}}]}]}'),
            normalized: parse('{"version":1,"blocks":[{"id":"s","type":"section","settings":{},"hideOn":["mobile"],"children":[{"id":"b","type":"spacer","settings":{"size":"small"}}]}]}'),
            errors: [],
        },
        {
            name: 'an unknown block type keeps its settings (NUL removed) and is reported by the validator',
            document: doc(block('a', 'nope', { x: 'a\u0000b' })),
            normalized: doc(block('a', 'nope', { x: 'ab' })),
            errors: [{ path: 'blocks[0].type', code: 'unknown_block' }],
        },
        {
            name: '__proto__, constructor and prototype are never copied (settings)',
            document: parse('{"version":1,"blocks":[{"id":"a","type":"spacer","settings":{"size":"small","__proto__":{"polluted":true},"constructor":{"x":1},"prototype":{"y":2}}}]}'),
            normalized: doc(block('a', 'spacer', { size: 'small' })),
            errors: [],
        },
        {
            name: '__proto__, constructor and prototype are never copied (block, document, list row, link, unknown block)',
            document: parse(
                '{"version":1,"__proto__":{"a":1},"constructor":1,"blocks":[' +
                    '{"id":"a","type":"cards","__proto__":{"b":1},"prototype":2,"settings":{"items":[{"title":"x","__proto__":{"c":1},"constructor":3,"link":{"type":"url","url":"/a","__proto__":{"d":1}}}]}},' +
                    '{"id":"b","type":"nope","settings":{"__proto__":{"e":1},"deep":{"constructor":{"f":1},"keep":1}}}]}',
            ),
            normalized: parse(
                '{"version":1,"blocks":[' +
                    '{"id":"a","type":"cards","settings":{"items":[{"title":"x","link":{"type":"url","url":"/a"}}]}},' +
                    '{"id":"b","type":"nope","settings":{"deep":{"keep":1}}}]}',
            ),
            errors: [{ path: 'blocks[1].type', code: 'unknown_block' }],
        },
    ];
}
