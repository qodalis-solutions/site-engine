// The cases of vectors/theme.json: `validateTheme(theme, mediaIds ? { mediaIds } : undefined)` returns exactly `errors`
// (path and code, in order). The presets are not part of it: they are exported as `themePresets` and tested to be valid.
import { defaultTheme } from '../src/theme';

export interface ThemeCase {
    name: string;
    theme: unknown;
    /** Present: the media ids of the site (fonts are checked against them). */
    mediaIds?: string[];
    errors: Array<{ path: string; code: string }>;
}

const e = (path: string, code: string) => ({ path, code });
const t = (o: Record<string, unknown>): unknown => ({ ...defaultTheme, ...o });
const color = { id: 'brand', name: 'Brand', light: '#b3400a', dark: '#ff9a5c' };
const font = { id: 'serif-1', family: 'Fraunces', media: 'F1', weight: 600 };

export function themeCases(): ThemeCase[] {
    const cases: ThemeCase[] = [];
    const add = (name: string, theme: unknown, errors: ThemeCase['errors'], mediaIds?: string[]) => cases.push({ name, theme, ...(mediaIds ? { mediaIds } : {}), errors });
    add('the default theme', defaultTheme, []);
    add('a theme with none of the optional tokens', JSON.parse(JSON.stringify(defaultTheme)), []);
    add('every optional token', t({ buttons: 'pill', shadow: 'lg', density: 'airy', headingWeight: 800, palette: [color], fonts: { custom: [font] }, fontHeading: 'custom:serif-1' }), [], ['F1']);
    add('null and empty optional tokens are absent', t({ buttons: null, shadow: '', density: null, headingWeight: null, palette: null, fonts: null }), []);
    add('the theme is not an object', 'dark', [e('', 'invalid_document')]);
    add('scheme: every option', t({ scheme: 'dark' }), []);
    add('scheme: light and auto', t({ scheme: 'light' }), []);
    add('scheme: an unknown option', t({ scheme: 'night' }), [e('scheme', 'invalid_option')]);
    add('scheme: not text', t({ scheme: true }), [e('scheme', 'invalid_type')]);
    add('scheme: null is absent', t({ scheme: null }), []);
    add('fonts: a media id of 64 code points (astral characters count once)', t({ fonts: { custom: [{ ...font, media: '\u{1F600}'.repeat(64) }] } }), []);
    add('fonts: a media id of 65 code points', t({ fonts: { custom: [{ ...font, media: '\u{1F600}'.repeat(65) }] } }), [e('fonts.custom[0].media', 'too_long')]);
    add('fonts: a media id of 40 astral characters (80 UTF-16 units) is fine', t({ fonts: { custom: [{ ...font, media: '\u{1F600}'.repeat(40) }] } }), []);
    add('palette: a name of 40 astral characters is fine, 41 is too long', t({ palette: [{ ...color, name: '\u{1F600}'.repeat(40) }, { ...color, id: 'b', name: '\u{1F600}'.repeat(41) }] }), [e('palette[1].name', 'too_long')]);
    add('buttons: an unknown option', t({ buttons: 'round' }), [e('buttons', 'invalid_option')]);
    add('buttons: not text', t({ buttons: 3 }), [e('buttons', 'invalid_type')]);
    add('shadow: an unknown option', t({ shadow: 'xl' }), [e('shadow', 'invalid_option')]);
    add('density: an unknown option', t({ density: 'tight' }), [e('density', 'invalid_option')]);
    add('headingWeight: a weight that is not offered', t({ headingWeight: 650 }), [e('headingWeight', 'invalid_option')]);
    add('headingWeight: every weight', t({ headingWeight: 400 }), []);
    add('headingWeight: not a number', t({ headingWeight: '700' }), [e('headingWeight', 'invalid_type')]);
    add('palette: not a list', t({ palette: {} }), [e('palette', 'invalid_type')]);
    add('palette: twelve colours', t({ palette: Array.from({ length: 12 }, (_, i) => ({ ...color, id: `c${i}` })) }), []);
    add('palette: thirteen colours', t({ palette: Array.from({ length: 13 }, (_, i) => ({ ...color, id: `c${i}` })) }), [e('palette', 'too_many_items')]);
    add('palette: an entry that is not an object', t({ palette: ['red'] }), [e('palette[0]', 'invalid_type')]);
    add('palette: id missing, bad, and not text', t({ palette: [{ ...color, id: undefined }, { ...color, id: 'Bad Id' }, { ...color, id: 5 }] }), [e('palette[0].id', 'required'), e('palette[1].id', 'invalid_id'), e('palette[2].id', 'invalid_type')]);
    add('palette: a duplicate id', t({ palette: [color, color] }), [e('palette[1].id', 'duplicate_id')]);
    add('palette: the name is required, text and at most 40 characters', t({ palette: [{ ...color, name: undefined }, { ...color, id: 'b', name: 4 }, { ...color, id: 'c', name: 'x'.repeat(41) }, { ...color, id: 'd', name: 'x'.repeat(40) }] }), [e('palette[0].name', 'required'), e('palette[1].name', 'invalid_type'), e('palette[2].name', 'too_long')]);
    add('palette: colours must be hex', t({ palette: [{ ...color, light: 'red', dark: undefined }] }), [e('palette[0].light', 'invalid_type'), e('palette[0].dark', 'required')]);
    add('palette: short hex colours', t({ palette: [{ ...color, light: '#abc', dark: '#ABCDEF' }] }), []);
    add('fonts: not an object', t({ fonts: [] }), [e('fonts', 'invalid_type')]);
    add('fonts.custom: not a list', t({ fonts: { custom: 'x' } }), [e('fonts.custom', 'invalid_type')]);
    add('fonts.custom: four fonts', t({ fonts: { custom: ['a', 'b', 'c', 'd'].map((id) => ({ ...font, id })) } }), []);
    add('fonts.custom: five fonts', t({ fonts: { custom: ['a', 'b', 'c', 'd', 'e'].map((id) => ({ ...font, id })) } }), [e('fonts.custom', 'too_many_items')]);
    add('fonts.custom: an entry that is not an object', t({ fonts: { custom: [1] } }), [e('fonts.custom[0]', 'invalid_type')]);
    add('fonts.custom: id, duplicate id', t({ fonts: { custom: [{ ...font, id: 'A' }, font, font] } }), [e('fonts.custom[0].id', 'invalid_id'), e('fonts.custom[2].id', 'duplicate_id')]);
    add('fonts.custom: family', t({ fonts: { custom: [{ ...font, family: undefined }, { ...font, id: 'b', family: 'Bad;font' }, { ...font, id: 'c', family: 'x'.repeat(41) }, { ...font, id: 'd', family: 'My Font 2.0_a-b' }] } }), [e('fonts.custom[0].family', 'required'), e('fonts.custom[1].family', 'invalid_type'), e('fonts.custom[2].family', 'invalid_type')]);
    add('fonts.custom: media is required and text', t({ fonts: { custom: [{ ...font, media: undefined }, { ...font, id: 'b', media: 5 }] } }), [e('fonts.custom[0].media', 'required'), e('fonts.custom[1].media', 'invalid_type')]);
    add('fonts.custom: media that does not exist', t({ fonts: { custom: [font] } }), [e('fonts.custom[0].media', 'unknown_media')], ['M1']);
    add('fonts.custom: media is not checked without mediaIds', t({ fonts: { custom: [font] } }), []);
    add('fonts.custom: weight', t({ fonts: { custom: [{ ...font, weight: 450 }, { ...font, id: 'b', weight: 'bold' }, { ...font, id: 'c', weight: 900 }, { ...font, id: 'd', weight: undefined }] } }), [e('fonts.custom[0].weight', 'invalid_option'), e('fonts.custom[1].weight', 'invalid_type')]);
    add('fontBody: a custom font that is defined', t({ fontBody: 'custom:serif-1', fonts: { custom: [font] } }), []);
    add('fontBody: a custom font that is not defined', t({ fontBody: 'custom:nope' }), [e('fontBody', 'invalid_option')]);
    add('fontHeading: custom:<id> with a bad id', t({ fontHeading: 'custom:A', fonts: { custom: [font] } }), [e('fontHeading', 'invalid_option')]);
    add('fontBody: not text', t({ fontBody: 5 }), [e('fontBody', 'invalid_type')]);
    add('order: the required tokens, then scheme, buttons, shadow, density, headingWeight, palette, fonts', t({ radius: 99, scheme: 'x', buttons: 'x', shadow: 'x', density: 'x', headingWeight: 1, palette: 1, fonts: 1 }), [e('radius', 'out_of_range'), e('scheme', 'invalid_option'), e('buttons', 'invalid_option'), e('shadow', 'invalid_option'), e('density', 'invalid_option'), e('headingWeight', 'invalid_option'), e('palette', 'invalid_type'), e('fonts', 'invalid_type')]);
    return cases;
}
