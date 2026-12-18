// The three starter prompts are listed, returned, and declared as a capability.
// decisions/2026-12-17-1650-mcp-compact-list-results.md.

import { beforeAll, describe, expect, it } from "vitest";
import { Client } from "@modelcontextprotocol/sdk/client/index.js";
import { InMemoryTransport } from "@modelcontextprotocol/sdk/inMemory.js";
import { createSandboxMcpServer } from "./server.js";
import { MCP_STARTER_PROMPTS } from "./prompts.js";
import type { McpTransport } from "./transport.js";

// prompts/list and prompts/get make no request, so a transport that refuses
// every call proves it.
const noRequests: McpTransport = {
  restGet: () => Promise.reject(new Error("a prompt made a request")),
  gqlPost: () => Promise.reject(new Error("a prompt made a request")),
};

describe("starter prompts", () => {
  let client: Client;
  beforeAll(async () => {
    const { server } = createSandboxMcpServer({ transport: noRequests });
    const [c, s] = InMemoryTransport.createLinkedPair();
    await server.connect(s);
    client = new Client({ name: "prompts-test", version: "0.0.0" });
    await client.connect(c);
  });

  it("declares the prompts capability", () => {
    expect(client.getServerCapabilities()?.prompts).toBeDefined();
  });

  it("lists three prompts, in order, each with a title and description and no arguments", async () => {
    const { prompts } = await client.listPrompts();
    expect(prompts.map((p) => p.name)).toEqual(["tour", "unreviewed_pull_requests", "pin_github_tests"]);
    for (const p of prompts) {
      expect(p.title, p.name).toBeTruthy();
      expect(p.description, p.name).toBeTruthy();
      expect(p.description, p.name).not.toContain("—");
      expect(p.arguments ?? [], p.name).toEqual([]);
    }
  });

  it("returns each prompt's question as one user message", async () => {
    for (const p of MCP_STARTER_PROMPTS) {
      const got = await client.getPrompt({ name: p.name });
      expect(got.messages).toEqual([{ role: "user", content: { type: "text", text: p.text } }]);
    }
  });

  it("names only tools this server registers", async () => {
    const tools = new Set((await client.listTools()).tools.map((t) => t.name));
    for (const p of MCP_STARTER_PROMPTS) {
      const named = [...`${p.text} ${p.description}`.matchAll(/\b([a-z]+(?:_[a-z]+)+|orient)\b/g)].map((m) => m[1]!);
      for (const n of named) expect(tools.has(n), `${p.name} names ${n}`).toBe(true);
    }
  });
});
