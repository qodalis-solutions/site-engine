/** Built-in line icons (24x24, stroke): name -> SVG path data. */
export const ICONS: Record<string, string> = {
    check: 'M20 6 9 17l-5-5',
    star: 'm12 2 3.1 6.3 6.9 1-5 4.9 1.2 6.8L12 17.8 5.8 21l1.2-6.8-5-4.9 6.9-1z',
    heart: 'M20.8 5.6a5.5 5.5 0 0 0-7.8 0L12 6.7l-1-1.1a5.5 5.5 0 0 0-7.8 7.8l1 1.1 7.8 7.8 7.8-7.8 1-1.1a5.5 5.5 0 0 0 0-7.8z',
    bolt: 'M13 2 4 14h7l-1 8 9-12h-7z',
    shield: 'M12 22s8-4 8-10V5l-8-3-8 3v7c0 6 8 10 8 10z',
    lock: 'M5 11h14v10H5zM8 11V7a4 4 0 0 1 8 0v4',
    key: 'M15 7a4 4 0 1 1-3.9 4.9L3 20v-3l2-1v-2l2-1 4-4A4 4 0 0 1 15 7z',
    clock: 'M12 3a9 9 0 1 0 0 18 9 9 0 0 0 0-18zM12 7v5l3 2',
    calendar: 'M4 5h16v16H4zM4 10h16M8 3v4M16 3v4',
    mail: 'M3 5h18v14H3zM3 7l9 7 9-7',
    phone: 'M5 3h4l2 5-2.5 1.5a11 11 0 0 0 6 6L16 13l5 2v4a2 2 0 0 1-2 2A16 16 0 0 1 3 5a2 2 0 0 1 2-2z',
    chat: 'M4 4h16v12H8l-4 4z',
    user: 'M12 3a4 4 0 1 0 0 8 4 4 0 0 0 0-8zM4 21a8 8 0 0 1 16 0',
    users: 'M9 4a3.5 3.5 0 1 0 0 7 3.5 3.5 0 0 0 0-7zM2 20a7 7 0 0 1 14 0M17 4.5a3.5 3.5 0 0 1 0 6.5M18 14a7 7 0 0 1 4 6',
    home: 'M3 11 12 3l9 8M5 10v11h14V10M10 21v-6h4v6',
    globe: 'M12 3a9 9 0 1 0 0 18 9 9 0 0 0 0-18zM3 12h18M12 3c3 3 3 15 0 18M12 3c-3 3-3 15 0 18',
    pin: 'M12 22s7-6.5 7-12a7 7 0 0 0-14 0c0 5.5 7 12 7 12zM12 7a3 3 0 1 0 0 6 3 3 0 0 0 0-6z',
    search: 'M11 4a7 7 0 1 0 0 14 7 7 0 0 0 0-14zM21 21l-5-5',
    settings: 'M12 9a3 3 0 1 0 0 6 3 3 0 0 0 0-6zM19 12l2-1.5-2-3.5-2.3.8-1.7-1L14.5 4h-4l-.5 2.8-1.7 1L6 7l-2 3.5L6 12v0l-2 1.5 2 3.5 2.3-.8 1.7 1 .5 2.8h4l.5-2.8 1.7-1 2.3.8 2-3.5z',
    rocket: 'M12 2c4 2 6 6 6 10l-3 3h-6l-3-3c0-4 2-8 6-10zM9 15l-2 5 4-2M15 15l2 5-4-2M12 8a1.5 1.5 0 1 0 0 3 1.5 1.5 0 0 0 0-3z',
    gift: 'M3 8h18v4H3zM5 12v9h14v-9M12 8v13M12 8C9 8 8 3 11 3c2 0 1 5 1 5zM12 8c3 0 4-5 1-5-2 0-1 5-1 5z',
    tag: 'M3 12V3h9l9 9-9 9zM7.5 7.5h.01',
    cart: 'M3 4h3l2.5 11h10L21 7H7M10 20a1 1 0 1 0 0 .01M17 20a1 1 0 1 0 0 .01',
    card: 'M2 5h20v14H2zM2 10h20M6 15h4',
    chart: 'M4 20V4M4 20h16M8 16v-5M13 16V8M18 16v-9',
    code: 'm8 7-5 5 5 5M16 7l5 5-5 5M14 4l-4 16',
    cloud: 'M7 18a5 5 0 1 1 1-9.9A6 6 0 0 1 19.5 11 3.5 3.5 0 0 1 18 18z',
    camera: 'M3 7h4l2-3h6l2 3h4v13H3zM12 10a3.5 3.5 0 1 0 0 7 3.5 3.5 0 0 0 0-7z',
    image: 'M3 4h18v16H3zM3 16l5-5 4 4 3-3 6 6M8.5 8.5h.01',
    book: 'M4 4h6a3 3 0 0 1 2 1 3 3 0 0 1 2-1h6v15h-6a3 3 0 0 0-2 1 3 3 0 0 0-2-1H4zM12 5v15',
    bell: 'M6 16V11a6 6 0 0 1 12 0v5l2 2H4zM10 21h4',
    thumb: 'M7 11v10H3V11zM7 11l4-8c2 0 3 1.5 2.5 3.5L13 9h6a2 2 0 0 1 2 2.4l-1.5 7A2 2 0 0 1 17.6 20H7',
    sparkle: 'M12 3l1.8 5.2L19 10l-5.2 1.8L12 17l-1.8-5.2L5 10l5.2-1.8zM19 16l.7 2 2 .7-2 .7-.7 2-.7-2-2-.7 2-.7z',
    leaf: 'M20 4C9 4 4 9 4 15a5 5 0 0 0 5 5c6 0 11-5 11-16zM4 20c2-5 6-9 11-11',
};

