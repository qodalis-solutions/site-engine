// Realistic content for scripts/look.ts: a fictional product site ("Northwind Cloud"), generated placeholder images (SVG) and the
// pages the look script shows with every theme preset. Nothing here is used by the tests or the vectors.
import { block, doc, makeBundle, makePage } from './fixtures';
import type { BlockNode, BundleMedia, SiteBundle } from '../src';

export const MEDIA_DIR = 'look-media';

const u = (url: string) => ({ type: 'url', url });
const HUES = [212, 262, 152, 24, 340, 190, 48, 290];

function hsl(h: number, s: number, l: number): string {
    return `hsl(${h % 360} ${s}% ${l}%)`;
}

/** A soft landscape picture: two-colour gradient, a few translucent circles and a wave. */
function picture(n: number, w: number, h: number): string {
    const h1 = HUES[n % HUES.length];
    const h2 = HUES[(n + 3) % HUES.length];
    const c = (i: number) => `<circle cx="${Math.round(w * (0.15 + ((i * 0.37 + n * 0.11) % 0.8)))}" cy="${Math.round(h * (0.2 + ((i * 0.29 + n * 0.17) % 0.6)))}" r="${Math.round(h * (0.12 + ((i * 0.07 + n * 0.03) % 0.22)))}" fill="#fff" fill-opacity="${(0.12 + (i % 3) * 0.06).toFixed(2)}"/>`;
    return (
        `<svg xmlns="http://www.w3.org/2000/svg" width="${w}" height="${h}" viewBox="0 0 ${w} ${h}">` +
        `<defs><linearGradient id="g" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="${hsl(h1, 70, 62)}"/><stop offset="1" stop-color="${hsl(h2, 65, 42)}"/></linearGradient></defs>` +
        `<rect width="${w}" height="${h}" fill="url(#g)"/>` +
        [0, 1, 2, 3, 4].map(c).join('') +
        `<path d="M0 ${Math.round(h * 0.78)} C ${Math.round(w * 0.25)} ${Math.round(h * 0.6)}, ${Math.round(w * 0.6)} ${Math.round(h * 0.98)}, ${w} ${Math.round(h * 0.72)} V ${h} H 0 Z" fill="#fff" fill-opacity="0.16"/>` +
        `</svg>`
    );
}

function avatar(n: number, initials: string): string {
    const h1 = HUES[n % HUES.length];
    return (
        `<svg xmlns="http://www.w3.org/2000/svg" width="400" height="400" viewBox="0 0 400 400">` +
        `<defs><linearGradient id="g" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="${hsl(h1, 65, 60)}"/><stop offset="1" stop-color="${hsl(h1 + 40, 60, 40)}"/></linearGradient></defs>` +
        `<rect width="400" height="400" fill="url(#g)"/>` +
        `<text x="200" y="232" text-anchor="middle" font-family="Helvetica,Arial,sans-serif" font-size="150" font-weight="700" fill="#fff">${initials}</text></svg>`
    );
}

const LOGO_NAMES = ['Lumen', 'Orbitly', 'Nimbus', 'Stackr', 'Verdant', 'Kite&amp;Co'];

function logo(n: number): string {
    const h1 = HUES[n % HUES.length];
    const name = LOGO_NAMES[n % LOGO_NAMES.length];
    const mark = n % 3 === 0 ? `<circle cx="34" cy="40" r="16" fill="${hsl(h1, 60, 45)}"/>` : n % 3 === 1 ? `<rect x="18" y="24" width="32" height="32" rx="8" fill="${hsl(h1, 60, 45)}"/>` : `<path d="M18 56 L34 22 L50 56 Z" fill="${hsl(h1, 60, 45)}"/>`;
    return (
        `<svg xmlns="http://www.w3.org/2000/svg" width="240" height="80" viewBox="0 0 240 80">${mark}` +
        `<text x="62" y="51" font-family="Helvetica,Arial,sans-serif" font-size="30" font-weight="700" fill="#7d8799">${name}</text></svg>`
    );
}

