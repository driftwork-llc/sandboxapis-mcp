// MCP tool registrations. Discovery (orient) + query tools that answer through
// the renderers (REST-identical, provider-form ids) + a snapshot-pinning tool.

import { z } from "zod";
import type { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import type { CallToolResult, ToolAnnotations } from "@modelcontextprotocol/sdk/types.js";
import { PROVIDER_IDS } from "./provider-ids.js";
import { LINK_ACCOUNT_DESCRIPTION, OAUTH_SCOPE, snapshotBaseUrl, type McpConfig } from "./config.js";
import { buildOrientResult } from "./discovery.js";
import { mcpProviderById } from "./providers.js";
import { ISSUE_LIST_SHAPES, PULL_LIST_SHAPES, compactPullBundle, listSummaryNote, summariseList, type ListShape } from "./summaries.js";
import { BUDGET_PATH, BUDGET_PROVIDER, hostedAnonymousRefusalMessage, keyRemedy, readBudget, resetsInSeconds, upgradeUrlFor } from "./budget.js";
import type { McpUniverse, Provider, RestResult } from "./universe.js";

const providerArg = z.enum(PROVIDER_IDS as unknown as [Provider, ...Provider[]]);

/** The git hosts, named in the `provider` descriptions of the git-shaped tools.
 *  Every other id answers those tools with an explanation (`requireGit`). */
const GIT_HOSTS = "'github', 'gitlab', 'bitbucket' or 'ado'";

/**
 * The MCP tool annotations every tool carries. Truthful for all ten: no tool
 * writes (the server is read-only even for a scratch-enabled key, see
 * `orient`'s description), nothing a tool reads can change under it (the data
 * set is an immutable artifact, invariant #3), so a repeat call has no further
 * effect. `openWorld` is true for the tools that call the hosted service over
 * the network and false for `get_snapshot`, which answers from the pin list
 * compiled into this package. `title` repeats the tool's top-level title for
 * clients on the 2025-03-26 protocol, where the annotation was the only place
 * a title could go. decisions/2026-10-17-1504-mcp-tool-annotations.md.
 */
export function readOnlyAnnotations(title: string, openWorld: boolean): ToolAnnotations {
  return { title, readOnlyHint: true, destructiveHint: false, idempotentHint: true, openWorldHint: openWorld };
}

/** Wrap any JSON-able payload as a tool result, serialized without
 *  indentation. Every tool's result is: the two-space indent was about a fifth
 *  of a pretty-printed result (1,800 characters of `orient`'s, 13,000 of a
 *  GitHub pull-request list's), a model reads compact JSON as well, and
 *  `ORIENT_RESULT_MAX_CHARS` and `TOOL_RESULT_MAX_CHARS` count the text exactly
 *  as this writes it. decisions/2026-12-17-1650-mcp-compact-list-results.md. */
function json(payload: unknown, isError = false): CallToolResult {
  return { content: [{ type: "text", text: JSON.stringify(payload) }], isError };
}

// ---- OAuth, in the dialect OpenAI's Apps SDK reads --------------------------
//
// Two OpenAI extensions, neither in the MCP spec (design §2 and §10,
// decisions/2026-10-14-1849-oauth-on-the-hosted-mcp-endpoint-design.md). Both
// are emitted ONLY when the config names a protected-resource metadata URL,
// which only the hosted endpoint's does (`McpConfig.oauthResourceMetadataUrl`):
// the stdio package has no endpoint to authorise against, so it advertises no
// oauth2 scheme and no linking challenge, and its tool list is unchanged.

/** The `_meta` key a tool result carries an RFC 7235 challenge under, to open
 *  ChatGPT's account-linking UI (developers.openai.com/apps-sdk/build/auth). */
export const WWW_AUTHENTICATE_META_KEY = "mcp/www_authenticate";

/**
 * Per-tool `securitySchemes`: anonymous works, linking an account raises the
 * budget, so every tool declares both.
 *
 * UNDER `_meta`, NOT AT THE TOP LEVEL. OpenAI documents a top-level
 * `securitySchemes` field on the tool descriptor, with `_meta.securitySchemes`
 * as the "back-compat mirror for clients that only read _meta". The MCP SDK's
 * `tools/list` handler builds each descriptor from a fixed field list (name,
 * title, description, inputSchema, annotations, execution, _meta) and drops
 * anything else, and replacing that handler would mean reaching into the
 * SDK's private request-handler map. So the mirror is the one emitted.
 */
export function securitySchemesFor(cfg: McpConfig): { _meta: { securitySchemes: Array<Record<string, unknown>> } } | Record<string, never> {
  if (cfg.oauthResourceMetadataUrl === undefined) return {};
  return { _meta: { securitySchemes: [{ type: "noauth" }, { type: "oauth2", scopes: [OAUTH_SCOPE] }] } };
}

/**
 * The linking challenge an ANONYMOUS over-limit refusal carries on the hosted
 * endpoint, beside `upgrade`. OpenAI's documented shape: an array of
 * `WWW-Authenticate` values, each with `resource_metadata`, `error` and
 * `error_description`. Undefined for a keyed refusal (linking would change
 * nothing: the caller already draws on a key), for any result that is not an
 * over-limit refusal, and on the stdio package.
 */
export function authChallengeMeta(cfg: McpConfig, keyed: boolean, upgrade: UpgradeHint | undefined): Record<string, unknown> | undefined {
  if (cfg.oauthResourceMetadataUrl === undefined || keyed || upgrade?.tier !== "anonymous") return undefined;
  return {
    [WWW_AUTHENTICATE_META_KEY]: [
      `Bearer resource_metadata="${cfg.oauthResourceMetadataUrl}", error="insufficient_scope", error_description="${LINK_ACCOUNT_DESCRIPTION}"`,
    ],
  };
}

/** A tool result built from a provider response: the payload, plus the linking
 *  challenge when `authChallengeMeta` says the refusal earns one, plus, for an
 *  ANONYMOUS over-limit refusal on the HOSTED endpoint only, a leading
 *  `message` in plain words (budget.ts `hostedAnonymousRefusalMessage`). The
 *  stdio package (not `remote`) and every keyed refusal are unchanged. */
function refusable(u: McpUniverse, payload: Record<string, unknown> & { upgrade?: UpgradeHint }, isError: boolean): CallToolResult {
  const hostedAnonymous = u.remote && !u.keyed && payload.upgrade?.tier === "anonymous";
  const result = json(hostedAnonymous ? { message: hostedAnonymousRefusalMessage(payload.upgrade?.retryAfterSeconds), ...payload } : payload, isError);
  const meta = authChallengeMeta(u.config, u.keyed, payload.upgrade);
  return meta ? { ...result, _meta: meta } : result;
}

/** Tracker providers (Jira/Linear) have no git surfaces — git-shaped tools
 *  explain instead of 404ing. Returns an error result, or undefined to proceed. */
function requireGit(provider: Provider): CallToolResult | undefined {
  const def = mcpProviderById[provider];
  if (def.projectPath) return undefined;
  return json({ error: `${provider} has no git surfaces here: ${def.notGitReason ?? "not a git host."}` }, true);
}

/** The provider path addressing a repo (per-provider grammar in the registry). */
function projectPath(u: McpUniverse, provider: Provider, repo: string): string {
  return mcpProviderById[provider].projectPath!(u.config.orgLogin, repo);
}

/**
 * What a refusal offers, as DATA rather than as a sentence to parse.
 *
 * The gateway stamps `x-sandboxapis-tier` on every over-limit refusal and
 * `x-sandboxapis-upgrade` whenever there is a rung to offer (DECISIONS
 * 2026-09-09 `[upsell]`). Both are error-only, so this object is too: an agent
 * that reads `upgrade` knows it hit a BUDGET wall, not a coverage boundary or a
 * write attempt, without matching prose in twenty-one dialects — six of which
 * (Slack's `{"ok":false,"error":"ratelimited"}`, Teams') have no prose slot at
 * all.
 */
export interface UpgradeHint {
  /** The rung that refused: `anonymous`, `free`, `founding`, `solo`, `scale`. */
  tier: string;
  /** The counting route to the next rung. ABSENT, not empty, when there is
   *  nothing to offer (Scale's hourly burst is a loop guard, not a boundary) —
   *  absence reads as what it is; an empty string would read as "unavailable". */
  url?: string;
  /** `retry-after` in seconds, when the dialect sent one. */
  retryAfterSeconds?: number;
}

/**
 * The additive fields a tool result carries when the response said something an
 * agent can act on. `undefined` on everything else, so a 2xx, a coverage 404
 * and a read-only 403 keep exactly the `{provider, path, status, body}` they
 * have always had.
 */
function hintsOf(r: RestResult): { upgrade?: UpgradeHint; coverage?: string } {
  const h = r.hints;
  if (!h || r.ok) return {};
  const out: { upgrade?: UpgradeHint; coverage?: string } = {};
  // The TIER header is the trigger, not the status: it is the one thing present
  // on every over-limit refusal in every dialect (GitHub's 403, Linear's 400,
  // the other nineteen 429s), and present on nothing else.
  if (h.tier !== undefined) {
    const retry = h.retryAfter === undefined ? Number.NaN : Number(h.retryAfter);
    out.upgrade = {
      tier: h.tier,
      ...(h.upgrade === undefined ? {} : { url: h.upgrade }),
      ...(Number.isFinite(retry) ? { retryAfterSeconds: retry } : {}),
    };
  }
  // The coverage manifest, on an uncovered surface — the same pointer the
  // header carries, surfaced where an agent will actually read it. Independent
  // of `upgrade`: a coverage 404 sells nothing and never carries one.
  if (h.coverage !== undefined) out.coverage = h.coverage;
  return out;
}

/** A REST passthrough tool result: the exact provider body + status + path,
 *  plus `upgrade`/`coverage` when the refusal carried one. */
async function passthrough(u: McpUniverse, provider: Provider, path: string): Promise<CallToolResult> {
  const r = await u.restGet(provider, path);
  return refusable(u, { provider, path, status: r.status, body: r.body, ...hintsOf(r) }, !r.ok);
}

/**
 * A list tool's result: `passthrough`'s, the provider's complete entries,
 * unless `summary` is set; then each entry is summarised by `shape`
 * (summaries.ts). A summarised result carries
 * `summary`, one sentence naming the entry count and where the complete
 * entries are. A refusal, an error status, a provider with no shape and a body
 * not in the expected shape all return the body unchanged, with no `summary`.
 */
async function listResult(u: McpUniverse, provider: Provider, path: string, shape: ListShape | undefined, summary: boolean, alsoFull?: string): Promise<CallToolResult> {
  const r = await u.restGet(provider, path);
  const summarised = summary && r.ok && shape ? summariseList(r.body, shape) : undefined;
  if (!summarised) return refusable(u, { provider, path, status: r.status, body: r.body, ...hintsOf(r) }, !r.ok);
  return refusable(u, { provider, path, status: r.status, summary: listSummaryNote(summarised.count, provider, alsoFull), body: summarised.body }, false);
}

/** The `summary` argument of the three tools with a summarised form. Off by
 *  default: by founder ruling (2026-12-17) a tool result is, by default, what
 *  the provider's API returns, and the summarised form is the user's choice,
 *  per call or as a default (`McpConfig.summaryByDefault`: a key's dashboard
 *  setting on the hosted endpoint, SANDBOXAPIS_MCP_SUMMARY on the npm
 *  package). The argument, when passed, always wins over that default.
 *  decisions/2026-12-17-1650-mcp-compact-list-results.md,
 *  decisions/2026-12-17-1851-mcp-summaries-per-key-setting.md. */
const summaryArg = (what: string, byDefault: boolean) =>
  z
    .boolean()
    .optional()
    .describe(
      byDefault
        ? `When true or omitted, ${what}, because summaries are this connection's default, set by the key's owner or by SANDBOXAPIS_MCP_SUMMARY; when false, the provider's complete response.`
        : `When true, ${what}; when omitted or false, the provider's complete response. A key's owner can make true the default in the SandboxAPIs dashboard, and SANDBOXAPIS_MCP_SUMMARY=1 does so on the npm package.`,
    );

/** Whether a call returns the summarised form: its own `summary` argument
 *  when passed, true or false, and otherwise the connection's default. */
function wantsSummary(summary: boolean | undefined, cfg: McpConfig): boolean {
  return summary ?? cfg.summaryByDefault === true;
}

export function registerTools(server: McpServer, u: McpUniverse): void {
  const cfg = u.config;
  const byDefault = cfg.summaryByDefault === true;
  // Appended to the three descriptions on a connection that summarises by
  // default, so the description a model reads states this connection's
  // default rather than the server's.
  const defaultNote = byDefault
    ? " On this connection summary defaults to true, the setting of the key's owner or of SANDBOXAPIS_MCP_SUMMARY; summary: false returns the complete response."
    : "";
  // Spread into every registration below: `_meta.securitySchemes` on the
  // hosted endpoint, nothing at all on the stdio package.
  const toolMeta = securitySchemesFor(cfg);

  // ---- Discovery ----------------------------------------------------------
  server.registerTool(
    "orient",
    {
      ...toolMeta,
      title: "Orientation: base URLs, org map and budget",
      annotations: readOnlyAnnotations("Orientation: base URLs, org map and budget", true),
      // Every title, description and argument description on this server states
      // what the tool does, what it takes, what it returns and its limits, in
      // declarative sentences: no instruction to the model, no ordering between
      // tools, no sign-up prompt, no capitals for emphasis. The Claude
      // connectors directory requires it, and `mcp.test.ts` holds it.
      // decisions/2026-12-14-2125-mcp-tool-descriptions-declarative.md.
      description:
        // The per-provider detail (each provider's full client setup, example
        // requests and snapshot hosts) is not in this result: it is
        // `get_snapshot`'s, one provider at a time, and the result's `detail`
        // field says so. decisions/2026-12-15-1230-orient-result-size.md.
        "Returns the orientation for this server in one read-only call with no arguments: the universe/theme, every provider id with its base URL and category, live-vs-snapshot modes and how to pin, the org and its teams/repos, notable entry points (each with a ready-to-run REST path), where the coverage manifest lives, and this server's access block: whether a key is set and how many requests are left this hour. Each provider's note (where its paths or auth header differ), full client setup, example requests and snapshot hosts are returned by get_snapshot. " +
        // SCRATCH WRITES, phases 1 to 3: the provider hosts accept them (REST on
        // GitHub, Jira and Slack; three GraphQL mutations on Linear) and this server
        // does not. Stated in `orient`'s description because a reader that
        // learns of the capability from the docs and finds no tool for it would
        // otherwise take the tool list for stale. When `list_issues` learns to
        // merge and `create_issue` appears, this sentence is what changes.
        "Writes: this server is read-only, including for a scratch-enabled key. The scratch layer (a per-key, 24-hour overlay: GitHub issues, issue comments and pull request conversation comments, Jira comments and transitions, Slack messages into existing channels, and the Linear issueCreate, issueUpdate and commentCreate mutations) is served at the GitHub, Jira, Slack and Linear base URLs to a request that carries a scratch-enabled key; the tools on this server answer from the shared data set alone. " +
        // AUTH FAILURE ON REQUEST (decisions/2026-12-14-2048-auth-failure-opt-in.md).
        "Auth: an unrecognised token is served as anonymous. The reserved tokens sandboxapis-invalid-token and sandboxapis-revoked-token, sent in the auth header to the GitHub, GitLab, Jira, Slack or Sentry base URL, are answered with that vendor's own auth refusal.",
      inputSchema: {},
    },
    async () => json(await buildOrientResult(u)),
  );

  // ---- Budget -------------------------------------------------------------
  //
  // The description states that the call costs nothing against the budget, as
  // a fact about the endpoint it reads: a budget check a reader believes is
  // expensive is a budget check it skips. It does not say when to call it.
  server.registerTool(
    "check_budget",
    {
      ...toolMeta,
      title: "Check the remaining request budget",
      annotations: readOnlyAnnotations("Check the remaining request budget", true),
      description:
        "Costs nothing against the budget. Returns this server's real hourly window (limit, remaining, when it resets) read from the provider's own budget endpoint, which is exempt from the budget it reports, plus whether a key is set and upgradeUrl, a link to the documented limits. The window is one bucket per caller shared across every provider host, so the numbers apply to all of them.",
      inputSchema: {
        provider: providerArg
          .optional()
          .describe("A provider id, e.g. 'github', echoed in the result. Optional: the budget is one shared window, so the numbers are the same for every provider."),
      },
    },
    async ({ provider }) => {
      const budget = await readBudget(u);
      const asked: Provider = provider ?? BUDGET_PROVIDER;
      const upgradeUrl = upgradeUrlFor(budget.keyed);
      if (!budget.numbers) {
        // Honest absence, never a plausible 60: an agent pacing itself off a
        // number nobody enforced is worse off than one that knows it cannot
        // tell (invariant #4).
        return json(
          {
            keyed: budget.keyed,
            provider: asked,
            readFrom: BUDGET_PROVIDER,
            upgradeUrl,
            error: `Could not read the budget: ${budget.unavailable}.`,
          },
          true,
        );
      }
      const { limit, remaining, reset } = budget.numbers;
      return json({
        keyed: budget.keyed,
        limit,
        remaining,
        reset,
        resetsInSeconds: resetsInSeconds(reset, Date.now()),
        upgradeUrl,
        // Which host answered, stated rather than implied: only the GitHub
        // dialect publishes a budget endpoint that is itself exempt from the
        // budget, so that is where the read goes whatever `provider` names.
        provider: asked,
        readFrom: BUDGET_PROVIDER,
        readPath: BUDGET_PATH,
        note: budget.keyed
          ? "One shared hourly window across every provider host. A refusal carries `upgrade` in the tool result with the rung that refused and where to go next."
          : budget.remote === true
            ? `One shared hourly window across every provider host. To raise it, ${keyRemedy(true)}.`
            : "One shared hourly window across every provider host. Set SANDBOXAPIS_API_KEY on this MCP server to raise it.",
      });
    },
  );

  // ---- Query: repositories ------------------------------------------------
  server.registerTool(
    "list_repositories",
    {
      ...toolMeta,
      title: "List the org's repositories",
      annotations: readOnlyAnnotations("List the org's repositories", true),
      description: "Lists the repositories of the universe's org on one git host. Results are identical to the provider's REST API and carry provider-form ids (node_id / numeric id).",
      inputSchema: {
        provider: providerArg.describe(`The git host to list repositories from, one of the git host ids ${GIT_HOSTS}, e.g. 'github'.`),
      },
    },
    async ({ provider }) => requireGit(provider) ?? passthrough(u, provider, mcpProviderById[provider].orgReposPath!(cfg.orgLogin)),
  );

  server.registerTool(
    "get_repository",
    {
      ...toolMeta,
      title: "Get one repository from a git host",
      annotations: readOnlyAnnotations("Get one repository from a git host", true),
      description:
        "Fetches one repository of the simulated org from a git host (GitHub, GitLab, Bitbucket or Azure DevOps), exactly as that host's REST API returns it: name, default branch, timestamps and the host's own ids (node_id and numeric id on GitHub, project id on GitLab, uuid on Bitbucket). Takes a repository name as it appears in the org's repository list; when repo is omitted the org's flagship repository is read. Read-only, no side effects. Returns {provider, path, status, body}: body is the host's own JSON, path is the REST path that answers the same request at that host's base URL. An unknown repository returns the host's own 404 body; a provider id that is not a git host returns an error naming the git hosts; an exhausted hourly budget adds upgrade {tier, url, retryAfterSeconds}.",
      inputSchema: {
        provider: providerArg.describe(`The git host to read the repository from, one of the git host ids ${GIT_HOSTS}, e.g. 'github'.`),
        repo: z.string().optional().describe("The repository name without the organisation, e.g. 'parthenon', the flagship repo, which is used when omitted."),
      },
    },
    async ({ provider, repo }) => requireGit(provider) ?? passthrough(u, provider, projectPath(u, provider, repo ?? cfg.flagshipRepo)),
  );

  // ---- Query: pull requests ----------------------------------------------
  server.registerTool(
    "list_pull_requests",
    {
      ...toolMeta,
      title: "List a repository's pull requests or merge requests",
      annotations: readOnlyAnnotations("List a repository's pull requests or merge requests", true),
      description:
        "Lists the pull requests of one repository on GitHub, Bitbucket or Azure DevOps, or its merge requests on GitLab: the first page at the host's default page size (30 on GitHub). By default each entry is complete, in the host's own shape, exactly as the REST path in the result returns it at that host's base URL. Complete entries are large: a GitHub pull-request entry is about 18,000 characters, most of it the repository objects inside head and base, so a default GitHub list is 50,000 to 130,000 characters or more. With summary set to true each entry is short (a few hundred characters), keeping the host's own field names and values for its number (iid on GitLab, id on Bitbucket, pullRequestId on Azure DevOps), title, state, draft marker, author, labels, created, updated, merged and closed timestamps and web URL, which is enough to choose which requests to read next, and the result's summary field states the entry count. Reviews and approvals are not part of this list; get_pull_request returns one request with them. state takes 'open', 'closed', 'merged' or 'all' and is translated into each host's own vocabulary; GitHub has no merged state, so 'merged' reads its closed requests and merged_at tells them apart. When repo is omitted the org's flagship repository is read. Read-only, no side effects. Returns {provider, path, status, body}, plus summary when the result is summarised; a provider id that is not a git host returns an error naming the git hosts." + defaultNote,
      inputSchema: {
        provider: providerArg.describe(`The git host to read from, one of the git host ids ${GIT_HOSTS}, e.g. 'gitlab' for merge requests.`),
        repo: z.string().optional().describe("The repository name without the organisation, e.g. 'parthenon', the flagship repo, which is used when omitted."),
        state: z
          .enum(["open", "closed", "merged", "all"])
          .optional()
          .describe("The state filter, one of 'open', 'closed', 'merged' or 'all', e.g. 'merged'; when omitted the provider's own default applies."),
        summary: summaryArg("each entry is shortened to the fields the tool description lists", byDefault),
      },
    },
    async ({ provider, repo, state, summary }) => {
      const guard = requireGit(provider);
      if (guard) return guard;
      const base = projectPath(u, provider, repo ?? cfg.flagshipRepo);
      return listResult(u, provider, mcpProviderById[provider].pullsPath!(base, state), PULL_LIST_SHAPES[provider], wantsSummary(summary, cfg), "get_pull_request returns one request with its reviews or approvals");
    },
  );

  server.registerTool(
    "get_pull_request",
    {
      ...toolMeta,
      title: "Get a pull/merge request with its reviews",
      annotations: readOnlyAnnotations("Get a pull/merge request with its reviews", true),
      description:
        "Fetches one pull request with its review record in one result: the pull request and its reviews on GitHub, the merge request and its approvals on GitLab, the pull request and its activity on Bitbucket, the pull request and its threads on Azure DevOps, each carrying provider-form ids for cross-referencing. By default every part is complete, as each host's REST API returns it; a GitHub result is about 20,000 characters, about 14,000 of them the repository objects inside the pull request's head and base. With summary set to true, GitHub's head and base keep label, ref, sha and repo.full_name in place of those repository objects (about 7,000 characters in all) and the result's summary field says so; every other field, the reviews, and the other hosts' results, which embed no object of that size, are unchanged. Read-only, no side effects." + defaultNote,
      inputSchema: {
        provider: providerArg.describe(`The git host to read from, one of the git host ids ${GIT_HOSTS}, e.g. 'github'.`),
        number: z
          .number()
          .int()
          .positive()
          .describe("The pull request number as the provider shows it (the merge request iid on GitLab), a positive integer, e.g. 47."),
        repo: z.string().optional().describe("The repository name without the organisation, e.g. 'parthenon', the flagship repo, which is used when omitted."),
        summary: summaryArg("GitHub's head and base keep label, ref, sha and repo.full_name in place of their repository objects", byDefault),
      },
    },
    async ({ provider, number, repo, summary }) => {
      const guard = requireGit(provider);
      if (guard) return guard;
      const base = projectPath(u, provider, repo ?? cfg.flagshipRepo);
      const bundle = await mcpProviderById[provider].pullBundle!((p, path) => u.restGet(p, path), base, number);
      const compact = !wantsSummary(summary, cfg) || !bundle.ok ? undefined : compactPullBundle(provider, bundle.payload);
      if (!compact) return json(bundle.payload, !bundle.ok);
      return json({
        ...compact,
        summary: `pull.head and pull.base keep label, ref, sha and repo.full_name. summary: false returns them whole, as GET ${base}/pulls/${number} returns them at the ${provider} base URL.`,
      });
    },
  );

  // ---- Query: issues ------------------------------------------------------
  server.registerTool(
    "list_issues",
    {
      ...toolMeta,
      title: "List issues from a repository or an issue tracker",
      annotations: readOnlyAnnotations("List issues from a repository or an issue tracker", true),
      description:
        "Lists issues of the simulated org: one repository's issues on GitHub or GitLab, or the whole tracker on Jira (its JQL search endpoint) or Linear (one GraphQL query for the first 50 issues), where repo is ignored. GitHub and GitLab return the first page at their default page size, and GitHub's list includes pull requests, as the real API does (those entries carry a pull_request field). state takes 'open', 'closed' or 'all'; when omitted GitHub and GitLab apply their own default, and Jira and Linear return the issues that are not done. By default each entry is complete, exactly as the REST path in the result returns it at that provider's base URL; a default GitHub list is about 100,000 characters (30 entries of about 3,500), GitLab's and Jira's about 30,000. With summary set to true each GitHub, GitLab and Jira entry is short, keeping the provider's own field names and values for its number (iid on GitLab) or key, title or summary, state or status, author, assignee, labels, timestamps, web URL and, on GitHub, the pull_request marker, which is enough to choose which issues to read next, and the result's summary field states the entry count. Linear's query selects only such fields, so summary changes nothing on Linear. This server has no single-issue tool; one issue is served by the provider's REST API at that provider's base URL, e.g. /repos/olympus-labs/parthenon/issues/{number} on GitHub. Read-only, no side effects. Returns {provider, path or transport, status, body}, plus summary when the result is summarised. Bitbucket, Azure DevOps and the providers that are not issue trackers return an error saying where the same issues are served." + defaultNote,
      inputSchema: {
        provider: providerArg.describe(
          "The provider to read issues from: 'github' or 'gitlab' (per repository), or 'jira' or 'linear' (across the whole tracker), e.g. 'jira'.",
        ),
        repo: z
          .string()
          .optional()
          .describe("The repository name without the organisation, e.g. 'parthenon', the flagship repo, which is used when omitted; ignored by 'jira' and 'linear'."),
        state: z.enum(["open", "closed", "all"]).optional().describe("The state filter, one of 'open', 'closed' or 'all', e.g. 'closed'; when omitted the provider's own default applies."),
        summary: summaryArg("each GitHub, GitLab or Jira entry is shortened to the fields the tool description lists; Linear's answer is the same either way", byDefault),
      },
    },
    async ({ provider, repo, state, summary }) => {
      const def = mcpProviderById[provider];
      // GraphQL-only trackers (Linear) answer with a query, not a path.
      if (def.issuesGraphql) {
        const r = await u.gqlPost(provider, def.issuesGraphql(state));
        return refusable(u, { provider, transport: "graphql", status: r.status, body: r.body, ...hintsOf(r) }, !r.ok);
      }
      if (!def.issuesPath) {
        return json({ error: `${provider} has no issue surface here: ${def.noIssuesReason ?? "not served."}` }, true);
      }
      // Trackers address issues without a repo (JQL/filters), git hosts per-repo.
      const base = def.projectPath ? projectPath(u, provider, repo ?? cfg.flagshipRepo) : "";
      return listResult(u, provider, def.issuesPath(base, state), ISSUE_LIST_SHAPES[provider], wantsSummary(summary, cfg));
    },
  );

  // ---- Query: users -------------------------------------------------------
  server.registerTool(
    "get_user",
    {
      ...toolMeta,
      title: "Get a user's profile from a git host",
      annotations: readOnlyAnnotations("Get a user's profile from a git host", true),
      description:
        "Looks up one member of the simulated org on a git host and returns the profile exactly as that host's REST API does. The logins that appear as authors, reviewers and assignees in other results resolve here. GitHub reads /users/{login} and GitLab reads /api/v4/users?username={login}, which answers a one-element array; a login is the same person on both, e.g. 'athena'. Bitbucket addresses users by {uuid} or account_id rather than a login, so on Bitbucket login takes one of those values as Bitbucket results carry them. Azure DevOps identity search is outside the replica's coverage today and returns a 404 naming the coverage manifest. Read-only, no side effects. Returns {provider, path, status, body}; an unknown user returns the host's own not-found answer (an empty array on GitLab), and a provider id that is not a git host returns an error naming the git hosts.",
      inputSchema: {
        provider: providerArg.describe(`The git host to read the user from, one of the git host ids ${GIT_HOSTS}, e.g. 'github'.`),
        login: z.string().describe("The user's login (GitHub) or username (GitLab), e.g. 'athena'; on Bitbucket, the user's {uuid} or account_id."),
      },
    },
    async ({ provider, login }) => requireGit(provider) ?? passthrough(u, provider, mcpProviderById[provider].userPath!(login)),
  );

  // ---- Query: commits by author (read straight from the artifact) ---------
  server.registerTool(
    "search_commits_by_author",
    {
      ...toolMeta,
      title: "Search commits by author",
      annotations: readOnlyAnnotations("Search commits by author", true),
      description:
        "Finds commits authored by a given login in a repo. Returns SHAs (identical across GitHub and GitLab, invariant #5), each with the REST path that fetches it, so every commit cross-references against either provider.",
      inputSchema: {
        author: z.string().describe("The author's login, matched without regard to case, e.g. 'athena'."),
        repo: z.string().optional().describe("The repository name without the organisation, e.g. 'parthenon', the flagship repo, which is used when omitted."),
        provider: providerArg
          .optional()
          .describe(
            `The git host whose REST path each returned commit carries, ${GIT_HOSTS}, defaulting to 'github'; commits are read from GitHub either way, because the SHAs are identical on every host.`,
          ),
      },
    },
    async ({ author, repo, provider }) => {
      const prov: Provider = provider ?? "github";
      const guard = requireGit(prov);
      if (guard) return guard;
      const repoName = repo ?? cfg.flagshipRepo;

      // Read the repo's recent commits through the public API and filter here.
      // GitHub's own `?author=` parameter is NOT honoured by the mirror today
      // (it returns the unfiltered list), so relying on it would silently
      // return every commit as if it matched. Filtering client-side is slower
      // but never wrong — and `scanned`/`truncated` below say exactly how far
      // the answer looked, rather than implying it saw all of history.
      const perPage = 100;
      const maxPages = 5;
      const collected: Array<Record<string, unknown>> = [];
      let truncated = false;
      for (let page = 1; page <= maxPages; page++) {
        const res = await u.restGet("github", `/repos/${cfg.orgLogin}/${repoName}/commits?per_page=${perPage}&page=${page}`);
        if (!res.ok) {
          return refusable(u, { error: `Could not read commits for "${repoName}".`, status: res.status, body: res.body, ...hintsOf(res) }, true);
        }
        const batch = Array.isArray(res.body) ? (res.body as Array<Record<string, unknown>>) : [];
        collected.push(...batch);
        if (batch.length < perPage) break;
        if (page === maxPages) truncated = true;
      }

      const base = projectPath(u, prov, repoName);
      const matches = collected.filter((c) => {
        const login = ((c["author"] as { login?: string } | null) ?? {}).login;
        return typeof login === "string" && login.toLowerCase() === author.toLowerCase();
      });

      if (matches.length === 0) {
        const seen = [
          ...new Set(
            collected
              .map((c) => ((c["author"] as { login?: string } | null) ?? {}).login)
              .filter((l): l is string => typeof l === "string"),
          ),
        ].slice(0, 8);
        return json(
          { error: `No commits by "${author}" in ${repoName} within the ${collected.length} most recent commits.`, authorsSeen: seen, truncated },
          true,
        );
      }

      return json({
        provider: prov,
        repo: repoName,
        author,
        count: matches.length,
        scanned: collected.length,
        truncated,
        commits: matches.map((c) => {
          const sha = String(c["sha"]);
          const message = String((c["commit"] as { message?: string } | undefined)?.message ?? "").split("\n")[0];
          return { sha, message, restPath: mcpProviderById[prov].commitPath!(base, sha) };
        }),
      });
    },
  );

  // ---- Snapshot pinning ---------------------------------------------------
  server.registerTool(
    "get_snapshot",
    {
      ...toolMeta,
      title: "Get a provider's setup and pinned snapshot hostname",
      annotations: readOnlyAnnotations("Get a provider's setup and pinned snapshot hostname", false),
      description:
        "Returns, for one provider, the pinned, reproducible hostname: a base URL that serves one frozen data set in place of the live host, for drift-free CI, with the older generations listed beside it. A snapshot regenerates byte-identically on every request. The result also carries live: the provider's live base URL, a note where its path prefix or auth header differs from orient's shared rule, its full client setup (client options, auth, what is served, generation notes) and example requests. A provider with no registered pin returns an error that still carries live.",
      inputSchema: {
        provider: providerArg.describe("The provider to pin, a provider id, e.g. 'github'; the newest frozen generation for it is returned, with any older ones listed beside it."),
      },
    },
    async ({ provider }) => {
      // Prefer the NEWEST generation for the provider — it is the complete
      // surface (files included). Older generations stay reachable by name.
      const forProvider = cfg.snapshotPins.filter((p) => p.provider === provider);
      const match = forProvider.slice().sort((a, b) => b.generation - a.generation)[0];
      // The per-provider detail `orient` leaves out (decisions/2026-12-15-1230-orient-result-size.md):
      // compiled into this package like the pin list, so the call stays offline.
      const def = mcpProviderById[provider];
      const liveBaseUrl = cfg.providers[provider].baseUrl;
      // `note` is the one line `orient` used to print beside the base URL:
      // only what differs from orient's shared `clients` sentence (a path
      // prefix, an auth header other than Bearer). Present only where
      // something differs (decisions/2026-12-22-*-orient-compact-providers.md).
      const live = {
        baseUrl: liveBaseUrl,
        ...(def.orientNote !== undefined ? { note: def.orientNote } : {}),
        howTo: def.howTo(liveBaseUrl),
        examples: def.nextSteps(liveBaseUrl, cfg.orgLogin, cfg.flagshipRepo),
      };
      if (!match) {
        return json({ error: `No snapshot available for ${provider}.`, availablePins: cfg.snapshotPins.map((p) => p.pin), live }, true);
      }
      const pin = match.pin;
      const baseUrl = snapshotBaseUrl(cfg, pin);
      const others = forProvider.filter((p) => p.pin !== pin);
      return json({
        provider,
        pin,
        baseUrl,
        generation: match.generation,
        // Both halves of the freeze: `generation` is WHICH UNIVERSE (the data),
        // `apiVersion` is WHICH DIALECT of the provider's API it renders in.
        // Matches what /v1/snapshots reports for the same pin.
        apiVersion: match.apiVersion,
        files: match.files,
        ...(others.length
          ? {
              otherGenerations: others.map((p) => ({ pin: p.pin, baseUrl: snapshotBaseUrl(cfg, p.pin), generation: p.generation, apiVersion: p.apiVersion, files: p.files })),
              note: "Generations are DIFFERENT universes (issue keys and SHAs differ), not the same data with more endpoints. Pick one and stay on it.",
            }
          : {}),
        howToPin: `Point your ${provider} client's base URL at ${baseUrl} instead of the live host. Every request returns the identical pinned universe, so it is safe for CI assertions.`,
        example: def.exampleCurl(baseUrl, cfg.orgLogin, cfg.flagshipRepo),
        live,
      });
    },
  );
}
