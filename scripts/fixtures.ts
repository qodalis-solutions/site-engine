// Documents and bundles shared by the vector generator and the tests.
import { defaultTheme } from '../src/theme';
import type { BlockNode, BundleForm, BundlePage, CollectionInfo, DataRow, MenuItem, PageDocument, SiteBundle } from '../src/types';

export const url = (u: string) => ({ type: 'url' as const, url: u });
export const page = (pageId: string) => ({ type: 'page' as const, pageId });

export function block(id: string, type: string, settings: Record<string, unknown> = {}, children?: BlockNode[]): BlockNode {
    const b: BlockNode = { id, type, settings };
    if (children) {
        b.children = children;
    }
    return b;
}

export const doc = (...blocks: BlockNode[]): PageDocument => ({ version: 1, blocks });

export const MEDIA = {
    M1: { url: '/api/qd/site/public/media/M1/hero.jpg', alt: 'A bright office', width: 1600, height: 900, contentType: 'image/jpeg' },
    M2: { url: '/api/qd/site/public/media/M2/team.webp', alt: 'The team', width: 1200, height: 800, contentType: 'image/webp' },
    M3: { url: '/api/qd/site/public/media/M3/logo.png', alt: 'Acme logo', width: 240, height: 80, contentType: 'image/png' },
    M4: { url: '/api/qd/site/public/media/M4/photo.avif', alt: 'Portrait of Ana', width: 400, height: 400, contentType: 'image/avif' },
    M5: { url: '/api/qd/site/public/media/M5/fav.png', alt: '', width: 64, height: 64, contentType: 'image/png' },
    M6: { url: '/api/qd/site/public/media/M6/nosize.gif', alt: 'No size known', width: null, height: null, contentType: 'image/gif' },
};

export const FORM: BundleForm = {
    id: 'F1',
    action: '/api/qd/site/public/forms/F1',
    fields: [
        { name: 'name', label: 'Your name', type: 'text', required: true, maxLength: 100, placeholder: 'Ana Pop' },
        { name: 'email', label: 'Email', type: 'email', required: true },
        { name: 'phone', label: 'Phone', type: 'tel', required: false },
        { name: 'topic', label: 'Topic', type: 'select', required: true, options: ['Sales', 'Support', 'Other'], placeholder: 'Choose one' },
        { name: 'message', label: 'Message', type: 'textarea', required: true, maxLength: 2000 },
        { name: 'newsletter', label: 'Send me the newsletter', type: 'checkbox', required: false },
    ],
    submitLabel: 'Send',
    successMessage: 'Thank you, we will answer soon.',
    errorMessage: 'Something went wrong. Please try again.',
    consentLabel: 'I agree that you store my message.',
};

