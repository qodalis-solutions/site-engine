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
            layout: 'split',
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
            layout: 'image-background',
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
        block('form1', 'form', { form: 'F1', title: 'Write to us', text: 'We answer in a day.' }),
    );
}

export const ALL_BLOCKS_REFS = {
    mediaIds: Object.keys(MEDIA),
    formIds: ['F1'],
    pageIds: ['P1', 'P2'],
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

    return { minimal, 'all-blocks': allBlocks, prefixed, 'non-indexable': hidden, dynamic, 'dynamic-root': dynamicRoot };
}
