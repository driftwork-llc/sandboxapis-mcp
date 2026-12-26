// The MCP prompts this server registers (`prompts/list`, `prompts/get`): three
// first messages a newcomer can pick right after connecting, each answerable
// with this server's own tools and the simulated org `orient` describes.
//
// EACH `question` IS THE WEB'S `STARTER_PROMPTS` ENTRY, word for word and in
// the same order (apps/web/src/lib/onboarding-copy.ts: the dashboard, the OAuth
// approval page and /docs/mcp show them). This package ships standalone to npm
// and cannot import from apps/web, so it keeps its own copy;
// apps/web/src/lib/starter-prompts-parity.test.ts compares the two.
// decisions/2026-12-17-1650-mcp-compact-list-results.md.
//
// `text`, the message `prompts/get` returns, is the question plus, where the
// question alone leaves the call arguments to the model, one sentence naming
// them. A person picks a prompt from the client's menu and never reads tool
// arguments, so the sentence goes only to the model; the words people see stay
// the question. decisions/2026-12-25-2344-starter-prompt-summary.md.

import type { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";

export interface StarterPrompt {
  /** The `prompts/list` name. */
  name: string;
  title: string;
  /** What the prompt asks and which tools answer it, stated declaratively. */
  description: string;
  /** The question as people read it: the web's starter prompt, word for word. */
  question: string;
  /** The user message `prompts/get` returns: `question`, then any sentence
   *  naming the tool arguments that keep the answer short. */
  text: string;
}

const TOUR = "Call the SandboxAPIs orient tool, then tell me which APIs it mocks and what is in the data set.";
const UNREVIEWED =
  "Using SandboxAPIs, list the five newest open pull requests in olympus-labs/parthenon and tell me which have no approving review.";
const PIN = "Use SandboxAPIs get_snapshot to point this project's GitHub tests at a pinned mock host, with a made-up token instead of our real one.";

/**
 * Without arguments the pull-request question costs about 226,000 characters
 * on the live GitHub host (2026-12-25): list_pull_requests at about 126,000 for
 * seven open entries, then get_pull_request at about 20,000 for each of five.
 * With summary: true on both calls it is about 37,000 (2,576 for the list, about
 * 6,900 for each pull request with its reviews), which leaves room in a chat
 * client's context on the first try.
 */
const UNREVIEWED_CALLS =
  "Call list_pull_requests with state: open and summary: true, then get_pull_request with summary: true for each of the five newest, and answer from the reviews it returns.";

export const MCP_STARTER_PROMPTS: readonly StarterPrompt[] = [
  {
    name: "tour",
    title: "Tour the simulated company",
    description: "Asks which APIs the server mocks and what is in the simulated data set; orient answers it in one call.",
    question: TOUR,
    text: TOUR,
  },
  {
    name: "unreviewed_pull_requests",
    title: "Open pull requests with no approving review",
    description:
      "Asks for the five newest open pull requests in the flagship repository and which of them has no approving review; list_pull_requests and get_pull_request answer it, each with summary set to true.",
    question: UNREVIEWED,
    text: `${UNREVIEWED} ${UNREVIEWED_CALLS}`,
  },
  {
    name: "pin_github_tests",
    title: "Point GitHub tests at a pinned snapshot",
    description:
      "Asks a coding agent to point a project's GitHub client (e.g. Octokit) at a pinned snapshot host with a made-up token; get_snapshot returns the host and the client setup.",
    question: PIN,
    text: PIN,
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
