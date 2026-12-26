// The SandboxAPIs MCP server: an agent's front door. Wires the discovery + query
// tools over a universe (the live artifact + optional snapshot registry).

import { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import { McpUniverse, type McpUniverseDeps } from "./universe.js";
import { registerTools } from "./tools.js";
import { registerPrompts } from "./prompts.js";
import pkg from "../package.json" with { type: "json" };
import registry from "../server.json" with { type: "json" };

/** Announced in the `initialize` handshake. Read from package.json rather than
 *  written out, because a hand-maintained copy drifts: 0.2.0 shipped announcing
 *  itself as "0.1.0", which is precisely the signal a client would use to spot
 *  the stale-package problem that release existed to fix. esbuild inlines this
 *  at bundle time; tsx resolves it directly in dev. */
export const SERVER_VERSION: string = pkg.version;

/** The registry entry's one-liner, title and docs link (server.json), read the
 *  same way and for the same reason: the hosted endpoint's server card
 *  (packages/gateway/src/server-card.ts) states them, and a second copy of the
 *  sentence would drift from the one the MCP registry publishes. */
export const SERVER_DESCRIPTION: string = registry.description;
export const SERVER_TITLE: string = registry.title;
export const SERVER_WEBSITE_URL: string = registry.websiteUrl;
/** The public source repository (package.json `repository.url`, without the
 *  `.git` npm writes). */
export const SERVER_REPOSITORY_URL: string = pkg.repository.url.replace(/\.git$/, "");

/** The `instructions` string the `initialize` handshake returns. Claude loads it
 *  into the model's context for every chat with the connector enabled, so it
 *  is what the model has when a user's first message is "what can I do with
 *  SandboxAPIs?". It names the three questions the tools answer with no other
 *  access, which are the three starter prompts (prompts.ts
 *  `MCP_STARTER_PROMPTS`, the web's `STARTER_PROMPTS`) in the same order. The
 *  connectors directory review requires declarative wording, and mcp.test.ts
 *  holds it to that, to under 1,200 characters, and to naming only registered
 *  tools. */
export const SERVER_INSTRUCTIONS =
  "SandboxAPIs serves read-only, API-compatible replicas of the developer tools you already use, all pre-loaded with the same simulated data set: one simulated company, `olympus-labs`. It does not run code and does not serve an LLM. " +
  "`orient` returns the providers, base URLs, org map, notable entry points, and how to pin a reproducible snapshot. " +
  "The other tools query that data set, and each provider's base URL serves the same data to an existing provider client directly. " +
  "The tools answer three questions with no other access. " +
  "Which APIs are mocked and what is in the data set: `orient` answers this in one call, and it is also the answer to a first question about what this server is or what it holds. " +
  "Which of the newest open pull requests in `olympus-labs/parthenon` have no approving review: `list_pull_requests` lists them, a few hundred characters an entry with summary set to true, and `get_pull_request` returns each one's reviews. " +
  "How to point a project's GitHub tests at a pinned mock host with a made-up token: `get_snapshot` returns the host and the client setup.";

export function createSandboxMcpServer(deps: McpUniverseDeps): { server: McpServer; universe: McpUniverse } {
  const universe = new McpUniverse(deps);
  const server = new McpServer({ name: "sandboxapis", version: SERVER_VERSION }, { instructions: SERVER_INSTRUCTIONS });
  registerTools(server, universe);
  registerPrompts(server);
  return { server, universe };
}
