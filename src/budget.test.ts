// THE AGENT PATH — what a tool result says about the wall, and what `orient`
// says before an agent ever reaches one.
//
// Everything here runs against a STUB TRANSPORT rather than the in-process
// renderers, for one reason: the facts under test are carried by HEADERS the
// gateway stamps, and the renderers do not stamp them (the gateway does, on its
// way out). A test that could only produce a 200 from a renderer could not
// exercise a single line of `hintsOf`. So each case states the exact response
// the gateway would have produced, and asserts what the tool makes of it.

import { describe, expect, it } from "vitest";
import { Client } from "@modelcontextprotocol/sdk/client/index.js";
import { InMemoryTransport } from "@modelcontextprotocol/sdk/inMemory.js";
import { createSandboxMcpServer } from "./server.js";
import { buildOrientation } from "./discovery.js";
import { McpUniverse } from "./universe.js";
import { readHints, type McpTransport, type RestResult } from "./transport.js";
import {
  ANON_HOURLY_LIMIT,
  DEFAULT_CONFIG,
  FREE_HOURLY_LIMIT,
  LINK_ACCOUNT_DESCRIPTION,
  LOGIN_URL,
  MCP_SIGN_IN_URL,
  OAUTH_SCOPE,
  PRICING_URL,
  UPGRADE_URL_ANONYMOUS,
  type McpConfig,
} from "./config.js";
import { hostedAnonymousRefusalMessage, readBudget, resetsInSeconds, toAccess } from "./budget.js";

const NOW_SEC = 1_900_000_000;

/** GitHub's `/rate_limit` body, in the shape the renderer serves it: one
 *  enforced bucket reported under every resource name. */
const rateLimitBody = (limit: number, remaining: number, reset: number): unknown => ({
  resources: { core: { limit, remaining, used: limit - remaining, reset } },
  rate: { limit, remaining, used: limit - remaining, reset },
});

/** A transport that answers each path from a fixture table, so a test can state
 *  a whole gateway response — status, body AND headers — in one place. */
function stubTransport(
  routes: Record<string, { status: number; body: unknown; headers?: Record<string, string> }>,
  opts: { keyed?: boolean; remote?: boolean } = {},
): McpTransport {
  const answer = (path: string): RestResult => {
    const hit = routes[path] ?? { status: 404, body: { message: "Not Found" } };
    return {
      status: hit.status,
      body: hit.body,
      ok: hit.status >= 200 && hit.status < 300,
      hints: readHints(new Headers(hit.headers ?? {})),
    };
  };
  return {
    ...(opts.keyed === undefined ? {} : { keyed: opts.keyed }),
    ...(opts.remote === undefined ? {} : { remote: opts.remote }),
    restGet: (_provider, path) => Promise.resolve(answer(path)),
    gqlPost: (_provider) => Promise.resolve(answer("/graphql")),
  };
}

/** The over-limit response the gateway produces for an anonymous caller on the
 *  GitHub host — status, body and both error-only headers, as captured in
 *  `packages/gateway/src/tiered-refusal.test.ts`. */
const REFUSED = {
  status: 403,
  body: {
    message:
      "API rate limit exceeded. This MCP server is running without a key (60 requests/hour). " +
      "Set SANDBOXAPIS_API_KEY to a free key for 600/hour and opt-in scratch writes: https://sandboxapis.dev/upgrade?from=anonymous",
    documentation_url: "https://sandboxapis.dev/upgrade?from=anonymous",
    status: "403",
  },
  headers: {
    "x-sandboxapis-tier": "anonymous",
    "x-sandboxapis-upgrade": "https://sandboxapis.dev/upgrade?from=anonymous",
    "retry-after": "600",
  },
};

/** Talk to the server the way an agent does — over the protocol, not by calling
 *  the handler — so the tool registration is under test too. */
async function connect(transport: McpTransport): Promise<Client> {
  const { server } = createSandboxMcpServer({ transport });
  const client = new Client({ name: "budget-test", version: "1.0.0" });
  const [a, b] = InMemoryTransport.createLinkedPair();
  await Promise.all([server.connect(b), client.connect(a)]);
  return client;
}

