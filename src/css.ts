import { safeAssetUrl } from './html';
import { bgiClass, ON_DARK, ON_PRIMARY, styleCss } from './styles';
import { compileTheme } from './theme';
import type { BundleMedia, ThemeTokens } from './types';

const BASE = `*,*::before,*::after{box-sizing:border-box}
:root{--qs-gutter:clamp(1rem,4vw,2rem);--qs-d:var(--qs-density,1);--qs-y-sm:calc(1.25rem*var(--qs-scale)*var(--qs-d));--qs-y-md:calc(clamp(1.75rem,4vw,2.75rem)*var(--qs-scale)*var(--qs-d));--qs-y-lg:calc(clamp(2.5rem,6vw,4.5rem)*var(--qs-scale)*var(--qs-d));--qs-y-xl:calc(clamp(3.5rem,9vw,7rem)*var(--qs-scale)*var(--qs-d));--qs-shadow:var(--qs-shadow-md);--qs-s-xs:calc(.25rem*var(--qs-d));--qs-s-sm:calc(.75rem*var(--qs-d));--qs-s-md:calc(1.5rem*var(--qs-d));--qs-s-lg:calc(clamp(2rem,5vw,3.25rem)*var(--qs-d));--qs-s-xl:calc(clamp(3rem,8vw,5.5rem)*var(--qs-d));--qs-s-2xl:calc(clamp(4rem,12vw,8rem)*var(--qs-d))}
html{-webkit-text-size-adjust:100%;text-size-adjust:100%;scroll-behavior:smooth}
body{margin:0;overflow-wrap:anywhere;min-height:100vh;display:flex;flex-direction:column;background:var(--qs-bg);color:var(--qs-text);font-family:var(--qs-font-body);font-size:var(--qs-fs);line-height:1.65;-webkit-font-smoothing:antialiased;text-rendering:optimizeLegibility}
.qs-main{flex:1 0 auto;width:100%}
.qs-main-narrow{--qs-container:46rem}
img,svg,video,iframe{max-width:100%}
img{height:auto}
h1,h2,h3,h4{font-family:var(--qs-font-heading);font-weight:var(--qs-heading-weight,700);line-height:1.15;margin:0 0 .5em;letter-spacing:-.02em;text-wrap:balance}
h1{font-size:clamp(2.1rem,1.5rem + 3vw,3.5rem);line-height:1.08;letter-spacing:-.03em}
h2{font-size:clamp(1.6rem,1.25rem + 1.6vw,2.4rem);line-height:1.15}
h3{font-size:1.3rem;line-height:1.25;letter-spacing:-.01em}
h4{font-size:1.1rem;line-height:1.3;letter-spacing:0}
p{margin:0 0 1em}
figure{margin:0}
ul,ol{margin:0 0 1em}
a{color:var(--qs-primary);text-underline-offset:.2em;text-decoration-thickness:1px}
a:hover{text-decoration-thickness:2px}
:focus-visible{outline:3px solid var(--qs-primary);outline-offset:3px;border-radius:calc(var(--qs-radius)*.5)}
::selection{background:var(--qs-primary);color:var(--qs-primary-text)}
.qs-sr{position:absolute;width:1px;height:1px;margin:-1px;padding:0;overflow:hidden;clip:rect(0,0,0,0);white-space:nowrap;border:0}
.qs-skip{position:absolute;left:1rem;top:-5rem;z-index:100;padding:.65rem 1rem;border-radius:var(--qs-radius);background:var(--qs-primary);color:var(--qs-primary-text);font-weight:600;text-decoration:none}
.qs-skip:focus{top:1rem}
.qs-header{position:sticky;top:0;z-index:50;background:var(--qs-bg);border-bottom:1px solid var(--qs-border)}
@supports(backdrop-filter:blur(8px)){.qs-header{background:color-mix(in srgb,var(--qs-bg) 88%,transparent);backdrop-filter:saturate(1.4) blur(10px)}}
.qs-header .qs-top{--qs-b-y:.5rem}
.qs-header>.qs-b{min-height:4rem}
.qs-header .qs-container-block{gap:1rem}
.qs-header .qs-container-block.qs-dir-row{flex-wrap:nowrap}
.qs-header .qs-container-block.qs-dir-row>.qs-nested{flex:0 1 auto}
.qs-header .qs-container-block.qs-dir-row>.qs-logo{margin-right:auto}
.qs-brand{display:inline-flex;align-items:center;gap:.6rem;color:var(--qs-text);font-family:var(--qs-font-heading);font-size:1.2rem;font-weight:700;letter-spacing:-.01em;text-decoration:none}
.qs-brand img{display:block;width:auto;max-height:2.5rem}
.qs-menu,.qs-sub,.qs-mobile-list,.qs-footer-menu{margin:0;padding:0;list-style:none}
.qs-nav-desktop{display:none}
.qs-mobile summary{display:flex;align-items:center;justify-content:center;width:2.75rem;height:2.75rem;border:1px solid var(--qs-border);border-radius:var(--qs-radius);color:var(--qs-text);cursor:pointer;list-style:none}
.qs-mobile summary::-webkit-details-marker{display:none}
.qs-mobile summary:hover{background:var(--qs-surface)}
.qs-mobile[open] summary{background:var(--qs-surface)}
.qs-mobile-panel{position:absolute;left:0;right:0;top:100%;max-height:calc(100vh - 4rem);overflow:auto;padding:.5rem var(--qs-gutter) 1rem;background:var(--qs-bg);border-bottom:1px solid var(--qs-border);box-shadow:var(--qs-shadow)}
.qs-mobile-list a{display:block;padding:.7rem .25rem;color:var(--qs-text);font-weight:500;text-decoration:none;border-bottom:1px solid var(--qs-border)}
.qs-mobile-list .qs-mobile-list a{padding-left:1.25rem;font-weight:400;color:var(--qs-muted)}
.qs-mobile a[aria-current=page],.qs-menu a[aria-current=page],.qs-footer-menu a[aria-current=page]{color:var(--qs-primary);font-weight:600}
.qs-menu{display:flex;align-items:center;gap:.25rem}
.qs-menu a,.qs-menu span{display:block;padding:.5rem .8rem;border-radius:var(--qs-radius);color:var(--qs-text);font-weight:500;text-decoration:none}
.qs-menu a:hover{background:var(--qs-surface)}
.qs-has-sub{position:relative}
.qs-sub{position:absolute;left:0;top:100%;z-index:10;display:none;min-width:12rem;padding:.4rem;background:var(--qs-bg);border:1px solid var(--qs-border);border-radius:var(--qs-radius);box-shadow:var(--qs-shadow)}
.qs-has-sub:hover>.qs-sub,.qs-has-sub:focus-within>.qs-sub{display:block}
.qs-footer{margin-top:auto;border-top:1px solid var(--qs-border);background:var(--qs-surface);color:var(--qs-muted);font-size:.925em}
.qs-footer .qs-top{--qs-b-y:3rem}
.qs-footer .qs-prose strong{color:var(--qs-text);font-size:1.15em}
.qs-footer .qs-container-block{gap:1rem}
.qs-footer .qs-rich-text{--qs-b-y:0}
.qs-footer .qs-prose p{margin:0}
.qs-footer-menu{display:flex;flex-wrap:wrap;gap:.25rem 1.25rem}
.qs-footer-menu a{color:var(--qs-text);text-decoration:none}
.qs-footer-menu a:hover{text-decoration:underline}
.qs-btn{display:inline-flex;align-items:center;justify-content:center;gap:.5rem;padding:.75rem 1.4rem;border:2px solid transparent;border-radius:var(--qs-btn-radius,var(--qs-radius));font:inherit;font-weight:600;line-height:1.2;text-decoration:none;cursor:pointer;transition:background-color .15s,color .15s,border-color .15s,box-shadow .15s}
.qs-btn-primary{background:var(--qs-btn-bg);color:var(--qs-btn-fg);border-color:var(--qs-btn-border)}
.qs-btn:active{transform:translateY(1px)}
.qs-btn-primary:hover{background:var(--qs-btn-hover-bg);color:var(--qs-btn-hover-fg);border-color:var(--qs-btn-hover-border)}
.qs-btn-secondary{background:transparent;color:var(--qs-text);border-color:var(--qs-border)}
.qs-btn-secondary:hover{color:var(--qs-primary);border-color:var(--qs-primary)}
.qs-on-primary{color:var(--qs-primary-text);${ON_PRIMARY}}
.qs-on-dark{color:#fff;${ON_DARK}}
.qs-top{padding-inline:max(var(--qs-gutter),calc((100% - var(--qs-container))/2));padding-block:var(--qs-b-y,var(--qs-y-md))}
.qs-nested{padding:0}
.qs-actions{display:flex;flex-wrap:wrap;gap:.75rem;margin-top:1.5rem}
.qs-hp{position:absolute;left:-10000px;width:1px;height:1px;overflow:hidden}
form.qs-action{display:inline-flex;margin:0;padding:0;border:0;vertical-align:middle}
.qs-plan-action form.qs-action,.qs-form-el form.qs-action{display:flex;width:100%}
.qs-action-msg{flex:0 1 auto;max-width:100%;align-self:center;margin-inline-start:.5rem;font-size:.95em;line-height:1.4;overflow-wrap:anywhere;color:var(--qs-muted)}
.qs-action-ok{color:var(--qs-text);border-inline-start:3px solid #2e9b57;padding-inline-start:.6rem}
.qs-action-fail{color:var(--qs-text);border-inline-start:3px solid #c93b3b;padding-inline-start:.6rem}
.qs-btn[aria-busy=true]{opacity:.7;cursor:progress}
.qs-btn:disabled{opacity:.55;cursor:not-allowed}
.qs-btn:disabled:active{transform:none}
.qs-btn[aria-busy=true]:disabled{opacity:.7;cursor:progress}
.qs-prose>:first-child{margin-top:0}
.qs-prose>:last-child{margin-bottom:0}
.qs-prose h2,.qs-prose h3,.qs-prose h4{margin-top:1.6em}
.qs-prose ul,.qs-prose ol{padding-left:1.4em}
.qs-prose li+li{margin-top:.3em}
.qs-prose blockquote{margin:1.25em 0;padding:.2em 1.1em;border-left:4px solid var(--qs-primary);color:var(--qs-muted)}
.qs-prose code{padding:.1em .35em;border-radius:4px;background:var(--qs-surface);font-family:ui-monospace,SFMono-Regular,Menlo,Consolas,monospace;font-size:.9em}
.qs-prose pre{overflow:auto;margin:1.25em 0;padding:1rem;border-radius:var(--qs-radius);background:var(--qs-surface)}
.qs-prose pre code{padding:0;background:none}
.qs-prose table{overflow-wrap:normal;display:block;width:100%;overflow-x:auto;border-collapse:collapse;margin:1.25em 0}
.qs-prose th,.qs-prose td{padding:.5rem .75rem;border:1px solid var(--qs-border);text-align:left}
.qs-prose th{background:var(--qs-surface)}
.qs-prose hr{margin:2em 0;border:0;border-top:1px solid var(--qs-border)}
.qs-grid{display:grid;gap:1.25rem;grid-template-columns:minmax(0,1fr);margin:0;padding:0;list-style:none}
.qs-grid.qs-g1{max-width:32rem;margin-inline:auto}
.qs-sec-head{max-width:46rem;margin:0 auto 2rem;text-align:center}
.qs-sec-head>:last-child,.qs-sec-text>:last-child{margin-bottom:0}
.qs-sec-text{color:var(--qs-muted)}
.qs-ta-center{text-align:center}
.qs-notfound{text-align:center;--qs-b-y:var(--qs-y-xl)}
@media(min-width:641px){.qs-g2,.qs-g3,.qs-g4{grid-template-columns:repeat(2,minmax(0,1fr))}}
@media(min-width:641px) and (max-width:1024px){.qs-g3>:last-child:nth-child(odd){grid-column:1/-1;width:calc(50% - .625rem);justify-self:center}}
@media(min-width:1025px){.qs-g3{grid-template-columns:repeat(3,minmax(0,1fr))}.qs-g4{grid-template-columns:repeat(4,minmax(0,1fr))}.qs-nav-desktop{display:block}.qs-mobile{display:none}}
@media(max-width:640px){.qs-hide-mobile{display:none!important}}
@media(min-width:641px) and (max-width:1024px){.qs-hide-tablet{display:none!important}}
@media(min-width:1025px){.qs-hide-desktop{display:none!important}}
@media(prefers-reduced-motion:reduce){html{scroll-behavior:auto}*,*::before,*::after{animation-duration:.01ms!important;animation-iteration-count:1!important;transition-duration:.01ms!important;scroll-behavior:auto!important}}
@media print{.qs-header,.qs-footer,.qs-skip,.qs-consent{display:none}}
:where(.qs-consent){position:fixed;z-index:2147483000;left:50%;bottom:1rem;transform:translateX(-50%);box-sizing:border-box;width:min(720px,calc(100% - 2rem));display:flex;flex-wrap:wrap;align-items:center;gap:.75rem 1.25rem;padding:1rem 1.25rem;background:var(--qs-surface);color:var(--qs-text);border:1px solid var(--qs-border);border-radius:calc(var(--qs-radius)*1.4);box-shadow:var(--qs-shadow-lg,var(--qs-shadow));font-family:var(--qs-font-body);font-size:.925rem;line-height:1.5;animation:qs-consent-in .25s ease-out}
:where(.qs-consent-text){flex:1 1 20rem;margin:0}
:where(.qs-consent-actions){display:flex;flex-wrap:wrap;gap:.5rem}
:where(.qs-consent-accept,.qs-consent-reject){padding:.55rem 1.1rem;border:2px solid transparent;border-radius:var(--qs-btn-radius,var(--qs-radius));font:inherit;font-weight:600;line-height:1.2;cursor:pointer}
:where(.qs-consent-accept){background:var(--qs-btn-bg);color:var(--qs-btn-fg);border-color:var(--qs-btn-border)}
:where(.qs-consent-accept:hover){background:var(--qs-btn-hover-bg);color:var(--qs-btn-hover-fg);border-color:var(--qs-btn-hover-border)}
:where(.qs-consent-reject){background:transparent;color:var(--qs-text);border-color:var(--qs-border)}
:where(.qs-consent-reject:hover){color:var(--qs-primary);border-color:var(--qs-primary)}
@keyframes qs-consent-in{from{opacity:0;transform:translate(-50%,.75rem)}to{opacity:1;transform:translate(-50%,0)}}
@media(max-width:640px){:where(.qs-consent){flex-direction:column;align-items:stretch;bottom:.5rem}:where(.qs-consent-actions){flex-direction:column}:where(.qs-consent-accept,.qs-consent-reject){width:100%}}
@media(prefers-reduced-motion:reduce){:where(.qs-consent){animation:none}}
`;

