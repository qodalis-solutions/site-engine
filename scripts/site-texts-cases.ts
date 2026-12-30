// Cases of "Site texts" for the Python and .NET ports. Written by hand; the engine agrees.
import { buildSite } from '../src/site';
import { validateSiteTexts } from '../src/site-texts';
import { validateDocument } from '../src/validate';
import { catalog } from '../src/catalog';
import type { SiteBundle } from '../src/types';
import { block, doc, makeBundle, makePage } from './fixtures';

export interface TextsValidationCase {
    name: string;
    texts: unknown;
    errors: Array<{ path: string; code: string }>;
}

export function textsValidationCases(): TextsValidationCase[] {
    const c = (name: string, texts: unknown, errors: Array<[string, string]> = []): TextsValidationCase => ({ name, texts, errors: errors.map(([path, code]) => ({ path, code })) });
    const many = (n: number): Record<string, string> => Object.fromEntries(Array.from({ length: n }, (_, i) => [`t${i}`, 'x']));
    return [
        c('no texts', undefined),
        c('some texts', { phone: '0123 456', hours: 'Mon-Fri\n9-17', t_1: 'x' }),
        c('not an object', 'x', [['texts', 'invalid_type']]),
        c('L8: a lone surrogate', { phone: 'a\ud800b' }, [['texts.phone', 'invalid_text_value']]),
        c('L8: a pair of surrogates is one character', { phone: 'a \ud83d\ude00 b' }),
        c('a list', [], [['texts', 'invalid_type']]),
        c('100 texts', many(100)),
        c('101 texts', many(101), [['texts', 'too_many_texts']]),
        c('an upper case name', { Phone: 'x' }, [['texts.Phone', 'invalid_text_name']]),
        c('a name that starts with a digit', { '1a': 'x' }, [['texts.1a', 'invalid_text_name']]),
        c('a name of 41 characters', { ['a'.repeat(41)]: 'x' }, [[`texts.${'a'.repeat(40)}`, 'invalid_text_name']]),
        c('a name of 40 characters', { ['a'.repeat(40)]: 'x' }),
        c('a text that is not text', { a: 5 }, [['texts.a', 'invalid_text_value']]),
        c('a text of 2000 characters', { a: 'x'.repeat(2000) }),
        c('a text of 2001 characters', { a: 'x'.repeat(2001) }, [['texts.a', 'invalid_text_value']]),
        c('a control character', { a: 'a\u0000b' }, [['texts.a', 'invalid_text_value']]),
    ];
}

export interface TextBindingCase {
    name: string;
    value: unknown;
    textNames: string[];
    errors: Array<{ path: string; code: string }>;
}

export function textBindingCases(): TextBindingCase[] {
    const c = (name: string, value: unknown, errors: Array<[string, string]> = []): TextBindingCase => ({ name, value, textNames: ['phone'], errors: errors.map(([path, code]) => ({ path, code })) });
    return [
        c('a bound title', { bind: { text: 'phone' } }),
        c('a text the site does not have', { bind: { text: 'fax' } }, [['blocks[0].settings.title', 'unknown_text']]),
        c('a binding with an extra key', { bind: { text: 'phone' }, x: 1 }, [['blocks[0].settings.title', 'invalid_type']]),
        c('a binding of another kind', { bind: { image: 'phone' } }, [['blocks[0].settings.title', 'invalid_type']]),
        c('a bad name', { bind: { text: 'Phone' } }, [['blocks[0].settings.title', 'invalid_type']]),
    ];
}

export function textBindingResult(c: TextBindingCase): Array<{ path: string; code: string }> {
    return validateDocument(doc(block('h', 'hero', { title: c.value })), catalog, { mediaIds: [], formIds: [], pageIds: [], textNames: c.textNames }).map((e) => ({ path: e.path, code: e.code }));
}

export interface TextsBuildCase {
    name: string;
    bundle: SiteBundle;
    /** The page `/` and `/about`, and `textsUsed`. */
    html: Record<string, string>;
    textsUsed: Record<string, string[]>;
    warnings: string[];
}

export function textsBuildCases(): TextsBuildCase[] {
    const mk = (texts: Record<string, string> | undefined, settings: Record<string, unknown>): SiteBundle =>
        makeBundle(
            { homePageId: 'P1', header: 'HD1', ...(texts ? { texts } : {}) } as never,
            [
                makePage('P1', '/', 'Home', doc(block('h', 'hero', { primaryLabel: 'Call', primaryLink: { type: 'url', url: '/c' }, ...settings }), block('c', 'cards', { items: [{ title: { bind: { text: 'hours' } }, text: 'x' }] }))),
                makePage('P2', '/about', 'About', doc(block('t', 'richText', { body: { bind: { text: 'about' } } })), { header: 'none' }),
                makePage('P3', '/plain', 'Plain', doc(block('t', 'richText', { body: 'Nothing bound.' })), { header: 'none' }),
            ],
            { parts: [{ id: 'HD1', kind: 'header', name: 'Header', document: doc(block('hd', 'richText', { body: { bind: { text: 'phone' } } })) }] },
        );
    const run = (name: string, bundle: SiteBundle): TextsBuildCase => {
        const out = buildSite(bundle);
        return { name, bundle, html: { '/': out.files.find((f) => f.path === '/')!.content, '/about': out.files.find((f) => f.path === '/about')!.content }, textsUsed: out.textsUsed, warnings: out.warnings };
    };
    const texts = { phone: '0123 <456>', hours: 'Mon-Fri 9-17', about: 'We are **Acme**.' };
    return [
        run('bound fields in a block, a list row, a part and a page', mk(texts, { title: { bind: { text: 'phone' } } })),
        run('a text the site does not have', mk({ about: 'x' }, { title: { bind: { text: 'nope' } } })),
        run('no texts at all', mk(undefined, { title: 'Plain' })),
        run('L7: a bound one-line field gets one line and the hero is still the h1', mk({ ...texts, phone: '<b>1</b>\n**x**\n\n[l](javascript:alert(1))' }, { title: { bind: { text: 'phone' } } })),
        run('L7: a bound text longer than the field is cut at its limit', mk({ ...texts, phone: 'a'.repeat(400) }, { title: { bind: { text: 'phone' } } })),
        run('L7: an empty bound title is no h1', mk({ ...texts, phone: '' }, { title: { bind: { text: 'phone' } } })),
    ];
}
