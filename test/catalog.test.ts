import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { catalog, ENGINE, ENGINE_VERSION, newBlock, templates, validateDocument } from '../src';

describe('catalog', () => {
    it('is the same as dist/catalog.json (run `npm run build`)', () => {
        const file = join(__dirname, '..', 'dist', 'catalog.json');
        expect(JSON.parse(readFileSync(file, 'utf8'))).toEqual(JSON.parse(JSON.stringify(catalog)));
    });

    it('has the blocks of the design, the new ones of phase 4 and the 3 data blocks', () => {
        expect(catalog.blocks.map((b) => b.type)).toEqual([
            'section', 'columns', 'spacer', 'hero', 'richText', 'image', 'gallery', 'video', 'cards', 'features',
            'cta', 'pricing', 'faq', 'testimonials', 'logos', 'stats', 'heading',
            'container', 'grid', 'buttons', 'divider', 'iconList', 'quote', 'table', 'tabs', 'carousel', 'steps', 'team', 'banner', 'breadcrumbs', 'social', 'menu', 'logo', 'shared',
            'data-list', 'data-text', 'data-image', 'form',
        ]);
        expect(catalog.blocks.filter((b) => b.container).map((b) => b.type)).toEqual(['section', 'columns', 'container', 'grid']);
    });

    it('has about thirty icons', () => {
        const icon = catalog.blocks.find((b) => b.type === 'features')!.fields.find((f) => f.name === 'items')!.itemFields!.find((f) => f.name === 'icon')!;
        expect(icon.options!.length).toBeGreaterThanOrEqual(30);
        expect(icon.options![0].value).toBe('none');
    });

    it('exports the versions', () => {
        expect(ENGINE).toBe(1);
        expect(ENGINE_VERSION).toBe(JSON.parse(readFileSync(join(__dirname, '..', 'package.json'), 'utf8')).version);
    });
});

describe('templates and newBlock', () => {
    it('has the six templates, all valid', () => {
        expect(templates.map((t) => t.id)).toEqual(['blank', 'landing', 'about', 'pricing', 'contact', 'faq']);
        for (const t of templates) {
            expect(validateDocument(t.document, catalog), t.id).toEqual([]);
            expect(t.name && t.description).toBeTruthy();
        }
    });

    it('creates a block with a fresh id and the defaults', () => {
        const a = newBlock('section');
        const b = newBlock('section');
        expect(a.id).toMatch(/^[A-Za-z0-9_-]{1,32}$/);
        expect(a.id).not.toBe(b.id);
        expect(a.settings).toEqual({ background: 'none', width: 'normal', padding: 'medium' });
        expect(a.children).toEqual([]);
        expect(newBlock('spacer').children).toBeUndefined();
        expect(newBlock('spacer').settings).toEqual({ size: 'medium', divider: false });
        expect(() => newBlock('nope')).toThrow();
    });

    it('every new block is valid once its required fields are filled', () => {
        for (const def of catalog.blocks) {
            const block = newBlock(def.type);
            for (const f of def.fields) {
                if (f.required && (f.type === 'string' || f.type === 'text')) block.settings[f.name] = 'x';
                if (f.required && f.type === 'list') {
                    const row: Record<string, unknown> = {};
                    for (const i of f.itemFields ?? []) {
                        if (i.required && (i.type === 'string' || i.type === 'text' || i.type === 'markdown')) row[i.name] = 'x';
                        if (i.required && i.type === 'media') row[i.name] = 'M1';
                        if (i.required && i.type === 'link') row[i.name] = { type: 'url', url: 'https://example.org' };
                    }
                    block.settings[f.name] = [row];
                }
                if (f.required && f.type === 'markdown') block.settings[f.name] = 'x';
                if (f.required && f.type === 'media') block.settings[f.name] = 'M1';
                if (f.required && f.type === 'menu') block.settings[f.name] = 'MENU1';
                if (f.required && f.type === 'part') block.settings[f.name] = 'SH1';
                if (f.required && f.type === 'form') block.settings[f.name] = 'F1';
                if (f.required && f.type === 'collection') block.settings[f.name] = 'content/articles';
                if ((f.required || f.requiredWhen) && f.type === 'datafield') block.settings[f.name] = 'title';
            }
            const page = def.itemPageOnly ? { kind: 'item' as const, itemCollection: 'content/articles' } : undefined;
            expect(validateDocument({ version: 1, blocks: [block] }, catalog, undefined, page), def.type).toEqual([]);
        }
    });
});
