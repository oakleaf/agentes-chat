/**
 * The pages a brain search answered with, read from its whole answer before the run step cuts it (`shown` in
 * `tools/gateway.ts` keeps 4000 characters, which holds one or two of twenty rows). A GBrain search answers with a
 * JSON array of rows, each naming its page (`source_id`, `slug`) and the passage it matched (`chunk_id`), possibly
 * followed by notice lines. Only ids are kept: a person who opens one reads it with their own sign-in (`own-page.ts`).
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
  /** The brain the tool searched, read from its name (`<brain>__search`, behind a gateway's `<target>___`). */
  brain: string | null;
  refs: PageRef[];
}

/** No more are kept: a search's own limit is 20 at most by default. */
const MAX_REFS = 50;
const SEARCH_TOOL = /(?:^|___)([a-z0-9][a-z0-9-]*)__search$/;

export function pageRefsOf(tool: string, text: string): PageRefs | null {
  const start = text.search(/\S/);
  if (start === -1 || text[start] !== "[") return null;
  let rows: unknown;
  try {
    rows = jsonAt(text, start);
  } catch {
    return null;
  }
  if (!Array.isArray(rows)) return null;
  const refs: PageRef[] = [];
  let from = start;
  for (const row of rows) {
    if (refs.length >= MAX_REFS) break;
    if (!row || typeof row !== "object") continue;
    const { source_id: sourceId, slug, chunk_id: chunkId } = row as Record<string, unknown>;
    if (typeof sourceId !== "string" || typeof slug !== "string") continue;
    const named = text.indexOf(JSON.stringify(slug), from);
    // The row's own brace before its slug: where the row starts.
    const at = named === -1 ? -1 : Math.max(from, text.lastIndexOf("{", named));
    if (named !== -1) from = named;
    refs.push({
      rank: refs.length + 1,
      sourceId,
      slug,
      chunkId: typeof chunkId === "number" ? chunkId : null,
      at: at === -1 ? from : at,
    });
  }
  return refs.length > 0 ? { brain: SEARCH_TOOL.exec(tool)?.[1] ?? null, refs } : null;
}

/** The JSON value that starts at `start`, whatever text follows it (a search's notice lines). */
function jsonAt(text: string, start: number): unknown {
  let depth = 0;
  let quoted = false;
  for (let i = start; i < text.length; i++) {
    const c = text[i];
    if (quoted) {
      if (c === "\\") i++;
      else if (c === '"') quoted = false;
    } else if (c === '"') quoted = true;
    else if (c === "[" || c === "{") depth++;
    else if (c === "]" || c === "}") {
      depth--;
      if (depth === 0) return JSON.parse(text.slice(start, i + 1));
    }
  }
  throw new SyntaxError("unterminated");
}
