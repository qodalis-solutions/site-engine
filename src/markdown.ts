import MarkdownIt from 'markdown-it';
import { isExternalUrl, isValidUrl } from './links';

export interface MarkdownEnv {
    basePath: string;
}

const md = new MarkdownIt({ html: false, linkify: false, typographer: false, breaks: false });

// Same address rule as link fields; everything else stays plain text.
md.validateLink = (url: string) => isValidUrl(url);
md.disable(['image']);

const defaultLinkOpen =
    md.renderer.rules.link_open ?? ((tokens, idx, options, _env, self) => self.renderToken(tokens, idx, options));

md.renderer.rules.link_open = (tokens, idx, options, env: MarkdownEnv, self) => {
    const token = tokens[idx];
    const href = token.attrGet('href') ?? '';
    if (href.charAt(0) === '/') {
        token.attrSet('href', (env?.basePath ?? '') + href);
    }
    if (isExternalUrl(href)) {
        token.attrSet('rel', 'noopener');
    }
    return defaultLinkOpen(tokens, idx, options, env, self);
};

// One h1 per page: markdown headings start at h2.
md.renderer.rules.heading_open = (tokens, idx, options, _env, self) => {
    const token = tokens[idx];
    const level = Math.min(6, parseInt(token.tag.slice(1), 10) + 1);
    token.tag = `h${level}`;
    return self.renderToken(tokens, idx, options);
};
md.renderer.rules.heading_close = (tokens, idx, options, _env, self) => {
    const token = tokens[idx];
    token.tag = `h${Math.min(6, parseInt(token.tag.slice(1), 10) + 1)}`;
    return self.renderToken(tokens, idx, options);
};

/** Markdown to HTML: raw HTML is not allowed, links follow the link rules, images are not supported. */
export function renderMarkdown(source: string, basePath: string): string {
    return md.render(source, { basePath } satisfies MarkdownEnv);
}
