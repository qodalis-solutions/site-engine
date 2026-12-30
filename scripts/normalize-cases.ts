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

function hideOnCases(): NormalizeCase[] {
    const one = (name: string, hideOn: string, style: string | null, extra = ''): NormalizeCase => ({
        name,
        document: parse(`{"version":1,"blocks":[{"id":"a","type":"spacer","settings":{}${extra ? ',' + extra : ''},"hideOn":${hideOn}}]}`),
        normalized: parse(`{"version":1,"blocks":[{"id":"a","type":"spacer","settings":{}${extra && style === null ? ',' + extra : ''}${style === null ? ',"hideOn":' + hideOn : style === '' ? '' : ',"style":' + style}}]}`),
        errors:
            hideOn === '["phone"]'
                ? [{ path: 'blocks[0].hideOn[0]', code: 'invalid_option' }]
                : hideOn === '"mobile"' || hideOn === 'null'
                  ? [{ path: 'blocks[0].hideOn', code: 'invalid_type' }]
                  : extra === '"style":5'
                    ? [{ path: 'blocks[0].style', code: 'invalid_type' }]
                    : [],
    });
    return [
        one('hideOn mobile: mobile hidden', '["mobile"]', '{"mobile":{"hidden":true}}'),
        one('hideOn tablet: tablet hidden, mobile shown again', '["tablet"]', '{"tablet":{"hidden":true},"mobile":{"hidden":false}}'),
        one('hideOn desktop: base hidden, tablet shown again', '["desktop"]', '{"base":{"hidden":true},"tablet":{"hidden":false}}'),
        one('hideOn mobile and tablet: tablet hidden (mobile follows it)', '["mobile","tablet"]', '{"tablet":{"hidden":true}}'),
        one('hideOn tablet and desktop: base hidden, mobile shown again', '["tablet","desktop"]', '{"base":{"hidden":true},"mobile":{"hidden":false}}'),
        one('hideOn mobile and desktop: base hidden, tablet shown, mobile hidden', '["mobile","desktop"]', '{"base":{"hidden":true},"tablet":{"hidden":false},"mobile":{"hidden":true}}'),
        one('hideOn all three: only base is needed', '["mobile","tablet","desktop"]', '{"base":{"hidden":true}}'),
        one('hideOn in any order and with duplicates is the same', '["desktop","desktop","mobile","tablet"]', '{"base":{"hidden":true}}'),
        one('an empty hideOn is dropped and no style is made', '[]', ''),
        one('a hideOn with an unknown name stays for the validator', '["phone"]', null),
        one('a hideOn that is not a list stays', '"mobile"', null),
        one('a null hideOn stays', 'null', null),
        one('a style that already says hidden wins over hideOn', '["mobile"]', '{"mobile":{"hidden":false}}', '"style":{"mobile":{"hidden":false}}'),
        one('hideOn keys are added to the style that exists', '["tablet"]', '{"base":{"marginTop":"lg"},"tablet":{"hidden":true},"mobile":{"hidden":false}}', '"style":{"base":{"marginTop":"lg"}}'),
        one('a style that is not an object keeps hideOn for the validator', '["mobile"]', null, '"style":5'),
    ];
}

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
            name: 'children are kept, nested settings are normalized, hideOn moves into style',
            document: parse('{"version":1,"blocks":[{"id":"s","type":"section","settings":{"zzz":1},"hideOn":["mobile"],"children":[{"id":"b","type":"spacer","settings":{"q":1,"size":"small"}}]}]}'),
            normalized: parse('{"version":1,"blocks":[{"id":"s","type":"section","settings":{},"style":{"mobile":{"hidden":true}},"children":[{"id":"b","type":"spacer","settings":{"size":"small"}}]}]}'),
            errors: [],
        },
        ...hideOnCases(),
        {
            name: 'an unknown block type keeps its settings (NUL removed) and is reported by the validator',
            document: doc(block('a', 'nope', { x: 'a\u0000b' })),
            normalized: doc(block('a', 'nope', { x: 'ab' })),
            errors: [{ path: 'blocks[0].type', code: 'unknown_block' }],
        },
        {
            name: 'a NUL in a settings key is removed, so the key is repaired (ti\\u0000tle is title)',
            document: parse('{"version":1,"blocks":[{"id":"a","type":"hero","settings":{"ti\\u0000tle":"Hi"}}]}'),
            normalized: doc(block('a', 'hero', { title: 'Hi' })),
            errors: [],
        },
        {
            name: 'two keys equal after NUL removal: the raw keys sort by code point and the last wins ("ti\\u0000tle" sorts before "title", so title wins, whatever the input order)',
            document: parse('{"version":1,"blocks":[{"id":"a","type":"hero","settings":{"title":"first","ti\\u0000tle":"second"}}]}'),
            normalized: doc(block('a', 'hero', { title: 'first' })),
            errors: [],
        },
        {
            name: 'two keys equal after NUL removal: the same result with the keys the other way round',
            document: parse('{"version":1,"blocks":[{"id":"a","type":"hero","settings":{"ti\\u0000tle":"first","title":"second"}}]}'),
            normalized: doc(block('a', 'hero', { title: 'second' })),
            errors: [],
        },
        {
            name: 'a NUL in a block type is removed before the settings are normalized (he\\u0000ro is hero)',
            document: parse('{"version":1,"blocks":[{"id":"a","type":"he\\u0000ro","settings":{"title":"T","bogus":1}}]}'),
            normalized: doc(block('a', 'hero', { title: 'T' })),
            errors: [],
        },
        {
            name: 'a NUL in a block id is removed',
            document: doc(block('a\u0000\u0000b', 'spacer')),
            normalized: doc(block('ab', 'spacer')),
            errors: [],
        },
        {
            name: 'a NUL in a list row key is removed (ti\\u0000tle is title)',
            document: parse('{"version":1,"blocks":[{"id":"a","type":"cards","settings":{"items":[{"ti\\u0000tle":"x","bogus":1}]}}]}'),
            normalized: doc(block('a', 'cards', { items: [{ title: 'x' }] })),
            errors: [],
        },
        {
            name: 'a NUL in a key of the document and of a block',
            document: parse('{"vers\\u0000ion":1,"blocks":[{"i\\u0000d":"a","type":"spacer","setti\\u0000ngs":{}}]}'),
            normalized: doc(block('a', 'spacer', {})),
            errors: [],
        },
        {
            name: 'keys are cleaned before the forbidden-key check: __pro\\u0000to__ is __proto__ and is dropped',
            document: parse('{"version":1,"blocks":[{"id":"a","type":"nope","settings":{"__pro\\u0000to__":{"polluted":1},"keep":1}}]}'),
            normalized: parse('{"version":1,"blocks":[{"id":"a","type":"nope","settings":{"keep":1}}]}'),
            errors: [{ path: 'blocks[0].type', code: 'unknown_block' }],
        },
        {
            name: 'an unknown block keeps its settings; keys equal after NUL removal: "a\\u0000b" sorts before "ab", so ab wins',
            document: parse('{"version":1,"blocks":[{"id":"a","type":"nope","settings":{"ab":1,"a\\u0000b":2}}]}'),
            normalized: parse('{"version":1,"blocks":[{"id":"a","type":"nope","settings":{"ab":1}}]}'),
            errors: [{ path: 'blocks[0].type', code: 'unknown_block' }],
        },
        {
            name: 'integer-like and shuffled keys that collide after NUL removal: sorted by code point ("10" < "10\\u0000" < "2" < "2\\u0000" as raw keys), the last of each pair wins',
            document: parse('{"version":1,"blocks":[{"id":"a","type":"nope","settings":{"2\\u0000":"c","10":"a","2":"d","10\\u0000":"b"}}]}'),
            normalized: parse('{"version":1,"blocks":[{"id":"a","type":"nope","settings":{"10":"b","2":"c"}}]}'),
            errors: [{ path: 'blocks[0].type', code: 'unknown_block' }],
        },
        {
            name: 'astral and BMP keys collide after NUL removal: by code point U+FFFD sorts before U+1F600',
            document: parse('{"version":1,"blocks":[{"id":"a","type":"nope","settings":{"\\ud83d\\ude00":1,"\\ufffd":2,"\\ud83d\\ude00\\u0000":3}}]}'),
            normalized: parse('{"version":1,"blocks":[{"id":"a","type":"nope","settings":{"\\ufffd":2,"\\ud83d\\ude00":3}}]}'),
            errors: [{ path: 'blocks[0].type', code: 'unknown_block' }],
        },
        {
            name: 'hero layout split becomes variant image-right and layout is removed',
            document: doc(block('a', 'hero', { title: 'Hi', layout: 'split' })),
            normalized: doc(block('a', 'hero', { title: 'Hi', variant: 'image-right' })),
            errors: [],
        },
        {
            name: 'hero layout image-background becomes variant image-behind',
            document: doc(block('a', 'hero', { title: 'Hi', layout: 'image-background' })),
            normalized: doc(block('a', 'hero', { title: 'Hi', variant: 'image-behind' })),
            errors: [],
        },
        {
            name: 'hero layout centered becomes variant centered',
            document: doc(block('a', 'hero', { title: 'Hi', layout: 'centered' })),
            normalized: doc(block('a', 'hero', { title: 'Hi', variant: 'centered' })),
            errors: [],
        },
        {
            name: 'a hero with a variant keeps its layout (the variant wins; layout stays valid and deprecated)',
            document: doc(block('a', 'hero', { title: 'Hi', layout: 'split', variant: 'minimal' })),
            normalized: doc(block('a', 'hero', { title: 'Hi', layout: 'split', variant: 'minimal' })),
            errors: [],
        },
        {
            name: 'a hero with an empty variant counts as having none',
            document: doc(block('a', 'hero', { title: 'Hi', layout: 'split', variant: '' })),
            normalized: doc(block('a', 'hero', { title: 'Hi', variant: 'image-right' })),
            errors: [],
        },
        {
            name: 'a hero layout that is not an option stays for the validator',
            document: doc(block('a', 'hero', { title: 'Hi', layout: 'wide' })),
            normalized: doc(block('a', 'hero', { title: 'Hi', layout: 'wide' })),
            errors: [{ path: 'blocks[0].settings.layout', code: 'invalid_option' }],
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