/** Simple marks of the networks the `social` block offers (outlines, not logos). */
const SOCIAL: Record<string, string> = {
    github: 'M9 19c-4 1.5-4-2-6-2m12 4v-3.5c0-1 .1-1.4-.5-2 2.8-.3 5.5-1.4 5.5-6a4.6 4.6 0 0 0-1.3-3.2 4.2 4.2 0 0 0-.1-3.2s-1-.3-3.4 1.3a11.7 11.7 0 0 0-6 0C6.8 2.8 5.8 3.1 5.8 3.1a4.2 4.2 0 0 0-.1 3.2A4.6 4.6 0 0 0 4.4 9.5c0 4.6 2.7 5.7 5.5 6-.6.6-.6 1.2-.5 2V21',
    linkedin: 'M16 8a6 6 0 0 1 6 6v7h-4v-7a2 2 0 0 0-4 0v7h-4v-7a6 6 0 0 1 6-6zM2 9h4v12H2zM4 2a2 2 0 1 0 0 4 2 2 0 0 0 0-4z',
    facebook: 'M18 2h-3a5 5 0 0 0-5 5v3H7v4h3v8h4v-8h3l1-4h-4V7a1 1 0 0 1 1-1h3z',
    instagram: 'M7 2h10a5 5 0 0 1 5 5v10a5 5 0 0 1-5 5H7a5 5 0 0 1-5-5V7a5 5 0 0 1 5-5zM16 11.4a4 4 0 1 1-7.9 1.2 4 4 0 0 1 7.9-1.2zM17.5 6.5h.01',
    youtube: 'M22.5 6.4a2.8 2.8 0 0 0-2-2C18.8 4 12 4 12 4s-6.8 0-8.5.4a2.8 2.8 0 0 0-2 2C1 8.1 1 12 1 12s0 3.9.5 5.6a2.8 2.8 0 0 0 2 2C5.2 20 12 20 12 20s6.8 0 8.5-.4a2.8 2.8 0 0 0 2-2c.5-1.7.5-5.6.5-5.6s0-3.9-.5-5.6zM9.8 15.5v-7l6 3.5z',
    x: 'M4 4l16 16M20 4 4 20',
    mastodon: 'M4 8c0-3 2-4 5-4h6c3 0 5 1 5 4v5c0 3-2 4-5 4h-1c-3 0-6 1-8 3zM9 9v4M15 9v4M12 9v4',
    email: ICONS.mail,
    rss: 'M4 11a9 9 0 0 1 9 9M4 4a16 16 0 0 1 16 16M5 19a1 1 0 1 0 0 .01',
    website: ICONS.globe,
};

/** The values of the `social.network` select. */
export const SOCIAL_NAMES: string[] = Object.keys(SOCIAL);

export function socialSvg(name: string): string {
    const d = SOCIAL[name];
    return d ? iconSvg('', d) : '';
}

/** The values of the `features.icon` select, in catalogue order (`none` first). */
export const ICON_NAMES: string[] = Object.keys(ICONS);

export function iconSvg(name: string, path?: string): string {
    const d = path ?? ICONS[name];
    if (!d) {
        return '';
    }
    return (
        '<svg class="qs-svg" viewBox="0 0 24 24" width="24" height="24" fill="none" stroke="currentColor" ' +
        'stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true" focusable="false">' +
        `<path d="${d}"/></svg>`
    );
}
