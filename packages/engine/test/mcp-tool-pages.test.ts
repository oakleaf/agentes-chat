import { expect, test } from "bun:test";
import { InMemoryTransport } from "@modelcontextprotocol/sdk/inMemory.js";
import { Server } from "@modelcontextprotocol/sdk/server/index.js";
import { ListToolsRequestSchema } from "@modelcontextprotocol/sdk/types.js";
import { mcpSessionOver } from "../src";
import { LIST_MAX_PAGES } from "../src/connectors/mcp";

/** A server that hands its tools out over `pages`, each a list of names; `next` picks the cursor after page `i`. */
async function paged(pages: string[][], next = (i: number) => (i + 1 < pages.length ? String(i + 1) : undefined)) {
  const server = new Server({ name: "paged", version: "1" }, { capabilities: { tools: {} } });
  server.setRequestHandler(ListToolsRequestSchema, async (req) => {
    const i = Number(req.params?.cursor ?? 0);
    const tools = (pages[i] ?? []).map((name) => ({ name, inputSchema: { type: "object" as const } }));
    const nextCursor = next(i);
    return nextCursor === undefined ? { tools } : { tools, nextCursor };
  });
  const [client, transport] = InMemoryTransport.createLinkedPair();
  await server.connect(transport);
  return mcpSessionOver(client);
}

test("a listing reads past empty and short pages to the last one", async () => {
  // A gateway that drops the caller's forbidden tools from each page: 40 tools over 23 pages, the first 8 empty.
  const pages: string[][] = Array.from({ length: 23 }, () => []);
  for (let t = 0; t < 40; t++) pages[8 + (t % 15)]?.push(`tool_${t}`);
  const s = await paged(pages);
  const tools = await s.listTools();
  expect(tools).toHaveLength(40);
  expect(tools.map((t) => t.name)).toContain("tool_39");
  await s.close();
});

test("a server that pages forever fails the listing instead of giving part of it", async () => {
  const s = await paged([["first"]], (i) => String(i + 1));
  await expect(s.listTools()).rejects.toThrow(`ran past ${LIST_MAX_PAGES} pages`);
});

test("a cursor that comes back fails the listing", async () => {
  const s = await paged([["a"], ["b"]], () => "1");
  await expect(s.listTools()).rejects.toThrow("repeated a page");
});
