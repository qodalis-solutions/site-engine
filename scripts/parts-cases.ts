// The cases of vectors/parts.json: the `header` and `footer` of a page or of the site, and the list of parts.
//   fn 'page':  validateChrome(input, parts)               (a page: default, none or a part id)
//   fn 'site':  validateChrome(input, parts, { site: true }) (the site: a part id)
//   fn 'parts': validateParts(input)
export interface PartsCase {
    name: string;
    fn: 'page' | 'site' | 'parts';
    input: unknown;
    /** Present: the parts of the site, id → kind (absent: not checked). */
    parts?: Record<string, { kind: string }>;
    errors: Array<{ path: string; code: string }>;
}

const e = (path: string, code: string) => ({ path, code });
const PARTS = { H1: { kind: 'header' }, H2: { kind: 'header' }, F1: { kind: 'footer' }, S1: { kind: 'shared' } };

export function partsCases(): PartsCase[] {
    const cases: PartsCase[] = [];
    const page = (name: string, input: unknown, errors: PartsCase['errors'], parts: PartsCase['parts'] = PARTS) => cases.push({ name: `page: ${name}`, fn: 'page', input, parts, errors });
    const site = (name: string, input: unknown, errors: PartsCase['errors'], parts: PartsCase['parts'] = PARTS) => cases.push({ name: `site: ${name}`, fn: 'site', input, parts, errors });
    const list = (name: string, input: unknown, errors: PartsCase['errors']) => cases.push({ name: `parts: ${name}`, fn: 'parts', input, errors });

    page('nothing set', {}, []);
    page('default and none', { header: 'default', footer: 'none' }, []);
    page('a header and a footer part', { header: 'H1', footer: 'F1' }, []);
    page('null and the empty string are absent', { header: null, footer: '' }, []);
    page('unknown parts', { header: 'NOPE', footer: 'NOPE' }, [e('header', 'unknown_part'), e('footer', 'unknown_part')]);
    page('a footer used as a header, a header as a footer, a shared part as both', { header: 'F1', footer: 'H1' }, [e('header', 'wrong_part_kind'), e('footer', 'wrong_part_kind')]);
    page('a shared part is neither', { header: 'S1', footer: 'S1' }, [e('header', 'wrong_part_kind'), e('footer', 'wrong_part_kind')]);
    page('not text', { header: 5, footer: true }, [e('header', 'invalid_type'), e('footer', 'invalid_type')]);
    page('longer than 64 characters', { header: 'x'.repeat(65) }, [e('header', 'too_long')]);
    cases.push({ name: 'page: without the parts of the site nothing is looked up', fn: 'page', input: { header: 'NOPE', footer: 'ALSO-NOPE' }, errors: [] });
    page('an inherited name is not a part', { header: 'constructor', footer: '__proto__' }, [e('header', 'unknown_part'), e('footer', 'unknown_part')]);
    page('default is a word of the page only', { header: 'default' }, []);
    site('a header and a footer part', { header: 'H2', footer: 'F1' }, []);
    site('null is the built-in one', { header: null, footer: null }, []);
    site('default and none are not parts of a site', { header: 'default', footer: 'none' }, [e('header', 'unknown_part'), e('footer', 'unknown_part')]);
    site('wrong kinds', { header: 'F1', footer: 'S1' }, [e('header', 'wrong_part_kind'), e('footer', 'wrong_part_kind')]);
    site('unknown', { header: 'NOPE' }, [e('header', 'unknown_part')]);
    list('absent is fine', undefined, []);
    list('an empty list', [], []);
    list('good parts', [{ id: 'H1', kind: 'header' }, { id: 'F_1', kind: 'footer' }, { id: 'shared-2', kind: 'shared', name: 'x', document: { version: 1, blocks: [] } }], []);
    list('not a list', {}, [e('parts', 'invalid_type')]);
    list('an entry that is not an object', [null, 'x'], [e('parts[0]', 'invalid_type'), e('parts[1]', 'invalid_type')]);
    list('id: required, text, pattern, duplicate', [{ kind: 'header' }, { id: 5, kind: 'header' }, { id: 'bad id', kind: 'header' }, { id: 'A', kind: 'header' }, { id: 'A', kind: 'footer' }], [e('parts[0].id', 'required'), e('parts[1].id', 'invalid_type'), e('parts[2].id', 'invalid_id'), e('parts[4].id', 'duplicate_id')]);
    list('id: 64 characters', [{ id: 'a'.repeat(64), kind: 'shared' }, { id: 'a'.repeat(65), kind: 'shared' }], [e('parts[1].id', 'invalid_id')]);
    list('kind: required, option', [{ id: 'A' }, { id: 'B', kind: 'sidebar' }, { id: 'C', kind: 7 }], [e('parts[0].kind', 'required'), e('parts[1].kind', 'invalid_option'), e('parts[2].kind', 'invalid_option')]);
    list('errors of the id come before the kind', [{ id: '', kind: 'x' }], [e('parts[0].id', 'required'), e('parts[0].kind', 'invalid_option')]);
    return cases;
}
