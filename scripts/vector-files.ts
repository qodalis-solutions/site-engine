// The exact text of every vector file (also used by the test that checks they are up to date).
import { buildSite } from '../src/site';
import { sha256Hex } from '../src/sha256';
import { renderBundles } from './fixtures';
import { dateCases, markdownCases, numberCases, queryCases, segmentCases } from './data-cases';
import { templateFiles } from './template-cases';
import { normalizeCases } from './normalize-cases';
import { warningsCases } from './warnings-cases';
import { partsCases } from './parts-cases';
import { themeCases } from './theme-cases';
import { validationCases } from './validation-cases';
import { textBindingCases, textsBuildCases, textsValidationCases } from './site-texts-cases';
import { actionLinkCases, actionsBuildCases, actionsValidationCases } from './site-actions-cases';
import { presetCases, scriptsBuildCases, scriptsValidationCases } from './site-scripts-cases';
import { blockMarkupCases, buildCase, packCases, svgCases, zipCases } from './site-theme-security-cases';
import { cssCases, exampleFiles, packageCases, scriptFormCases, templateCheckCases, templateRenderCases } from './site-theme-cases';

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

export function warningsVectorFile(): string {
    return JSON.stringify(warningsCases(), null, 2) + '\n';
}

export function partsVectorFile(): string {
    return JSON.stringify(partsCases(), null, 2) + '\n';
}

export function themeVectorFile(): string {
    return JSON.stringify(themeCases(), null, 2) + '\n';
}

export function normalizeVectorFile(): string {
    return JSON.stringify(normalizeCases(), null, 2) + '\n';
}

/** `{ 'data/query.json': text, ..., 'markdown-lite.json': text, 'template/<name>.json': text }` */
export function dataVectorFiles(): Record<string, string> {
    const json = (v: unknown): string => JSON.stringify(v, null, 2) + '\n';
    const out: Record<string, string> = {
        'data/query.json': json(queryCases()),
        'data/numbers.json': json(numberCases()),
        'data/dates.json': json(dateCases()),
        'data/segments.json': json(segmentCases()),
        'markdown-lite.json': json(markdownCases()),
    };
    for (const [name, cases] of Object.entries(templateFiles())) {
        out[`template/${name}.json`] = json(cases);
    }
    return out;
}

/** `{ 'site-theme/packages.json': text, ... }`: theme packages, templates, stylesheets and script forms (see the README, "Site themes"). */
export function siteThemeVectorFiles(): Record<string, string> {
    const json = (v: unknown): string => JSON.stringify(v, null, 2) + '\n';
    return {
        'site-theme/packages.json': json({ base: exampleFiles(), cases: packageCases() }),
        'site-theme/template-check.json': json(templateCheckCases()),
        'site-theme/template-render.json': json(templateRenderCases()),
        'site-theme/css.json': json(cssCases()),
        'site-theme/script-forms.json': json(scriptFormCases()),
        'site-theme/svg.json': json(svgCases()),
        'site-theme/packs.json': json(packCases()),
        'site-theme/zip.json': json(zipCases()),
        'site-theme/block-markup.json': json(blockMarkupCases()),
        'site-texts/validation.json': json(textsValidationCases()),
        'site-texts/bindings.json': json(textBindingCases()),
        'site-texts/build.json': json(textsBuildCases()),
        'site-actions/validation.json': json(actionsValidationCases()),
        'site-actions/links.json': json(actionLinkCases().map((c) => ({ ...c, errors: c.errors }))),
        'site-actions/build.json': json(actionsBuildCases()),
        'site-scripts/validation.json': json(scriptsValidationCases()),
        'site-scripts/presets.json': json(presetCases()),
        'site-scripts/build.json': json(scriptsBuildCases()),
        'site-theme/build.json': json(buildCase()),
    };
}
