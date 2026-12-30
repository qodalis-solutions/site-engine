// Writes dist/catalog.json from the catalog object of the built library.
import { createRequire } from 'node:module';
import { writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const require = createRequire(import.meta.url);
const { catalog } = require(join(root, 'dist', 'index.js'));
writeFileSync(join(root, 'dist', 'catalog.json'), JSON.stringify(catalog, null, 2) + '\n');
console.log('wrote dist/catalog.json');