/** One of every block type, valid with refs { media M1..M6, form F1, pages P1 P2 }. */
export function allBlocksDocument(): PageDocument {
    return doc(
        block('hero1', 'hero', {
            eyebrow: 'Welcome',
            title: 'Everything in one page',
            text: 'A **bold** claim with a [link](/about) and a [page](https://example.org).',
            image: 'M1',
            variant: 'image-right',
            primaryLabel: 'About us',
            primaryLink: page('P2'),
            secondaryLabel: 'Read more',
            secondaryLink: url('#intro'),
        }),
        block('intro-s', 'section', { background: 'surface', width: 'normal', padding: 'medium', anchor: 'intro' }, [
            block('intro-h', 'heading', { text: 'Introduction', level: '2', align: 'center', anchor: 'intro-heading' }),
            block('intro-c', 'columns', { count: '2', gap: 'large', align: 'center', stackOn: 'mobile' }, [
                block('intro-t', 'richText', {
                    body: '# Title\n\nSome *text* with `code`.\n\n- one\n- two\n\n> quote\n\n[bad](javascript:alert(1))',
                    align: 'left',
                    width: 'normal',
                }),
                block('intro-i', 'image', { image: 'M2', caption: 'Our team', link: url('/team'), width: 'normal', rounded: true }),
            ]),
            block('intro-sp', 'spacer', { size: 'small', divider: true }),
        ]),
        block('hero2', 'hero', {
            eyebrow: 'Background',
            title: 'A hero on an image',
            text: 'Text over the picture.',
            image: 'M1',
            variant: 'image-behind',
            primaryLabel: 'Go',
            primaryLink: url('https://example.org/go'),
        }),
        block('gallery1', 'gallery', {
            columns: '3',
            images: [
                { image: 'M1', caption: 'One' },
                { image: 'M2', caption: 'Two' },
                { image: 'M6' },
            ],
        }),
        block('video1', 'video', { url: 'https://www.youtube.com/watch?v=dQw4w9WgXcQ', title: 'A YouTube video', caption: 'Watch this' }),
        block('video2', 'video', { url: 'https://vimeo.com/76979871', title: 'A Vimeo video' }),
        block('video3', 'video', { url: 'https://example.org/clip.mp4', title: 'Another video' }),
        block('cards1', 'cards', {
            title: 'Cards',
            columns: '3',
            style: 'elevated',
            items: [
                { title: 'First', text: 'Plain text\n\nwith a second paragraph', image: 'M2', linkLabel: 'Open', link: page('P2') },
                { title: 'Second', text: 'Linked title', link: url('mailto:hello@example.org') },
                { title: 'Third' },
            ],
        }),
        block('features1', 'features', {
            title: 'Features',
            text: 'What you get.',
            columns: '3',
            items: [
                { icon: 'bolt', title: 'Fast', text: 'Very fast.' },
                { icon: 'none', title: 'Plain' },
                { icon: 'shield', title: 'Safe', text: 'Very safe.' },
            ],
        }),
        block('cta1', 'cta', {
            title: 'Join us',
            text: 'It is free.',
            primaryLabel: 'Sign up',
            primaryLink: url('/signup'),
            secondaryLabel: 'Call',
            secondaryLink: url('tel:+40123456789'),
            style: 'band',
        }),
        block('cta2', 'cta', { title: 'Card style', style: 'card', primaryLabel: 'Go', primaryLink: page('P1') }),
        block('pricing1', 'pricing', {
            title: 'Pricing',
            text: 'Pick one.',
            plans: [
                { name: 'Free', price: '$0', period: 'forever', description: 'To try', features: 'One\nTwo', buttonLabel: 'Start', buttonLink: url('/start'), highlighted: false },
                { name: 'Pro', price: '$20', period: 'per month', features: 'Everything\n\nSupport', buttonLabel: 'Buy', buttonLink: url('/buy'), highlighted: true },
            ],
        }),
        block('faq1', 'faq', {
            title: 'Questions',
            items: [
                { question: 'Is it free?', answer: 'Yes, **always**.' },
                { question: 'How?', answer: '## Steps\n\n1. One\n2. Two' },
            ],
        }),
        block('testimonials1', 'testimonials', {
            title: 'Kind words',
            columns: '2',
            items: [
                { quote: 'Great.\n\nReally great.', name: 'Ana', role: 'CEO', photo: 'M4' },
                { quote: 'Fine.', name: 'Ion' },
            ],
        }),
        block('logos1', 'logos', {
            title: 'Trusted by',
            grayscale: true,
            items: [{ image: 'M3', link: url('https://example.org') }, { image: 'M3' }],
        }),
        block('stats1', 'stats', {
            columns: '3',
            items: [
                { value: '10k', label: 'Users' },
                { value: '99%', label: 'Happy' },
                { value: '24/7', label: 'Support' },
            ],
        }),
        block('heading1', 'heading', { text: 'Contact', level: '3', align: 'left' }),
        block('container1', 'container', { direction: 'row', align: 'center', justify: 'between', wrap: true, anchor: 'tools' }, [
            block('container1-b', 'buttons', { align: 'left', items: [{ label: 'Start', link: url('/start'), style: 'primary' }, { label: 'Docs', link: page('P2'), style: 'link' }] }),
            block('container1-s', 'social', { align: 'right', items: [{ network: 'github', link: url('https://github.com/acme') }, { network: 'email', link: url('mailto:hello@example.org') }] }),
        ]),
        block('grid1', 'grid', { columns: '3', columnsTablet: '2', columnsMobile: '1' }, [
            block('grid1-q', 'quote', { text: 'Simple and fast.', author: 'Ana', role: 'CEO', image: 'M4', variant: 'bar' }),
            block('grid1-i', 'iconList', { title: 'Included', columns: '1', items: [{ icon: 'check', text: 'Hosting', description: 'On our servers' }, { icon: 'bolt', text: 'Speed' }] }),
            block('grid1-d', 'divider', { style: 'dashed', label: 'or' }),
        ]),
        block('table1', 'table', { caption: 'Plans', body: '| Plan | Price |\n|---|---|\n| Free | $0 |\n| Pro | $20 |', striped: true }),
        block('tabs1', 'tabs', { variant: 'underline', items: [{ label: 'One', body: 'First **tab**' }, { label: 'Two', body: 'Second tab' }] }),
        block('carousel1', 'carousel', { perView: '2', aspect: 'wide', items: [{ image: 'M1', title: 'Slide one', text: 'Hello', link: url('/one') }, { image: 'M2' }] }),
        block('steps1', 'steps', { variant: 'vertical', title: 'How it works', numbered: true, items: [{ title: 'Sign up', text: 'Free.' }, { title: 'Publish' }] }),
        block('team1', 'team', { variant: 'cards', title: 'Team', columns: '3', items: [{ name: 'Ana Pop', role: 'Founder', image: 'M4', text: 'Builds things.', link: url('/ana') }, { name: 'Ion Rus' }] }),
        block('banner1', 'banner', { tone: 'warning', text: 'Maintenance on Friday.', linkLabel: 'Details', link: url('/status') }),
        block('crumbs1', 'breadcrumbs', { separator: 'chevron', showHome: true }),
        block('menu1', 'menu', { menu: 'MENU2', layout: 'inline', align: 'center', label: 'Sitemap' }),
        block('logo1', 'logo', { size: 'small', text: 'Acme' }),
        block('shared1', 'shared', { part: 'SH1' }),
        block('form1', 'form', { form: 'F1', title: 'Write to us', text: 'We answer in a day.' }),
    );
}