/** The JSON payload out of a tool result. */
function payload(result: unknown): Record<string, unknown> {
  const content = (result as { content: Array<{ type: string; text?: string }> }).content;
  const first = content[0];
  if (!first || first.type !== "text" || !first.text) throw new Error("expected text content");
  return JSON.parse(first.text) as Record<string, unknown>;
}

describe("A — a refused tool result carries the upgrade as data", () => {
  it("a 403 with both headers yields upgrade with the rung, the URL and retry-after", async () => {
    const client = await connect(stubTransport({ "/users/athena": REFUSED }));
    const result = await client.callTool({ name: "get_user", arguments: { provider: "github", login: "athena" } });
    expect(result.isError).toBe(true);
    const p = payload(result);
    // The four fields that were always there are untouched — `upgrade` is
    // additive, never a replacement for the provider's own body.
    expect(p["provider"]).toBe("github");
    expect(p["path"]).toBe("/users/athena");
    expect(p["status"]).toBe(403);
    expect(p["body"]).toEqual(REFUSED.body);
    expect(p["upgrade"]).toEqual({
      tier: "anonymous",
      url: "https://sandboxapis.dev/upgrade?from=anonymous",
      retryAfterSeconds: 600,
    });
  });

  it("a 403 with only the tier header yields upgrade with no url — Scale's hourly burst", async () => {
    // The gateway omits `x-sandboxapis-upgrade` entirely when there is nothing
    // to offer, and the tool must reproduce that ABSENCE rather than an empty
    // string: a client that checks presence would read `""` as "unavailable".
    const client = await connect(
      stubTransport({
        "/users/athena": {
          status: 403,
          body: { message: "API rate limit exceeded. This is your HOURLY burst, not your daily allowance." },
          headers: { "x-sandboxapis-tier": "scale" },
        },
      }),
    );
    const p = payload(await client.callTool({ name: "get_user", arguments: { provider: "github", login: "athena" } }));
    expect(p["upgrade"]).toEqual({ tier: "scale" });
    expect(Object.keys(p["upgrade"] as object)).toEqual(["tier"]);
  });

  it("a 200 carries no upgrade at all", async () => {
    const client = await connect(stubTransport({ "/users/athena": { status: 200, body: { login: "athena" } } }));
    const p = payload(await client.callTool({ name: "get_user", arguments: { provider: "github", login: "athena" } }));
    expect(Object.keys(p).sort()).toEqual(["body", "path", "provider", "status"]);
    expect(p["upgrade"]).toBeUndefined();
  });

  it("a coverage 404 carries no upgrade — it sells nothing — but does hand over the manifest", async () => {
    // DECISIONS 2026-08-11: the coverage 404's BODY is an exact provider
    // mirror and the pointer is the header. Nothing about that changes; the
    // tool simply reads the header the caller would otherwise have to.
    const client = await connect(
      stubTransport({
        "/users/athena": {
          status: 404,
          body: { message: "Not Found", documentation_url: "https://docs.github.com/rest" },
          headers: { "x-sandboxapis-coverage": "https://sandboxapis.dev/coverage" },
        },
      }),
    );
    const p = payload(await client.callTool({ name: "get_user", arguments: { provider: "github", login: "athena" } }));
    expect(p["upgrade"]).toBeUndefined();
    expect(p["coverage"]).toBe("https://sandboxapis.dev/coverage");
    expect(p["body"]).toEqual({ message: "Not Found", documentation_url: "https://docs.github.com/rest" });
  });

  it("a read-only 403 carries no upgrade — no tier ever grants a write", async () => {
    const client = await connect(
      stubTransport({
        "/users/athena": { status: 403, body: { message: "This universe is read-only." } },
      }),
    );
    const p = payload(await client.callTool({ name: "get_user", arguments: { provider: "github", login: "athena" } }));
    expect(p["upgrade"]).toBeUndefined();
    expect(p["coverage"]).toBeUndefined();
  });

  it("the GraphQL tool and search_commits_by_author carry it too", async () => {
    // The three error paths in tools.ts, all of which an agent can reach.
    const gql = await connect(stubTransport({ "/graphql": REFUSED }));
    const gqlPayload = payload(await gql.callTool({ name: "list_issues", arguments: { provider: "linear" } }));
    expect(gqlPayload["transport"]).toBe("graphql");
    expect((gqlPayload["upgrade"] as { tier: string }).tier).toBe("anonymous");

    const commits = await connect(stubTransport({}));
    const commitsPayload = payload(await commits.callTool({ name: "search_commits_by_author", arguments: { author: "athena" } }));
    // The stub answers every unknown path with a bare 404 and no headers, so
    // there is nothing to offer — and the tool must not invent one.
    expect(commitsPayload["error"]).toContain("Could not read commits");
    expect(commitsPayload["upgrade"]).toBeUndefined();

    const refusedCommits = await connect(
      stubTransport({ "/repos/olympus-labs/parthenon/commits?per_page=100&page=1": REFUSED }),
    );
    const refusedPayload = payload(await refusedCommits.callTool({ name: "search_commits_by_author", arguments: { author: "athena" } }));
    expect(refusedPayload["upgrade"]).toEqual({
      tier: "anonymous",
      url: "https://sandboxapis.dev/upgrade?from=anonymous",
      retryAfterSeconds: 600,
    });
  });
});

