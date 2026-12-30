// The exact text of every vector file (also used by the test that checks they are up to date).
import { buildSite } from '../src/site';
import { sha256Hex } from '../src/sha256';
import { renderBundles } from './fixtures';
import { normalizeCases } from './normalize-cases';
import { validationCases } from './validation-cases';

export function validationVectorFile(): string {
    return JSON.stringify(validationCases(), null, 2) + '\n';
}

/** `{ 'render/<name>.json': text }` */
export function renderVectorFiles(): Record<string, string> {
    const out: Record<string, string> = {};
    for (const [name, bundle] of Object.entries(renderBundles())) {
        const files: Record<string, string> = {};
        for (const f of buildSite(bundle).files) {
            files[f.path] = sha256Hex(f.content);
        }
        out[`render/${name}.json`] = JSON.stringify({ bundle, files }, null, 2) + '\n';
    }
    return out;
}

export function normalizeVectorFile(): string {
    return JSON.stringify(normalizeCases(), null, 2) + '\n';
}
