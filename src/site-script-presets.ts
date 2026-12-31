/**
 * The presets of "Site scripts": the ten services a site owner most often adds. A preset asks for a few values (each with a pattern
 * that makes it safe to write into the snippet), states the outside hosts it talks to, and renders to the two other kinds of script:
 * an `external` part (a `<script src>`) and/or a `code` part (the vendor's inline snippet, which the build writes to a file).
 * Each snippet is the vendor's documented loader as of December 2026, kept minimal; the values are the only variable part.
 */
export interface SiteScriptPresetValue {
    name: string;
    label: string;
    /** The value must match this regular expression (the whole value). */
    pattern: string;
    example: string;
    required: boolean;
    /** Used when the value is left out. */
    default?: string;
}

export interface SiteScriptPreset {
    id: string;
    label: string;
    description: string;
    values: SiteScriptPresetValue[];
    /** The hosts the preset always talks to. */
    hosts: string[];
    /** The name of a value that is an `https` address whose host is added to the hosts too (a self-hosted Matomo, Umami). */
    hostFrom?: string;
    /** The category the preset is usually put under; the owner decides. */
    suggestedConsent: 'none' | 'analytics' | 'marketing';
    /** The `<script src>` of the preset: `{{name}}` templates, filled by `fillPresetTemplate`. */
    external?: { src: string; attributes: Record<string, string | true> };
    /** The inline snippet of the preset (a template): it becomes the body of the one file `/assets/site.<hash20>.js` of the entry. */
    inline?: string;
}

export type PresetPart = { kind: 'external'; src: string; attributes: Record<string, string | true> } | { kind: 'code'; code: string };

const HOST = '[a-z0-9]([a-z0-9-]{0,61}[a-z0-9])?(\\.[a-z0-9]([a-z0-9-]{0,61}[a-z0-9])?)+';
const ORIGIN = `https://${HOST}(:(?:[1-9][0-9]{0,3}|[1-5][0-9]{4}|6[0-4][0-9]{3}|65[0-4][0-9]{2}|655[0-2][0-9]|6553[0-5]))?`;

/**
 * The rule that turns a template into text, the same in every language: every `{{name}}` is replaced, in one left-to-right pass, by the
 * value of `name` (a value that passed its pattern, or its default); the replaced text is not read again. A template holds no other `{{`.
 */
export function fillPresetTemplate(template: string, values: Record<string, string>): string {
    return template.replace(/\{\{([A-Za-z]+)\}\}/g, (_m, name: string) => values[name] ?? '');
}

