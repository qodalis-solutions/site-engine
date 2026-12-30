/** Replaces every lone surrogate (a high one without a low one after it, a low one without a high one before it) by U+FFFD. One forward scan. */
export function scrub(s: string): string {
    let out = '';
    let from = 0;
    for (let i = 0; i < s.length; i++) {
        const c = s.charCodeAt(i);
        if (c >= 0xd800 && c <= 0xdbff) {
            const d = i + 1 < s.length ? s.charCodeAt(i + 1) : 0;
            if (d >= 0xdc00 && d <= 0xdfff) {
                i++;
                continue;
            }
        } else if (c < 0xdc00 || c > 0xdfff) {
            continue;
        }
        out += s.slice(from, i) + '\ufffd';
        from = i + 1;
    }
    return from === 0 ? s : out + s.slice(from);
}
