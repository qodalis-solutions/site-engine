// Cases of the review of 2026-12-30 (engine-themes-review): hostile SVG files, packs, zip files, built pages. Written by hand;
// `vectors/site-theme/*.json` carries them for the Python and .NET ports, and the tests check that the engine agrees.

export interface SvgCase {
    name: string;
    svg: string;
    /** True when the file is accepted. */
    ok: boolean;
}

const NS = 'xmlns="http://www.w3.org/2000/svg"';
const svg = (inner: string, attrs = ''): string => `<svg ${NS}${attrs ? ' ' + attrs : ''}>${inner}</svg>`;

export function svgCases(): SvgCase[] {
    const ok = (name: string, s: string): SvgCase => ({ name, svg: s, ok: true });
    const bad = (name: string, s: string): SvgCase => ({ name, svg: s, ok: false });
    return [
        ok('a minimal svg', svg('')),
        ok('shapes, text and a gradient', svg('<defs><linearGradient id="g" x1="0" x2="1"><stop offset="0" stop-color="#fff"/><stop offset="1" stop-color="#000"/></linearGradient></defs><rect width="10" height="10" rx="2" fill="url(#g)"/><text x="1" y="9" font-size="8">Hi &amp; bye &#65;&#x42;</text>', 'viewBox="0 0 10 10" width="10" height="10"')),
        ok('an xml declaration and comments', `<?xml version="1.0" encoding="UTF-8"?>\n<!-- made by hand -->\n${svg('<!-- x --><circle cx="5" cy="5" r="4"/>')}\n`),
        ok('use with a same-file reference and xlink', '<svg xmlns="http://www.w3.org/2000/svg" xmlns:xlink="http://www.w3.org/1999/xlink"><defs><path id="p" d="M0 0h5v5z"/></defs><use xlink:href="#p"/><use href="#p" x="3"/></svg>'),
        ok('clip, mask, pattern, marker and title', svg('<title>T</title><desc>D</desc><clipPath id="c"><rect width="5" height="5"/></clipPath><mask id="m"><rect width="5" height="5" fill="#fff"/></mask><pattern id="pt" width="2" height="2" patternUnits="userSpaceOnUse"><circle r="1"/></pattern><marker id="mk" markerWidth="2" markerHeight="2"><path d="M0 0l2 1-2 1z"/></marker><g clip-path="url(#c)" mask="url(#m)" fill="url(#pt)" marker-end="url(#mk)"><path d="M0 0L9 9" stroke="#000"/></g>')),
        ok('data and aria attributes', svg('<g data-name="a" aria-hidden="true" role="img"/>')),
        ok('xml:space and a BOM', '\uFEFF' + svg('<text xml:space="preserve" x="0" y="5">a  b</text>')),
        // the review
        bad('H1: a prefixed script', '<svg xmlns="http://www.w3.org/2000/svg" xmlns:x="http://www.w3.org/2000/svg"><x:script>alert(document.domain)</x:script></svg>'),
        bad('H1: a prefixed foreignObject', '<svg xmlns="http://www.w3.org/2000/svg" xmlns:x="http://www.w3.org/2000/svg"><x:foreignObject/></svg>'),
        bad('H1: a prefixed iframe in the xhtml namespace', '<svg xmlns="http://www.w3.org/2000/svg" xmlns:h="http://www.w3.org/1999/xhtml"><h:iframe src="x"/></svg>'),
        bad('H1: javascript: written with a tab reference', svg('<a href="java&#9;script:alert(1)"><text y="20">x</text></a>')),
        bad('H1: javascript: on a use', svg('<use href="java&#9;script:alert(1)"/>')),
        bad('H1: a namespace declaration other than xlink', '<svg xmlns="http://www.w3.org/2000/svg" xmlns:evil="http://www.w3.org/1999/xhtml"></svg>'),
        bad('H1: xmlns:xlink with another value', '<svg xmlns="http://www.w3.org/2000/svg" xmlns:xlink="http://evil.example/"></svg>'),
        bad('H1: xmlns with another value', '<svg xmlns="http://www.w3.org/1999/xhtml"></svg>'),
        bad('H1: no xmlns on the root', '<svg width="1"></svg>'),
        bad('M2: many doctypes (the size is refused first)', '<svg xmlns="http://www.w3.org/2000/svg">' + '<!doctype'.repeat(70000)),
        bad('a script', svg('<script>alert(1)</script>')),
        bad('a script in capitals', svg('<SCRIPT>alert(1)</SCRIPT>')),
        bad('an element that only looks like script', svg('<scr\u0131pt>x</scr\u0131pt>')),
        bad('an event handler on the root', svg('', 'onload="alert(1)"')),
        bad('an event handler in capitals', svg('<rect OnClick="alert(1)"/>')),
        bad('an a element with javascript', svg('<a href="javascript:alert(1)"><text>x</text></a>')),
        bad('an a element at all', svg('<a href="#x"><text>x</text></a>')),
        bad('use with an address of another file', svg('<use href="other.svg#x"/>')),
        bad('use with an address of another site', svg('<use xlink:href="https://evil.example/x.svg#a"/>', 'xmlns:xlink="http://www.w3.org/1999/xlink"')),
        bad('use with a data address', svg('<use href="data:image/svg+xml,x"/>')),
        bad('href with a space before the #', svg('<use href=" #a"/>')),
        bad('href with a new line after the id', svg('<use href="#a&#10;"/>')),
        bad('href that is only a #', svg('<use href="#"/>')),
        bad('a doctype', '<!DOCTYPE svg PUBLIC "-//W3C//DTD SVG 1.1//EN" "http://www.w3.org/Graphics/SVG/1.1/DTD/svg11.dtd">' + svg('')),
        bad('a doctype with an entity', '<!DOCTYPE svg [<!ENTITY x "y">]>' + svg('<text>&x;</text>')),
        bad('an entity that is not declared', svg('<text>&nbsp;</text>')),
        bad('a lone &', svg('<text>a & b</text>')),
        bad('a reference to a control character', svg('<text>&#1;</text>')),
        bad('a reference to 0', svg('<text>&#0;</text>')),
        bad('a reference above 10FFFF', svg('<text>&#x110000;</text>')),
        bad('CDATA', svg('<text><![CDATA[x]]></text>')),
        bad('a processing instruction', svg('<?xml-stylesheet href="x.css"?><g/>')),
        bad('an xml declaration that is not at the start', ' ' + '<?xml version="1.0"?>' + svg('')),
        bad('a style element', svg('<style>*{fill:red}</style>')),
        bad('a style attribute', svg('<rect style="fill:url(https://evil.example/x)"/>')),
        bad('foreignObject', svg('<foreignObject><div>x</div></foreignObject>')),
        bad('animate', svg('<rect><animate attributeName="x" to="1"/></rect>')),
        bad('set', svg('<a><set attributeName="href" to="javascript:alert(1)"/></a>')),
        bad('animateTransform', svg('<g><animateTransform attributeName="transform"/></g>')),
        bad('image', svg('<image href="https://evil.example/x.png"/>')),
        bad('feImage in a filter', svg('<filter id="f"><feImage href="https://evil.example/x"/></filter>')),
        bad('handler', svg('<handler type="x">y</handler>')),
        bad('iframe, embed and object', svg('<iframe src="x"/>')),
        bad('switch', svg('<switch><g/></switch>')),
        bad('metadata', svg('<metadata>x</metadata>')),
        bad('html inside a title', svg('<title><img src="x" onerror="alert(1)"/></title>')),
        bad('an url() to another site in fill', svg('<rect fill="url(https://evil.example/x)"/>')),
        bad('an url() in capitals', svg('<rect fill="URL(https://evil.example/x)"/>')),
        bad('an url() with a fallback', svg('<rect fill="url(#a) red"/>')),
        bad('an url() with a space', svg('<rect fill="url( #a )"/>')),
        bad('an url() written with a reference', svg('<rect fill="url&#40;https://evil.example/x)"/>')),
        bad('an url() written with a backslash escape', svg('<rect fill="\\75rl(https://evil.example/x)"/>')),
        bad('an attribute that is not allowed', svg('<rect begin="0s"/>')),
        bad('an attribute with a prefix', svg('<rect xlink:show="new"/>', 'xmlns:xlink="http://www.w3.org/1999/xlink"')),
        bad('the same attribute twice', svg('<rect width="1" width="2"/>')),
        bad('a value without quotes', svg('<rect width=1/>')),
        bad('a < in a value', svg('<rect fill="a<b"/>')),
        bad('a tag that never ends', '<svg xmlns="http://www.w3.org/2000/svg"><rect width="1"'),
        bad('an element that is never closed', '<svg xmlns="http://www.w3.org/2000/svg"><g>'),
        bad('an end tag that closes something else', '<svg xmlns="http://www.w3.org/2000/svg"><g></svg></g>'),
        bad('a second root', svg('') + svg('')),
        bad('content after the root', svg('') + '<script/>'),
        bad('text before the root', 'x' + svg('')),
        bad('the root is not svg', '<html xmlns="http://www.w3.org/1999/xhtml"></html>'),
        bad('not xml at all', 'hello'),
        bad('an empty file', ''),
        bad('elements nested too deep', '<svg xmlns="http://www.w3.org/2000/svg">' + '<g>'.repeat(70) + '</g>'.repeat(70) + '</svg>'),
        bad('a file over 512 KB', svg('<!--' + 'a'.repeat(512 * 1024) + '-->')),
    ];
}
