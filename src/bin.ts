import { main } from './cli';

main(process.argv.slice(2), {
    out: (l) => console.log(l),
    err: (l) => console.error(l),
    fetch: globalThis.fetch,
    env: process.env,
}).then(
    (code) => {
        process.exitCode = code;
    },
    (e: unknown) => {
        console.error(e instanceof Error ? e.message : String(e));
        process.exitCode = 1;
    },
);
