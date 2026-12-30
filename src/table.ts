// The size of the Markdown table of a `table` block, counted the same way everywhere (validation and rendering).

export const MAX_TABLE_ROWS = 100;
export const MAX_TABLE_COLUMNS = 12;

/** The lines of a Markdown body that belong to a table: the ones holding a `|`. Everything else is ignored by the `table` block. */
export function tableLines(body: string): string[] {
    return body.split('\n').filter((l) => l.includes('|'));
}

/** Cells of one table line: the unescaped pipes, not counting one at the very start and one at the very end (after trimming blanks). */
function cellCount(line: string): number {
    let start = 0;
    let end = line.length;
    while (start < end && (line[start] === ' ' || line[start] === '\t')) {
        start++;
    }
    while (end > start && (line[end - 1] === ' ' || line[end - 1] === '\t')) {
        end--;
    }
    let pipes = 0;
    for (let i = start; i < end; i++) {
        if (line[i] === '\\') {
            i++;
        } else if (line[i] === '|') {
            pipes++;
        }
    }
    if (start < end && line[start] === '|') {
        pipes--;
    }
    if (end - 1 > start && line[end - 1] === '|' && line[end - 2] !== '\\') {
        pipes--;
    }
    return Math.max(1, pipes + 1);
}

/** Rows (lines with a `|` besides the header and the delimiter line) and the widest line in cells. */
export function tableSize(body: string): { rows: number; columns: number } {
    const lines = tableLines(body);
    let columns = 0;
    for (const l of lines) {
        columns = Math.max(columns, cellCount(l));
    }
    return { rows: Math.max(0, lines.length - 2), columns };
}

export function tableTooBig(body: string): boolean {
    const s = tableSize(body);
    return s.rows > MAX_TABLE_ROWS || s.columns > MAX_TABLE_COLUMNS;
}
