import { defineConfig } from 'tsup';

export default defineConfig([
    {
        entry: { index: 'src/index.ts' },
        format: ['cjs', 'esm'],
        dts: true,
        clean: true,
        target: 'es2020',
        platform: 'neutral',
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
