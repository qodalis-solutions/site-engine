import { defineConfig } from 'tsup';

export default defineConfig([
    {
        entry: { index: 'src/index.ts' },
        format: ['cjs', 'esm'],
        dts: true,
        // Never clean here: the three builds run in parallel and a clean (which
        // also removes every .d.ts in dist when dts is on) would delete the
        // declarations of a build that finished first. `npm run clean` runs once
        // before tsup (see the build script).
        clean: false,
        target: 'es2020',
        platform: 'neutral',
        outExtension: ({ format }) => ({ js: format === 'esm' ? '.mjs' : '.js' }),
    },
    {
        entry: { zip: 'src/node.ts' },
        format: ['cjs', 'esm'],
        dts: true,
        target: 'node20',
        platform: 'node',
        outExtension: ({ format }) => ({ js: format === 'esm' ? '.mjs' : '.js' }),
    },
    {
        entry: { themes: 'src/themes.ts' },
        format: ['cjs', 'esm'],
        dts: true,
        shims: true,
        target: 'node20',
        platform: 'node',
        outExtension: ({ format }) => ({ js: format === 'esm' ? '.mjs' : '.js' }),
    },
    {
        entry: { bin: 'src/bin.ts' },
        format: ['cjs'],
        platform: 'node',
        target: 'node20',
        banner: { js: '#!/usr/bin/env node' },
    },
]);