describe("B — orient states the budget up front", () => {
  const orgRoutes = {
    "/orgs/olympus-labs": { status: 200, body: { login: "olympus-labs", name: "Olympus Labs" } },
    "/orgs/olympus-labs/teams?per_page=100": { status: 200, body: [] },
    "/orgs/olympus-labs/repos?sort=pushed&per_page=100": { status: 200, body: [] },
  };

  it("an UNKEYED server reports the anonymous rung, the live numbers, and the counting route", async () => {
    const u = new McpUniverse({
      transport: stubTransport(
        { ...orgRoutes, "/rate_limit": { status: 200, body: rateLimitBody(60, 12, NOW_SEC + 900) } },
        { keyed: false },
      ),
    });
    const o = await buildOrientation(u);
    expect(o.access).toEqual({
      keyed: false,
      limit: 60,
      remaining: 12,
      reset: NOW_SEC + 900,
      upgradeUrl: UPGRADE_URL_ANONYMOUS,
      note:
        `Anonymous: ${ANON_HOURLY_LIMIT} requests/hour shared across every provider host; ` +
        `set SANDBOXAPIS_API_KEY to a free key for ${FREE_HOURLY_LIMIT}/hour and opt-in scratch writes.`,
    });
  });

  it("an UNKEYED hosted endpoint names the header, not the environment variable", async () => {
    const u = new McpUniverse({
      transport: stubTransport(
        { ...orgRoutes, "/rate_limit": { status: 200, body: rateLimitBody(60, 12, NOW_SEC + 900) } },
        { keyed: false, remote: true },
      ),
    });
    const o = await buildOrientation(u);
    expect(o.access.note).toBe(
      `Anonymous: ${ANON_HOURLY_LIMIT} requests/hour shared across every provider host; ` +
        `send a free key as Authorization: Bearer sk_live_… on the MCP endpoint for ${FREE_HOURLY_LIMIT}/hour and opt-in scratch writes.`,
    );
    expect(o.access.note).not.toContain("SANDBOXAPIS_API_KEY");
  });

  it("a KEYED server reports its real limit and points at the plans page, not a guessed rung", async () => {
    // The rung a key is on is knowable only from a REFUSAL
    // (`x-sandboxapis-tier`). Inferring "free" from 600/hour would be a guess
    // presented as a fact, so the note says what IS known and the URL is the
    // page that states every rung honestly.
    const u = new McpUniverse({
      transport: stubTransport(
        { ...orgRoutes, "/rate_limit": { status: 200, body: rateLimitBody(6000, 5999, NOW_SEC + 60) } },
        { keyed: true },
      ),
    });
    const o = await buildOrientation(u);
    expect(o.access.keyed).toBe(true);
    expect(o.access.limit).toBe(6000);
    expect(o.access.upgradeUrl).toBe(PRICING_URL);
    // Grouped, like every figure the refusal prose quotes.
    expect(o.access.note).toBe("Keyed: 6,000/hour; when a refusal arrives, tool results carry `upgrade` with the next rung.");
    expect(o.access.note).not.toContain("free tier");
  });

  it("omits the numbers rather than inventing them when the budget read fails, and says so", async () => {
    const u = new McpUniverse({
      transport: stubTransport({ ...orgRoutes, "/rate_limit": { status: 503, body: { message: "unavailable" } } }, { keyed: false }),
    });
    const o = await buildOrientation(u);
    expect(o.access.limit).toBeUndefined();
    expect(o.access.remaining).toBeUndefined();
    expect(o.access.reset).toBeUndefined();
    expect(o.access.upgradeUrl).toBe(UPGRADE_URL_ANONYMOUS);
    expect(o.access.note).toContain("could not be read");
    expect(o.access.note).toContain("503");
    // Everything else about orientation still resolves — a budget read that
    // failed must not cost an agent its base URLs.
    expect(o.providers.length).toBeGreaterThan(0);
  });

  it("a body without a numeric resources.core is treated as unreadable, not as zero", async () => {
    const u = new McpUniverse({
      transport: stubTransport({ "/rate_limit": { status: 200, body: { resources: {} } } }, { keyed: true }),
    });
    const budget = await readBudget(u);
    expect(budget.numbers).toBeUndefined();
    expect(toAccess(budget).limit).toBeUndefined();
    expect(toAccess(budget).note).toContain("could not be read");
  });

  it("a transport that states no key is unkeyed — the safe direction to be wrong in", async () => {
    const u = new McpUniverse({ transport: stubTransport({}) });
    expect(u.keyed).toBe(false);
  });
});

