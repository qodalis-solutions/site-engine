// The Node-only entry `@qodalis/site-engine/themes`: the themes that ship inside this package (`themes/<id>/`, each a theme package
// folder that `theme check` accepts), so a server can bundle them without a sibling checkout. `_example`, the test fixture, is not shipped.
import { existsSync, readFileSync, readdirSync } from 'node:fs';
import { join, resolve } from 'node:path';

export interface BundledTheme {
    id: string;
    version: string;
    /** Absolute folder of the theme package (read it with `readThemePackage`, or zip it with `writeThemeZip` of `/zip`). */
    dir: string;
}

// dist/themes.js and dist/themes.mjs sit next to the package's `themes/` folder's parent
const ROOT = resolve(__dirname, '..', 'themes');
const ID = /^[a-z][a-z0-9-]{0,31}$/;

/** The bundled themes, sorted by id. */
export function listBundledThemes(): BundledTheme[] {
    if (!existsSync(ROOT)) {
        return [];
    }
    const out: BundledTheme[] = [];
    for (const name of readdirSync(ROOT).sort()) {
        const file = join(ROOT, name, 'theme.json');
        if (!ID.test(name) || !existsSync(file)) {
            continue;
        }
        const m = JSON.parse(readFileSync(file, 'utf8')) as { id?: unknown; version?: unknown };
        out.push({ id: typeof m.id === 'string' ? m.id : name, version: typeof m.version === 'string' ? m.version : '', dir: join(ROOT, name) });
    }
    return out;
}

/** The folder of a bundled theme, or null when there is none with this id. */
export function bundledThemeDir(id: string): string | null {
    return listBundledThemes().find((t) => t.id === id)?.dir ?? null;
}
