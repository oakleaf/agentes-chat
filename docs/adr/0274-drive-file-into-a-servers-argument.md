# 0274. A Drive file goes into a connected server's tool by its id

- Status: Accepted
- Date: 2026-12-26
- Builds on: ADR 0053 (who decides an approval), ADR 0202 (what an agent may do with a file)
- Code: engine `connectors/mcp.ts` (`base64Args`, `withFileIds`, `fillFileBytes`); test
  `packages/engine/test/mcp-files.test.ts`

## Context

Many servers take a document inside the call, as base64. An agent that got one from its mail has it as a Drive file, and
a model can't write out a file's bytes. Only Composio's tools took a file by its id.

## Decision

1. **The server's own schema says where.** A text argument whose `contentEncoding` or name says base64 takes
   `file <id>` too, and its bytes are filled in as the call leaves. Any other text goes on as written.
2. **Only a file the agent itself may read:** the right to read the Drive, and the file's own access.
3. **Never on a call that waits for a person,** here or at a company's door: they would approve an id, not the file.
4. **Never into a tool that only looks:** it asks nobody at any level, so it is offered no file.
5. **2 MB a call,** all its files together: a gateway on the way may hold a call twice within 6 MB.

## Not covered

What is inside a file is not searched for credentials, as arguments of a routine's run are. A run an app's message
started (ADR 0252) may send a file through a tool someone let run for good, as Composio's file arguments already may. An argument inside a list or
an object, or one that may be null, takes no file.