const PEOPLE = ['Ana Pop', 'Daniel Ruiz', 'Mira Chen', 'Tomas Berg'];
const initials = (name: string) => name.split(' ').map((p) => p[0]).join('');

/** The image files to write (name → SVG text) and their bundle records. */
export function lookMedia(): { files: Record<string, string>; media: Record<string, BundleMedia> } {
    const files: Record<string, string> = {};
    const media: Record<string, BundleMedia> = {};
    const add = (id: string, svg: string, w: number, h: number, alt: string) => {
        files[`${id}.svg`] = svg;
        media[id] = { url: `/${MEDIA_DIR}/${id}.svg`, alt, width: w, height: h, contentType: 'image/svg+xml' };
    };
    add('hero', picture(0, 1600, 1000), 1600, 1000, 'The Northwind dashboard on a laptop');
    for (let i = 1; i <= 8; i++) {
        add(`pic${i}`, picture(i, 1200, 800), 1200, 800, `Sample picture ${i}`);
    }
    add('wide', picture(5, 1600, 600), 1600, 600, 'A wide banner picture');
    PEOPLE.forEach((name, i) => add(`person${i + 1}`, avatar(i + 1, initials(name)), 400, 400, name));
    LOGO_NAMES.forEach((name, i) => add(`logo${i + 1}`, logo(i), 240, 80, name.replace('&amp;', '&')));
    return { files, media };
}

const lorem = {
    lead: 'Northwind Cloud gives small teams the deployment, monitoring and billing tools that used to need a platform department.',
    two: 'Set it up in an afternoon, grow it for years. Every part is documented and every change is reversible.',
};

const features = [
    { icon: 'rocket', title: 'Deploy in seconds', text: 'Push to your repository and the new version is live before your coffee cools.' },
    { icon: 'shield', title: 'Secure by default', text: 'Encrypted storage, scoped access tokens and an audit log of every change.' },
    { icon: 'chart', title: 'Clear metrics', text: 'Latency, errors and costs on one page, with alerts that only fire when they matter.' },
    { icon: 'users', title: 'Built for teams', text: 'Roles, review steps and shared dashboards, without a per-seat surprise.' },
    { icon: 'cloud', title: 'Your region', text: 'Run next to your customers in 14 regions, or on your own hardware.' },
    { icon: 'sparkle', title: 'Sensible defaults', text: 'Start with what works and change only the settings you care about.' },
];

const plans = [
    { name: 'Starter', price: '$0', period: 'per month', description: 'For side projects and trying things out.', features: '1 project\n1 GB storage\nCommunity support\nDaily backups', buttonLabel: 'Start free', buttonLink: u('/signup') },
    { name: 'Team', price: '$29', period: 'per month', description: 'For teams shipping every week.', features: '10 projects\n100 GB storage\nPriority email support\nHourly backups\nRole-based access\nAudit log', buttonLabel: 'Start a trial', buttonLink: u('/signup'), highlighted: true },
    { name: 'Business', price: '$99', period: 'per month', description: 'For companies with compliance needs.', features: 'Unlimited projects\n1 TB storage\nPhone and chat support\nSingle sign-on\nCustom regions', buttonLabel: 'Talk to sales', buttonLink: u('/contact') },
];

const testimonials = [
    { quote: 'We moved our whole stack in one weekend. The first deploy worked and nobody on the team has asked for a rollback since.', name: PEOPLE[0], role: 'CTO, Lumen', photo: 'person1' },
    { quote: 'The metrics page replaced three dashboards and two meetings. I check it once a day and that is enough.', name: PEOPLE[1], role: 'Head of Platform, Orbitly', photo: 'person2' },
    { quote: 'Support answered in ten minutes and fixed the problem on our side. That never happened with our previous provider.', name: PEOPLE[2], role: 'Founder, Nimbus', photo: 'person3' },
];

