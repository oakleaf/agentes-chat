# 0272. A run on a small map: the brain pages its search named, opened with the viewer's own sign-in

- Status: Accepted
- Date: 2026-12-03
- Builds on: ADR 0016 (connectors), ADR 0099 addendum of 2026-11-15 (a personal connection: its person alone uses
  it), ADR 0190 (confidential results)
- Code: engine `connectors/page-refs.ts` (`pageRefsOf`), `connectors/mcp.ts` (the custom tool's `data.pages`,
  `traced`), `tools/gateway.ts` (`stubbed` drops `pages`; the step's `trace` only when `traced`),
  `connectors/own-page.ts` (`readOwnPage`); route `POST /organizations/{orgId}/brain-pages/read`; web
  `components/RunMap.tsx` (`RunMap`, `RunMapButton`); tests `packages/engine/test/brain-page-refs.test.ts`,
  `packages/engine/test/confidential-results.test.ts` ("the pages a stubbed search named"), `apps/web/test/run-map.test.tsx`

## Context

A brain search answers with a JSON array of rows, each naming a page (`source_id`, `slug`) and the passage it matched
(`chunk_id`). The run step keeps the first 4000 characters of a tool's answer (`shown`), which hold one or two of
twenty rows, so a person looking at a run cannot tell which pages its answer rested on. Showing the pages' text from
the agent's answer would show a person what the agent may read, not what they may.

## Decision

1. **The ids, not the text.** When a server by address answers, the connector reads the rows from the whole answer
   (a leading notice line passed over) and keeps at most 50 as `data.pages = { brain, refs }` on the step: rank, source,
   slug, chunk and where the row starts in the answer (past 4000, the step's text never showed it). `brain` is the
   brain the tool belongs to, from its name: `<brain>__<tool>`, behind a gateway's `<target>___`.
2. **Confidential answers keep none.** An answer stubbed for a caller that may not read it (ADR 0190) loses `pages`
   with its text: a page's name says what it holds.
3. **A page opens with the viewer's own sign-in.** `POST /organizations/{orgId}/brain-pages/read` (read permission)
   takes the connection the search went through (`serverId`, the step's `data.serverId`) and the passage it matched
   (`chunkId`), and uses only a working personal connection of the caller's (`owner_user_id` theirs, no `agent_id`,
   custom, active, not revoked) that lists the brain's `get_page` (`<brain>__get_page`, or
   `<target>___<brain>__get_page`), the newest first. Never the agent's connection nor the team's: what shows is what
   the person may read themselves.
   - Their own connection to the same server (`serverKey`) answers for the brain: the passage is read
     (`around_chunk_id`) on each of its targets that names the brain, or, when the page changed since the search and
     only one target can be meant, the page itself.
   - Another server is asked only where this workspace's own connections (a team's or an agent's) reach the brain, so
     a page's name never goes to a server of the person's that has nothing to do with the workspace. There its brain of
     that name counts only when it answers with the passage (a `window`): GBrain refuses a chunk the page does not
     hold, and a server that ignores the argument and sends a whole page proves nothing. A brain's name alone proves
     nothing (every person's own brain is called `brain`), so without a passage only the same server is asked. This is
     what lets a search an agent made through its own gateway, which no person signs in to, open with the person's
     own sign-in to the brain's door. A connection that fails is passed over for the next.
   - Limits: a chunk id is a brain database's own number, so two unrelated brains could hold the same one on a page of
     the same name; the workspace's door rule narrows that to brains the workspace reaches. A page re-chunked since the
     search no longer holds the passage on another server, and answers `no_connection` there.
   - No connection of theirs reaching the brain answers `no_connection`; their sign-in to it not reaching the page,
     `not_readable`. The read is the person's own, outside any run, so it is not a run's tool call and has no
     approval. What shows is the passage around the match (or the page's text), never stored here.

4. **The step names its call's place in the run's trace** (`trace: { traceId, spanId }`) only when the call carried
   the run's `traceparent` (`traced`): a catalog or Composio call never did. An approved call's step names it too.
5. **The map** is a panel over the page from "Map" on a run's last reply, for people who see agents' work: its agent,
   each call (lit while it runs), each skill it loaded (`load_skill`), and every search's pages, hollow past the cut.

## Consequences

- A person sees which pages a run's searches named even when the step's text shows one; reading one needs their own
  connection to the brain.
- The page's text is never stored by Agentes: it is read on each open.