export const ALL_BLOCKS_REFS = {
    mediaIds: Object.keys(MEDIA),
    formIds: ['F1'],
    pageIds: ['P1', 'P2'],
    menuIds: ['MENU1', 'MENU2'],
    parts: { SH1: { kind: 'shared' as const }, HD1: { kind: 'header' as const }, FT1: { kind: 'footer' as const } },
};

const emptySeo = { title: '', description: '', ogImageMediaId: null, canonicalUrl: '', noindex: false };

export function makePage(id: string, path: string, title: string, document: PageDocument, extra: Partial<BundlePage> = {}): BundlePage {
    return {
        id,
        path,
        title,
        layout: 'default',
        document,
        seo: { ...emptySeo },
        inSitemap: true,
        updatedAt: '2026-12-30T10:00:00Z',
        ...extra,
    };
}

export function makeBundle(
    siteOver: Partial<SiteBundle['site']>,
    pages: BundlePage[],
    extra: Partial<Omit<SiteBundle, 'engine' | 'site' | 'pages'>> = {},
): SiteBundle {
    return {
        engine: 1,
        site: {
            id: 'S1',
            name: 'Acme',
            language: 'en',
            baseUrl: 'https://example.com',
            basePath: '',
            title: 'Acme Inc.',
            description: 'We make everything.',
            logoMediaId: null,
            faviconMediaId: null,
            headerMenuId: null,
            footerMenuId: null,
            footerText: '',
            indexable: true,
            theme: defaultTheme,
            homePageId: 'P1',
            ...siteOver,
        },
        pages,
        menus: [],
        forms: [],
        media: {},
        ...extra,
    };
}

const headerMenu: MenuItem[] = [
    { label: 'Home', link: page('P1') },
    { label: 'About', link: page('P2'), children: [{ label: 'Team', link: page('P3') }, { label: 'Blog', link: url('/blog') }] },
    { label: 'Docs', link: url('https://docs.example.org'), newTab: true },
    { label: 'Gone', link: page('P99') },
];

const footerMenu: MenuItem[] = [
    { label: 'Privacy', link: url('/privacy') },
    { label: 'Contact', link: page('P2') },
    { label: 'Mail us', link: url('mailto:hello@example.com') },
];