const faq = [
    { question: 'Can I move my existing project?', answer: 'Yes. Connect the repository and we detect the build for you. Most projects need no changes at all.' },
    { question: 'What happens when I go over my plan?', answer: 'Nothing breaks. We email you first, and you choose between upgrading and staying at the limit.' },
    { question: 'Is there a free trial of the paid plans?', answer: 'Every paid plan starts with 30 days free and does not ask for a card up front.' },
    { question: 'Where is my data stored?', answer: 'In the region you pick when you create the project. It never leaves that region unless you ask for it.' },
    { question: 'Can I cancel at any time?', answer: 'Yes, from the account page. Your data stays available for 30 days after you cancel.' },
];

const stats = [{ value: '99.99%', label: 'Uptime last year' }, { value: '14', label: 'Regions' }, { value: '12k', label: 'Teams' }, { value: '38 s', label: 'Median deploy time' }];

const cards = [1, 2, 3, 4, 5, 6].map((i) => ({
    title: ['Launch checklist', 'Cost guide', 'Zero-downtime deploys', 'Monitoring basics', 'Team access', 'Backups explained'][i - 1],
    text: 'A short guide with the steps, the common mistakes and the settings worth knowing about.',
    image: `pic${i}`,
    linkLabel: 'Read the guide',
    link: u('/docs'),
}));

const team = PEOPLE.map((name, i) => ({ name, role: ['Founder', 'Engineering', 'Design', 'Support'][i], image: `person${i + 1}`, text: 'Has built developer tools for fifteen years.', link: u('/about') }));

const logos = [1, 2, 3, 4, 5, 6].map((i) => ({ image: `logo${i}`, link: u('/customers') }));
const gallery = [1, 2, 3, 4, 5, 6, 7, 8].map((i) => ({ image: `pic${i}`, caption: i % 2 ? `Project ${i}` : '' }));
const steps = [{ title: 'Connect', text: 'Link your repository and pick a region.' }, { title: 'Configure', text: 'Review the detected build and add your secrets.' }, { title: 'Ship', text: 'Push a commit and watch it go live.' }, { title: 'Grow', text: 'Add teammates and environments as you need them.' }];
const tabs = [{ label: 'Deploy', body: 'Every push builds and deploys.\n\n- Preview for every branch\n- One-click rollback' }, { label: 'Monitor', body: 'See latency and errors per route.\n\n- Alerts to chat or email\n- Weekly summary' }, { label: 'Scale', body: 'Add capacity with a slider.\n\n- Autoscaling rules\n- Cost caps' }];

/** A label before each design so the page says what it shows. */
const label = (id: string, text: string): BlockNode => block(`label-${id}`, 'divider', { style: 'line', label: text });

function heroBlock(id: string, variant: string): BlockNode {
    return block(id, 'hero', { variant, eyebrow: 'New: preview environments', title: 'Ship your product, not your infrastructure', text: lorem.lead, image: 'hero', primaryLabel: 'Start free', primaryLink: u('/signup'), secondaryLabel: 'See how it works', secondaryLink: u('/docs') });
}

