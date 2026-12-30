// Regenerates vectors/validation.json and vectors/render/*.json (npm run vectors).
import { mkdirSync, readdirSync, rmSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { normalizeVectorFile, renderVectorFiles, validationVectorFile } from './vector-files';

const root = join(dirname(fileURLToPath(import.meta.url)), '..', 'vectors');
mkdirSync(join(root, 'render'), { recursive: true });
for (const f of readdirSync(join(root, 'render'))) {
    rmSync(join(root, 'render', f));
}
const files = { 'validation.json': validationVectorFile(), 'normalize.json': normalizeVectorFile(), ...renderVectorFiles() };
for (const [name, content] of Object.entries(files)) {
    writeFileSync(join(root, name), content);
}
console.log(`wrote ${Object.keys(files).length} vector files`);