const impls: SiteScriptPreset[] = [
    {
        id: 'ga4',
        label: 'Google Analytics 4',
        description: 'Page views and events with Google Analytics (gtag.js).',
        values: [{ name: 'measurementId', label: 'Measurement ID', pattern: '^G-[A-Z0-9]{4,14}$', example: 'G-ABC123DEF4', required: true }],
        hosts: ['www.googletagmanager.com', 'www.google-analytics.com', 'analytics.google.com', 'region1.google-analytics.com'],
        suggestedConsent: 'analytics',
        external: { src: 'https://www.googletagmanager.com/gtag/js?id={{measurementId}}', attributes: { async: true } },
        inline: `window.dataLayer=window.dataLayer||[];function gtag(){dataLayer.push(arguments);}gtag('js',new Date());gtag('config','{{measurementId}}');\n`,
    },
    {
        id: 'gtm',
        label: 'Google Tag Manager',
        description: 'The container loader of Google Tag Manager (without the noscript frame).',
        values: [{ name: 'containerId', label: 'Container ID', pattern: '^GTM-[A-Z0-9]{4,10}$', example: 'GTM-ABC1234', required: true }],
        hosts: ['www.googletagmanager.com', 'www.google-analytics.com', 'analytics.google.com', 'region1.google-analytics.com'],
        suggestedConsent: 'analytics',
        inline: `(function(w,d,s,l,i){w[l]=w[l]||[];w[l].push({'gtm.start':new Date().getTime(),event:'gtm.js'});var f=d.getElementsByTagName(s)[0],j=d.createElement(s),dl=l!='dataLayer'?'&l='+l:'';j.async=true;j.src='https://www.googletagmanager.com/gtm.js?id='+i+dl;f.parentNode.insertBefore(j,f);})(window,document,'script','dataLayer','{{containerId}}');\n`,
    },
    {
        id: 'plausible',
        label: 'Plausible',
        description: 'Privacy-friendly analytics, no cookies.',
        values: [{ name: 'domain', label: 'Site domain', pattern: `^${HOST}$`, example: 'example.com', required: true }],
        hosts: ['plausible.io'],
        suggestedConsent: 'none',
        external: { src: 'https://plausible.io/js/script.js', attributes: { defer: true, 'data-domain': '{{domain}}' } },
    },
    {
        id: 'matomo',
        label: 'Matomo',
        description: 'Matomo, on your own server or on Matomo Cloud.',
        values: [
            { name: 'url', label: 'Matomo address', pattern: `^${ORIGIN}(/[A-Za-z0-9._~-]+)*/?$`, example: 'https://analytics.example.com/', required: true },
            { name: 'siteId', label: 'Site ID', pattern: '^[0-9]{1,9}$', example: '1', required: true },
        ],
        hosts: [],
        hostFrom: 'url',
        suggestedConsent: 'analytics',
        inline: `var _paq=window._paq=window._paq||[];_paq.push(['trackPageView']);_paq.push(['enableLinkTracking']);(function(){var u='{{url}}';if(u.charAt(u.length-1)!=='/')u+='/';_paq.push(['setTrackerUrl',u+'matomo.php']);_paq.push(['setSiteId','{{siteId}}']);var d=document,g=d.createElement('script'),s=d.getElementsByTagName('script')[0];g.async=true;g.src=u+'matomo.js';s.parentNode.insertBefore(g,s);})();\n`,
    },
    {
        id: 'umami',
        label: 'Umami',
        description: 'Umami analytics, on Umami Cloud or your own server.',
        values: [
            { name: 'websiteId', label: 'Website ID', pattern: '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$', example: '9f3b1c2e-1a2b-4c3d-8e9f-0a1b2c3d4e5f', required: true },
            { name: 'scriptUrl', label: 'Script address', pattern: `^${ORIGIN}(/[A-Za-z0-9._~-]+)*\\.js$`, example: 'https://cloud.umami.is/script.js', required: false, default: 'https://cloud.umami.is/script.js' },
        ],
        hosts: [],
        hostFrom: 'scriptUrl',
        suggestedConsent: 'none',
        external: { src: '{{scriptUrl}}', attributes: { defer: true, 'data-website-id': '{{websiteId}}' } },
    },
    {
        id: 'fathom',
        label: 'Fathom',
        description: 'Privacy-friendly analytics, no cookies.',
        values: [{ name: 'siteId', label: 'Site ID', pattern: '^[A-Z]{4,12}$', example: 'ABCDEFGH', required: true }],
        hosts: ['cdn.usefathom.com'],
        suggestedConsent: 'none',
        external: { src: 'https://cdn.usefathom.com/script.js', attributes: { defer: true, 'data-site': '{{siteId}}' } },
    },
    {
        id: 'clarity',
        label: 'Microsoft Clarity',
        description: 'Session recordings and heatmaps.',
        values: [{ name: 'projectId', label: 'Project ID', pattern: '^[a-z0-9]{8,12}$', example: 'abcdefghij', required: true }],
        hosts: ['www.clarity.ms', 'c.clarity.ms'],
        suggestedConsent: 'analytics',
        inline: `(function(c,l,a,r,i,t,y){c[a]=c[a]||function(){(c[a].q=c[a].q||[]).push(arguments)};t=l.createElement(r);t.async=1;t.src="https://www.clarity.ms/tag/"+i;y=l.getElementsByTagName(r)[0];y.parentNode.insertBefore(t,y);})(window,document,"clarity","script","{{projectId}}");\n`,
    },
    {
        id: 'meta-pixel',
        label: 'Meta Pixel',
        description: 'The Meta (Facebook) pixel: page views.',
        values: [{ name: 'pixelId', label: 'Pixel ID', pattern: '^[0-9]{8,20}$', example: '123456789012345', required: true }],
        hosts: ['connect.facebook.net', 'www.facebook.com'],
        suggestedConsent: 'marketing',
        inline: `!function(f,b,e,v,n,t,s){if(f.fbq)return;n=f.fbq=function(){n.callMethod?n.callMethod.apply(n,arguments):n.queue.push(arguments)};if(!f._fbq)f._fbq=n;n.push=n;n.loaded=!0;n.version='2.0';n.queue=[];t=b.createElement(e);t.async=!0;t.src=v;s=b.getElementsByTagName(e)[0];s.parentNode.insertBefore(t,s)}(window,document,'script','https://connect.facebook.net/en_US/fbevents.js');fbq('init','{{pixelId}}');fbq('track','PageView');\n`,
    },
    {
        id: 'hotjar',
        label: 'Hotjar',
        description: 'Heatmaps and recordings.',
        values: [{ name: 'siteId', label: 'Site ID', pattern: '^[0-9]{4,10}$', example: '1234567', required: true }],
        hosts: ['static.hotjar.com', 'script.hotjar.com', 'vars.hotjar.com', 'in.hotjar.com'],
        suggestedConsent: 'analytics',
        inline: `(function(h,o,t,j,a,r){h.hj=h.hj||function(){(h.hj.q=h.hj.q||[]).push(arguments)};h._hjSettings={hjid:{{siteId}},hjsv:6};a=o.getElementsByTagName('head')[0];r=o.createElement('script');r.async=1;r.src=t+h._hjSettings.hjid+j+h._hjSettings.hjsv;a.appendChild(r);})(window,document,'https://static.hotjar.com/c/hotjar-','.js?sv=');\n`,
    },
    {
        id: 'cloudflare',
        label: 'Cloudflare Web Analytics',
        description: "Cloudflare's beacon, no cookies.",
        values: [{ name: 'token', label: 'Token', pattern: '^[0-9a-f]{32}$', example: '0123456789abcdef0123456789abcdef', required: true }],
        hosts: ['static.cloudflareinsights.com', 'cloudflareinsights.com'],
        suggestedConsent: 'none',
        external: { src: 'https://static.cloudflareinsights.com/beacon.min.js', attributes: { defer: true, 'data-cf-beacon': '{"token":"{{token}}"}' } },
    },
];