/** Every block in every design, with realistic content and a label before each. */
export function designsBlocks(): BlockNode[] {
    const out: BlockNode[] = [];
    const add = (type: string, variant: string, settings: Record<string, unknown>) => {
        const id = `${type}-${variant}`;
        out.push(label(id, `${type} · ${variant}`), block(id, type, { variant, ...settings }));
    };
    for (const v of ['centered', 'image-left', 'image-right', 'image-behind', 'minimal']) {
        out.push(label(`hero-${v}`, `hero · ${v}`), heroBlock(`hero-${v}`, v));
    }
    for (const v of ['grid', 'horizontal', 'overlay']) add('cards', v, { title: 'Guides', columns: '3', items: cards });
    for (const v of ['grid', 'list', 'boxed']) add('features', v, { title: 'Everything you need', text: lorem.two, columns: '3', items: features });
    for (const v of ['centered', 'split', 'minimal']) add('cta', v, { title: 'Ready when you are', text: 'Start free and add a card only when you grow.', primaryLabel: 'Start free', primaryLink: u('/signup'), secondaryLabel: 'Talk to us', secondaryLink: u('/contact'), style: v === 'split' ? 'card' : 'band' });
    for (const v of ['cards', 'minimal', 'compact']) add('pricing', v, { title: 'Simple pricing', text: 'Pay for what you use. Cancel any time.', plans });
    for (const v of ['cards', 'quote', 'minimal']) add('testimonials', v, { title: 'Loved by small teams', columns: '3', items: testimonials });
    for (const v of ['row', 'grid', 'boxed']) add('logos', v, { title: 'Trusted by teams at', items: logos });
    for (const v of ['row', 'cards', 'divided']) add('stats', v, { columns: '4', items: stats });
    for (const v of ['accordion', 'plain', 'columns']) add('faq', v, { title: 'Questions, answered', items: faq });
    for (const v of ['grid', 'masonry', 'rows']) add('gallery', v, { columns: '4', images: gallery });
    for (const v of ['plain', 'bar', 'large']) add('quote', v, { text: 'The best deploy experience we have had in ten years of shipping software.', author: PEOPLE[0], role: 'CTO, Lumen', image: 'person1' });
    for (const v of ['underline', 'pills']) add('tabs', v, { items: tabs });
    for (const v of ['vertical', 'horizontal']) add('steps', v, { title: 'From zero to live', numbered: true, items: steps });
    for (const v of ['cards', 'minimal']) add('team', v, { title: 'The team', columns: '4', items: team });
    out.push(label('banner', 'banner · info, success, warning, primary'));
    for (const tone of ['info', 'success', 'warning', 'primary']) out.push(block(`banner-${tone}`, 'banner', { tone, text: 'Scheduled maintenance on Sunday, 02:00 to 03:00 UTC.', linkLabel: 'Details', link: u('/status') }));
    out.push(label('carousel', 'carousel'), block('carousel', 'carousel', { perView: '3', aspect: 'wide', items: cards.map((c) => ({ image: c.image, title: c.title, text: c.text, link: c.link })) }));
    out.push(label('iconList', 'iconList'), block('iconList', 'iconList', { title: 'Included in every plan', columns: '3', items: ['Free SSL certificates', 'Unlimited bandwidth', 'Automatic backups', 'Preview deployments', 'Team roles', 'Audit log'].map((text) => ({ icon: 'check', text, description: '' })) }));
    out.push(label('table', 'table'), block('table', 'table', { caption: 'Plan comparison', striped: true, stickyHeader: false, body: '| Feature | Starter | Team | Business |\n|---|---|---|---|\n| Projects | 1 | 10 | Unlimited |\n| Storage | 1 GB | 100 GB | 1 TB |\n| Support | Community | Priority | Phone |' }));
    out.push(label('buttons', 'buttons'), block('buttons', 'buttons', { align: 'center', items: [{ label: 'Primary', link: u('/a'), style: 'primary' }, { label: 'Secondary', link: u('/b'), style: 'secondary' }, { label: 'Link', link: u('/c'), style: 'link' }] }));
    return out;
}

const menuItems = (home: boolean) => [
    ...(home ? [{ label: 'Home', link: { type: 'page' as const, pageId: 'P1' } }] : []),
    { label: 'Product', link: { type: 'page' as const, pageId: 'P2' } },
    { label: 'Pricing', link: { type: 'page' as const, pageId: 'P2' } },
    { label: 'Docs', link: { type: 'page' as const, pageId: 'P2' } },
    { label: 'Contact', link: { type: 'page' as const, pageId: 'P2' } },
];

function base(pages: SiteBundle['pages'], extra: Partial<SiteBundle> = {}, site: Partial<SiteBundle['site']> = {}): SiteBundle {
    const { media } = lookMedia();
    return makeBundle(
        { name: 'Northwind Cloud', title: 'Northwind Cloud', description: 'Deploy, monitor and bill without a platform team.', headerMenuId: 'MENU1', footerMenuId: 'MENU2', footerText: '© 2026 Northwind Cloud, Inc.\nMade with care in Lisbon.', logoMediaId: null, ...site },
        pages,
        { menus: [{ id: 'MENU1', items: menuItems(false) }, { id: 'MENU2', items: menuItems(true) }], media, ...extra },
    );
}