describe("C — check_budget", () => {
  it("is registered, takes no required argument, and states in its first sentence that it is free", async () => {
    const client = await connect(stubTransport({}));
    const { tools } = await client.listTools();
    const tool = tools.find((t) => t.name === "check_budget");
    expect(tool, "check_budget must appear in tools/list").toBeDefined();
    expect(tool!.description!.split(".")[0]!.toLowerCase()).toContain("costs nothing");
    // A fact about the call, never an instruction about when to make it
    // (decisions/2026-12-14-2125-mcp-tool-descriptions-declarative.md).
    expect(tool!.description!.toLowerCase()).not.toContain("call it");
    // `provider` is optional: an agent must be able to call this with `{}`.
    expect(tool!.inputSchema.required ?? []).toEqual([]);
  });

  it("returns the window, the countdown and the upgrade route", async () => {
    const client = await connect(
      stubTransport({ "/rate_limit": { status: 200, body: rateLimitBody(60, 3, NOW_SEC + 300) } }, { keyed: false }),
    );
    const p = payload(await client.callTool({ name: "check_budget", arguments: {} }));
    expect(p["keyed"]).toBe(false);
    expect(p["limit"]).toBe(60);
    expect(p["remaining"]).toBe(3);
    expect(p["reset"]).toBe(NOW_SEC + 300);
    expect(typeof p["resetsInSeconds"]).toBe("number");
    expect(p["upgradeUrl"]).toBe(UPGRADE_URL_ANONYMOUS);
    // The read is GitHub's, whichever host the agent named — stated, not implied.
    expect(p["readFrom"]).toBe("github");
    expect(p["readPath"]).toBe("/rate_limit");
    expect(p["provider"]).toBe("github");
  });

  it("names the host the agent asked about while still reading the one shared window", async () => {
    const client = await connect(
      stubTransport({ "/rate_limit": { status: 200, body: rateLimitBody(600, 600, NOW_SEC) } }, { keyed: true }),
    );
    const p = payload(await client.callTool({ name: "check_budget", arguments: { provider: "gitlab" } }));
    expect(p["provider"]).toBe("gitlab");
    expect(p["readFrom"]).toBe("github");
    expect(p["upgradeUrl"]).toBe(PRICING_URL);
  });

  it("computes resetsInSeconds from the clock, and never counts backwards", () => {
    // A fixed clock, so the arithmetic is asserted rather than the wall time.
    expect(resetsInSeconds(NOW_SEC + 300, NOW_SEC * 1000)).toBe(300);
    expect(resetsInSeconds(NOW_SEC + 1, NOW_SEC * 1000 + 999)).toBe(1);
    // A window that has already rolled is 0 remaining seconds, not a negative
    // countdown an agent would sleep on.
    expect(resetsInSeconds(NOW_SEC - 42, NOW_SEC * 1000)).toBe(0);
  });

  it("refuses to guess when the budget cannot be read", async () => {
    const client = await connect(stubTransport({ "/rate_limit": { status: 500, body: {} } }, { keyed: false }));
    const result = await client.callTool({ name: "check_budget", arguments: {} });
    expect(result.isError).toBe(true);
    const p = payload(result);
    expect(p["limit"]).toBeUndefined();
    expect(p["remaining"]).toBeUndefined();
    expect(p["error"]).toContain("Could not read the budget");
    // Still useful: the two facts that do not depend on the read.
    expect(p["keyed"]).toBe(false);
    expect(p["upgradeUrl"]).toBe(UPGRADE_URL_ANONYMOUS);
  });
});