const BLOCKS: Record<string, string> = {
    section: `.qs-section{position:relative}
.qs-bg-surface{background:var(--qs-surface)}
.qs-bg-primary{background:var(--qs-brand);color:var(--qs-primary-text);${ON_PRIMARY}}
.qs-pad-none{padding-block:0}
.qs-pad-small{padding-block:var(--qs-y-sm)}
.qs-pad-medium{padding-block:var(--qs-y-lg)}
.qs-pad-large{padding-block:var(--qs-y-xl)}
.qs-section-inner{max-width:calc(var(--qs-container) + 2*var(--qs-gutter));margin-inline:auto;padding-inline:var(--qs-gutter)}
.qs-section-inner.qs-w-wide{max-width:calc(var(--qs-container)*1.2 + 2*var(--qs-gutter))}
.qs-section-inner.qs-w-full{max-width:none;padding-inline:0}
:where(.qs-section-inner>.qs-b+.qs-b){margin-top:var(--qs-y-md)}
`,
    placeholder: `.qs-placeholder{--qs-b-y:var(--qs-y-sm);padding:1rem;border:2px dashed var(--qs-field-border);border-radius:var(--qs-radius);background:var(--qs-surface);color:var(--qs-muted);font-size:.9rem;text-align:center}
`,
    'data-list': `.qs-dl-heading{margin-bottom:1rem}
.qs-dl{margin:0;padding:0;list-style:none}
.qs-dl-cards{display:grid;grid-template-columns:minmax(0,1fr);gap:1.25rem}
@media(min-width:641px){.qs-dl-cards{grid-template-columns:repeat(2,minmax(0,1fr))}}
@media(min-width:1025px){.qs-dl-cards{grid-template-columns:repeat(3,minmax(0,1fr))}}
.qs-dl-cards .qs-dl-item{display:flex;flex-direction:column;min-width:0;overflow:hidden;border:1px solid var(--qs-border);border-radius:calc(var(--qs-radius)*1.4);background:var(--qs-bg)}
.qs-dl-media img{display:block;width:100%;aspect-ratio:16/9;object-fit:cover}
.qs-dl-body{min-width:0;padding:1rem 1.15rem 1.25rem}
.qs-dl-list .qs-dl-item{display:flex;gap:1rem;padding:1rem 0;border-bottom:1px solid var(--qs-border)}
.qs-dl-list .qs-dl-media{flex:none;width:5rem}
.qs-dl-list .qs-dl-media img{aspect-ratio:1;border-radius:var(--qs-radius)}
.qs-dl-list .qs-dl-body{flex:1;padding:0}
.qs-dl-title{margin:0 0 .4rem;font-size:1.25rem}
.qs-dl-link{color:inherit;text-decoration:none}
.qs-dl-link:hover{color:var(--qs-primary);text-decoration:underline}
.qs-dl-date{margin:0 0 .25rem;color:var(--qs-muted);font-size:.875rem}
.qs-dl-text{color:var(--qs-muted)}
.qs-dl-text>:last-child{margin-bottom:0}
.qs-dl-empty,.qs-data-unavailable{padding:1rem;border:1px dashed var(--qs-border);border-radius:var(--qs-radius);color:var(--qs-muted)}
.qs-dl-scroll{overflow-x:auto;-webkit-overflow-scrolling:touch}
.qs-dl-table{width:100%;border-collapse:collapse;font-size:.95em}
.qs-dl-table th,.qs-dl-table td{padding:.65rem .8rem;text-align:left;vertical-align:top;border-bottom:1px solid var(--qs-border);overflow-wrap:normal}
.qs-dl-table th{white-space:nowrap;background:var(--qs-surface)}
.qs-dl-thumb{display:block;width:3rem;height:3rem;object-fit:cover;border-radius:var(--qs-radius)}
.qs-pager{display:flex;flex-wrap:wrap;align-items:center;justify-content:space-between;gap:.75rem;margin-top:1.5rem}
.qs-pager-info{color:var(--qs-muted)}
.qs-pager-link{display:inline-block;padding:.5rem 1rem;border:1px solid var(--qs-border);border-radius:var(--qs-radius);color:var(--qs-text);font-weight:600;text-decoration:none}
.qs-pager-link:hover{border-color:var(--qs-primary);color:var(--qs-primary)}
`,
    'data-text': `.qs-data-text{--qs-b-y:var(--qs-y-sm)}
`,
    'data-image': `.qs-data-image{--qs-b-y:var(--qs-y-sm)}
:where(.qs-data-image){margin:0}
.qs-di-img{display:block;max-width:100%;height:auto;margin-inline:auto;border-radius:var(--qs-radius)}
`,
    columns: `.qs-columns{--qs-b-y:0;display:grid;grid-template-columns:minmax(0,1fr);gap:1.5rem}
.qs-columns.qs-gap-small{gap:.75rem}
.qs-columns.qs-gap-large{gap:3rem}
.qs-columns.qs-align-center{align-items:center}
:where(.qs-col>.qs-b+.qs-b){margin-top:var(--qs-y-sm)}
@media(min-width:641px){.qs-stack-mobile.qs-n2,.qs-stack-mobile.qs-n3,.qs-stack-mobile.qs-n4{grid-template-columns:repeat(var(--qs-cols,2),minmax(0,1fr))}.qs-stack-mobile.qs-n3{--qs-cols:3}.qs-stack-mobile.qs-n4{--qs-cols:4}}
@media(min-width:1025px){.qs-stack-tablet.qs-n2{grid-template-columns:repeat(2,minmax(0,1fr))}.qs-stack-tablet.qs-n3{grid-template-columns:repeat(3,minmax(0,1fr))}.qs-stack-tablet.qs-n4{grid-template-columns:repeat(4,minmax(0,1fr))}}
`,
    spacer: `.qs-spacer{--qs-b-y:0;display:flex;align-items:center;height:var(--qs-sp,2rem)}
.qs-sp-small{--qs-sp:calc(1rem*var(--qs-scale))}
.qs-sp-medium{--qs-sp:calc(2.5rem*var(--qs-scale))}
.qs-sp-large{--qs-sp:calc(5rem*var(--qs-scale))}
.qs-hr{width:100%;margin:0;border:0;border-top:1px solid var(--qs-border)}
`,
    hero: `.qs-hero{--qs-b-y:0;position:relative;isolation:isolate;overflow:hidden;background:linear-gradient(180deg,var(--qs-primary-soft),var(--qs-bg))}
.qs-hero-inner{display:grid;gap:2rem;align-items:center;padding-block:var(--qs-y-xl)}
.qs-hero.qs-nested .qs-hero-inner{padding-block:var(--qs-y-md)}
.qs-hero-centered .qs-hero-inner{justify-items:center;text-align:center}
.qs-hero-copy{max-width:46rem}
.qs-hero-title{margin-bottom:.4em;font-size:clamp(2.2rem,1.4rem + 4vw,4rem);line-height:1.1}
.qs-eyebrow{margin-bottom:.8rem;color:var(--qs-primary);font-size:.8rem;font-weight:700;letter-spacing:.12em;text-transform:uppercase}
.qs-hero-text{color:var(--qs-muted);font-size:1.15rem}
.qs-hero-centered .qs-actions{justify-content:center}
.qs-hero-media img{display:block;width:100%;border-radius:calc(var(--qs-radius)*1.6);box-shadow:var(--qs-shadow)}
.qs-hero-bg{position:absolute;inset:0;z-index:-2;width:100%;height:100%;object-fit:cover}
.qs-hero-scrim{position:absolute;inset:0;z-index:-1;background:linear-gradient(180deg,rgba(8,12,24,.55),rgba(8,12,24,.72))}
.qs-hero-image-background{background:#101420}
.qs-hero-image-background .qs-hero-text,.qs-hero-image-background .qs-eyebrow{color:rgba(255,255,255,.9)}
@media(min-width:1025px){.qs-hero-split .qs-hero-inner{grid-template-columns:minmax(0,1.1fr) minmax(0,.9fr)}}
.qs-hero-flip .qs-hero-media{order:-1}
@media(min-width:1025px){.qs-hero-flip .qs-hero-inner{grid-template-columns:minmax(0,.9fr) minmax(0,1.1fr)}}
.qs-hero-minimal{background:none;border-bottom:1px solid var(--qs-border)}
.qs-hero-minimal .qs-hero-inner{padding-block:var(--qs-y-lg);justify-items:start;text-align:left}
.qs-hero-minimal .qs-hero-title{font-size:clamp(1.9rem,1.3rem + 2.6vw,3rem)}
.qs-hero-minimal .qs-hero-text{font-size:1.05rem}
`,
    richText: `.qs-rich-text{--qs-b-y:var(--qs-y-sm)}
.qs-prose-narrow{max-width:42rem}
.qs-ta-center .qs-prose-narrow{margin-inline:auto}
`,
    image: `.qs-image{--qs-b-y:var(--qs-y-sm)}
:where(.qs-image){margin-block:0}
.qs-image img{display:block;width:100%}
.qs-iw-normal img{max-width:46rem;margin-inline:auto}
.qs-iw-wide img{max-width:100%}
.qs-rounded img{border-radius:calc(var(--qs-radius)*1.5)}
.qs-iw-full{padding-inline:0}
.qs-image figcaption,.qs-gallery figcaption,.qs-video figcaption{margin-top:.5rem;color:var(--qs-muted);font-size:.9em;text-align:center}
.qs-image-link{display:block}
`,
    gallery: `.qs-gallery{--qs-b-y:var(--qs-y-sm)}
.qs-gallery figure{margin:0}
.qs-gallery img{display:block;width:100%;aspect-ratio:4/3;object-fit:cover;border-radius:var(--qs-radius)}
.qs-v-masonry .qs-grid{display:block;column-count:2;column-gap:1.25rem}
@media(min-width:1025px){.qs-v-masonry .qs-g3{column-count:3}.qs-v-masonry .qs-g4{column-count:4}}
.qs-v-masonry li{break-inside:avoid;margin-bottom:1.25rem}
.qs-v-masonry img{aspect-ratio:auto}
.qs-v-rows .qs-grid{display:flex;flex-wrap:wrap;gap:.75rem}
.qs-v-rows li{flex:1 1 12rem}
.qs-v-rows img{height:14rem;aspect-ratio:auto}
`,
    video: `.qs-video{--qs-b-y:var(--qs-y-sm)}
:where(.qs-video){margin-block:0}
.qs-video-frame{position:relative;max-width:56rem;margin-inline:auto;aspect-ratio:16/9;overflow:hidden;border-radius:calc(var(--qs-radius)*1.5);background:#000}
.qs-video-frame iframe{position:absolute;inset:0;width:100%;height:100%;border:0}
.qs-video-link{text-align:center}
`,
    cards: `.qs-card{display:flex;flex-direction:column;overflow:hidden;border-radius:calc(var(--qs-radius)*1.4);background:var(--qs-bg);transition:box-shadow .2s,transform .2s}
.qs-cards-elevated .qs-card:hover{box-shadow:var(--qs-shadow-lg);transform:translateY(-2px)}
.qs-cards-outlined .qs-card{border:1px solid var(--qs-border)}
.qs-cards-elevated .qs-card{box-shadow:var(--qs-shadow)}
.qs-card-img img{display:block;width:100%;aspect-ratio:16/10;object-fit:cover}
.qs-card-body{padding:1.25rem}
.qs-cards-plain .qs-card-body{padding-inline:0}
.qs-card-title{margin-bottom:.35em;font-size:1.25rem}
.qs-card-title a{color:inherit;text-decoration:none}
.qs-card-title a:hover{color:var(--qs-primary)}
.qs-card-text{color:var(--qs-muted)}
.qs-card-text>:last-child{margin-bottom:0}
.qs-card-body{display:flex;flex:1;flex-direction:column}
.qs-card-link{margin:auto 0 0;padding-top:.75rem;font-weight:600}
.qs-v-horizontal .qs-grid{grid-template-columns:minmax(0,1fr)}
@media(min-width:641px){.qs-v-horizontal .qs-grid{grid-template-columns:repeat(2,minmax(0,1fr))}}
.qs-v-horizontal .qs-card{flex-direction:row}
.qs-v-horizontal .qs-card-img{flex:0 0 38%}
.qs-v-horizontal .qs-card-img img{height:100%;aspect-ratio:auto}
.qs-v-overlay .qs-card{position:relative;min-height:16rem;justify-content:flex-end;background:var(--qs-dark);color:#fff}
.qs-v-overlay .qs-card-img{position:absolute;inset:0}
.qs-v-overlay .qs-card-img img{height:100%;aspect-ratio:auto}
.qs-v-overlay .qs-card-body{position:relative;padding-top:3rem;background:linear-gradient(180deg,transparent,rgba(8,12,24,.88))}
.qs-v-overlay .qs-card-text{color:rgba(255,255,255,.88)}
.qs-v-overlay .qs-card-title a,.qs-v-overlay .qs-card-link a{color:#fff}
`,
    features: `.qs-feature{padding:.25rem 0}
.qs-icon{display:inline-flex;align-items:center;justify-content:center;width:3rem;height:3rem;margin-bottom:1rem;border-radius:calc(var(--qs-radius)*1.2);background:var(--qs-primary-soft);color:var(--qs-primary)}
.qs-svg{width:1.5rem;height:1.5rem}
.qs-feature-title{margin-bottom:.35em;font-size:1.25rem}
.qs-feature-text{color:var(--qs-muted)}
.qs-feature-text>:last-child{margin-bottom:0}
.qs-v-grid .qs-feature{text-align:center}
.qs-v-grid .qs-icon{margin-inline:auto}
.qs-v-list .qs-grid{grid-template-columns:minmax(0,1fr)}
.qs-v-list .qs-feature{display:grid;grid-template-columns:auto 1fr;column-gap:1rem;align-items:start}
.qs-v-list .qs-icon{grid-row:span 2;margin-bottom:0}
.qs-v-list .qs-feature-title,.qs-v-list .qs-feature-text{grid-column:2}
.qs-v-boxed .qs-feature{padding:1.5rem;border:1px solid var(--qs-border);border-radius:calc(var(--qs-radius)*1.4);background:var(--qs-surface)}
`,
    cta: `.qs-cta{--qs-b-y:var(--qs-y-md)}
.qs-cta-inner{max-width:46rem;margin-inline:auto;text-align:center}
.qs-cta-band{--qs-b-y:var(--qs-y-lg);background:var(--qs-brand)}
.qs-cta-card .qs-cta-inner{max-width:52rem;padding:clamp(1.5rem,5vw,3rem);border:1px solid var(--qs-border);border-radius:calc(var(--qs-radius)*1.6);background:var(--qs-surface);box-shadow:var(--qs-shadow)}
.qs-cta-text{margin-top:.5rem;opacity:.92}
.qs-cta-card .qs-cta-text{color:var(--qs-muted);opacity:1}
.qs-cta-text>:last-child{margin-bottom:0}
.qs-cta .qs-actions{justify-content:center}
.qs-v-split .qs-cta-inner{display:grid;gap:1.25rem;align-items:center;max-width:none;text-align:left}
@media(min-width:641px){.qs-v-split .qs-cta-inner{grid-template-columns:1fr auto}}
.qs-v-split .qs-actions{margin-top:0;justify-content:flex-start}
.qs-v-minimal{background:none;color:inherit}
.qs-v-minimal.qs-cta-band{background:none}
.qs-v-minimal .qs-cta-inner{max-width:none;text-align:left;padding-block:1.5rem;border-top:1px solid var(--qs-border);border-bottom:1px solid var(--qs-border)}
.qs-v-minimal .qs-actions{justify-content:flex-start}
`,
    pricing: `.qs-plans{align-items:stretch}
.qs-plan{display:flex;flex-direction:column;padding:1.75rem;border:1px solid var(--qs-border);border-radius:calc(var(--qs-radius)*1.5);background:var(--qs-bg)}
.qs-plan-hl{border-color:var(--qs-primary);box-shadow:0 0 0 2px var(--qs-primary),var(--qs-shadow)}
.qs-plan-name{margin-bottom:.25em;font-size:1.1rem}
.qs-plan-price{margin-bottom:.5rem}
.qs-price{font-family:var(--qs-font-heading);font-size:2.5rem;font-weight:700;letter-spacing:-.02em;line-height:1}
.qs-period{color:var(--qs-muted)}
.qs-plan-desc{color:var(--qs-muted)}
.qs-plan-features{flex:1;margin:1rem 0 1.5rem;padding:0;list-style:none}
.qs-plan-features li{position:relative;padding:.35rem 0 .35rem 1.75rem}
.qs-plan-features li::before{content:"";position:absolute;left:.15rem;top:.85rem;width:.7rem;height:.4rem;border-left:2px solid var(--qs-primary);border-bottom:2px solid var(--qs-primary);transform:rotate(-45deg)}
.qs-plan-action .qs-btn{width:100%}
.qs-plan-desc+.qs-plan-action{margin-top:1rem}
.qs-v-minimal .qs-plan{padding:1.25rem 0;border:0;border-top:1px solid var(--qs-border);border-radius:0;background:none}
.qs-v-minimal .qs-plan-hl{box-shadow:none;border-top:3px solid var(--qs-primary)}
.qs-v-compact .qs-plan{padding:1.1rem 1.25rem}
.qs-v-compact .qs-price{font-size:1.75rem}
.qs-v-compact .qs-plan-features{margin:.5rem 0 1rem;font-size:.95em}
`,
    faq: `.qs-faq-list{max-width:46rem;margin-inline:auto}
.qs-faq-item{border-bottom:1px solid var(--qs-border)}
.qs-faq-item:first-child{border-top:1px solid var(--qs-border)}
.qs-faq-item summary{position:relative;padding:1.1rem 2.5rem 1.1rem 0;font-weight:600;list-style:none;cursor:pointer}
.qs-faq-item summary::-webkit-details-marker{display:none}
.qs-faq-item summary::after{content:"";position:absolute;right:.4rem;top:50%;width:.6rem;height:.6rem;margin-top:-.4rem;border-right:2px solid currentColor;border-bottom:2px solid currentColor;transform:rotate(45deg);transition:transform .2s}
.qs-faq-item[open] summary::after{margin-top:-.15rem;transform:rotate(-135deg)}
.qs-faq-item .qs-prose{padding-bottom:1.25rem;color:var(--qs-muted)}
.qs-v-plain .qs-faq-item summary{pointer-events:none;cursor:default}
.qs-v-plain .qs-faq-item summary::after{display:none}
.qs-v-columns .qs-faq-list{max-width:none;display:grid;gap:0 3rem}
@media(min-width:1025px){.qs-v-columns .qs-faq-list{grid-template-columns:repeat(2,minmax(0,1fr))}}
`,
    testimonials: `.qs-quote{display:flex;flex-direction:column;justify-content:space-between;height:100%;margin:0;padding:1.5rem;border:1px solid var(--qs-border);border-radius:calc(var(--qs-radius)*1.5);background:var(--qs-surface)}
.qs-quote blockquote{margin:0 0 1.25rem;font-size:1.05rem}
.qs-quote blockquote p:last-child{margin-bottom:0}
.qs-quote figcaption{display:flex;align-items:center;gap:.75rem}
.qs-quote-who{display:flex;flex-direction:column;line-height:1.35}
.qs-quote-role{color:var(--qs-muted);font-size:.9em}
.qs-avatar{display:block;width:3rem;height:3rem;border-radius:50%;object-fit:cover}
.qs-v-quote .qs-grid{grid-template-columns:minmax(0,1fr);max-width:46rem;margin-inline:auto}
.qs-v-quote .qs-quote{align-items:center;border:0;background:none;text-align:center}
.qs-v-quote .qs-quote blockquote{font-family:var(--qs-font-heading);font-size:clamp(1.25rem,1rem + 1.2vw,1.75rem);line-height:1.4}
.qs-v-quote .qs-quote figcaption{justify-content:center}
.qs-v-minimal .qs-quote{border:0;border-left:3px solid var(--qs-primary);border-radius:0;background:none}
`,
    logos: `.qs-logo-row{display:flex;flex-wrap:wrap;align-items:center;justify-content:center;gap:1.5rem 3rem;margin:0;padding:0;list-style:none}
.qs-logo-row img{display:block;width:auto;max-width:9rem;max-height:3rem;object-fit:contain}
.qs-logo-row a{display:block}
.qs-gray img{filter:grayscale(1);opacity:.7;transition:filter .2s,opacity .2s}
.qs-gray a:hover img,.qs-gray img:hover{filter:none;opacity:1}
.qs-v-grid .qs-logo-row{display:grid;grid-template-columns:repeat(2,minmax(0,1fr));justify-items:center}
@media(min-width:641px){.qs-v-grid .qs-logo-row{grid-template-columns:repeat(4,minmax(0,1fr))}}
.qs-v-boxed .qs-logo-row li{display:flex;align-items:center;justify-content:center;min-width:9rem;padding:1rem 1.5rem;border:1px solid var(--qs-border);border-radius:calc(var(--qs-radius)*1.2);background:var(--qs-surface)}
`,
    stats: `.qs-stats dl{margin:0}
.qs-stat{display:flex;flex-direction:column-reverse;gap:.25rem;padding:1rem;text-align:center}
.qs-stat dt,.qs-stat dd{margin:0}
.qs-stat-value{font-family:var(--qs-font-heading);font-size:clamp(2rem,1.4rem + 2.4vw,3rem);font-weight:700;letter-spacing:-.02em;line-height:1.1;color:var(--qs-primary)}
.qs-stat-label{color:var(--qs-muted)}
.qs-v-cards .qs-stat{border:1px solid var(--qs-border);border-radius:calc(var(--qs-radius)*1.4);background:var(--qs-surface)}
.qs-v-divided .qs-grid{gap:0}
.qs-v-divided .qs-stat+.qs-stat{border-left:1px solid var(--qs-border)}
@media(max-width:640px){.qs-v-divided .qs-stat+.qs-stat{border-left:0;border-top:1px solid var(--qs-border)}}
`,
    container: `.qs-container-block{--qs-b-y:var(--qs-y-sm);display:flex;flex-direction:column;gap:var(--qs-s-md)}
.qs-container-block.qs-dir-row{flex-direction:row}
.qs-container-block.qs-wrap{flex-wrap:wrap}
.qs-container-block.qs-ai-start{align-items:flex-start}.qs-container-block.qs-ai-center{align-items:center}.qs-container-block.qs-ai-end{align-items:flex-end}.qs-container-block.qs-ai-stretch{align-items:stretch}
.qs-container-block.qs-jc-start{justify-content:flex-start}.qs-container-block.qs-jc-center{justify-content:center}.qs-container-block.qs-jc-between{justify-content:space-between}.qs-container-block.qs-jc-end{justify-content:flex-end}
.qs-container-block>*{min-width:0}
.qs-container-block.qs-dir-row>.qs-nested{flex:1 1 14rem}
@media(max-width:640px){.qs-container-block.qs-dir-row:not(.qs-wrap){flex-direction:column}}
`,
    grid: `.qs-grid-block{--qs-b-y:var(--qs-y-sm);display:grid;gap:var(--qs-s-md);grid-template-columns:repeat(var(--qs-gm,1),minmax(0,1fr))}
.qs-grid-block>*{min-width:0}
.qs-gm-1{--qs-gm:1}.qs-gm-2{--qs-gm:2}
@media(min-width:641px){.qs-grid-block{grid-template-columns:repeat(var(--qs-gt,2),minmax(0,1fr))}.qs-gt-1{--qs-gt:1}.qs-gt-2{--qs-gt:2}.qs-gt-3{--qs-gt:3}.qs-gt-4{--qs-gt:4}}
@media(min-width:1025px){.qs-grid-block{grid-template-columns:repeat(var(--qs-gc,3),minmax(0,1fr))}.qs-gc-1{--qs-gc:1}.qs-gc-2{--qs-gc:2}.qs-gc-3{--qs-gc:3}.qs-gc-4{--qs-gc:4}.qs-gc-5{--qs-gc:5}.qs-gc-6{--qs-gc:6}}
`,
    buttons: `.qs-buttons{--qs-b-y:var(--qs-y-sm)}
.qs-buttons .qs-actions{margin-top:0}
.qs-btns-center .qs-actions{justify-content:center}
.qs-btns-right .qs-actions{justify-content:flex-end}
.qs-btn-link{padding-inline:.25rem;background:none;color:var(--qs-primary);border-color:transparent;text-decoration:underline;text-underline-offset:.25em}
.qs-btn-link:hover{text-decoration-thickness:2px}
`,
    divider: `.qs-divider{--qs-b-y:var(--qs-y-sm)}
.qs-dv-hr{margin:0;border:0;border-top:1px solid var(--qs-border)}
.qs-dv-dashed .qs-dv-hr{border-top-style:dashed}
.qs-dv-dots .qs-dv-hr{border-top:3px dotted var(--qs-field-border)}
.qs-dv-label{display:flex;align-items:center;gap:1rem;margin:0;color:var(--qs-muted);font-size:.9em}
.qs-dv-label::before,.qs-dv-label::after{content:"";flex:1;border-top:1px solid var(--qs-border)}
.qs-dv-dashed .qs-dv-label::before,.qs-dv-dashed .qs-dv-label::after{border-top-style:dashed}
.qs-dv-dots .qs-dv-label::before,.qs-dv-dots .qs-dv-label::after{border-top:3px dotted var(--qs-field-border)}
`,
    iconList: `.qs-il{display:grid;gap:1rem 2rem;margin:0;padding:0;list-style:none}
@media(min-width:641px){.qs-il-c2 .qs-il{grid-template-columns:repeat(2,minmax(0,1fr))}.qs-il-c3 .qs-il{grid-template-columns:repeat(3,minmax(0,1fr))}}
.qs-il-item{display:flex;gap:.9rem;align-items:flex-start}
.qs-il-item .qs-icon{flex:none;width:2.25rem;height:2.25rem;margin:0}
.qs-il-item .qs-svg{width:1.15rem;height:1.15rem}
.qs-il-body{display:flex;flex-direction:column;min-width:0}
.qs-il-text{font-weight:600}
.qs-il-desc{color:var(--qs-muted)}
`,
    quote: `.qs-quote-block{--qs-b-y:var(--qs-y-sm)}
:where(.qs-quote-block){margin-block:0}
.qs-quote-block blockquote{margin:0 0 1rem;font-size:1.2rem;line-height:1.55}
.qs-quote-block blockquote>:last-child{margin-bottom:0}
.qs-quote-block figcaption{display:flex;align-items:center;gap:.75rem;color:var(--qs-muted)}
.qs-quote-block .qs-quote-who strong{color:var(--qs-text)}
.qs-quote-block.qs-v-bar blockquote{padding-left:1.25rem;border-left:4px solid var(--qs-primary)}
.qs-quote-block.qs-v-bar figcaption{padding-left:1.25rem}
.qs-quote-block.qs-v-large{text-align:center}
.qs-quote-block.qs-v-large blockquote{font-family:var(--qs-font-heading);font-size:clamp(1.5rem,1.1rem + 1.8vw,2.25rem);line-height:1.35;letter-spacing:-.01em}
.qs-quote-block.qs-v-large figcaption{justify-content:center}
`,
    table: `.qs-table{--qs-b-y:var(--qs-y-sm)}
:where(.qs-table){margin-block:0}
.qs-tbl-caption{margin-bottom:.5rem;color:var(--qs-muted);font-size:.9em}
.qs-tbl table{margin:0;font-size:.95em}
.qs-tbl-striped tbody tr:nth-child(even){background:var(--qs-surface)}
.qs-tbl-sticky .qs-tbl table{max-height:28rem}
.qs-tbl-sticky th{position:sticky;top:0}
`,
    tabs: `.qs-tabs{--qs-b-y:var(--qs-y-sm);position:relative}
.qs-tab-input{position:absolute;width:1px;height:1px;opacity:0;pointer-events:none}
.qs-tab-list{display:flex;flex-wrap:wrap;gap:.25rem;border-bottom:1px solid var(--qs-border)}
.qs-tab-label{padding:.7rem 1.1rem;margin-bottom:-1px;border-bottom:3px solid transparent;color:var(--qs-muted);font-weight:600;cursor:pointer}
.qs-tab-label:hover{color:var(--qs-text)}
.qs-tab-panel{display:none;margin-top:1rem;padding:1.5rem;border:1px solid var(--qs-border);border-radius:calc(var(--qs-radius)*1.4);background:var(--qs-surface)}
.qs-tab-panel>.qs-prose>:last-child{margin-bottom:0}
.qs-v-pills .qs-tab-list{border-bottom:0;gap:.5rem}
.qs-v-pills .qs-tab-label{margin:0;border:0;border-radius:var(--qs-btn-radius,var(--qs-radius));background:var(--qs-surface)}
.qs-tab-input:nth-of-type(1):checked~.qs-tab-list .qs-tab-label:nth-child(1){color:var(--qs-text);border-bottom-color:var(--qs-primary)}
.qs-tab-input:nth-of-type(1):checked~.qs-tab-panels .qs-tab-panel:nth-child(1){display:block}
.qs-tab-input:nth-of-type(1):focus-visible~.qs-tab-list .qs-tab-label:nth-child(1){outline:3px solid var(--qs-primary);outline-offset:2px}
.qs-v-pills .qs-tab-input:nth-of-type(1):checked~.qs-tab-list .qs-tab-label:nth-child(1){background:var(--qs-primary);color:var(--qs-primary-text)}
.qs-tab-input:nth-of-type(2):checked~.qs-tab-list .qs-tab-label:nth-child(2){color:var(--qs-text);border-bottom-color:var(--qs-primary)}
.qs-tab-input:nth-of-type(2):checked~.qs-tab-panels .qs-tab-panel:nth-child(2){display:block}
.qs-tab-input:nth-of-type(2):focus-visible~.qs-tab-list .qs-tab-label:nth-child(2){outline:3px solid var(--qs-primary);outline-offset:2px}
.qs-v-pills .qs-tab-input:nth-of-type(2):checked~.qs-tab-list .qs-tab-label:nth-child(2){background:var(--qs-primary);color:var(--qs-primary-text)}
.qs-tab-input:nth-of-type(3):checked~.qs-tab-list .qs-tab-label:nth-child(3){color:var(--qs-text);border-bottom-color:var(--qs-primary)}
.qs-tab-input:nth-of-type(3):checked~.qs-tab-panels .qs-tab-panel:nth-child(3){display:block}
.qs-tab-input:nth-of-type(3):focus-visible~.qs-tab-list .qs-tab-label:nth-child(3){outline:3px solid var(--qs-primary);outline-offset:2px}
.qs-v-pills .qs-tab-input:nth-of-type(3):checked~.qs-tab-list .qs-tab-label:nth-child(3){background:var(--qs-primary);color:var(--qs-primary-text)}
.qs-tab-input:nth-of-type(4):checked~.qs-tab-list .qs-tab-label:nth-child(4){color:var(--qs-text);border-bottom-color:var(--qs-primary)}
.qs-tab-input:nth-of-type(4):checked~.qs-tab-panels .qs-tab-panel:nth-child(4){display:block}
.qs-tab-input:nth-of-type(4):focus-visible~.qs-tab-list .qs-tab-label:nth-child(4){outline:3px solid var(--qs-primary);outline-offset:2px}
.qs-v-pills .qs-tab-input:nth-of-type(4):checked~.qs-tab-list .qs-tab-label:nth-child(4){background:var(--qs-primary);color:var(--qs-primary-text)}
.qs-tab-input:nth-of-type(5):checked~.qs-tab-list .qs-tab-label:nth-child(5){color:var(--qs-text);border-bottom-color:var(--qs-primary)}
.qs-tab-input:nth-of-type(5):checked~.qs-tab-panels .qs-tab-panel:nth-child(5){display:block}
.qs-tab-input:nth-of-type(5):focus-visible~.qs-tab-list .qs-tab-label:nth-child(5){outline:3px solid var(--qs-primary);outline-offset:2px}
.qs-v-pills .qs-tab-input:nth-of-type(5):checked~.qs-tab-list .qs-tab-label:nth-child(5){background:var(--qs-primary);color:var(--qs-primary-text)}
.qs-tab-input:nth-of-type(6):checked~.qs-tab-list .qs-tab-label:nth-child(6){color:var(--qs-text);border-bottom-color:var(--qs-primary)}
.qs-tab-input:nth-of-type(6):checked~.qs-tab-panels .qs-tab-panel:nth-child(6){display:block}
.qs-tab-input:nth-of-type(6):focus-visible~.qs-tab-list .qs-tab-label:nth-child(6){outline:3px solid var(--qs-primary);outline-offset:2px}
.qs-v-pills .qs-tab-input:nth-of-type(6):checked~.qs-tab-list .qs-tab-label:nth-child(6){background:var(--qs-primary);color:var(--qs-primary-text)}
.qs-tab-input:nth-of-type(7):checked~.qs-tab-list .qs-tab-label:nth-child(7){color:var(--qs-text);border-bottom-color:var(--qs-primary)}
.qs-tab-input:nth-of-type(7):checked~.qs-tab-panels .qs-tab-panel:nth-child(7){display:block}
.qs-tab-input:nth-of-type(7):focus-visible~.qs-tab-list .qs-tab-label:nth-child(7){outline:3px solid var(--qs-primary);outline-offset:2px}
.qs-v-pills .qs-tab-input:nth-of-type(7):checked~.qs-tab-list .qs-tab-label:nth-child(7){background:var(--qs-primary);color:var(--qs-primary-text)}
.qs-tab-input:nth-of-type(8):checked~.qs-tab-list .qs-tab-label:nth-child(8){color:var(--qs-text);border-bottom-color:var(--qs-primary)}
.qs-tab-input:nth-of-type(8):checked~.qs-tab-panels .qs-tab-panel:nth-child(8){display:block}
.qs-tab-input:nth-of-type(8):focus-visible~.qs-tab-list .qs-tab-label:nth-child(8){outline:3px solid var(--qs-primary);outline-offset:2px}
.qs-v-pills .qs-tab-input:nth-of-type(8):checked~.qs-tab-list .qs-tab-label:nth-child(8){background:var(--qs-primary);color:var(--qs-primary-text)}
`,
    carousel: `.qs-carousel{--qs-b-y:var(--qs-y-sm)}
.qs-car{overflow-x:auto;overscroll-behavior-x:contain;scroll-snap-type:x mandatory;scroll-padding-inline:0;scrollbar-width:thin;border-radius:calc(var(--qs-radius)*1.2)}
.qs-car-track{display:flex;gap:1rem;margin:0;padding:0;list-style:none}
.qs-slide{flex:0 0 100%;scroll-snap-align:start;min-width:0}
.qs-cv-2 .qs-slide{flex-basis:calc(50% - .5rem)}
.qs-cv-3 .qs-slide{flex-basis:calc(33.333% - .67rem)}
@media(max-width:640px){.qs-cv-2 .qs-slide,.qs-cv-3 .qs-slide{flex-basis:85%}}
.qs-slide figure{margin:0}
.qs-slide-img img{display:block;width:100%;object-fit:cover;border-radius:calc(var(--qs-radius)*1.2)}
.qs-as-wide .qs-slide-img img{aspect-ratio:16/9}
.qs-as-square .qs-slide-img img{aspect-ratio:1}
.qs-as-tall .qs-slide-img img{aspect-ratio:3/4}
.qs-slide figcaption{display:flex;flex-direction:column;gap:.15rem;margin-top:.6rem}
.qs-slide-title a{color:inherit;text-decoration:none}
.qs-slide-text{color:var(--qs-muted)}
`,
    steps: `.qs-steps-list{display:grid;gap:1.5rem;margin:0;padding:0;list-style:none;counter-reset:qs-step}
.qs-step{position:relative;display:flex;gap:1rem;counter-increment:qs-step}
.qs-step-n{flex:none;display:inline-flex;align-items:center;justify-content:center;width:2.25rem;height:2.25rem;border-radius:50%;background:var(--qs-primary);color:var(--qs-primary-text);font-weight:700}
.qs-step-n::before{content:counter(qs-step)}
.qs-step-title{margin-bottom:.25em;font-size:1.15rem}
.qs-step-text{color:var(--qs-muted)}
.qs-step-text>:last-child{margin-bottom:0}
.qs-v-vertical .qs-step:not(:last-child)::after{content:"";position:absolute;left:1.1rem;top:2.6rem;bottom:-1.3rem;border-left:2px solid var(--qs-border)}
@media(min-width:641px){.qs-v-horizontal .qs-steps-list{grid-template-columns:repeat(2,minmax(0,1fr))}}
@media(min-width:641px) and (max-width:1024px){.qs-v-horizontal .qs-steps-list>:last-child:nth-child(odd){grid-column:1/-1}}
@media(min-width:1025px){.qs-v-horizontal .qs-steps-list{grid-template-columns:repeat(auto-fit,minmax(12rem,1fr))}}
@media(min-width:641px){.qs-v-horizontal .qs-step{flex-direction:column;align-items:center;text-align:center}}
`,
    team: `.qs-member{text-align:center}
.qs-member-photo img{display:block;width:100%;max-width:12rem;aspect-ratio:1;margin:0 auto 1rem;object-fit:cover;border-radius:50%}
.qs-member-name{margin-bottom:.15em;font-size:1.15rem}
.qs-member-name a{color:inherit;text-decoration:none}
.qs-member-name a:hover{color:var(--qs-primary)}
.qs-member-role{margin-bottom:.5rem;color:var(--qs-primary);font-weight:600;font-size:.9rem}
.qs-member-text{color:var(--qs-muted);font-size:.95em}
.qs-member-text>:last-child{margin-bottom:0}
.qs-v-cards .qs-member{padding:1.5rem;border:1px solid var(--qs-border);border-radius:calc(var(--qs-radius)*1.4);background:var(--qs-bg)}
.qs-v-minimal .qs-member-photo img{border-radius:calc(var(--qs-radius)*1.2);max-width:none}
.qs-v-minimal .qs-member{text-align:left}
`,
    banner: `.qs-banner{--qs-b-y:.75rem;text-align:center}
.qs-bn-text{margin:0;font-weight:500}
.qs-bn-info{background:var(--qs-primary-soft);color:var(--qs-text)}
.qs-bn-success{background:#e3f4ea;color:#14412a}
.qs-bn-warning{background:#fdf0d4;color:#5a3a00}
.qs-bn-primary{background:var(--qs-brand)}
.qs-bn-link{font-weight:700;color:inherit}
@media(prefers-color-scheme:dark){.qs-bn-success{background:#16352a;color:#c9efd8}.qs-bn-warning{background:#3a2c0d;color:#f6dfa8}}
`,
    breadcrumbs: `.qs-breadcrumbs{--qs-b-y:var(--qs-y-sm);font-size:.9rem}
.qs-crumbs{display:flex;flex-wrap:wrap;gap:.25rem;margin:0;padding:0;list-style:none;color:var(--qs-muted)}
.qs-crumb a{color:var(--qs-muted)}
.qs-crumb a:hover{color:var(--qs-primary)}
.qs-crumb-sep{margin-left:.4rem}
.qs-crumb[aria-current]{color:var(--qs-text);font-weight:600}
`,
    social: `.qs-social{--qs-b-y:var(--qs-y-sm)}
.qs-soc{display:flex;flex-wrap:wrap;gap:.6rem;margin:0;padding:0;list-style:none}
.qs-soc-center .qs-soc{justify-content:center}
.qs-soc-right .qs-soc{justify-content:flex-end}
.qs-soc-link{display:inline-flex;align-items:center;justify-content:center;width:2.5rem;height:2.5rem;border:1px solid var(--qs-border);border-radius:50%;color:var(--qs-text);transition:background-color .15s,color .15s,border-color .15s}
.qs-soc-link:hover{background:var(--qs-primary);border-color:var(--qs-primary);color:var(--qs-primary-text)}
.qs-soc-link .qs-svg{width:1.2rem;height:1.2rem}
`,
    menu: `.qs-menu-block{--qs-b-y:0}
.qs-ma-center,.qs-ma-right{display:flex}
.qs-ma-center{justify-content:center}
.qs-ma-right{justify-content:flex-end}
.qs-menu-vertical a{border-bottom:0}
`,
    logo: `.qs-logo{--qs-b-y:0}
.qs-logo-small .qs-brand{font-size:1rem}
.qs-logo-small .qs-brand img{max-height:1.75rem}
.qs-logo-large .qs-brand{font-size:1.5rem}
.qs-logo-large .qs-brand img{max-height:3.5rem}
`,
    shared: `.qs-shared{--qs-b-y:0}
.qs-shared.qs-top{padding-inline:0}
`,
    heading: `.qs-heading{--qs-b-y:var(--qs-y-sm);margin-bottom:0}
`,
    form: `.qs-form-inner{max-width:38rem;margin-inline:auto}
.qs-form-el{display:grid;gap:1rem;margin-top:1.25rem}
.qs-field label{display:block;margin-bottom:.35rem;font-weight:600}
.qs-req{color:var(--qs-primary)}
.qs-field input:not([type=checkbox]),.qs-field select,.qs-field textarea{display:block;width:100%;padding:.7rem .85rem;border:1px solid var(--qs-field-border);border-radius:var(--qs-radius);background:var(--qs-bg);color:var(--qs-text);font:inherit;transition:border-color .15s,box-shadow .15s}
.qs-field input:not([type=checkbox]):hover,.qs-field select:hover,.qs-field textarea:hover{border-color:var(--qs-text)}
.qs-field textarea{min-height:8rem;resize:vertical}
.qs-field input:not([type=checkbox]):focus-visible,.qs-field select:focus-visible,.qs-field textarea:focus-visible{outline:3px solid var(--qs-primary);outline-offset:1px;border-color:var(--qs-primary)}
.qs-check{display:flex;align-items:flex-start;gap:.6rem;margin:0;font-weight:400}
.qs-check input{flex:none;width:1.15rem;height:1.15rem;margin-top:.2rem;accent-color:var(--qs-primary)}
.qs-field-check label{margin-bottom:0}
.qs-form-el .qs-btn{justify-self:start}
.qs-msg{display:none;margin:1.25rem 0 0;padding:.9rem 1.1rem;border-radius:var(--qs-radius);border:1px solid}
.qs-msg:target{display:block}
.qs-msg-ok{border-color:#2e9b57;background:rgba(46,155,87,.12)}
.qs-msg-error{border-color:#c93b3b;background:rgba(201,59,59,.12)}
`,
};

/** What the blocks of a site ask of the stylesheet: style class names and media ids used as background images. */
export interface StyleBag {
    used: Set<string>;
    media: Set<string>;
}

/** The styles for the block types in `used` (catalogue order), after the theme and the base styles, then the rules of the style classes in `styles`. */
export function buildCss(
    theme: ThemeTokens,
    used: Iterable<string>,
    order: string[],
    styles?: StyleBag,
    media: Record<string, BundleMedia> = {},
): string {
    const set = new Set(used);
    const fontUrls: Record<string, string> = {};
    for (const id of Object.keys(media)) {
        const url = safeAssetUrl(media[id].url);
        if (url) {
            fontUrls[id] = url;
        }
    }
    let css = compileTheme(theme, fontUrls) + BASE;
    for (const type of order) {
        if (set.has(type) && BLOCKS[type]) {
            css += BLOCKS[type];
        }
    }
    if (styles) {
        const images = new Map<string, string>();
        for (const id of styles.media) {
            const url = Object.prototype.hasOwnProperty.call(media, id) ? safeAssetUrl(media[id].url) : null;
            if (url) {
                images.set(bgiClass(id), url);
            }
        }
        css += styleCss(styles.used, images);
    }
    return css;
}