const stub = makePage('P2', '/product', 'Product', doc(block('t', 'richText', { body: 'A page of the site.' })));

/** Every block in every design. */
export function designsBundle(): SiteBundle {
    return base([makePage('P1', '/', 'Designs', doc(...designsBlocks())), stub]);
}

/** The landing template (the built-in header with a menu and the built-in footer). */
export function landingBundle(landing: SiteBundle['pages'][number]['document']): SiteBundle {
    return base([makePage('P1', '/', 'Home', JSON.parse(JSON.stringify(landing))), stub]);
}

/** One long marketing page composed like a real site, with a header part (logo and menu) and a footer part (menu, social links, text). */
export function showcaseBundle(): SiteBundle {
    const hero = block('hero', 'hero', { variant: 'image-right', eyebrow: 'New: preview environments', title: 'Ship your product, not your infrastructure', text: lorem.lead, image: 'hero', primaryLabel: 'Start free', primaryLink: u('/signup'), secondaryLabel: 'See how it works', secondaryLink: u('#steps') });
    const page = doc(
        block('banner', 'banner', { tone: 'primary', text: 'Northwind 4 is here: preview environments for every branch.', linkLabel: 'Read the announcement', link: u('/blog') }),
        hero,
        block('logos', 'logos', { variant: 'row', title: 'Trusted by teams at', items: logos, grayscale: true }),
        block('features', 'features', { variant: 'grid', title: 'Everything you need, nothing you do not', text: lorem.two, columns: '3', items: features }),
        block('steps', 'steps', { variant: 'horizontal', title: 'From zero to live in four steps', numbered: true, anchor: 'steps', items: steps }),
        block('stats', 'stats', { variant: 'cards', columns: '4', items: stats }),
        block('tabs', 'tabs', { variant: 'pills', title: 'Everything in one place', text: 'Switch between the stages of a release.', items: tabs }),
        block('pricing', 'pricing', { variant: 'cards', title: 'Simple, honest pricing', text: 'Start free. Upgrade when your team grows. Cancel any time.', plans }),
        block('testimonials', 'testimonials', { variant: 'cards', title: 'Teams like yours ship faster', columns: '3', items: testimonials }),
        block('faq', 'faq', { variant: 'accordion', title: 'Frequently asked questions', items: faq }),
        block('cta', 'cta', { variant: 'centered', title: 'Ship something today', text: 'Create a free project in under a minute. No card needed.', primaryLabel: 'Start free', primaryLink: u('/signup'), secondaryLabel: 'Talk to us', secondaryLink: u('/contact'), style: 'band' }),
    );
    const header = { id: 'HD1', kind: 'header' as const, name: 'Header', document: doc(block('hd', 'container', { direction: 'row', align: 'center', justify: 'between' }, [block('hd-l', 'logo', { text: 'Northwind Cloud', size: 'medium' }), block('hd-m', 'menu', { menu: 'MENU1', layout: 'bar' }), block('hd-b', 'buttons', { items: [{ label: 'Start free', link: u('/signup'), style: 'primary' }] })])) };
    const footer = {
        id: 'FT1',
        kind: 'footer' as const,
        name: 'Footer',
        document: doc(
            block('ft', 'container', { direction: 'column', align: 'center', justify: 'start' }, [
                block('ft-logo', 'logo', { text: 'Northwind Cloud', size: 'medium' }),
                block('ft-m', 'menu', { menu: 'MENU2', layout: 'inline', align: 'center' }),
                block('ft-s', 'social', { align: 'center', items: [{ network: 'github', link: u('https://github.com') }, { network: 'x', link: u('https://x.com') }, { network: 'linkedin', link: u('https://linkedin.com') }, { network: 'youtube', link: u('https://youtube.com') }] }),
                block('ft-t', 'richText', { body: '© 2026 Northwind Cloud, Inc. · Made with care in Lisbon.', align: 'center' }),
            ]),
        ),
    };
    return base([makePage('P1', '/', 'Home', page), stub], { parts: [header, footer] }, { header: 'HD1', footer: 'FT1' });
}