describe("F — OAuth metadata: the hosted endpoint declares it, the stdio package does not", () => {
  const METADATA = "https://api.sandboxapis.dev/.well-known/oauth-protected-resource";

  async function connectWith(transport: McpTransport, config: Partial<McpConfig> = {}): Promise<Client> {
    const { server } = createSandboxMcpServer({ transport, config });
    const client = new Client({ name: "oauth-meta-test", version: "1.0.0" });
    const [a, b] = InMemoryTransport.createLinkedPair();
    await Promise.all([server.connect(b), client.connect(a)]);
    return client;
  }

  it("with no metadata URL (the stdio package's DEFAULT_CONFIG) no tool carries _meta and no refusal a linking challenge", async () => {
    expect(DEFAULT_CONFIG.oauthResourceMetadataUrl).toBeUndefined();
    const client = await connectWith(stubTransport({ "/users/athena": REFUSED }));
    const { tools } = await client.listTools();
    expect(tools).toHaveLength(10);
    for (const t of tools) expect(t._meta, t.name).toBeUndefined();
    const refused = await client.callTool({ name: "get_user", arguments: { provider: "github", login: "athena" } });
    expect(refused.isError).toBe(true);
    expect(refused._meta).toBeUndefined();
  });

  it("with one, every tool declares noauth + oauth2 and an anonymous refusal carries mcp/www_authenticate", async () => {
    const client = await connectWith(stubTransport({ "/users/athena": REFUSED }, { remote: true }), { oauthResourceMetadataUrl: METADATA });
    const { tools } = await client.listTools();
    for (const t of tools) {
      expect(t._meta?.["securitySchemes"], t.name).toEqual([{ type: "noauth" }, { type: "oauth2", scopes: [OAUTH_SCOPE] }]);
    }
    const refused = await client.callTool({ name: "get_user", arguments: { provider: "github", login: "athena" } });
    expect(refused._meta).toEqual({
      "mcp/www_authenticate": [
        `Bearer resource_metadata="${METADATA}", error="insufficient_scope", error_description="${LINK_ACCOUNT_DESCRIPTION}"`,
      ],
    });
    // The upgrade block is still there beside it.
    expect(payload(refused)["upgrade"]).toMatchObject({ tier: "anonymous" });
  });

  it("a keyed refusal, a non-budget error and a success carry none", async () => {
    const keyedRefusal = { ...REFUSED, headers: { "x-sandboxapis-tier": "free", "x-sandboxapis-upgrade": "https://sandboxapis.dev/upgrade?from=free" } };
    const keyed = await connectWith(stubTransport({ "/users/athena": keyedRefusal }, { keyed: true, remote: true }), { oauthResourceMetadataUrl: METADATA });
    expect((await keyed.callTool({ name: "get_user", arguments: { provider: "github", login: "athena" } }))._meta).toBeUndefined();
    const anon = await connectWith(
      stubTransport({ "/users/nobody": { status: 404, body: { message: "Not Found" } }, "/users/athena": { status: 200, body: { login: "athena" } } }, { remote: true }),
      { oauthResourceMetadataUrl: METADATA },
    );
    expect((await anon.callTool({ name: "get_user", arguments: { provider: "github", login: "nobody" } }))._meta).toBeUndefined();
    expect((await anon.callTool({ name: "get_user", arguments: { provider: "github", login: "athena" } }))._meta).toBeUndefined();
  });
});

