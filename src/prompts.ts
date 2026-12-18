// The MCP prompts this server registers (`prompts/list`, `prompts/get`): three
// first messages a newcomer can pick right after connecting, each answerable
// with this server's own tools and the simulated org `orient` describes.
//
// THE TEXTS ARE THE WEB'S `STARTER_PROMPTS`, word for word and in the same
// order (apps/web/src/lib/onboarding-copy.ts: the dashboard, the OAuth approval
// page and /docs/mcp show them). This package ships standalone to npm and
// cannot import from apps/web, so it keeps its own copy;
// apps/web/src/lib/starter-prompts-parity.test.ts compares the two.
// decisions/2026-12-17-1650-mcp-compact-list-results.md.

import type { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";

export interface StarterPrompt {
  /** The `prompts/list` name. */
  name: string;
  title: string;
  /** What the prompt asks and which tools answer it, stated declaratively. */
  description: string;
  /** The user message `prompts/get` returns: the web's starter question. */
  text: string;
}

export const MCP_STARTER_PROMPTS: readonly StarterPrompt[] = [
  {
    name: "tour",
    title: "Tour the simulated company",
    description: "Asks which APIs the server mocks and what is in the simulated data set; orient answers it in one call.",
    text: "Call the SandboxAPIs orient tool, then tell me which APIs it mocks and what is in the data set.",
  },
  {
    name: "unreviewed_pull_requests",
    title: "Open pull requests with no approving review",
    description:
      "Asks for the five newest open pull requests in the flagship repository and which of them has no approving review; list_pull_requests and get_pull_request answer it.",
    text: "Using SandboxAPIs, list the five newest open pull requests in olympus-labs/parthenon and tell me which have no approving review.",
  },
  {
    name: "pin_github_tests",
    title: "Point GitHub tests at a pinned snapshot",
    description:
      "Asks a coding agent to point a project's GitHub client (e.g. Octokit) at a pinned snapshot host with a made-up token; get_snapshot returns the host and the client setup.",
    text: "Use SandboxAPIs get_snapshot to point this project's GitHub tests at a pinned mock host, with a made-up token instead of our real one.",
  },
];

/** Register every starter prompt. No arguments: each is a complete first
 *  message. Registering one also declares the `prompts` capability. */
export function registerPrompts(server: McpServer): void {
  for (const p of MCP_STARTER_PROMPTS) {
    server.registerPrompt(p.name, { title: p.title, description: p.description }, () => ({
      description: p.description,
      messages: [{ role: "user", content: { type: "text", text: p.text } }],
    }));
  }
}
