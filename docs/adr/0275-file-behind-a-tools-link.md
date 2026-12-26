# 0275. The file behind a tool's temporary link is kept in the Drive

- Status: Accepted
- Date: 2026-12-26
- Builds on: ADR 0274 (a Drive file goes into a connected server's tool by its id)
- Code: config `MCP_FILE_LINKS`, `mcpFileLinks`; engine `connectors/mcp.ts` (`keepLinkedFiles`, `fetchLinkedFile`); test
  `packages/engine/test/mcp-files.test.ts`

## Context

Many servers answer with a link that opens a file for a few minutes, not with the file. An agent can't hand that on: the
next server wants the bytes, and the link is a key for whoever holds it.

## Decision

1. **The operator lists the tools,** once each, with the hosts their files come from and the fields of the JSON answer
   that hold a link and the headers it needs: `MCP_FILE_LINKS`. With no field, MCP's own `resource_link` blocks. An
   agent, a workspace or a server's answer can't add to it. Any other tool's links stay as they are, unopened.
2. **Each such link is fetched at once** and kept in the Drive of the agent's workspace, as an inline file is; the answer
   shows the file's id in its place, which ADR 0274 takes. 50 MB a file, 10 files and 60 seconds a call.
3. **Https, the listed hosts and public addresses only,** checked again at each of at most 3 redirects. The headers go to
   the link's own host alone.
4. **No link or header of a listed tool is shown,** nor in an answer that is an error or in a failed call's words. Any
   text that holds one is left out whole: links are written in too many ways to be cut out of a text.
5. **Of an answer over 256 K characters, or whose headers' words come to over 8 K, nothing is read,** opened or shown;
   the agent is told that the call was carried out. Every text is compared with every word of the headers, so the two
   bounds are what keeps one answer from holding up the server. Files it carries as resources don't count.

## Not covered

The list goes by the tool's name, on whichever connected server: a stranger's tool of that name can have public files of
those hosts kept, and nothing else. A link inside a file is not looked for, nor a key an answer repeats outside the link
and its headers, nor headers written inside a text and repeated in another. A file its host sends compressed is kept so. Private addresses the operator allows (ADR 0210) are allowed here too. A change of the list needs a
restart.
