import { ENGINE_VERSION } from './version';
import { defaultTheme } from './theme';
import { themePresets } from './presets';
import type { ThemeManifest } from './types';

/**
 * The built-in theme `base`: the look the engine has always had. It has no files; a bundle without `theme` is on `base`.
 * Its eight presets are its colour schemes. A package cannot take the id `base`.
 */
export const baseTheme: ThemeManifest = {
    api: 1,
    id: 'base',
    name: 'Base',
    version: ENGINE_VERSION,
    author: 'Qodalis Solutions',
    description: 'The built-in look of the site builder: clean and neutral, with eight colour schemes.',
    engine: '>=3.1.0',
    tokens: defaultTheme,
    schemes: themePresets.map((p) => ({ id: p.id, name: p.name, tokens: p.theme })),
};
