// Writes HTML files to look at in a browser (renderPreview):
//   <preset>-designs.html   every block in every design (the `designs` fixture) with the theme preset
//   <preset>-landing.html   the `landing` template with a header menu, a footer menu and a footer text
//   <preset>-parts.html     a site with a header part, a footer part and a shared part
//   index.html              links to all of them
// Usage: npx tsx scripts/look.ts <outDir>
import { mkdirSync, writeFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { renderPreview, templates } from '../src';
import type { SiteBundle, ThemeTokens } from '../src';
import { themePresets } from '../src';

const dir = process.argv[2];
if (!dir) {
    console.error('Usage: npx tsx scripts/look.ts <outDir>');
    process.exit(1);
}
const out = resolve(dir);
mkdirSync(out, { recursive: true });

import { designsBundle, landingBundle, lookMedia, MEDIA_DIR, showcaseBundle } from './look-content';

const { files: mediaFiles } = lookMedia();
mkdirSync(join(out, MEDIA_DIR), { recursive: true });
for (const [name, svg] of Object.entries(mediaFiles)) {
    writeFileSync(join(out, MEDIA_DIR, name), svg);
}
const landing = templates.find((t) => t.id === 'landing')!;

function withTheme(base: SiteBundle, theme: ThemeTokens): SiteBundle {
    const b: SiteBundle = JSON.parse(JSON.stringify(base));
    b.site.theme = { ...b.site.theme, ...JSON.parse(JSON.stringify(theme)) };
    return b;
}

/** The engine only accepts root-relative addresses; the files are opened from disk, so the pictures are made relative to the page. */
const local = (html: string) => html.split(' loading="lazy"').join('')
    .split(`"/${MEDIA_DIR}/`).join(`"${MEDIA_DIR}/`).split(`url(/${MEDIA_DIR}/`).join(`url(${MEDIA_DIR}/`).split(`url("/${MEDIA_DIR}/`).join(`url("${MEDIA_DIR}/`);

const items: string[] = [];
for (const preset of themePresets) {
    const files: Array<[string, SiteBundle]> = [
        ['showcase', withTheme(showcaseBundle(), preset.theme)],
        ['landing', withTheme(landingBundle(landing.document), preset.theme)],
        ['designs', withTheme(designsBundle(), preset.theme)],
    ];
    const links = files.map(([label, bundle]) => {
        const file = `${preset.id}-${label}.html`;
        writeFileSync(join(out, file), local(renderPreview(bundle, 'P1')));
        return `<a href="${file}">${label}</a>`;
    });
    items.push(`<li><strong>${preset.name}</strong> (${preset.id}${preset.theme.scheme === 'dark' ? ', dark' : ''}): ${links.join(' · ')}<br><small>${preset.description}</small></li>`);
}
writeFileSync(join(out, 'index.html'), `<!doctype html><meta charset="utf-8"><title>Site engine: presets</title><body style="font:16px system-ui;max-width:48rem;margin:2rem auto;line-height:1.6"><h1>Presets</h1><ul>${items.join('')}</ul>`);
console.log(`wrote ${themePresets.length * 3 + 1} pages and ${Object.keys(mediaFiles).length} pictures to ${out}`);