/** The catalogue of presets, with their templates (see `fillPresetTemplate`). */
export const siteScriptPresets: SiteScriptPreset[] = impls;

/** Whether `value` is a good value of the preset's field. */
export function presetValueOk(field: SiteScriptPresetValue, value: string): boolean {
    return new RegExp(field.pattern).test(value);
}

/** The values with the defaults filled in. Assumes they are valid (see `validateSiteScripts`). */
export function presetValues(preset: SiteScriptPreset, given: Record<string, string> | undefined): Record<string, string> {
    const out: Record<string, string> = {};
    for (const f of preset.values) {
        const v = given && Object.prototype.hasOwnProperty.call(given, f.name) ? given[f.name] : undefined;
        if (typeof v === 'string' && v !== '') {
            out[f.name] = v;
        } else if (f.default !== undefined) {
            out[f.name] = f.default;
        }
    }
    return out;
}

/** What the preset writes: the external part, then the inline part (the body of the entry's one file). */
export function renderPreset(id: string, given: Record<string, string>): PresetPart[] {
    const p = impls.find((x) => x.id === id);
    if (!p) {
        return [];
    }
    const values = presetValues(p, given);
    const out: PresetPart[] = [];
    if (p.external) {
        const attributes: Record<string, string | true> = {};
        for (const [k, v] of Object.entries(p.external.attributes)) {
            attributes[k] = v === true ? true : fillPresetTemplate(v, values);
        }
        out.push({ kind: 'external', src: fillPresetTemplate(p.external.src, values), attributes });
    }
    if (p.inline) {
        out.push({ kind: 'code', code: fillPresetTemplate(p.inline, values) });
    }
    return out;
}

/** The hosts a preset with these values talks to. */
export function presetHosts(id: string, values: Record<string, string>): string[] {
    const p = impls.find((x) => x.id === id);
    if (!p) {
        return [];
    }
    const hosts = [...p.hosts];
    const v = p.hostFrom ? presetValues(p, values)[p.hostFrom] : undefined;
    if (v) {
        hosts.push(new URL(v).host);
    }
    return hosts;
}
