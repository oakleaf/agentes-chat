/**
 * The pages a brain search answered with, read from its whole answer before the run step cuts it (`shown` in
 * `tools/gateway.ts` keeps 4000 characters, which holds one or two of twenty rows). A GBrain search answers with a
 * JSON array of rows, each naming its page (`source_id`, `slug`) and the passage it matched (`chunk_id`), with notice
 * lines (`[gbrain …]`) before or after it. Only ids are kept: a person who opens one reads it with their own sign-in
 * (`own-page.ts`).
 */

export interface PageRef {
  /** Its place in the answer, from 1. */
  rank: number;
  sourceId: string;
  slug: string;
  chunkId: number | null;
  /** Where its row starts in the answer's text: past the step's cut, the step's text never showed it. */
  at: number;
}

export interface PageRefs {
  /** The brain the tool reads, from its name (`<brain>__<tool>`, behind a gateway's `<target>___`). */
  brain: string | null;
  refs: PageRef[];
}

/** No more are kept: a search's own limit is 20 at most by default. */
const MAX_REFS = 50;
const BRAIN_TOOL = /(?:^|___)([a-z0-9][a-z0-9-]*)__[a-z0-9]+(?:_[a-z0-9]+)*$/;
/** A line that opens with `[`: the rows, or a notice. */
const LINE_OPEN = /^[ \t]*\[/gm;

export function pageRefsOf(tool: string, text: string): PageRefs | null {
  for (const line of text.matchAll(LINE_OPEN)) {
    const start = line.index + line[0].length - 1;
    const found = arrayAt(text, start);
    if (!found) continue;
    const refs: PageRef[] = [];
    found.rows.forEach((row, i) => {
      if (refs.length >= MAX_REFS || !row || typeof row !== "object") return;
      const { source_id: sourceId, slug, chunk_id: chunkId } = row as Record<string, unknown>;
      if (typeof sourceId !== "string" || typeof slug !== "string") return;
      refs.push({
        rank: refs.length + 1,
        sourceId,
        slug,
        chunkId: Number.isInteger(chunkId) && Number(chunkId) > 0 ? Number(chunkId) : null,
        at: found.starts[i] ?? start,
      });
    });
    if (refs.length > 0) return { brain: BRAIN_TOOL.exec(tool)?.[1] ?? null, refs };
  }
  return null;
}

/** The JSON array that opens at `start`, and where each of its elements starts; null when it isn't one. */
function arrayAt(text: string, start: number): { rows: unknown[]; starts: number[] } | null {
  const starts: number[] = [];
  let depth = 0;
  let quoted = false;
  let expecting = false;
  for (let i = start; i < text.length; i++) {
    const c = text[i] ?? "";
    if (quoted) {
      if (c === "\\") i++;
      else if (c === '"') quoted = false;
      continue;
    }
    if (depth === 1 && expecting && !/[\s,\]]/.test(c)) {
      starts.push(i);
      expecting = false;
    }
    if (c === '"') quoted = true;
    else if (c === "[" || c === "{") {
      depth++;
      if (depth === 1) expecting = true;
    } else if (c === "]" || c === "}") {
      depth--;
      if (depth === 0) {
        try {
          const rows: unknown = JSON.parse(text.slice(start, i + 1));
          return Array.isArray(rows) ? { rows, starts } : null;
        } catch {
          return null;
        }
      }
    } else if (c === "," && depth === 1) expecting = true;
  }
  return null;
}
