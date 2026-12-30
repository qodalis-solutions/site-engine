import { catalog } from './catalog';
import type { BlockNode, PageDocument, PageTemplate } from './types';

function randomId(): string {
    const alphabet = 'abcdefghijklmnopqrstuvwxyz0123456789';
    const bytes = new Uint8Array(10);
    const c = (globalThis as { crypto?: { getRandomValues?: (a: Uint8Array) => Uint8Array } }).crypto;
    if (c && typeof c.getRandomValues === 'function') {
        c.getRandomValues(bytes);
    } else {
        for (let i = 0; i < bytes.length; i++) {
            bytes[i] = Math.floor(Math.random() * 256);
        }
    }
    let id = 'b';
    for (const b of bytes) {
        id += alphabet.charAt(b % alphabet.length);
    }
    return id;
}

/** A new block of a catalogue type: a fresh id, the catalogue defaults, `children: []` for containers. */
export function newBlock(type: string): BlockNode {
    const def = catalog.blocks.find((b) => b.type === type);
    if (!def) {
        throw new Error(`Unknown block type "${type}".`);
    }
    const settings: Record<string, unknown> = {};
    for (const f of def.fields) {
        if (f.default !== undefined) {
            settings[f.name] = f.default;
        }
    }
    const block: BlockNode = { id: randomId(), type, settings };
    if (def.container) {
        block.children = [];
    }
    return block;
}

const url = (u: string) => ({ type: 'url', url: u });

function doc(blocks: BlockNode[]): PageDocument {
    return { version: 1, blocks };
}

function b(id: string, type: string, settings: Record<string, unknown>, children?: BlockNode[]): BlockNode {
    const node: BlockNode = { id, type, settings };
    if (children) {
        node.children = children;
    }
    return node;
}