export const COLLECTIONS: Record<string, CollectionInfo> = {
    'content/articles': {
        label: 'Articles',
        keyField: 'slug',
        fields: [
            { name: 'title', label: 'Title', type: 'text' },
            { name: 'slug', label: 'Slug', type: 'text' },
            { name: 'excerpt', label: 'Excerpt', type: 'longtext' },
            { name: 'body', label: 'Body', type: 'markdown' },
            { name: 'cover', label: 'Cover', type: 'image' },
            { name: 'publishedAt', label: 'Published', type: 'date' },
            { name: 'tags', label: 'Tags', type: 'list' },
            { name: 'views', label: 'Views', type: 'number' },
            { name: 'link', label: 'Source', type: 'url' },
        ],
    },
    'datasets/people': {
        label: 'People',
        keyField: null,
        fields: [
            { name: 'name', label: 'Name', type: 'text' },
            { name: 'role', label: 'Role', type: 'text' },
            { name: 'since', label: 'Since', type: 'date' },
            { name: 'site', label: 'Site', type: 'url' },
            { name: 'active', label: 'Active', type: 'boolean' },
        ],
    },
};

/** Sample rows for the preview and the tests. */
export const SAMPLE_ROWS: Record<string, DataRow[]> = {
    'content/articles': [
        { title: 'Hello <World>', slug: 'hello-world', excerpt: 'A first post.\n\nWith two paragraphs.', body: '# Hi\n\nSome **bold** text and a [link](https://example.org).', cover: '/api/qd/site/public/media/M1/hero.jpg', publishedAt: '2026-12-30T10:00:00Z', tags: ['news', 'intro'], views: 120, link: 'https://example.org/post' },
        { title: 'Second post', slug: 'second post', excerpt: 'Another one.', body: 'Plain body.', cover: null, publishedAt: '2026-11-02', tags: [], views: 0, link: null },
    ],
    'datasets/people': [
        { name: 'Ana Pop', role: 'Founder', since: '2020-05-01', site: 'https://ana.example', active: true },
        { name: 'Ion Rus', role: 'Engineer', since: '2022-01-15', site: null, active: false },
    ],
};

