// Writes one HTML file per theme preset, each showing every block in every design (renderPreview), plus an index.
// Usage: npx tsx scripts/gallery.ts [outDir]   (default: gallery/)
import { mkdirSync, writeFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { allBlocksDocument, renderBundles } from './fixtures';
import { renderPreview, themePresets } from '../src';
import type { SiteBundle } from '../src';

const out = resolve(process.argv[2] ?? 'gallery');
mkdirSync(out, { recursive: true });
const bundles = renderBundles();
const designs = bundles.designs;
const everything = bundles['all-blocks'];
const links: string[] = [];

for (const preset of themePresets) {
    for (const [label, base, pageId] of [['designs', designs, 'P1'], ['blocks', everything, 'P1'], ['parts', bundles.parts, 'P1']] as Array<[string, SiteBundle, string]>) {
        const b: SiteBundle = JSON.parse(JSON.stringify(base));
        b.site.theme = { ...b.site.theme, ...JSON.parse(JSON.stringify(preset.theme)) };
        const file = `${preset.id}-${label}.html`;
        writeFileSync(join(out, file), renderPreview(b, pageId));
        links.push(`<li><a href="${file}">${preset.name} (${preset.id}): ${label}</a></li>`);
    }
}
void allBlocksDocument;
writeFileSync(join(out, 'index.html'), `<!doctype html><meta charset="utf-8"><title>Site engine gallery</title><h1>Presets</h1><ul>${links.join('')}</ul>`);
console.log(`wrote ${links.length} files to ${out}`);
