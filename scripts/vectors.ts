// Regenerates vectors/validation.json and vectors/render/*.json (npm run vectors).
import { mkdirSync, readdirSync, rmSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { siteThemeVectorFiles, dataVectorFiles, normalizeVectorFile, renderVectorFiles, partsVectorFile, warningsVectorFile, themeVectorFile, validationVectorFile } from './vector-files';

const root = join(dirname(fileURLToPath(import.meta.url)), '..', 'vectors');
for (const dir of ['render', 'data', 'template', 'site-theme']) {
    mkdirSync(join(root, dir), { recursive: true });
    for (const f of readdirSync(join(root, dir))) {
        rmSync(join(root, dir, f));
    }
}
const files = { 'validation.json': validationVectorFile(), 'normalize.json': normalizeVectorFile(), 'theme.json': themeVectorFile(), 'parts.json': partsVectorFile(), 'warnings.json': warningsVectorFile(), ...renderVectorFiles(), ...dataVectorFiles(), ...siteThemeVectorFiles() };
for (const [name, content] of Object.entries(files)) {
    writeFileSync(join(root, name), content);
}
console.log(`wrote ${Object.keys(files).length} vector files`);