export function renderBundles(): Record<string, SiteBundle> {
    const minimal = makeBundle({}, [
        makePage('P1', '/', 'Home', doc(block('h', 'heading', { text: 'Hello', level: '2' }), block('t', 'richText', { body: 'A minimal site.' }))),
    ]);

    const allBlocks = makeBundle(
        { logoMediaId: 'M3', faviconMediaId: 'M5', headerMenuId: 'MENU1', footerMenuId: 'MENU2', footerText: 'Copyright Acme.\nAll rights reserved.' },
        [
            makePage('P1', '/', 'Home', allBlocksDocument(), {
                seo: { title: 'Acme: everything', description: 'The home page.', ogImageMediaId: 'M1', canonicalUrl: '', noindex: false },
            }),
            makePage('P2', '/about', 'About', doc(block('a', 'richText', { body: '## About\n\nWe are Acme.', align: 'center', width: 'narrow' })), { layout: 'narrow' }),
            makePage('P3', '/about/team', 'Team', doc(block('hero', 'hero', { title: 'The team' })), { inSitemap: false }),
        ],
        {
            menus: [
                { id: 'MENU1', items: headerMenu },
                { id: 'MENU2', items: footerMenu },
            ],
            forms: [FORM],
            media: MEDIA,
            parts: [{ id: 'SH1', kind: 'shared', name: 'Contact strip', document: doc(block('sh-t', 'richText', { body: 'Call **us**: 0123' }), block('sh-b', 'buttons', { items: [{ label: 'Write', link: url('/contact'), style: 'primary' }] })) }],
        },
    );

    const prefixed = makeBundle(
        {
            basePath: '/site',
            baseUrl: 'https://example.com/site',
            headerMenuId: 'MENU1',
            footerMenuId: 'MENU2',
            footerText: 'Under a prefix.',
            logoMediaId: 'M3',
            language: 'ro',
        },
        [
            makePage('P1', '/', 'Acasă', doc(block('hero', 'hero', { title: 'Bun venit', primaryLabel: 'Despre', primaryLink: page('P2') }), block('f', 'form', { form: 'F1', title: 'Scrie-ne' }))),
            makePage('P2', '/about', 'Despre', doc(block('t', 'richText', { body: 'Text with a [root link](/privacy) and [a page](#top).' }))),
            makePage('P3', '/about/team', 'Echipa', doc(block('c', 'cards', { items: [{ title: 'Ana', link: page('P2'), linkLabel: 'Despre' }] }))),
            makePage('P4', '/promo', 'Promo', doc(block('hero', 'hero', { title: 'Promo' })), { layout: 'landing', inSitemap: false }),
        ],
        { menus: [{ id: 'MENU1', items: headerMenu }, { id: 'MENU2', items: footerMenu }], forms: [FORM], media: MEDIA },
    );

    const hidden = makeBundle(
        { baseUrl: '', indexable: false, headerMenuId: 'MENU1', language: 'de' },
        [
            makePage('P1', '/', 'Start', doc(block('h', 'heading', { text: 'Privat', level: '2' }), block('s', 'spacer', { size: 'large' })), {
                seo: { title: '', description: '', ogImageMediaId: null, canonicalUrl: '', noindex: true },
            }),
            makePage('P2', '/info', 'Info', doc(block('t', 'richText', { body: 'Only for friends.' })), { layout: 'landing' }),
        ],
        { menus: [{ id: 'MENU1', items: [{ label: 'Info', link: page('P2') }] }] },
    );

    const dynamic = makeBundle(
        { language: 'ro', headerMenuId: 'MENU1', basePath: '/site', baseUrl: 'https://example.com/site' },
        [
            makePage('P1', '/', 'Acasă', doc(
                block('h', 'hero', { title: 'Noutăți' }),
                block('news', 'data-list', {
                    collection: 'content/articles', layout: 'cards', heading: 'Latest', titleField: 'title', textField: 'excerpt', imageField: 'cover', dateField: 'publishedAt',
                    linkTo: 'item', itemPage: page('P2'), filters: [{ field: 'views', op: 'gt', value: '-1' }], sortField: 'publishedAt', sortDir: 'desc', size: 6, paged: true, emptyText: 'No articles yet.',
                }),
            )),
            makePage('P2', '/blog/post', 'Article', doc(
                block('t', 'heading', { text: '{{title}}', level: '2', anchor: 'article-title' }),
                block('meta', 'richText', { body: 'Published {{publishedAt}} · tags: {{tags}} · {{views}} views · literal {{nope}} and {{' }),
                block('img', 'data-image', { field: 'cover', altField: 'title' }),
                block('txt', 'data-text', { field: 'body' }),
                block('rel', 'data-list', { collection: 'content/articles', layout: 'list', heading: 'More', titleField: 'title', dateField: 'publishedAt', linkTo: 'item', itemPage: page('P2'), size: 3 }),
            ), { kind: 'item', itemCollection: 'content/articles', seo: { title: '{{title}} · Blog', description: '{{excerpt}}', ogImageMediaId: null, canonicalUrl: '', noindex: false } }),
            makePage('P4', '/blog', 'Blog', doc(
                block('all', 'data-list', { collection: 'content/articles', layout: 'list', heading: 'All posts', titleField: 'title', dateField: 'publishedAt', linkTo: 'item', itemPage: page('P2'), sortField: 'publishedAt', sortDir: 'desc', size: 5, paged: true }),
            )),
            makePage('P3', '/people', 'People', doc(
                block('who', 'data-list', {
                    collection: 'datasets/people', layout: 'table', columns: [{ field: 'name', label: 'Name' }, { field: 'role', label: 'Role' }, { field: 'since', label: 'Since' }, { field: 'site', label: 'Site' }, { field: 'active', label: 'Active' }],
                    sortField: 'name', sortDir: 'asc', size: 20, emptyText: 'Nobody here.',
                }),
                block('who2', 'data-list', {
                    collection: 'datasets/people', layout: 'list', titleField: 'name', textField: 'role', filters: [{ field: 'active', op: 'eq', value: 'true' }], linkTo: 'field', linkField: 'site', size: 5,
                }),
            )),
        ],
        { menus: [{ id: 'MENU1', items: [{ label: 'Home', link: page('P1') }, { label: 'People', link: page('P3') }] }], media: MEDIA, collections: COLLECTIONS },
    );

    // An item page at the top of the site: its parent is the home page, so its file is `/[key]`.
    const dynamicRoot = makeBundle(
        { language: 'en' },
        [
            makePage('P1', '/', 'Home', doc(block('l', 'data-list', { collection: 'content/articles', layout: 'cards', titleField: 'title', textField: 'excerpt', linkTo: 'item', itemPage: page('P2'), size: 4 }))),
            makePage('P2', '/article', 'Article', doc(block('t', 'heading', { text: '{{title}}', level: '2' }), block('txt', 'data-text', { field: 'body' })), {
                kind: 'item',
                itemCollection: 'content/articles',
                seo: { title: '{{title}}', description: '{{excerpt}}', ogImageMediaId: null, canonicalUrl: '', noindex: false },
            }),
        ],
        { collections: COLLECTIONS },
    );

    // Variants, styles and hideOn (in its normalized form) on one page, with a dark preset theme.
    const hero = (id: string, variant: string, extra: Record<string, unknown> = {}) =>
        block(id, 'hero', { variant, eyebrow: variant, title: `Hero ${variant}`, text: 'Some text.', image: 'M1', primaryLabel: 'Go', primaryLink: url('/go'), ...extra });
    const designs = makeBundle(
        { theme: { ...defaultTheme, shadow: 'lg', density: 'airy', headingWeight: 800, buttons: 'pill', palette: [{ id: 'brand', name: 'Brand', light: '#fde8d8', dark: '#3a1a08' }] } },
        [
            makePage('P1', '/', 'Home', doc(
                hero('h1', 'centered'),
                hero('h2', 'image-left'),
                hero('h3', 'image-right'),
                hero('h4', 'image-behind'),
                hero('h5', 'minimal'),
                ...(['grid', 'horizontal', 'overlay'] as const).map((v) => block(`cards-${v}`, 'cards', { variant: v, title: v, columns: '3', items: [{ title: 'A', text: 'Text', image: 'M2', link: url('/a'), linkLabel: 'Open' }, { title: 'B' }] })),
                ...(['grid', 'list', 'boxed'] as const).map((v) => block(`feat-${v}`, 'features', { variant: v, title: v, items: [{ icon: 'bolt', title: 'Fast', text: 'Very.' }, { icon: 'star', title: 'Great' }] })),
                ...(['centered', 'split', 'minimal'] as const).map((v) => block(`cta-${v}`, 'cta', { variant: v, title: v, text: 'Join.', primaryLabel: 'Go', primaryLink: url('/go'), style: v === 'split' ? 'card' : 'band' })),
                ...(['cards', 'minimal', 'compact'] as const).map((v) => block(`pr-${v}`, 'pricing', { variant: v, plans: [{ name: 'Free', price: '$0', features: 'One\nTwo', buttonLabel: 'Go', buttonLink: url('/go') }, { name: 'Pro', price: '$9', highlighted: true }] })),
                ...(['cards', 'quote', 'minimal'] as const).map((v) => block(`tm-${v}`, 'testimonials', { variant: v, columns: '2', items: [{ quote: 'Great.', name: 'Ana', role: 'CEO' }] })),
                ...(['row', 'grid', 'boxed'] as const).map((v) => block(`lg-${v}`, 'logos', { variant: v, items: [{ image: 'M3' }, { image: 'M3' }] })),
                ...(['row', 'cards', 'divided'] as const).map((v) => block(`st-${v}`, 'stats', { variant: v, columns: '3', items: [{ value: '1', label: 'One' }, { value: '2', label: 'Two' }, { value: '3', label: 'Three' }] })),
                ...(['accordion', 'plain', 'columns'] as const).map((v) => block(`fq-${v}`, 'faq', { variant: v, items: [{ question: 'Q?', answer: 'A.' }, { question: 'R?', answer: 'B.' }] })),
                ...(['grid', 'masonry', 'rows'] as const).map((v) => block(`gl-${v}`, 'gallery', { variant: v, columns: '3', images: [{ image: 'M1' }, { image: 'M2' }, { image: 'M6' }] })),
                ...(['plain', 'bar', 'large'] as const).map((v) => block(`qt-${v}`, 'quote', { variant: v, text: 'Quote', author: 'Ana' })),
                ...(['underline', 'pills'] as const).map((v) => block(`tb-${v}`, 'tabs', { variant: v, items: [{ label: 'A', body: 'a' }, { label: 'B', body: 'b' }] })),
                ...(['vertical', 'horizontal'] as const).map((v) => block(`sp-${v}`, 'steps', { variant: v, numbered: true, items: [{ title: 'One' }, { title: 'Two' }] })),
                ...(['cards', 'minimal'] as const).map((v) => block(`tt-${v}`, 'team', { variant: v, items: [{ name: 'Ana', role: 'Founder', image: 'M4' }] })),
                block('styled1', 'richText', { body: 'Styled **text**.' }),
                block('styled2', 'section', {}, [block('styled2-t', 'richText', { body: 'In a section.' })]),
                block('styled3', 'richText', { body: 'Hidden on mobile.' }),
                block('styled4', 'container', { direction: 'column' }, [block('styled4-t', 'richText', { body: 'Gap and palette.' })]),
            ), {}),
            makePage('P2', '/docs/guide', 'Guide', doc(block('c', 'breadcrumbs', { separator: 'slash', showHome: true }), block('t', 'richText', { body: 'Guide.' }))),
            makePage('P3', '/docs', 'Docs', doc(block('t', 'richText', { body: 'Docs.' }))),
        ],
        { media: MEDIA },
    );
    designs.pages[0].document.blocks.forEach((b) => {
        if (b.id === 'styled1') {
            b.style = { base: { paddingTop: 'xl', paddingBottom: 'lg', background: 'surface', align: 'center', radius: 'lg', shadow: 'md', width: 'narrow' }, tablet: { paddingTop: 'lg' }, mobile: { paddingTop: 'sm', textSize: 'sm', hidden: false } };
        } else if (b.id === 'styled2') {
            b.style = { base: { background: 'primary', paddingX: 'lg', minHeight: 'md' }, mobile: { paddingX: 'none' } };
        } else if (b.id === 'styled3') {
            b.style = { mobile: { hidden: true } };
        } else if (b.id === 'styled4') {
            b.style = { base: { gap: 'xl', background: 'palette:brand', textColor: 'default', border: 'thin', borderColor: 'primary', backgroundImage: 'M1', overlay: 'dark' } };
        }
    });

    // Parts: a header and a footer part (with styles), a shared part used twice, a page with no header and a landing page.
    const partsBundle = makeBundle(
        { header: 'HD1', footer: 'FT1', footerText: 'Not shown: the footer part replaces it.', headerMenuId: 'MENU1', theme: { ...defaultTheme, shadow: 'md', buttons: 'outline' } },
        [
            makePage('P1', '/', 'Home', doc(block('h', 'heading', { text: 'Welcome', level: '2' }), block('s1', 'shared', { part: 'SH1' }), block('s2', 'shared', { part: 'SH1' }))),
            makePage('P2', '/about', 'About', doc(block('t', 'richText', { body: 'About us.' })), { header: 'none', footer: 'default' }),
            makePage('P3', '/promo', 'Promo', doc(block('t', 'richText', { body: 'Promo.' })), { layout: 'landing', header: 'HD1' }),
        ],
        {
            media: MEDIA,
            menus: [{ id: 'MENU1', items: [{ label: 'About', link: { type: 'page', pageId: 'P2' } }, { label: 'Promo', link: { type: 'page', pageId: 'P3' } }] }],
            parts: [
                { id: 'HD1', kind: 'header', name: 'Main header', document: doc(block('hd', 'container', { direction: 'row', justify: 'between' }, [block('hd-l', 'logo', { text: 'Acme', size: 'large' }), block('hd-m', 'menu', { menu: 'MENU1', layout: 'bar' })])) },
                { id: 'FT1', kind: 'footer', name: 'Main footer', document: doc(block('ft-m', 'menu', { menu: 'MENU1', layout: 'inline', align: 'center' }), block('ft-t', 'richText', { body: 'Copyright **Acme**.' })) },
                { id: 'SH1', kind: 'shared', name: 'Tabs', document: doc(block('sh-t', 'tabs', { items: [{ label: 'A', body: 'a' }, { label: 'B', body: 'b' }] })) },
            ],
        },
    );
    partsBundle.pages[0].document.blocks[1].style = { base: { marginTop: 'lg', marginBottom: 'sm' }, mobile: { hidden: true } };
    partsBundle.parts![1].document.blocks[1].style = { base: { textColor: 'muted', align: 'center' } };

    return { minimal, 'all-blocks': allBlocks, designs, parts: partsBundle, prefixed, 'non-indexable': hidden, dynamic, 'dynamic-root': dynamicRoot };
}