export const templates: PageTemplate[] = [
    { id: 'blank', name: 'Blank', description: 'An empty page.', document: doc([]) },
    {
        id: 'landing',
        name: 'Landing page',
        description: 'A hero, the main features, numbers, a testimonial and a call to action.',
        document: doc([
            b('hero', 'hero', {
                eyebrow: 'Welcome',
                title: 'A clear promise for your visitors',
                text: 'Say in one or two sentences what you offer and who it is for.',
                layout: 'centered',
                primaryLabel: 'See how it works',
                primaryLink: url('#features'),
            }),
            b('features-section', 'section', { background: 'none', width: 'normal', padding: 'medium', anchor: 'features' }, [
                b('features', 'features', {
                    title: 'Why people choose us',
                    text: 'Three short reasons.',
                    columns: '3',
                    items: [
                        { icon: 'bolt', title: 'Fast', text: 'Explain the first benefit in a sentence or two.' },
                        { icon: 'shield', title: 'Reliable', text: 'Explain the second benefit in a sentence or two.' },
                        { icon: 'heart', title: 'Friendly', text: 'Explain the third benefit in a sentence or two.' },
                    ],
                }),
            ]),
            b('stats-section', 'section', { background: 'surface', width: 'normal', padding: 'medium' }, [
                b('stats', 'stats', {
                    columns: '3',
                    items: [
                        { value: '10k+', label: 'Happy customers' },
                        { value: '99.9%', label: 'Uptime' },
                        { value: '24/7', label: 'Support' },
                    ],
                }),
            ]),
            b('testimonials', 'testimonials', {
                title: 'What customers say',
                columns: '2',
                items: [
                    { quote: 'A short, honest quote from a customer.', name: 'Alex Morgan', role: 'Customer' },
                    { quote: 'Another quote that shows the result they got.', name: 'Sam Rivera', role: 'Customer' },
                ],
            }),
            b('cta', 'cta', {
                title: 'Ready to start?',
                text: 'Tell visitors what to do next.',
                primaryLabel: 'Contact us',
                primaryLink: url('/contact'),
                style: 'band',
            }),
        ]),
    },
    {
        id: 'about',
        name: 'About us',
        description: 'Who you are, what you stand for and the numbers behind it.',
        document: doc([
            b('hero', 'hero', {
                title: 'About us',
                text: 'A sentence about why you do what you do.',
                layout: 'centered',
            }),
            b('story', 'richText', {
                body: '## Our story\n\nTell how it started, what you believe in and who you work for.\n\nA second paragraph can describe how you work.',
                align: 'left',
                width: 'narrow',
            }),
            b('values-section', 'section', { background: 'surface', width: 'normal', padding: 'medium' }, [
                b('values', 'features', {
                    title: 'What we value',
                    columns: '3',
                    items: [
                        { icon: 'check', title: 'Quality', text: 'What quality means for you.' },
                        { icon: 'users', title: 'People', text: 'How you treat customers and colleagues.' },
                        { icon: 'leaf', title: 'Care', text: 'How you take care of the long term.' },
                    ],
                }),
            ]),
            b('stats', 'stats', {
                columns: '3',
                items: [
                    { value: '2015', label: 'Founded' },
                    { value: '25', label: 'People' },
                    { value: '12', label: 'Countries' },
                ],
            }),
        ]),
    },
    {
        id: 'pricing',
        name: 'Pricing',
        description: 'Three plans and the questions people ask before buying.',
        document: doc([
            b('hero', 'hero', {
                title: 'Simple, transparent pricing',
                text: 'Pick a plan. Change or cancel it whenever you like.',
                layout: 'centered',
            }),
            b('plans', 'pricing', {
                plans: [
                    {
                        name: 'Starter',
                        price: '$9',
                        period: 'per month',
                        description: 'For trying things out.',
                        features: 'One project\nEmail support',
                        buttonLabel: 'Choose Starter',
                        buttonLink: url('/contact'),
                        highlighted: false,
                    },
                    {
                        name: 'Pro',
                        price: '$29',
                        period: 'per month',
                        description: 'For growing teams.',
                        features: 'Ten projects\nPriority support\nAll features',
                        buttonLabel: 'Choose Pro',
                        buttonLink: url('/contact'),
                        highlighted: true,
                    },
                    {
                        name: 'Business',
                        price: '$99',
                        period: 'per month',
                        description: 'For larger organisations.',
                        features: 'Unlimited projects\nDedicated support',
                        buttonLabel: 'Choose Business',
                        buttonLink: url('/contact'),
                        highlighted: false,
                    },
                ],
            }),
            b('faq', 'faq', {
                title: 'Questions about pricing',
                items: [
                    { question: 'Can I change plans later?', answer: 'Yes, at any time. The change applies to your next bill.' },
                    { question: 'Is there a free trial?', answer: 'Describe your trial or say that there is none.' },
                    { question: 'How do I cancel?', answer: 'Describe how a customer cancels.' },
                ],
            }),
        ]),
    },
    {
        id: 'contact',
        name: 'Contact',
        description: 'How to reach you. Add a form block after you create a form.',
        document: doc([
            b('hero', 'hero', {
                title: 'Contact us',
                text: 'We usually answer within one working day.',
                layout: 'centered',
            }),
            b('details-section', 'section', { background: 'none', width: 'normal', padding: 'medium' }, [
                b('details-columns', 'columns', { count: '2', gap: 'large', align: 'top', stackOn: 'mobile' }, [
                    b('address', 'richText', {
                        body: '### Visit us\n\nStreet and number  \nPostal code and city  \nCountry',
                        align: 'left',
                        width: 'normal',
                    }),
                    b('reach', 'richText', {
                        body: '### Get in touch\n\n[hello@example.com](mailto:hello@example.com)  \n[+00 000 000 000](tel:+00000000000)\n\nOpen Monday to Friday, 9:00 to 17:00.',
                        align: 'left',
                        width: 'normal',
                    }),
                ]),
            ]),
        ]),
    },
    {
        id: 'faq',
        name: 'FAQ',
        description: 'Frequently asked questions with a call to action.',
        document: doc([
            b('hero', 'hero', {
                title: 'Frequently asked questions',
                text: 'Quick answers to what people ask most.',
                layout: 'centered',
            }),
            b('faq', 'faq', {
                items: [
                    { question: 'What is this?', answer: 'Answer in a few sentences. You can use **bold** text and [links](/contact).' },
                    { question: 'Who is it for?', answer: 'Describe your audience.' },
                    { question: 'How much does it cost?', answer: 'Give a price or point to the pricing page.' },
                    { question: 'How do I get started?', answer: 'Describe the first step.' },
                    { question: 'Where can I get help?', answer: 'Say how to reach you.' },
                ],
            }),
            b('cta', 'cta', {
                title: 'Still have a question?',
                text: 'We are happy to help.',
                primaryLabel: 'Contact us',
                primaryLink: url('/contact'),
                style: 'card',
            }),
        ]),
    },
];
