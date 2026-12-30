// Writes HTML files to look at in a browser (renderPreview):
//   <preset>-designs.html   every block in every design (the `designs` fixture) with the theme preset
//   <preset>-landing.html   the `landing` template with a header menu, a footer menu and a footer text
//   <preset>-parts.html     a site with a header part, a footer part and a shared part
//   index.html              links to all of them
// Usage: npx tsx scripts/look.ts <outDir>
import { mkdirSync, writeFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { block, doc, makeBundle, makePage, MEDIA, renderBundles } from './fixtures';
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

const bundles = renderBundles();
const landing = templates.find((t) => t.id === 'landing')!;

function withTheme(base: SiteBundle, theme: ThemeTokens): SiteBundle {
    const b: SiteBundle = JSON.parse(JSON.stringify(base));
    b.site.theme = { ...b.site.theme, ...JSON.parse(JSON.stringify(theme)) };
    return b;
}

function landingBundle(): SiteBundle {
    const menu = [
        { label: 'Home', link: { type: 'page' as const, pageId: 'P1' } },
        { label: 'About', link: { type: 'page' as const, pageId: 'P2' } },
        { label: 'Pricing', link: { type: 'page' as const, pageId: 'P2' } },
        { label: 'Contact', link: { type: 'page' as const, pageId: 'P2' } },
    ];
    return makeBundle(
        { title: 'Acme Inc.', headerMenuId: 'MENU1', footerMenuId: 'MENU2', footerText: 'Copyright Acme Inc.\nAll rights reserved.', logoMediaId: null },
        [makePage('P1', '/', 'Home', JSON.parse(JSON.stringify(landing.document))), makePage('P2', '/about', 'About', doc(block('t', 'richText', { body: 'About us.' })))],
        { menus: [{ id: 'MENU1', items: menu }, { id: 'MENU2', items: menu.slice(1) }], media: MEDIA },
    );
}

const items: string[] = [];
for (const preset of themePresets) {
    const files: Array<[string, SiteBundle]> = [
        ['designs', withTheme(bundles.designs, preset.theme)],
        ['landing', withTheme(landingBundle(), preset.theme)],
        ['parts', withTheme(bundles.parts, preset.theme)],
    ];
    const links = files.map(([label, bundle]) => {
        const file = `${preset.id}-${label}.html`;
        writeFileSync(join(out, file), renderPreview(bundle, 'P1'));
        return `<a href="${file}">${label}</a>`;
    });
    items.push(`<li><strong>${preset.name}</strong> (${preset.id}${preset.theme.scheme === 'dark' ? ', dark' : ''}): ${links.join(' · ')}<br><small>${preset.description}</small></li>`);
}
writeFileSync(join(out, 'index.html'), `<!doctype html><meta charset="utf-8"><title>Site engine: presets</title><body style="font:16px system-ui;max-width:48rem;margin:2rem auto;line-height:1.6"><h1>Presets</h1><ul>${items.join('')}</ul>`);
console.log(`wrote ${themePresets.length * 3 + 1} files to ${out}`);