describe("G — the anonymous refusal on the HOSTED endpoint says what to do, in words (decisions/2026-10-15-1924-mcp-auth-address.md)", () => {
  const METADATA = "https://api.sandboxapis.dev/.well-known/oauth-protected-resource";

  async function call(transport: McpTransport, config: Partial<McpConfig> = {}) {
    const { server } = createSandboxMcpServer({ transport, config });
    const client = new Client({ name: "hosted-refusal-test", version: "1.0.0" });
    const [a, b] = InMemoryTransport.createLinkedPair();
    await Promise.all([server.connect(b), client.connect(a)]);
    return client.callTool({ name: "get_user", arguments: { provider: "github", login: "athena" } });
  }

  it("leads with the wait, the free figure, the /mcp/auth address and the login URL; upgrade and _meta unchanged", async () => {
    const refused = await call(stubTransport({ "/users/athena": REFUSED }, { remote: true }), { oauthResourceMetadataUrl: METADATA });
    expect(refused.isError).toBe(true);
    const text = (refused.content as Array<{ text: string }>)[0]!.text;
    const p = JSON.parse(text) as Record<string, unknown>;
    expect(Object.keys(p)[0]).toBe("message");
    const message = p["message"] as string;
    expect(message).toContain("It resets in about 10 minutes.");
    expect(message).toContain(`${FREE_HOURLY_LIMIT} requests an hour`);
    expect(message).toContain(`reconnect this connector to ${MCP_SIGN_IN_URL} with "Sign in now"`);
    expect(MCP_SIGN_IN_URL).toBe("https://api.sandboxapis.dev/mcp/auth");
    expect(message).toContain(`create a free key at ${LOGIN_URL}`);
    expect(LOGIN_URL).toBe("https://sandboxapis.dev/login");
    expect(message).not.toMatch(/—/);
    expect(p["upgrade"]).toEqual({ tier: "anonymous", url: UPGRADE_URL_ANONYMOUS, retryAfterSeconds: 600 });
    expect(refused._meta).toEqual({
      "mcp/www_authenticate": [`Bearer resource_metadata="${METADATA}", error="insufficient_scope", error_description="${LINK_ACCOUNT_DESCRIPTION}"`],
    });
  });

  it("rounds the wait up to whole minutes and never invents one", () => {
    expect(hostedAnonymousRefusalMessage(1)).toContain("about 1 minute.");
    expect(hostedAnonymousRefusalMessage(61)).toContain("about 2 minutes.");
    expect(hostedAnonymousRefusalMessage(3600)).toContain("about 60 minutes.");
    const none = hostedAnonymousRefusalMessage(undefined);
    expect(none).toContain("It resets when the hourly window rolls over.");
    expect(none).not.toMatch(/about \d/);
  });

  it("the stdio refusal and a keyed hosted refusal are exactly as before: no message", async () => {
    const stdio = await call(stubTransport({ "/users/athena": REFUSED }));
    expect(Object.keys(payload(stdio))).toEqual(["provider", "path", "status", "body", "upgrade"]);
    expect(JSON.stringify(payload(stdio))).toContain("Set SANDBOXAPIS_API_KEY");
    const keyedRefusal = { ...REFUSED, headers: { "x-sandboxapis-tier": "free", "x-sandboxapis-upgrade": "https://sandboxapis.dev/upgrade?from=free" } };
    const keyed = await call(stubTransport({ "/users/athena": keyedRefusal }, { keyed: true, remote: true }), { oauthResourceMetadataUrl: METADATA });
    expect(Object.keys(payload(keyed))).toEqual(["provider", "path", "status", "body", "upgrade"]);
    expect(payload(keyed)["upgrade"]).toEqual({ tier: "free", url: "https://sandboxapis.dev/upgrade?from=free" });
  });
});
