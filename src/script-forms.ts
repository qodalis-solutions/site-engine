/**
 * The one script form a built page may hold, for the servers that do not render (Python, .NET) and for Node: only
 * `<script src="<prefix>/assets/theme.<hash>.js" defer></script>` (or `pack-<id>.<hash>.js`), where the address is the one of a script
 * of the theme or pack the version was built with. Nothing else that starts a script: no inline script, no other `src`, no other
 * attribute, no `async`, no uppercase tag.
 */
const ADDRESS = /^(?:\/[a-z0-9][a-z0-9-]{0,62}){0,3}\/assets\/(?:theme|pack-[a-z][a-z0-9-]{1,39})\.[0-9a-f]{12}\.js$/;

export interface ScriptCheck {
    ok: boolean;
    /** `script_not_allowed` or `invalid_script_address`. */
    code?: string;
    message?: string;
    /** The allowed scripts the page links, in order. */
    scripts: string[];
}

/** `allowed`: the addresses of the scripts of the version (`/site/assets/theme.0123456789ab.js`). */
export function checkBuiltScripts(html: string, allowed: Iterable<string>): ScriptCheck {
    const addresses = [...allowed];
    for (const a of addresses) {
        if (!ADDRESS.test(a)) {
            return { ok: false, code: 'invalid_script_address', message: `${a} is not the address of a theme or pack script.`, scripts: [] };
        }
    }
    const scripts: string[] = [];
    let rest = html;
    for (const a of addresses) {
        const tag = `<script src="${a}" defer></script>`;
        let at = rest.indexOf(tag);
        while (at !== -1) {
            scripts.push(a);
            rest = rest.slice(0, at) + rest.slice(at + tag.length);
            at = rest.indexOf(tag);
        }
    }
    const lower = rest.toLowerCase();
    if (lower.includes('<script') || lower.includes('</script')) {
        return { ok: false, code: 'script_not_allowed', message: 'The page holds a script that is not a linked script of its theme or plugins.', scripts };
    }
    return { ok: true, scripts };
}
