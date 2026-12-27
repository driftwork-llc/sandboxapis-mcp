// The MCP server's provider registry (Phase 16, M2). All provider-specific
// vocabulary the tools need — path grammar, state-name mapping, orientation
// copy, the PR-bundle shape — lives in these defs, so tool bodies stay
// provider-agnostic and adding a provider is one def.
//
// These are pure path/copy definitions: no renderer, no reader, nothing that
// would drag the engine into the published client.

import type { Provider } from "./provider-ids.js";

export type PullState = "open" | "closed" | "merged" | "all";
export type IssueState = "open" | "closed" | "all";

export interface RestFetch {
  (provider: Provider, path: string): Promise<{ status: number; body: unknown; ok: boolean }>;
}

export interface McpProviderDef {
  id: Provider;
  /** The full client-setup copy for this provider's base URL: client options,
   *  auth, what is served, generation notes. `get_snapshot` returns it as
   *  `live.howTo`, and apps/web prints it on /providers/<id>. */
  howTo(baseUrl: string): string;
  /** The one line `get_snapshot` returns as `live.note`: only what differs
   *  from `orient`'s shared `clients` sentence (path prefix, an auth header
   *  other than `Authorization: Bearer`, GraphQL). Absent when nothing differs.
   *  `orient` itself no longer carries it (one compact entry per provider,
   *  decisions/2026-12-22-*-orient-compact-providers.md). */
  orientNote?: string;
  /** Ready-to-run curl lines: `get_snapshot` returns them as `live.examples`,
   *  and apps/web parses its try-it console examples from them. */
  nextSteps(baseUrl: string, org: string, flagshipRepo: string): string[];
  /** GraphQL-only trackers (Linear) list issues with a query, not a path.
   *  When present, list_issues POSTs this instead of GETting `issuesPath`. */
  issuesGraphql?(state?: IssueState): string;
  // --- git-shaped surfaces: absent on issue-tracker providers (Jira/Linear),
  // where `notGitReason` is what the git tools explain instead of 404ing.
  projectPath?(org: string, repo: string): string;
  orgReposPath?(org: string): string;
  pullsPath?(projectBase: string, state?: PullState): string;
  userPath?(login: string): string;
  commitPath?(projectBase: string, sha: string): string;
  /** Fetch a PR/MR plus its reviews/approvals, in the provider's vocabulary. */
  pullBundle?(restGet: RestFetch, projectBase: string, number: number): Promise<{ payload: Record<string, unknown>; ok: boolean }>;
  notGitReason?: string;
  /** Absent when the provider has no issue surface; `noIssuesReason` is what
   *  the list_issues tool explains instead of 404ing. Tracker providers take
   *  an empty projectBase (there is no repo addressing). */
  issuesPath?(projectBase: string, state?: IssueState): string;
  noIssuesReason?: string;
  exampleCurl(baseUrl: string, org: string, repo: string): string;
  /** A surface the provider publishes that this replica deliberately does NOT
   *  serve, and what a client gets when it asks — a scope decision rather than
   *  backlog. apps/web prints it on /providers/<id> as a boundary note. Absent
   *  when the provider has no such stated boundary. */
  outOfScope?: string;
}

const github: McpProviderDef = {
  id: "github",
  howTo: (baseUrl) =>
    `Point your GitHub client (e.g. Octokit) baseUrl option at ${baseUrl}, a bare env-var swap. Paths, JSON, and headers mirror api.github.com.`,
  nextSteps: (baseUrl, org, flagship) => [
    `GitHub: curl ${baseUrl}/repos/${org}/${flagship}`,
    `GitHub: curl ${baseUrl}/repos/${org}/${flagship}/pulls?state=all`,
  ],
  projectPath: (org, repo) => `/repos/${org}/${repo}`,
  orgReposPath: (org) => `/orgs/${org}/repos`,
  // GitHub has no "merged" list state — merged PRs are closed.
  pullsPath: (base, state) => `${base}/pulls${state ? `?state=${state === "merged" ? "closed" : state}` : ""}`,
  issuesPath: (base, state) => `${base}/issues${state ? `?state=${state}` : ""}`,
  userPath: (login) => `/users/${login}`,
  commitPath: (base, sha) => `${base}/commits/${sha}`,
  exampleCurl: (baseUrl, org, repo) => `curl ${baseUrl}/repos/${org}/${repo}`,
  async pullBundle(restGet, base, number) {
    const pull = await restGet("github", `${base}/pulls/${number}`);
    const reviews = await restGet("github", `${base}/pulls/${number}/reviews`);
    return { payload: { provider: this.id, pull: pull.body, pullStatus: pull.status, reviews: reviews.body }, ok: pull.ok };
  },
};

const gitlab: McpProviderDef = {
  id: "gitlab",
  orientNote: "Paths under /api/v4.",
  howTo: (baseUrl) => `Point your GitLab client (e.g. python-gitlab) at ${baseUrl}. Paths mirror gitlab.com/api/v4.`,
  nextSteps: (baseUrl, org, flagship) => [`GitLab: curl ${baseUrl}/api/v4/projects/${org}%2F${flagship}`],
  projectPath: (org, repo) => `/api/v4/projects/${encodeURIComponent(`${org}/${repo}`)}`,
  orgReposPath: () => `/api/v4/projects`,
  // GitLab uses `opened` where GitHub uses `open`.
  pullsPath: (base, state) => {
    const gl = state === "open" ? "opened" : state;
    return `${base}/merge_requests${gl ? `?state=${gl}` : ""}`;
  },
  issuesPath: (base, state) => {
    const gl = state === "open" ? "opened" : state;
    return `${base}/issues${gl ? `?state=${gl}` : ""}`;
  },
  userPath: (login) => `/api/v4/users?username=${encodeURIComponent(login)}`,
  commitPath: (base, sha) => `${base}/repository/commits/${sha}`,
  exampleCurl: (baseUrl, org, repo) => `curl ${baseUrl}/api/v4/projects/${org}%2F${repo}`,
  async pullBundle(restGet, base, number) {
    const mr = await restGet("gitlab", `${base}/merge_requests/${number}`);
    const approvals = await restGet("gitlab", `${base}/merge_requests/${number}/approvals`);
    return { payload: { provider: this.id, merge_request: mr.body, mrStatus: mr.status, approvals: approvals.body }, ok: mr.ok };
  },
};

const bitbucket: McpProviderDef = {
  id: "bitbucket",
  orientNote: "Paths under /2.0.",
  howTo: (baseUrl) =>
    `Point your Bitbucket client (e.g. the 'bitbucket' npm package) baseUrl at ${baseUrl}. Paths mirror api.bitbucket.org/2.0.`,
  nextSteps: (baseUrl, org, flagship) => [`Bitbucket: curl ${baseUrl}/2.0/repositories/${org}/${flagship}`],
  projectPath: (org, repo) => `/2.0/repositories/${org}/${repo}`,
  orgReposPath: (org) => `/2.0/repositories/${org}`,
  // Bitbucket PR list defaults to OPEN; state values are UPPERCASE and the
  // param repeats for multiple states ("all" = every state explicitly).
  pullsPath: (base, state) => {
    if (!state) return `${base}/pullrequests`;
    if (state === "all") return `${base}/pullrequests?state=OPEN&state=MERGED&state=DECLINED&state=SUPERSEDED`;
    const bb = state === "open" ? "OPEN" : state === "merged" ? "MERGED" : "DECLINED";
    return `${base}/pullrequests?state=${bb}`;
  },
  // No issuesPath: the Bitbucket issue tracker is a dead surface (sunset
  // 2026-08-20) — list_issues explains rather than 404ing.
  noIssuesReason:
    "Bitbucket Cloud's issue tracker was sunset by Atlassian (August 2026), so the replica doesn't serve one either. The same canonical issues are served today on the jira. and linear. hosts.",
  userPath: (login) => `/2.0/users/${encodeURIComponent(login)}`,
  commitPath: (base, sha) => `${base}/commit/${sha}`,
  exampleCurl: (baseUrl, org, repo) => `curl ${baseUrl}/2.0/repositories/${org}/${repo}`,
  async pullBundle(restGet, base, number) {
    const pr = await restGet("bitbucket", `${base}/pullrequests/${number}`);
    const activity = await restGet("bitbucket", `${base}/pullrequests/${number}/activity`);
    return { payload: { provider: this.id, pullrequest: pr.body, prStatus: pr.status, activity: activity.body }, ok: pr.ok };
  },
};

const ado: McpProviderDef = {
  id: "ado",
  orientNote: "The organization URL is the base URL plus /olympus-labs; requests take api-version=7.1.",
  howTo: (baseUrl) =>
    `Point azure-devops-node-api at ${baseUrl}/olympus-labs (the serverUrl is the organization URL). Paths mirror dev.azure.com; the discovery contract (connectionData/resourceAreas) is served, so official SDKs route correctly.`,
  nextSteps: (baseUrl, org) => [`Azure DevOps: curl "${baseUrl}/${org}/_apis/projects?api-version=7.1"`],
  // Single team project named after the org (DECISIONS §P18).
  projectPath: (org, repo) => `/${org}/${org}/_apis/git/repositories/${repo}`,
  orgReposPath: (org) => `/${org}/_apis/git/repositories`,
  pullsPath: (base, state) => {
    const status = state === "open" ? "active" : state === "merged" ? "completed" : state === "closed" ? "abandoned" : "all";
    return `${base}/pullrequests${state ? `?searchCriteria.status=${status}` : ""}`;
  },
  // ADO Boards work items ARE served (Phase 22) — but listing them is a WIQL
  // POST (`/_apis/wit/wiql`), which no GET path can express, so this tool hands
  // over the exact call instead of pretending the surface is missing.
  noIssuesReason:
    "Azure DevOps serves work items (the same canonical issues Jira and Linear render), but listing them is a WIQL POST, not a GET, so it's outside this tool. Run: curl -X POST \"$BASE/olympus-labs/olympus-labs/_apis/wit/wiql?api-version=7.1\" -H 'content-type: application/json' -d '{\"query\":\"SELECT [System.Id] FROM WorkItems ORDER BY [System.ChangedDate] DESC\"}', then fetch ids via /_apis/wit/workitems?ids=…",
  userPath: (login) => `/_apis/identities?searchFilter=General&filterValue=${encodeURIComponent(login)}`,
  commitPath: (base, sha) => `${base}/commits/${sha}`,
  exampleCurl: (baseUrl, org, repo) => `curl "${baseUrl}/${org}/${org}/_apis/git/repositories/${repo}?api-version=7.1"`,
  async pullBundle(restGet, base, number) {
    const pr = await restGet("ado", `${base}/pullrequests/${number}`);
    const threads = await restGet("ado", `${base}/pullrequests/${number}/threads`);
    return { payload: { provider: this.id, pullRequest: pr.body, prStatus: pr.status, threads: threads.body }, ok: pr.ok };
  },
};

const jira: McpProviderDef = {
  id: "jira",
  orientNote: "Paths under /rest/api/3 and /rest/agile/1.0; issue search is /rest/api/3/search/jql (the old /search answers 410).",
  howTo: (baseUrl) =>
    `Point your Jira client (e.g. jira.js Version3Client, python jira) at ${baseUrl} as the host. Paths mirror {site}.atlassian.net: rest/api/3 + rest/agile/1.0; the removed old /search family serves 410 like live Jira, use /rest/api/3/search/jql.`,
  nextSteps: (baseUrl) => [`Jira: curl "${baseUrl}/rest/api/3/search/jql?jql=${encodeURIComponent("project = ARGO ORDER BY updated DESC")}&fields=summary,status"`],
  notGitReason: "Jira is an issue tracker; the same canonical story's git surfaces live on the gh./gl./bb./ado. hosts.",
  // Tracker issue reads go through JQL search (projectBase is unused).
  issuesPath: (_base, state) =>
    `/rest/api/3/search/jql?jql=${encodeURIComponent(state === "closed" ? "statusCategory = Done ORDER BY updated DESC" : state === "all" ? "created >= '2000-01-01' ORDER BY updated DESC" : "statusCategory != Done ORDER BY updated DESC")}&fields=summary,status,assignee,issuetype`,
  exampleCurl: (baseUrl) => `curl "${baseUrl}/rest/api/3/myself"`,
};

const linear: McpProviderDef = {
  id: "linear",
  orientNote: "GraphQL only, at /graphql; a bare API key or a Bearer token in Authorization.",
  howTo: (baseUrl) =>
    `Point @linear/sdk at ${baseUrl}/graphql via the client's apiUrl option (Linear is GraphQL-only: one endpoint). Both auth forms pass: a bare API key in Authorization, or an OAuth Bearer token.`,
  nextSteps: (baseUrl) => [
    `Linear: curl -X POST "${baseUrl}/graphql" -H 'content-type: application/json' -d '{"query":"{ rateLimitStatus { kind limits { type remainingAmount } } }"}'`,
  ],
  notGitReason: "Linear is an issue tracker; the same canonical story's git surfaces live on the gh./gl./bb./ado. hosts.",
  // Linear is GraphQL-only: issues come from a query, not a REST path. Linear's
  // state *types* are the filterable axis (backlog/unstarted/started/completed/
  // canceled), so open == "not completed" rather than an `open` literal.
  issuesGraphql: (state) => {
    const filter =
      state === "closed"
        ? `, filter: { state: { type: { eq: "completed" } } }`
        : state === "all"
          ? ""
          : `, filter: { state: { type: { neq: "completed" } } }`;
    return `{ issues(first: 50${filter}) { nodes { id identifier title url createdAt updatedAt state { name type } assignee { displayName } team { key name } } } }`;
  },
  exampleCurl: (baseUrl) => `curl -X POST "${baseUrl}/graphql" -H 'content-type: application/json' -d '{"query":"{ rateLimitStatus { kind } }"}'`,
};

/**
 * The Claude Code report example `get_snapshot` and the full orientation hand
 * an agent. The report covers ONE day per call (`starting_at`), and the live
 * window rolls daily with quiet days in it, so any fixed date on the live host
 * goes empty and even "yesterday" is empty about one day in five. The example
 * therefore names a PINNED host and a day it has records for: the same request
 * the 2026-12-25 outreach email sent. packages/conformance/src/anthropic/
 * published-examples.test.ts holds it to a non-empty answer.
 */
export const ANTHROPIC_CLAUDE_CODE_EXAMPLE = {
  pin: "anthropic-2023-06-g12",
  path: "/v1/organizations/usage_report/claude_code?starting_at=2026-05-01&limit=1",
} as const;

/** The pinned host for `pin`, as the default `snapshotHostTemplate` builds it,
 *  on the live base URL's parent domain (`https://anthropic.sandboxapis.dev` →
 *  `https://<pin>.snap.sandboxapis.dev`). A base URL with no parent domain
 *  (a localhost test server) gets the public pinned host. */
const pinnedHostFor = (liveBaseUrl: string, pin: string): string => {
  const u = new URL(liveBaseUrl);
  const labels = u.hostname.split(".");
  return labels.length >= 3 ? `${u.protocol}//${pin}.snap.${labels.slice(1).join(".")}` : `https://${pin}.snap.sandboxapis.dev`;
};

const anthropic: McpProviderDef = {
  id: "anthropic",
  orientNote: "Admin API under /v1/organizations; headers x-api-key (any value) and anthropic-version: 2023-06-01, which is required.",
  howTo: (baseUrl) =>
    `Point the official anthropic SDK's Admin-API calls at ${baseUrl} via the client's baseURL option (or curl directly). Send x-api-key (any value is accepted; the sandbox has no credential ceremony) and the REQUIRED anthropic-version: 2023-06-01 header. This is the org's AI-telemetry surface: members, workspaces, API keys, usage & cost reports, and the Claude Code Analytics report, all reconciling with the git activity on the gh./gl./bb./ado. hosts.`,
  nextSteps: (baseUrl) => [
    `Anthropic (pinned; the Claude Code report covers the one day starting_at names): curl "${pinnedHostFor(baseUrl, ANTHROPIC_CLAUDE_CODE_EXAMPLE.pin)}${ANTHROPIC_CLAUDE_CODE_EXAMPLE.path}" -H 'x-api-key: any' -H 'anthropic-version: 2023-06-01'`,
    `Anthropic: curl "${baseUrl}/v1/organizations/users" -H 'x-api-key: any' -H 'anthropic-version: 2023-06-01'`,
  ],
  notGitReason:
    "Anthropic is an AI-platform telemetry provider with no repositories or issues; the commits and PRs its Claude Code analytics count live on the git hosts, with matching identities.",
  noIssuesReason:
    "Anthropic serves org telemetry (usage, cost, Claude Code analytics), not an issue tracker. Tracker surfaces live on jira./linear.",
  exampleCurl: (baseUrl) => `curl "${baseUrl}/v1/organizations/me" -H 'x-api-key: any' -H 'anthropic-version: 2023-06-01'`,
};

const cursor: McpProviderDef = {
  id: "cursor",
  orientNote: "HTTP Basic with the key as username and an empty password (curl -u any-key:); admin usage reads are POSTs with a JSON date range.",
  howTo: (baseUrl) =>
    `Point your Grok Build (formerly Cursor) team-API calls at ${baseUrl} (curl or any HTTP client; Cursor publishes no official SDK). Auth is HTTP Basic with the key as the USERNAME and an empty password (curl -u any-key:) or a Bearer token; any value is accepted. Admin usage endpoints are POST-as-read (JSON date-range body, epoch ms); analytics + AI code tracking are GETs with startDate/endDate. The AI code tracking commits carry REAL SHAs: every commitHash resolves on the gh./gl./bb./ado. hosts.`,
  nextSteps: (baseUrl) => [
    `Cursor: curl -u any-key: "${baseUrl}/teams/members"`,
    `Cursor: curl -u any-key: "${baseUrl}/analytics/team/dau?startDate=7d&endDate=0d"`,
  ],
  notGitReason:
    "Grok Build (formerly Cursor) is an AI-editor telemetry provider with no repositories or issues; the commits its AI code tracking attributes live on the git hosts, with matching SHAs and identities.",
  noIssuesReason:
    "Cursor serves team telemetry (usage, spend, analytics, AI code tracking), not an issue tracker. Tracker surfaces live on jira./linear.",
  exampleCurl: (baseUrl) => `curl -u any-key: "${baseUrl}/teams/members"`,
};

const devin: McpProviderDef = {
  id: "devin",
  orientNote: "Paths under /v3/enterprise.",
  howTo: (baseUrl) =>
    `Point your Devin v3 API calls at ${baseUrl} (curl or a client generated from the official v3-openapi.yaml). Auth is a Bearer token (Devin's cog_ service-user keys; any value is accepted here). The enterprise scope serves the sandbox's tier-1 slice: sessions, members/users, ACU consumption (PST day buckets, as documented), and usage metrics. Session PRs link to real pulls on the git hosts, with matching identities. The Devin Desktop (formerly Windsurf) Analytics API v2 is on the same host under /api/v2beta/analytics/: consumption, active-users, output and tools (tool-call counts), groupable by user, IDE, IDE version and OS.`,
  nextSteps: (baseUrl) => [
    `Devin: curl -H 'Authorization: Bearer any-key' "${baseUrl}/v3/enterprise/sessions?first=5"`,
    `Devin: curl -H 'Authorization: Bearer any-key' "${baseUrl}/v3/enterprise/consumption/daily"`,
  ],
  notGitReason:
    "Devin is an AI-agent telemetry provider with no repositories or issues; the PRs its sessions ship live on the git hosts, with matching identities.",
  noIssuesReason:
    "Devin serves enterprise telemetry (sessions, ACU consumption, usage metrics), not an issue tracker. Tracker surfaces live on jira./linear.",
  exampleCurl: (baseUrl) => `curl -H 'Authorization: Bearer any-key' "${baseUrl}/v3/enterprise/sessions?first=5"`,
};

const slack: McpProviderDef = {
  id: "slack",
  orientNote: "Paths are /api/<method>; a failure is HTTP 200 with ok: false, as slack.com answers.",
  howTo: (baseUrl) =>
    `Point @slack/web-api (or curl) at ${baseUrl} via the client's slackApiUrl option (paths are /api/<method>, exactly like slack.com/api). Auth is a Bearer bot/user token (xoxb-…/xoxp-…; any value is accepted here). This is the org's team-messaging surface: channels, history, threads, reactions, and the workspace roster: the SAME story the git hosts and trackers tell, discussed. The #incident-bridge channel's burst brackets the real incident issue; #releases announcements cite real tags. Success and failure are BOTH HTTP 200 with an ok boolean, which is Slack's real error model.`,
  nextSteps: (baseUrl) => [
    `Slack: curl -H 'Authorization: Bearer xoxb-anything' "${baseUrl}/api/conversations.list"`,
    `Slack: curl -H 'Authorization: Bearer xoxb-anything' "${baseUrl}/api/auth.test"`,
  ],
  notGitReason:
    "Slack is a team-messaging provider with no repositories or issues; the PRs and incidents its channels discuss live on the git hosts and trackers, with matching identities.",
  noIssuesReason:
    "Slack serves channels, threads, and messages, not an issue tracker. Tracker surfaces live on jira./linear.; the #incident-bridge chatter references the tracker's real incident issues.",
  exampleCurl: (baseUrl) => `curl -H 'Authorization: Bearer xoxb-anything' "${baseUrl}/api/conversations.list"`,
};

const openai: McpProviderDef = {
  id: "openai",
  orientNote: "Admin paths under /v1/organization.",
  howTo: (baseUrl) =>
    `Point the official openai SDK (or curl) at ${baseUrl} via the client's baseURL option. Auth is a Bearer admin key (sk-admin-…; any value is accepted here). This is the org's OpenAI platform telemetry: users, projects, admin-key metadata, completions usage, and costs: the codex cohort's usage, reconciling with the git activity on the git hosts.`,
  nextSteps: (baseUrl) => [
    `OpenAI: curl -H 'Authorization: Bearer any-key' "${baseUrl}/v1/organization/usage/completions?start_time=1777000000&group_by=model"`,
    `OpenAI: curl -H 'Authorization: Bearer any-key' "${baseUrl}/v1/organization/users"`,
  ],
  notGitReason:
    "OpenAI is an AI-platform telemetry provider with no repositories or issues; the commits its codex cohort produces live on the git hosts, with matching identities.",
  noIssuesReason:
    "OpenAI serves org telemetry (usage, costs, members), not an issue tracker. Tracker surfaces live on jira./linear.",
  exampleCurl: (baseUrl) => `curl -H 'Authorization: Bearer any-key' "${baseUrl}/v1/organization/users"`,
};

/** The ONE workspace this universe has, as the Codex Analytics API's
 *  `workspace_id` path parameter. Derived from the canonical org id (always
 *  `org-01`), so it is the same UUID on every host and every pin — the value
 *  `workspaceId(reader)` in @sandboxapis/renderer-chatgpt computes, repeated
 *  here because this package ships standalone to npm and must be able to hand
 *  an agent a working curl with no artifact in reach (the snapshotPins
 *  precedent in config.ts). Real admins read it off the ChatGPT admin console;
 *  agents read it here or off the docs page.
 *
 *  EXPORTED so a conformance test can pin it to `workspaceId(reader)` for the
 *  default universe — a duplicated literal that nothing checks is a silent
 *  drift waiting to hand agents a 404 curl. */
export const CODEX_WORKSPACE = "2c9bcd8f-c169-4ce5-a266-c8cba93fbad5";

const chatgpt: McpProviderDef = {
  id: "chatgpt",
  orientNote: `Paths under /v1/analytics/codex/workspaces/${CODEX_WORKSPACE}, the one workspace.`,
  howTo: (baseUrl) =>
    `Point your Codex Enterprise Analytics calls at ${baseUrl} (curl or any HTTP client; the API is documented by an official OpenAPI, not an SDK). Auth is a Bearer workspace Admin key (any value is accepted here). This universe has ONE workspace, ${CODEX_WORKSPACE}; every path is /v1/analytics/codex/workspaces/{workspace_id}/{usage|code_reviews|code_review_responses}, windowed by start_time/end_time in Unix seconds (end_time exclusive). Usage rows are per user by default and workspace-wide with group=workspace. This is the SAME codex cohort the openai host bills: estimated_cost_usd over a window sums to exactly the openai /v1/organization/costs total for it, and code_attribution counts real commits that resolve on the git hosts.`,
  nextSteps: (baseUrl) => [
    `ChatGPT: curl -H 'Authorization: Bearer any-key' "${baseUrl}/v1/analytics/codex/workspaces/${CODEX_WORKSPACE}/usage?group=workspace&limit=5"`,
    `ChatGPT: curl -H 'Authorization: Bearer any-key' "${baseUrl}/v1/analytics/codex/workspaces/${CODEX_WORKSPACE}/usage?limit=5"`,
  ],
  notGitReason:
    "ChatGPT's Codex Analytics is an AI-agent telemetry provider with no repositories or issues; the commits its code attribution counts live on the git hosts, with matching SHAs and identities.",
  noIssuesReason:
    "The Codex Analytics API serves workspace telemetry (usage, code reviews), not an issue tracker. Tracker surfaces live on jira./linear.",
  exampleCurl: (baseUrl) =>
    `curl -H 'Authorization: Bearer any-key' "${baseUrl}/v1/analytics/codex/workspaces/${CODEX_WORKSPACE}/usage?group=workspace&limit=5"`,
};

const teams: McpProviderDef = {
  id: "teams",
  orientNote: "Microsoft Graph paths under /v1.0; an Authorization header is required (any value).",
  howTo: (baseUrl) =>
    `Point @microsoft/microsoft-graph-client (or curl) at ${baseUrl} via the client's baseUrl option. Clients target graph.microsoft.com, so graph.sandboxapis.dev is the drop-in prefix (teams.sandboxapis.dev aliases it). Auth is any Bearer token (real Graph wants an Entra JWT; any value passes here, but the header must be present, and its absence answers Graph's real 401). This is the Microsoft Teams rendering of the org's team-messaging surface: the SAME channels, threads, and byte-identical message text the Slack host serves, in Graph's dialect: /v1.0/me/joinedTeams, then /teams/{id}/channels, then channel messages, then replies, with OData paging (@odata.nextLink/$skiptoken; channel messages default to 20 per page). Everything in Graph outside the teamwork slice answers a coverage-honest Graph-shaped error.`,
  nextSteps: (baseUrl) => [
    `Teams: curl -H 'Authorization: Bearer any-token' "${baseUrl}/v1.0/me/joinedTeams"`,
    `Teams: curl -H 'Authorization: Bearer any-token' "${baseUrl}/v1.0/users"`,
  ],
  notGitReason:
    "Teams (Microsoft Graph) is a team-messaging provider with no repositories or issues; the PRs and incidents its channels discuss live on the git hosts and trackers, with matching identities.",
  noIssuesReason:
    "The Graph teamwork slice serves teams, channels, and messages, not an issue tracker. Tracker surfaces live on jira./linear.; the incident-bridge chatter references the tracker's real incident issues.",
  exampleCurl: (baseUrl) => `curl -H 'Authorization: Bearer any-token' "${baseUrl}/v1.0/me/joinedTeams"`,
  outOfScope:
    "1:1 and group chats (DMs) are out of scope by design. This replica serves the org's team channels (the same conversations the Slack host renders) and simulates no private conversation. A read of /v1.0/chats, /v1.0/me/chats or /v1.0/users/{id}/chats (and anything under them, such as chat messages or getAllMessages) answers Graph's own 404 NotFound error body, whose message says DMs are out of scope, with the X-SandboxAPIs-Coverage header pointing at the coverage manifest; a write to any of them answers the read-only 403. The manifest lists those three paths as excluded: never planned, and never counted in the coverage badge.",
};

const sentry: McpProviderDef = {
  id: "sentry",
  orientNote: "Paths under /api/0.",
  howTo: (baseUrl) =>
    `Point a Sentry API client at ${baseUrl}. Paths are /api/0/…, exactly like sentry.io. sentry-cli takes --url (or SENTRY_URL); the official sentry-mcp server takes --host / SENTRY_HOST. Auth is a Bearer token (any value is accepted here). This is the org's ERROR TRACKING surface: projects are the services the org deploys, issues are deduplicated error signatures, and an event's stack frames name REAL files at REAL commit shas: take a frame's filename and lineNo here and fetch the same file at the same sha from the git host, and the source lines match. The incident the trackers and chat hosts discuss is the same incident firing here. On the live host one incident is still open at 00:00 UTC today, where the data set ends: its error is an unresolved issue, in its state as of then.`,
  nextSteps: (baseUrl, org) => [
    `Sentry: curl -H 'Authorization: Bearer anything' "${baseUrl}/api/0/organizations/${org}/projects/"`,
    `Sentry: curl -H 'Authorization: Bearer anything' "${baseUrl}/api/0/organizations/${org}/issues/<issue_id>/events/latest/"`,
  ],
  notGitReason:
    "Sentry is an error-tracking provider. It lists the repositories linked to the org and the commits a release shipped, but the git objects themselves (trees, blobs, refs) live on the git hosts. A stack frame here names a path and a sha you can fetch there.",
  noIssuesReason:
    "Sentry's 'issues' are deduplicated ERROR SIGNATURES, not tracker tickets: a different grain with a different id space. The tracker issue filed for the same incident lives on jira./linear./gh., and the Sentry issue's assignee is that incident's commander.",
  exampleCurl: (baseUrl, org) => `curl -H 'Authorization: Bearer anything' "${baseUrl}/api/0/organizations/${org}/projects/"`,
};

const pagerduty: McpProviderDef = {
  id: "pagerduty",
  orientNote: "Root-level paths; auth header Authorization: Token token=<any>; one incident is open now and GET /incidents returns it; pass date_range=all for the older, resolved one.",
  howTo: (baseUrl) =>
    `Point a PagerDuty API client at ${baseUrl}. Paths are root-level (/incidents, /services, /oncalls), exactly like api.pagerduty.com, with no version prefix: PagerDuty versions in the Accept header. The official PagerDuty MCP server takes PAGERDUTY_API_HOST; pdpyras takes PDSession(url=...); the Go and Node SDKs take a base-URL option. Auth is 'Authorization: Token token=<key>' (any value is accepted here). This is the org's ON-CALL surface: services are what the org deploys, escalation policies and schedules decide who is woken, and an incident's log entries are the real timeline: alert fired, page sent, page acknowledged, fix resolved. ONE THING TO KNOW: GET /incidents defaults to the last month (PagerDuty's own default). On the live host one incident is open now (acknowledged and not resolved, its state as of 00:00 UTC today, where the data set ends), so a bare GET /incidents returns it; the older, resolved incident is outside that month, so pass date_range=all to see both, and on a pinned snapshot, where every incident is older, to see any.`,
  nextSteps: (baseUrl) => [
    `PagerDuty: curl -H 'Authorization: Token token=anything' "${baseUrl}/incidents?date_range=all"`,
    `PagerDuty: curl -H 'Authorization: Token token=anything' "${baseUrl}/oncalls"`,
  ],
  notGitReason:
    "PagerDuty is an incident-response provider. It has no repositories, commits or branches at all. The service an incident fires on maps 1:1 to a component on the git hosts, and the pull request that fixed it lives there.",
  noIssuesReason:
    "PagerDuty 'incidents' are pages, not tracker tickets: a different grain with a different id space. The tracker issue filed for the same incident lives on jira./linear./gh., and the person PagerDuty paged is that issue's assignee.",
  exampleCurl: (baseUrl) => `curl -H 'Authorization: Token token=anything' "${baseUrl}/incidents?date_range=all"`,
};

// SALESFORCE AND HUBSPOT SERVE THE CRM. Both launched 2026-09-04 with their
// spec, their classified backlog and a small served surface, and the CRM canon
// they render arrived with hello-14.
//
// NEITHER RENDERER GATES ON ANYTHING LATER, which is what makes these two defs
// simpler than the zendesk/circleci/buildkite/statuspage ones beside them: no
// row here reads the hello-15 … hello-33 canon,
// so every generation from hello-14 on serves this surface in full. Live
// (hello-33 since its cutover), the -g12 pins (hello-20), the -g11
// pins (hello-16), the -g10 pins (hello-15) and the -g9 pins (hello-14) all
// answer everything; only the -g8 pins (hello-13) predate the CRM and refuse
// it. Say all of them, because "the newest pin" silently means a different host
// every freeze wave — that phrasing is exactly what left these two strings
// naming -g9 as newest after the -g10 wave landed.
//
// AND NAME LIVE'S GENERATION SEPARATELY FROM THE NEWEST PIN'S, INCLUDING WHEN
// THEY AGREE. They agreed from the -g12 wave of 2026-09-14, which froze
// twenty-one pins on hello-20, until the 2026-10-22 hello-21 cutover reopened
// the gap; they have agreed before, never for long, and between 2026-09-12 and
// the -g12 wave it was FOUR generations wide, because the 2026-09-11 "skip G12"
// ruling declined a generation at four cutovers in a row before the founder
// reversed it. So a sentence that FUSES the two facts is wrong even now, while
// they happen to name the same template: it will be stale the day live moves,
// and nothing in the build can tell that it has.
//
// An agent that points a client here and gets a 404 on /crm/v3/objects/contacts
// still has to tell "this snapshot predates the canon" from "not built yet"
// from "broken", and this copy is the only place in the published client that
// can tell it — so each def names the generation and which hosts carry it.

const salesforce: McpProviderDef = {
  id: "salesforce",
  orientNote: "The base URL is the instance URL; paths under /services/data/v67.0; Account, Contact, Opportunity and Case.",
  howTo: (baseUrl) =>
    `Point a Salesforce client at ${baseUrl} as its INSTANCE URL. jsforce takes instanceUrl on the Connection constructor and simple-salesforce takes instance_url; nothing else changes. The sf CLI logs in here: sf org login access-token --instance-url set to this URL, with SF_ACCESS_TOKEN shaped <org id>!<anything> (any org id), saves a login whose user is the CRM account owner, after which sf data query works with or without --json and @salesforce/mcp's run_soql_query works against that login. Only sf config set org-instance-url refuses, because it accepts Salesforce's own domains only. Paths mirror an org exactly: /services/data for the version list, /services/data/v67.0/... for everything else. Any access token, or none, is accepted. WHAT IS SERVED: every read operation the coverage manifest enumerates, over FOUR objects only: Account, Contact, Opportunity, Case. That is GET /services/data (37 versions, a verbatim capture of a real org's response), the resource map, describe and describeGlobal, records by id and by external id, the bounded SOQL at /query and /queryAll, a bounded SOSL at /search and /parameterizedSearch, the replication windows, record counts, the composite retrieve, and the org interface Salesforce ships in every org (page and compact layouts, list views and their results, quick actions, search layouts, tabs, theme, app menus, limits, the standard action catalogue), each shape taken from a real Developer Edition org and narrowed to the four objects. Reports, dashboards and Bulk API jobs answer empty lists, because nobody has saved a report or run a job in a read-only data set. THE SOQL IS A BOUNDED SUBSET: SELECT (and COUNT()), FROM, WHERE with AND/OR/NOT/parens/IN/LIKE, ORDER BY with NULLS placement, LIMIT and OFFSET. Anything else (a relationship subquery, a parent field path like Account.Name, GROUP BY, SUM(), FIELDS(ALL), WITH SECURITY_ENFORCED, a week-based date literal) answers 400 NAMING the construct, never a wrong answer and never a silently-ignored clause. A User answers by Id (every OwnerId names one) but has no describe or query. Anything not enumerated (Tooling, Metadata, Chatter, any other object) answers Salesforce's own 404 with an x-sandboxapis-coverage header, meaning NOT BUILT YET rather than broken. ONE THING TO KNOW ABOUT PINS: the CRM ships with generation hello-14, and every generation after it inherits it, live included. The newest pin, sf-v67-g12, rides hello-20 (behind live since the 2026-10-22 cutover), and sf-v67-g11 rides hello-16, sf-v67-g10 hello-15, sf-v67-g9 hello-14. Every CRM operation answers on all five of those. Only sf-v67-g8 is older: it rides hello-13, which predates the CRM, so there every CRM operation answers a 404 that says so in words while /services/data keeps working. Check ${baseUrl.replace(/^https:\/\/[^/]+/, "https://sandboxapis.dev")}/providers/salesforce for what has landed since.`,
  nextSteps: (baseUrl) => [
    `Salesforce: curl "${baseUrl}/services/data/v67.0/sobjects/Account/describe"  # the served field list; read it before building a SELECT`,
    `Salesforce: curl "${baseUrl}/services/data/v67.0/query?q=SELECT+Id,Name,Industry+FROM+Account+ORDER+BY+Name"`,
    `Salesforce: curl "${baseUrl}/services/data/v67.0/query?q=SELECT+COUNT()+FROM+Case+WHERE+Priority+=+'High'"`,
  ],
  notGitReason:
    "Salesforce is a CRM. It has no repositories, commits or branches. The engineering side of this org's story lives on the git hosts (gh., gl., bb., ado.), and the two meet in real data: a Case here names the same incident PagerDuty paged for, and the engineer it was escalated to is a member of the org the git hosts serve.",
  noIssuesReason:
    "Salesforce Cases are support tickets, not tracker issues: a different grain with a different id space, and both are served. Query Cases here; the engineering issue for the same problem lives on jira./linear./gh. The tickets customers filed during the outage carry the same incident id Sentry and PagerDuty serve, so the two grains are joinable rather than parallel.",
  exampleCurl: (baseUrl) => `curl "${baseUrl}/services/data/v67.0/query?q=SELECT+Id,Name+FROM+Account+LIMIT+5"`,
};

const hubspot: McpProviderDef = {
  id: "hubspot",
  orientNote: "Paths under /crm/v3; companies, contacts, deals and tickets.",
  howTo: (baseUrl) =>
    `Point a HubSpot client at ${baseUrl}. @hubspot/api-client takes basePath on the Client constructor, and every SDK takes a base URL; it replaces https://api.hubapi.com. Paths mirror HubSpot exactly. Any token, or none, is accepted. WHAT IS SERVED: companies, contacts, deals (written /crm/v3/objects/0-3, the spelling HubSpot's own document uses) and tickets, each with its collection, its get-by-id, its POST .../search and its POST .../batch/read, with paging.next.after cursors (on search an integer offset, as on HubSpot: after "0" is the first page), ?properties=, ?propertiesWithHistory= and ?associations=; plus the property catalogue and its groups under /crm/v3/properties/, both pipelines and their stages under /crm/v3/pipelines/, the owner roster at /crm/v3/owners, and the custom-object schema list. READ THIS BEFORE YOU START: the CRM data itself arrives in generation hello-14, and every generation after it inherits it, live included. The newest pin, hubspot-v3-g12, rides hello-20 (behind live since the 2026-10-22 cutover), and hubspot-v3-g11 rides hello-16, hubspot-v3-g10 hello-15, hubspot-v3-g9 hello-14. All five of those carry the CRM. Only hubspot-v3-g8 is older: it rides hello-13 and answers those rows with a 404 whose message says exactly that ("This universe predates the CRM canon..."). It is NOT an empty list, deliberately: an empty collection would tell you this org has no contacts, which is false and which no SDK could detect. Two more 404s to tell apart: a path outside coverage carries x-sandboxapis-coverage-kind: endpoint, and a record that simply does not exist carries no coverage header at all. Values in enumerated properties are this portal's own vocabulary; read /crm/v3/properties/{objectType} to learn it, exactly as you would against a real HubSpot portal. Check ${baseUrl.replace(/^https:\/\/[^/]+/, "https://sandboxapis.dev")}/providers/hubspot for the row-by-row coverage.`,
  nextSteps: (baseUrl) => [
    `HubSpot: curl "${baseUrl}/crm/v3/objects/companies?limit=5&associations=contacts,deals,tickets"`,
    `HubSpot: curl "${baseUrl}/crm/v3/properties/tickets"  # the vocabulary every ticket property uses`,
    `HubSpot: curl -X POST "${baseUrl}/crm/v3/objects/0-3/search" -H 'content-type: application/json' -d '{"filterGroups":[{"filters":[{"propertyName":"dealstage","operator":"EQ","value":"closed-lost"}]}]}'`,
  ],
  notGitReason:
    "HubSpot is a CRM. It has no repositories, commits or branches. The engineering side of this org's story lives on the git hosts (gh., gl., bb., ado.).",
  noIssuesReason:
    "HubSpot tickets are support tickets, not tracker issues: a different grain with a different id space. Read them at /crm/v3/objects/tickets; the engineering issue for the same problem lives on jira./linear./gh., and during the outage window the two are about the same failure.",
  exampleCurl: (baseUrl) => `curl "${baseUrl}/crm/v3/objects/companies?limit=5"`,
};


const zendesk: McpProviderDef = {
  id: "zendesk",
  orientNote: "Paths under /api/v2 (a .json suffix is accepted); HTTP Basic.",
  howTo: (baseUrl) =>
    `Point a Zendesk Support client at ${baseUrl}. Paths are /api/v2/… exactly as on a real <subdomain>.zendesk.com, and the .json suffix Zendesk's own clients append is accepted too. node-zendesk takes endpointUri; zenpy takes url=; the Ruby client takes config.url. Auth is HTTP Basic (any value is accepted here). READ THIS BEFORE YOU PLAN A WALK: this host's surface arrived across TWO generations, so which host you point at decides what answers. The TICKET QUEUE ships with hello-14: tickets with their comments, audits and metrics, the one user space (agents/admins and end users, told apart by 'role'), organizations, groups and memberships, requests, satisfaction ratings, tags, search and the incremental exports. The DESK CONFIGURATION ships with hello-15: macros, views, triggers with revision history, automations, SLA policies, brands, ticket fields and forms, the suspended queue and its skips, saved searches, email notifications, attachments, job statuses and the admin audit_logs. The LIVE host carries both and answers all of it, and so does the newest pin, zendesk-v2-g12, pinned on hello-20: behind live since the 2026-10-22 cutover. The zendesk-v2-g11 pin rides hello-16 and the zendesk-v2-g10 pin hello-15, and both answer all of it as well. The zendesk-v2-g9 pin rides hello-14: the queue answers, the configuration rows answer a 404 naming hello-15. The zendesk-v2-g8 pin rides hello-13, older than the desk itself: every desk endpoint answers a 404 naming hello-14 and the locale endpoints keep working. Never an empty array pretending the org has no desk, on any of those six. A pin never gains a later generation; its bytes never move. WHAT IS UNCOVERED ON EVERY GENERATION: the add-on surfaces (custom objects, skill-based routing, IT asset management, task lists, dynamic content, targets and the sharing agreements), each answering an explicit coverage 404. When the desk answers: both pagination grammars work and you get the one you ask for ('page'+'per_page' for the offset envelope, 'page[size]'+'page[after]' for the cursor one). Check ${baseUrl.replace(/^https:\/\/[^/]+/, "https://sandboxapis.dev")}/providers/zendesk for the row-by-row picture.`,
  nextSteps: (baseUrl) => [
    `Zendesk: curl "${baseUrl}/api/v2/locales.json"`,
    `Zendesk: curl "${baseUrl}/api/v2/locales/current.json"`,
    `Zendesk (the queue; needs hello-14; a 404 naming that generation means the snapshot is older): curl "${baseUrl}/api/v2/tickets.json?per_page=5"`,
    `Zendesk (the rules that route it; needs hello-15 or later: live and the zendesk-v2-g12, zendesk-v2-g11 and zendesk-v2-g10 pins, not the older ones): curl "${baseUrl}/api/v2/macros.json"`,
  ],
  notGitReason:
    "Zendesk is a customer-support desk. It has no repositories, commits or branches. The engineering work behind a support escalation lives on the git hosts, and the ticket that asked for it lives here.",
  noIssuesReason:
    "Zendesk 'tickets' are support conversations with an end user, not tracker issues: a different grain, a different id space and a different audience. Both are rendered, and the join between them is real: GET /api/v2/tickets/{id}/related carries jira_issue_ids, which is the tracker row jira./linear./gh. serve for the same escalation. (The Zendesk half needs generation hello-14; on an older snapshot it answers a 404 that says so.)",
  exampleCurl: (baseUrl) => `curl "${baseUrl}/api/v2/locales.json"`,
};

const circleci: McpProviderDef = {
  id: "circleci",
  orientNote: "Paths under /api/v2; Circle-Token header.",
  howTo: (baseUrl) =>
    `Point a CircleCI client at ${baseUrl}. Paths are /api/v2/… exactly as on circleci.com, and both spellings of a project slug work (gh/olympus-labs/<repo> and the URL-escaped gh%2Folympus-labs%2F<repo>). mcp-server-circleci takes CIRCLECI_BASE_URL; the circleci CLI takes --host; anything else takes a base URL. Auth is a Circle-Token header or a bearer token, and any value, or none, is accepted here. WHAT IS RENDERED: the CI story the universe already tells. A PIPELINE is one commit that CI ran on, its WORKFLOWS are the runs on that commit ("ci", "lint", "release") and its JOBS are their jobs: the same runs, the same shas and the same people that gh./gl./bb./dev.azure hosts serve for the identical commit, which is the point of reading it here. Also served: /me and /user/{id} over the org roster, /organization/{org-slug-or-id}, /project/{project-slug} over the canonical repositories, and the ACCOUNT CONFIGURATION around a build (contexts and their restrictions, project environment variables, pipeline definitions, triggers and the outbound webhook). WHAT IS NOT: there is no build LOG on this host, because CircleCI API v2 declares no log endpoint at all; read the same job's output on gh./gl./bb./ado. instead. The aggregate insights summaries and time-series, and the whole deploy/rollback family, answer an explicit coverage 404; a usage-export job by id answers CircleCI's own 404 with an x-sandboxapis-refusal header, because the job is created by a POST this universe refuses and no such id can exist. ONE GENERATION NOTE: schedules, test results and flaky tests, checkout keys, project settings, OIDC claims, identity groups, the OTLP exporter, the URL orb source, config policies with their decision log, and /me/collaborations all read the CI configuration canon, which ships with generation hello-15. Live carries it and answers them; so do the circleci-v2-g12 pin on hello-20 (behind live since the 2026-10-22 cutover), the circleci-v2-g11 pin on hello-16 and the circleci-v2-g10 pin on hello-15 itself; every pin registered before that generation answers a 404 naming it, never an empty collection, and never gains it later because a pin's bytes do not move. Check ${baseUrl.replace(/^https:\/\/[^/]+/, "https://sandboxapis.dev")}/providers/circleci for the row-by-row picture.`,
  nextSteps: (baseUrl) => [
    `CircleCI: curl "${baseUrl}/api/v2/me"`,
    `CircleCI: curl "${baseUrl}/api/v2/project/gh/olympus-labs/parthenon/pipeline"`,
    `CircleCI (take a pipeline id from the list above): curl "${baseUrl}/api/v2/pipeline/<id>/workflow"`,
  ],
  notGitReason:
    "CircleCI is a CI service, not a git host. It builds repositories that live somewhere else. Every project here names its repository on gh.sandboxapis.dev, and a pipeline's vcs.revision is the real sha you can fetch there.",
  noIssuesReason:
    "CircleCI has no issue surface at all: a failing job is a build result, not a tracked issue. The issue opened about a red build lives on jira., linear. or gh., and the commit it names is the one this host's pipeline ran.",
  exampleCurl: (baseUrl) => `curl "${baseUrl}/api/v2/me"`,
};

const buildkite: McpProviderDef = {
  id: "buildkite",
  orientNote: "Paths under /v2; a job's log is at its log_url.",
  howTo: (baseUrl) =>
    `Point a Buildkite client at ${baseUrl}. Paths are /v2/… exactly as on api.buildkite.com. go-buildkite takes WithBaseURL; pybuildkite takes base_url; the bk CLI reads BUILDKITE_REST_API_ENDPOINT. Auth is 'Authorization: Bearer <anything>', and no token at all works too. WHAT IS RENDERED: the CI walk, end to end: the organization, its pipelines (one per repository CI workflow), each pipeline's builds, each build's jobs, and each job's LOG OUTPUT with the real command output, exit code and per-line timestamps. The builds are the SAME runs gl./bb./ado. serve for the same commits, at the same SHAs, by the same people. A build here and a pipeline run there are one run in two dialects. ALSO SERVED, AS HONEST EMPTY LISTS: the organization's agent list and the build/job annotation lists. Buildkite returns only CONNECTED AND STOPPING agents and no build here is in flight (every one has finished), so [] is the true answer rather than a gap; an annotation is uploaded by 'buildkite-agent annotate' from inside a job, and no job in this universe ran it. Those are 200s with an empty array, never 404s. WHAT IS NOT: the custom emoji catalogue, because Buildkite publishes it in a repository that carries no licence of any kind; there is no grant to republish it, and serving the handful of entries the docs quote would misstate how complete it is. It answers an explicit coverage 404 rather than an invented value. The whole of cluster, queue, schedule, template, trigger, portal and rule administration is uncovered and says so. TWO GENERATION NOTES: job logs need universe generation hello-13 or later, and ARTIFACTS (metadata, content and download) need hello-15, the generation that gave the canonical build artifact the job link a Buildkite artifact's job_id hangs off. Live carries it, and so do the buildkite-v2-g12 pin on hello-20 (behind live since the 2026-10-22 cutover), the buildkite-v2-g11 pin on hello-16 and the buildkite-v2-g10 pin on hello-15 itself. On an older snapshot each answers a 404 that names the generation and the rest of the walk still serves. Check ${baseUrl.replace(/^https:\/\/[^/]+/, "https://sandboxapis.dev")}/providers/buildkite for the row-by-row picture.`,
  nextSteps: (baseUrl) => [
    `Buildkite: curl "${baseUrl}/v2/organizations"`,
    `Buildkite: curl "${baseUrl}/v2/organizations/olympus-labs/pipelines"`,
    `Buildkite: curl "${baseUrl}/v2/organizations/olympus-labs/builds?per_page=5"`,
    `Buildkite (the log, which is the point): follow a build's jobs[].log_url, or append .txt to it for the raw output`,
  ],
  notGitReason:
    "Buildkite is a CI/CD platform. It builds repositories, it does not host them. Every pipeline here names the repository it builds, and that repository is a real, browsable one on gh./gl./bb./ado.; a build's `commit` is the same 40-character SHA those hosts serve.",
  noIssuesReason:
    "Buildkite has no issue tracker. A red build in this universe belongs to a story that continues elsewhere: the commit it built is on the git hosts, the incident it caused is on sentry./pd., and the issue that tracks the fix is on jira./linear./gh.",
  exampleCurl: (baseUrl) => `curl "${baseUrl}/v2/organizations/olympus-labs/pipelines"`,
};

const statuspage: McpProviderDef = {
  id: "statuspage",
  orientNote: "Paths under /v1; auth header Authorization: OAuth <any>, not Bearer.",
  howTo: (baseUrl) =>
    `Point a Statuspage client at ${baseUrl}. Paths are /v1/… exactly as on api.statuspage.io, so a caller keeps writing /v1/pages/{page_id}/incidents unchanged. Auth is 'Authorization: OAuth <anything>' (the prefix is OAuth, NOT Bearer; that is Statuspage's own scheme), and no token at all works too; the ?api_key= query param the docs describe is accepted as well. A .json suffix on any path is tolerated, as the real API's own examples use. WHAT IS RENDERED: the customer-facing status story, end to end: the org's two status pages (one public, one partner-only), the components each page publishes, every incident and scheduled maintenance posted to them, each incident's full update cadence (investigating -> identified -> monitoring -> resolved) with per-component old_status/new_status transitions, the published postmortems, and the page's subscribers with their counts and by-state histogram. THE INCIDENTS ARE THE SAME OUTAGES sentry./pd. serve the responder-facing half of: one canonical incident, the same timestamps, the same affected services. A Statuspage incident and a PagerDuty status-page post are one event in two dialects. Component status is LIVE and derived from the incident record: a component reads degraded_performance or major_outage only while a post that impacts it is still open. On the live host one incident is still open at 00:00 UTC today, where the data set ends: on each page that shows a component it impacts, /incidents/unresolved lists it as investigating and exactly those components read degraded_performance, the business services pd. /business_services/impacts calls impacted; a page that shows none of them lists no unresolved incident. WHAT IS NOT: component groups, metrics and metrics providers, uptime calculations, page access users and groups, incident templates and the status embed config. This universe carries no canonical fact behind any of them, so each answers an explicit coverage 404 rather than an invented value or an empty list that would assert the fact is absent rather than unmodelled. ONE GENERATION NOTE: the unsubscribed roster IS served, and it needs generation hello-15, the generation that gave this universe a subscription state meaning "unsubscribed" at all. Live carries it and answers it; so do the statuspage-v1-g12 pin on hello-20 (behind live since the 2026-10-22 cutover), the statuspage-v1-g11 pin on hello-16 and the statuspage-v1-g10 pin on hello-15 itself; a pin taken earlier answers a 404 naming the generation rather than an empty list that would read as "nobody ever unsubscribed". Check ${baseUrl.replace(/^https:\/\/[^/]+/, "https://sandboxapis.dev")}/providers/statuspage for the row-by-row picture.`,
  nextSteps: (baseUrl) => [
    `Statuspage: curl "${baseUrl}/v1/pages"`,
    `Statuspage (take a page id from that): curl "${baseUrl}/v1/pages/<page_id>/components"`,
    `Statuspage: curl "${baseUrl}/v1/pages/<page_id>/incidents"`,
    `Statuspage (the cross-host walk): the same incident is on pd. as a status-page post and on sentry. as the error that opened it`,
  ],
  notGitReason:
    "Statuspage is a status-communication tool. It publishes what customers are told about an outage, and hosts no code. The incident behind a post is on sentry./pd.; the commit that caused it, and the one that fixed it, are on gh./gl./bb./ado. at the same SHAs.",
  noIssuesReason:
    "Statuspage has no issue tracker. A post here is the CUSTOMER-FACING half of a story tracked elsewhere: the responder's incident is on pd., the error is on sentry., and the follow-up issue is on jira./linear./gh.",
  exampleCurl: (baseUrl) => `curl "${baseUrl}/v1/pages"`,
};

const antigravity: McpProviderDef = {
  id: "antigravity",
  orientNote: "Gemini Interactions API paths under /v1beta; interactions are reached through /v1beta/triggers.",
  howTo: (baseUrl) =>
    `Point a client for the Gemini Interactions API at ${baseUrl}, a base-URL swap. Paths are /v1beta/… exactly as on generativelanguage.googleapis.com. The JavaScript SDK (@google/genai) takes \`httpOptions: { baseUrl }\`; the Python SDK (google-genai) takes \`http_options={"base_url": ...}\`; both also read the GOOGLE_GEMINI_BASE_URL environment variable. Auth: any x-goog-api-key value, any ?key= value, any 'Authorization: Bearer' token, or none at all. WHAT IS RENDERED: the Antigravity managed agent's runs in this data set, read-only: the scheduled triggers, each trigger's executions, the interaction every execution started (status, usage, environment and its steps: the shell commands the agent ran and a short fact-only summary, never a thought step), the agent environments with a file listing at the commit the run worked on, and the credentials (ids, type, status and times only; no secret field exists). HOW TO FIND AN INTERACTION ID: there is no list of interactions (the real API answers "Method not found."), so walk GET /v1beta/triggers, then GET /v1beta/triggers/{id}/executions, and take trigger_executions[].interaction_id to GET /v1beta/interactions/{id}; Trigger.previous_interaction_id names a trigger's newest one. WHAT IS NOT: inference of any kind (POST /v1beta/interactions, models/...:generateContent and every other Gemini model path answer a refusal or a coverage 404), streaming (?stream=true), webhooks, voices, and every write (a 403 saying this universe is read-only). Live host only: no pinned snapshot exists for this provider yet. Check ${baseUrl.replace(/^https:\/\/[^/]+/, "https://sandboxapis.dev")}/providers/antigravity for the row-by-row picture.`,
  nextSteps: (baseUrl) => [
    `Google Antigravity: curl "${baseUrl}/v1beta/triggers"`,
    `Google Antigravity (take a trigger id from that): curl "${baseUrl}/v1beta/triggers/<trigger_id>/executions"`,
    `Google Antigravity (take an interaction_id from an execution): curl "${baseUrl}/v1beta/interactions/<interaction_id>"`,
    `Google Antigravity (the cross-host walk): an interaction's labels name the repository, the pull request and the issue; the pull request is on gh./gl. and the issue on jira.`,
  ],
  notGitReason:
    "Antigravity is a coding agent. It works on repositories, it does not host them. The pull requests its runs open are real, browsable ones on gh./gl./bb./ado., at the same numbers and head SHAs; an environment's file listing is the repository tree at the commit the run worked on.",
  noIssuesReason:
    "Antigravity has no issue tracker. A run here starts from an issue tracked on jira./linear./gh., and its labels name that issue's key.",
  exampleCurl: (baseUrl) => `curl "${baseUrl}/v1beta/triggers"`,
};

const datadog: McpProviderDef = {
  id: "datadog",
  orientNote: "Paths under /api/v1 and /api/v2; DD-API-KEY header; the TypeScript client takes DD_SITE set to the host.",
  howTo: (baseUrl) =>
    `Point a Datadog API client at ${baseUrl}. Every Datadog client builds its host as api.<site>, so the site here is dd.sandboxapis.dev and the paths are /api/v1/... and /api/v2/... exactly as on api.datadoghq.com. The TypeScript client (@datadog/datadog-api-client) takes DD_SITE=dd.sandboxapis.dev. The Python client (datadog-api-client) and the Go client reject a site outside Datadog's own list, so give them the whole host: Configuration(host="${baseUrl}") in Python, server index 1 with name set to the host part of ${baseUrl} in Go. Auth: DD-API-KEY and DD-APPLICATION-KEY with any value, or none. The incident API is x-unstable, so the Python client needs configuration.unstable_operations["list_incidents"] = True before it will call it. Datadog's own hosted MCP server cannot be pointed at this host. WHAT IS RENDERED: monitors over the data set's services, metric queries (avg/sum/min/max, p50 and p99 of trace.http.request, by {service}, .rollup(), .as_count(), .as_rate(), one binary operator), monitor events, one dashboard per service, downtimes from maintenance windows, incidents, on-call schedules and escalation policies, service definitions, users, teams, the three managed roles, API and application keys (never a key value), error tracking issues and error logs from the sampled error events. THE DATA ENDS AT 00:00 UTC TODAY: relative windows (now-1h) resolve against that instant, and the last 24 hours always overlap the data set. One incident is still open at that instant: /api/v2/incidents lists it as active, in its state as of then. Check ${baseUrl.replace(/^https:\/\/[^/]+/, "https://sandboxapis.dev")}/providers/datadog for the row-by-row picture.`,
  nextSteps: (baseUrl) => [
    `Datadog: curl -H 'DD-API-KEY: anything' "${baseUrl}/api/v1/validate"`,
    `Datadog: curl -H 'DD-API-KEY: anything' "${baseUrl}/api/v1/monitor"`,
    `Datadog (the incident): curl -H 'DD-API-KEY: anything' "${baseUrl}/api/v2/incidents"`,
  ],
  notGitReason:
    "Datadog is an observability provider. It has no repositories, commits or branches. A service here is a component on the git hosts, and an incident's link attachments point at the issue and the fix pull request served on gh.",
  noIssuesReason:
    "Datadog has no issue tracker in this data set: its incidents are the same incidents PagerDuty pages for, and the tracker issue filed for each one lives on jira./linear./gh.",
  exampleCurl: (baseUrl) => `curl -H 'DD-API-KEY: anything' "${baseUrl}/api/v1/monitor"`,
};

// Order mirrors PROVIDER_IDS exactly — circleci before zendesk before gitlab,
const prometheus: McpProviderDef = {
  id: "prometheus",
  orientNote: "Paths under /api/v1; a bounded PromQL subset; the data ends at 00:00 UTC today.",
  howTo: (baseUrl) =>
    `Point a Prometheus client at ${baseUrl}, a base-URL swap. Paths are /api/v1/... exactly as on a Prometheus server: prometheus-api-client takes \`PrometheusConnect(url="${baseUrl}")\`, prometheus-query takes \`endpoint\`, promtool takes the server URL as its argument, and a Grafana Prometheus datasource takes it as its URL. Auth: any 'Authorization: Bearer' token, any Basic pair, or none. THE DATA ENDS AT 00:00 UTC TODAY on the live host: that instant is "now", so a query with no \`time\` is evaluated there and nothing after it exists. A later time (a client's own clock) is answered as if it were 00:00 UTC: an instant query is evaluated there and keeps the time it sent as its timestamp, and a range query ending later is moved back to end there, keeping its length, step and timestamps. No value is extrapolated. WHAT IS RENDERED: this data set's six services as metric series, one per canon series: http_request_duration_seconds{quantile="0.5"|"0.99"} (seconds), http_requests_total and http_request_errors_total (counters derived from the canon's request and error rates, starting at 0 on the window's first sample), service:http_request_errors:ratio (the error rate as a ratio) and process_cpu_utilization_ratio. Every series carries job, service, team and tier labels. An incident's spike is in service:http_request_errors:ratio at 300-second resolution inside its window; outside it the series are hourly and the server's lookback is 2h; rate() and increase() need two samples in a left-open range, so use ranges of 3h or more there (at 00:00 UTC, where every later query is evaluated, a 2h range holds one hourly sample; a series inside an incident still open at the anchor steps every 5 minutes up to 23:55 UTC instead). GET /api/v1/rules lists one alerting rule per canon monitor (one group per team), /api/v1/alerts the alerts active at the anchor, and ALERTS / ALERTS_FOR_STATE carry every pending and firing interval, so ALERTS{alertstate="firing"} marks exactly when each canon alert fired and resolved. At the anchor two alerts are firing: GET /api/v1/alerts lists them. THE PROMQL SUBSET: selectors with =, !=, =~ and !~; range selectors; rate, increase, avg_over_time, min_over_time and max_over_time; sum, avg, min, max and count with by or without; arithmetic and comparison (with bool) against scalars; one-to-one arithmetic between vectors with identical labels. Anything else (offset, @, subqueries, topk, on(), histogram_quantile, ...) answers 400 bad_data naming the construct. WHAT IS NOT: scrape targets and pools (series arrive by remote write, so those lists are empty), exemplars, the search API (disabled, as on a server without the feature flag), runtime info and self metrics, and every write (refused: this universe is read-only). Live host only: no pinned snapshot exists for this provider yet. Check ${baseUrl.replace(/^https:\/\/[^/]+/, "https://sandboxapis.dev")}/providers/prometheus for the row-by-row picture.`,
  nextSteps: (baseUrl) => [
    `Prometheus: curl "${baseUrl}/api/v1/label/__name__/values"`,
    `Prometheus (the alerting rules, one per monitor): curl "${baseUrl}/api/v1/rules"`,
    `Prometheus (when each alert fired): curl -G "${baseUrl}/api/v1/query" --data-urlencode 'query=ALERTS_FOR_STATE'`,
    `Prometheus (the cross-host walk): an alert's service label is the service sentry. and pd. serve the incident on, and the alert's fire time is the incident's open time there.`,
  ],
  notGitReason:
    "Prometheus is a metrics server. It stores time series about the services, it does not host their code. The services it labels are deployed from the repositories gh./gl./bb./ado. serve.",
  noIssuesReason:
    "Prometheus has no issue tracker. The incident its alerts belong to is tracked on pd. and sentry., and its ticket on jira./linear./gh.",
  exampleCurl: (baseUrl) => `curl -G "${baseUrl}/api/v1/query" --data-urlencode 'query=service:http_request_errors:ratio'`,
};

const grafana: McpProviderDef = {
  id: "grafana",
  orientNote: "Paths under /api; the data ends at 00:00 UTC today.",
  howTo: (baseUrl) =>
    `Point a Grafana client at ${baseUrl}, a base-URL swap. Paths are /api/... exactly as on a Grafana server: mcp-grafana takes \`GRAFANA_URL=${baseUrl}\` with any service-account token, grafana-client takes \`GrafanaApi.from_url("${baseUrl}")\`, and the Terraform provider takes it as \`url\`. Auth: any 'Authorization: Bearer' token, any Basic pair, or none; you are the data set's founding member, a Grafana server admin. THE DATA ENDS AT 00:00 UTC TODAY on the live host: that instant is "now", so a time range like now-6h to now is the data set's last six hours, and an absolute range ending later than 00:00 UTC (what Grafana's frontend sends) is moved back to end there, keeping its length, step and time axis. One incident is still open at that instant: its alert rules are firing (their instances Alerting) and /api/alertmanager/grafana/api/v2/alerts lists their alerts, in their state as of then. WHAT IS RENDERED: this host emulates Grafana OSS 13.2.4. One folder per team (uid team-<team slug>), one dashboard per service (uid svc-<service slug>) with a timeseries panel per metric series, and one Prometheus datasource (uid prometheus) that IS the Prometheus host: /api/datasources/uid/prometheus/resources/api/v1/... and /api/datasources/proxy/uid/prometheus/api/v1/... answer exactly what prom.sandboxapis.dev answers, and POST /api/ds/query returns the same series as data frames. One Grafana-managed alert rule per canon monitor (one group per service, in its team's folder), linked to the panel of the series it watches: /api/prometheus/grafana/api/v1/rules, /api/v1/provisioning/alert-rules, the ruler API and the YAML export all list them, /api/v1/rules/history and /api/annotations carry every state change at the canon fire and resolve times, and the incident is an annotation region on its service's dashboard. The members are the users (organization roles from the data set's membership roles), the teams are the teams, and the organization's one group token is the token of its one service account (metadata only, never a key). WHAT IS NOT: Enterprise-only APIs (role-based access control, reporting, licensing, SAML, recording rules, team sync) answer OSS's own 404; LDAP and quotas are off; there are no public dashboards, snapshots, playlists, library elements, silences or contact points; no Loki datasource, no IRM incidents or OnCall; the app-platform APIs under /apis answer 404 (mcp-grafana then uses the /api paths); every write is refused (this universe is read-only). Live host only: no pinned snapshot exists for this provider yet. Check ${baseUrl.replace(/^https:\/\/[^/]+/, "https://sandboxapis.dev")}/providers/grafana for the row-by-row picture.`,
  nextSteps: (baseUrl) => [
    `Grafana (the dashboards, one per service): curl "${baseUrl}/api/search?type=dash-db"`,
    `Grafana (the alert rules, one per monitor): curl "${baseUrl}/api/prometheus/grafana/api/v1/rules"`,
    `Grafana (a query through the datasource): curl -X POST "${baseUrl}/api/ds/query" -H 'Content-Type: application/json' -d '{"queries":[{"refId":"A","datasource":{"uid":"prometheus"},"expr":"service:http_request_errors:ratio"}],"from":"now-6h","to":"now"}'`,
    `Grafana (the cross-host walk): a rule's alert annotations fire at the instant the incident opens on pd. and sentry., on the service the rule's service label names.`,
  ],
  notGitReason:
    "Grafana is a dashboard and alerting server. It charts the services' metrics, it does not host their code. The services it charts are deployed from the repositories gh./gl./bb./ado. serve.",
  noIssuesReason:
    "Grafana has no issue tracker. The incident its alerts belong to is tracked on pd. and sentry., and its ticket on jira./linear./gh.",
  exampleCurl: (baseUrl) => `curl "${baseUrl}/api/search?type=dash-db"`,
};

// salesforce, hubspot, buildkite, statuspage, antigravity, prometheus, grafana and datadog appended; see provider-ids.ts.
const confluence: McpProviderDef = {
  id: "confluence",
  orientNote: "Paths under /wiki/api/v2 and /wiki/rest/api; CQL search on v1; needs the hello-24 data set.",
  howTo: (baseUrl) =>
    `Point a Confluence client at ${baseUrl}/wiki, a base-URL swap. Paths are /wiki/api/v2/... and /wiki/rest/api/... exactly as on a Confluence Cloud site: mcp-atlassian takes CONFLUENCE_URL=${baseUrl}/wiki with any CONFLUENCE_USERNAME and CONFLUENCE_API_TOKEN (it treats a host that is not *.atlassian.net as Server/Data Center and speaks v1, which this host serves), and confluence.js takes host: "${baseUrl}". Auth: any Basic pair or Bearer token, or none. WHAT IS RENDERED: one space for the organization and one per team, and in them the pages the teams wrote about the work the other hosts show: on-call guides, runbooks that name a real service, postmortems that name the real incident, its tracker issue and the pull request that fixed it, design pages for real epics, and sprint notes. Every page has its version history (each version knows only what had happened when it was saved), labels, and footer comments with replies. CQL search (GET /wiki/rest/api/search?cql=...) evaluates type, space, title, text, siteSearch, label, ancestor, parent, id, container, creator, contributor, created and lastmodified, with AND, OR, NOT and ORDER BY; any other field or a function answers 400 naming it. A page's author is the same Atlassian account id the Jira host prints for that person. WHAT IS NOT: blog posts, whiteboards, databases, folders, inline comments, attachments, content properties, permissions, and every write (refused: this universe is read-only). THE DATA SET: pages ship with generation hello-24, which the live host's hello-27 inherits; a host serving an older data set answers every path with a 404 that says so. Live host only: no pinned snapshot exists for this provider yet. Check ${baseUrl.replace(/^https:\/\/[^/]+/, "https://sandboxapis.dev")}/providers/confluence for the row-by-row picture.`,
  nextSteps: (baseUrl) => [
    `Confluence: curl "${baseUrl}/wiki/api/v2/spaces"`,
    `Confluence (the postmortems): curl -G "${baseUrl}/wiki/rest/api/search" --data-urlencode 'cql=label = "postmortem"'`,
    `Confluence (one page as storage XHTML): curl "${baseUrl}/wiki/api/v2/pages/<id>?body-format=storage"`,
    `Confluence (the cross-host walk): a postmortem links the incident's tracker issue on jira. and the pull request that fixed it on gh.; its author's accountId is the same on jira.`,
  ],
  notGitReason:
    "Confluence is a wiki. It hosts pages, not code. The pull requests a page links to are served on gh./gl./bb./ado.",
  noIssuesReason:
    "Confluence has no issue tracker. The issue keys its pages cite are served on jira. (and linear./gh.).",
  exampleCurl: (baseUrl) => `curl "${baseUrl}/wiki/api/v2/pages?limit=5"`,
};

const argocd: McpProviderDef = {
  id: "argocd",
  orientNote: "Paths under /api/v1; Authorization: Bearer <any>.",
  howTo: (baseUrl) =>
    `Point an Argo CD REST client at ${baseUrl}. Paths are /api/v1/… exactly as on an Argo CD v3.6 server. mcp-for-argocd takes ARGOCD_BASE_URL (and any ARGOCD_API_TOKEN, sent as a bearer token); anything that speaks Argo CD's REST API takes a base URL. The argocd CLI is NOT a drop-in: it speaks gRPC (or gRPC-Web) to the same server, which this replica does not serve. Any token, or none, is accepted. WHAT IS RENDERED: the deployments the universe already tells, as GitOps. An APPLICATION is one service in one environment (<service>-production, <service>-staging), in the AppProject of the team that owns it, sourced from the service's repository on gh.sandboxapis.dev and deployed to the in-cluster destination with the environment as namespace. Its sync status, health, operation and sync history ARE the canonical deployments: the revision it reports as synced is the commit GitHub's deployments API serves for the same release, and every history entry names the person who deployed it. Also served: each application's OperationStarted/OperationCompleted events, revision metadata for any commit, the projects (plus the built-in default), the in-cluster cluster, and the repositories with their branches and tags. WHAT IS NOT: anything that reads Kubernetes workloads (the resource tree, managed resources, a single resource, resource actions, pod and container logs, rendered manifests, server-side diff), because no canonical repository carries a manifest and the universe models no pods; each answers an explicit coverage 404 rather than an empty tree that would claim a service runs nothing. ApplicationSets, sync windows, accounts, settings, certificates, GPG keys and notification catalogues answer the same. Every write (sync, rollback, create, update, delete, run_resource_action) answers Argo CD's own 403 PermissionDenied saying this universe is read-only. Live host only: no pinned snapshot exists for this provider yet. Check ${baseUrl.replace(/^https:\/\/[^/]+/, "https://sandboxapis.dev")}/providers/argocd for the row-by-row picture.`,
  nextSteps: (baseUrl) => [
    `Argo CD: curl "${baseUrl}/api/v1/applications"`,
    `Argo CD (take a name from that): curl "${baseUrl}/api/v1/applications/<name>"`,
    `Argo CD: curl "${baseUrl}/api/v1/applications/<name>/events"`,
  ],
  notGitReason:
    "Argo CD is a GitOps deployment tool, not a git host. It deploys repositories that live somewhere else: every application here names its repository on gh.sandboxapis.dev, and the revision it reports as synced is a real SHA you can fetch there.",
  noIssuesReason:
    "Argo CD has no issue surface: a failed sync is an operation result, not a tracked issue. The commit it deployed is on the git hosts, and the issue opened about a bad release lives on jira., linear. or gh.",
  exampleCurl: (baseUrl) => `curl "${baseUrl}/api/v1/applications"`,
};

const snyk: McpProviderDef = {
  id: "snyk",
  orientNote: "Paths under /rest; ?version=<date> on every request; Authorization: token <any>.",
  howTo: (baseUrl) =>
    `Point a Snyk REST API client at ${baseUrl}/rest (the base it would otherwise take as https://api.snyk.io/rest). Every request needs ?version=<YYYY-MM-DD> as on Snyk itself, and an Authorization header of any value (Snyk answers a request with none 401, and so does this host). WHAT IS RENDERED: the organization, the GitHub repository Snyk imported as a target (at its gh.sandboxapis.dev URL), that repository's two projects (the pnpm lockfile under Snyk Open Source, and Snyk Code), and the issues in them: package_vulnerability issues citing REAL published GitHub advisories that cover the versions the repository's own pnpm-lock.yaml pins, code issues on lines the tree really holds at the commit that introduced them, and secrets issues over sandbox-issued values that match no real credential format. Fixed issues are resolved at the merge that removed the line; dismissed ones are ignored by a real member. The same findings are GitHub's code-scanning, secret-scanning and Dependabot alerts on gh.sandboxapis.dev, by number. NOT SERVED: Snyk's own MCP server and CLI scans (snyk test, snyk code test, snyk mcp) run on your machine and send dependency graphs to Snyk's test service; this replica is a read API and makes none of that work. A dependency issue's key is its GHSA id, not a Snyk vulnerability id. Every write answers a 403 saying this universe is read-only. Live host only, and only on a data set from hello-27 on: before that every path answers a generation-gap 404. Check ${baseUrl.replace(/^https:\/\/[^/]+/, "https://sandboxapis.dev")}/providers/snyk for the row-by-row picture.`,
  nextSteps: (baseUrl) => [
    `Snyk: curl -H "Authorization: token x" "${baseUrl}/rest/orgs?version=2024-10-15"`,
    `Snyk (take the org id from that): curl -H "Authorization: token x" "${baseUrl}/rest/orgs/<org_id>/issues?version=2024-10-15&limit=100"`,
  ],
  notGitReason:
    "Snyk scans repositories that live somewhere else: its one target is the GitHub repository on gh.sandboxapis.dev, and every code issue's location is a real file and line at a real SHA you can fetch there.",
  noIssuesReason:
    "Snyk's issues are security findings, not tracked work items: read them at /rest/orgs/{org_id}/issues on this host. The work they lead to is tracked on jira., linear. or gh.",
  exampleCurl: (baseUrl) => `curl -H 'Authorization: token x' "${baseUrl}/rest/orgs?version=2024-10-15"`,
};

const npm: McpProviderDef = {
  id: "npm",
  orientNote: "A whole registry URL: npm --registry <base>/ (scoped names as @scope%2fname); no auth needed.",
  howTo: (baseUrl) =>
    `Point an npm client at ${baseUrl}/ as its registry: npm install --registry ${baseUrl}/ @olympus-labs/parthenon, or registry=${baseUrl}/ in .npmrc (pnpm and yarn read the same setting). No credential is needed, as on the public registry. WHAT IS SERVED: the packages olympus-labs publishes, and nothing else. This registry proxies no upstream, so a dependency on a public package is not resolvable here; the organization's package declares none. For each package: the full packument (GET /<name>), the abbreviated install document (the same path with Accept: application/vnd.npm.install-v1+json, which is what npm install asks for), every version document (GET /<name>/<version> or a dist-tag), the dist-tags (GET /-/package/<name>/dist-tags) and the tarball itself, rebuilt byte for byte, with dist.integrity (sha512) and dist.shasum (sha1) measured over exactly those bytes. One published version per release: the version in the tarball's package.json is the one the release's commit set, on gh.sandboxapis.dev and gl.sandboxapis.dev alike, and GitLab's project-level npm registry serves the same tarball bytes. NOT SERVED: search (/-/v1/search), the registry root, replication and audit (npm install's audit step answers a read-only 403; pass --no-audit to skip it), and dist.signatures (npm signs with its own key; nothing here could be verified). Every write (npm publish, npm dist-tag add, npm login) answers a 403 saying this universe is read-only. Live host only, and only on a data set from hello-27 on: before that every package path answers a generation-gap 404. Check ${baseUrl.replace(/^https:\/\/[^/]+/, "https://sandboxapis.dev")}/providers/npm for the row-by-row picture.`,
  nextSteps: (baseUrl) => [
    `npm: curl "${baseUrl}/@olympus-labs%2fparthenon"`,
    `npm (the install document): curl -H "Accept: application/vnd.npm.install-v1+json" "${baseUrl}/@olympus-labs%2fparthenon"`,
    `npm (a real install): npm install --registry ${baseUrl}/ --no-audit @olympus-labs/parthenon`,
  ],
  notGitReason:
    "A registry publishes packages, not repositories: each version of @olympus-labs/parthenon is built from one directory of the repository on gh.sandboxapis.dev, at the commit its release points to.",
  noIssuesReason: "A package registry has no issue tracker. The repository the package is built from has one, on gh. and gl.",
  exampleCurl: (baseUrl) => `curl "${baseUrl}/@olympus-labs%2fparthenon"`,
};

const sonarqube: McpProviderDef = {
  id: "sonarqube",
  orientNote: "A SonarQube Server URL (SONARQUBE_URL); paths under /api; Authorization: Bearer <any>.",
  howTo: (baseUrl) =>
    `Point a SonarQube client at ${baseUrl} as its server URL: SonarSource's own MCP server (sonarqube-mcp-server) with SONARQUBE_URL=${baseUrl} and any SONARQUBE_TOKEN, or any web-API client with that base. Any URL that is not a SonarQube Cloud host is a SonarQube Server to that MCP server, and this host answers as a SonarQube Community Build 26.12.0.136340. A request without a credential gets the server's 401, as a real server forces authentication; any Bearer token (or token-as-Basic-username) is accepted. WHAT IS RENDERED: one project per repository (key <org>_<repo>, as the repository's own sonar-project.properties declares), one analysis per push to its default branch, and everything the newest analysis reports, computed from the files at that commit and checked against a real 26.12 scan of the same history: ~125 measures per project, directory and file (size, complexity, duplication, coverage, issue counts, debt, ratings and the new-code family), the "Sonar way" quality gate, the issues its rules raise (on the same lines GitHub's code scanning and Snyk report, introduced by the same commits), the rules, the source viewer with highlighting and blame, and the duplications. Coverage is 0.0 because no analysis imports a coverage report, and the gate is red from the third analysis on for the same reason; that is what SonarQube's defaults produce. NOT SERVED: the analyzers themselves (sonarqube-mcp-server's analyze_code_snippet downloads them; they are SonarSource's binaries), pull requests (a Community Build has none), rule descriptions (SonarSource's text; rules/show links the published rule), and administration. Every write (an issue transition, a hotspot review) answers a 403 saying this universe is read-only. Live host only, and only on a data set from hello-28 on: before that every project path answers a generation-gap 404. Check ${baseUrl.replace(/^https:\/\/[^/]+/, "https://sandboxapis.dev")}/providers/sonarqube for the row-by-row picture.`,
  nextSteps: (baseUrl) => [
    `SonarQube: curl -H "Authorization: Bearer x" "${baseUrl}/api/components/search?qualifiers=TRK"`,
    `SonarQube (the gate): curl -H "Authorization: Bearer x" "${baseUrl}/api/qualitygates/project_status?projectKey=olympus-labs_parthenon"`,
    `SonarQube (the MCP server): SONARQUBE_URL=${baseUrl} SONARQUBE_TOKEN=x docker run --init -i --rm -e SONARQUBE_URL -e SONARQUBE_TOKEN sonarsource/sonarqube-mcp`,
  ],
  notGitReason:
    "SonarQube analyses repositories that live somewhere else: its one project is the GitHub repository on gh.sandboxapis.dev, and every issue, blame line and duplication names a file and a commit you can fetch there.",
  noIssuesReason:
    "SonarQube's issues are static-analysis findings, not tracked work items: read them at /api/issues/search on this host. The work they lead to is tracked on jira., linear. or gh.",
  exampleCurl: (baseUrl) => `curl -H 'Authorization: Bearer x' "${baseUrl}/api/components/search?qualifiers=TRK"`,
};

const nexus: McpProviderDef = {
  id: "nexus",
  orientNote: "REST under /service/rest/v1; the npm repository is /repository/npm-hosted/. Any Basic credential or none.",
  howTo: (baseUrl) =>
    `Point a Nexus Repository 3 client at ${baseUrl} as the server URL: Sonatype's own TypeScript client (@sonatype/nexus-repo-api-client) takes new Configuration({ basePath: "${baseUrl}/service/rest" }), and npm takes --registry ${baseUrl}/repository/npm-hosted/ (or registry= in .npmrc). Any HTTP Basic credential is accepted, or none. WHAT IS SERVED: one hosted npm repository, npm-hosted, holding what olympus-labs publishes: one component per published version of @olympus-labs/parthenon (group olympus-labs, name parthenon), each with one asset, its tarball, whose checksum carries the sha1 measured over the bytes served (what Nexus records for an npm asset; sha256 and sha512 still work as search filters). Reads: GET /service/rest/v1/status, /v1/repositories, /v1/repositories/{name}, /v1/components?repository=npm-hosted and /v1/components/{id}, /v1/assets?repository=npm-hosted and /v1/assets/{id}, /v1/search and /v1/search/assets (group, name, version, q, sha1/sha256/sha512, npm.scope, npm.license, npm.tagged_is, sort, direction), and /v1/search/assets/download, which redirects to the one matching asset. Under /repository/npm-hosted/ the npm registry protocol: the packument, version documents, dist-tags and the tarball, the same bytes npm.sandboxapis.dev serves. /v1/status/writable answers 503 because every write is refused. Pages are 100 (components, assets) and 50 (search), so the continuationToken is null here. NOT SERVED: Nexus administration (security, blob stores, tasks, cleanup, licensing, Firewall, scripts) and npm-hosted's own settings answer the coverage 404; no maven, docker or other repository exists, so another format's repository settings answer Nexus's own empty 404; every write (upload, delete, npm publish, administration) answers a 403 saying this universe is read-only. Live host only, and only on a data set from hello-27 on: before that every package path answers a generation-gap 404. Check ${baseUrl.replace(/^https:\/\/[^/]+/, "https://sandboxapis.dev")}/providers/nexus for the row-by-row picture.`,
  nextSteps: (baseUrl) => [
    `Nexus Repository: curl "${baseUrl}/service/rest/v1/components?repository=npm-hosted"`,
    `Nexus Repository (search): curl "${baseUrl}/service/rest/v1/search?npm.scope=olympus-labs&sort=version"`,
    `Nexus Repository (a real install): npm install --registry ${baseUrl}/repository/npm-hosted/ --no-audit @olympus-labs/parthenon`,
  ],
  notGitReason:
    "A repository manager stores packages, not source: each component in npm-hosted is one published version of @olympus-labs/parthenon, built from the repository on gh.sandboxapis.dev at the commit its release points to.",
  noIssuesReason: "A repository manager has no issue tracker. The repository the package is built from has one, on gh. and gl.",
  exampleCurl: (baseUrl) => `curl "${baseUrl}/service/rest/v1/components?repository=npm-hosted"`,
};

const pypi: McpProviderDef = {
  id: "pypi",
  orientNote: "pip index URL: <base>/simple/",
  howTo: (baseUrl) =>
    `Point a Python package installer at ${baseUrl}/simple/ as its index: pip install --index-url ${baseUrl}/simple/ parthenon-client (or PIP_INDEX_URL, or index-url in pip.conf; uv takes --index-url the same way). No credential is needed, as on pypi.org. WHAT IS SERVED: the Python distributions olympus-labs publishes, and nothing else. This index proxies no upstream, so a public package is not resolvable here; parthenon-client declares no dependencies. For parthenon-client: the Simple API project list (GET /simple/) and project page (GET /simple/parthenon-client/), as PEP 503 HTML or PEP 691 JSON (Accept: application/vnd.pypi.simple.v1+json), with each file's sha256, its requires-python and, for wheels, the PEP 658 core-metadata hash; the JSON API (GET /pypi/parthenon-client/json and /pypi/parthenon-client/<version>/json) with the sha256, md5 and blake2b_256 of every file; and the files themselves at the files.pythonhosted.org paths (/packages/<blake2b>/...), served on this host, rebuilt byte for byte, plus each wheel's .metadata. One release per tagged version, each a wheel and an sdist whose pyproject.toml version is the one the release's commit set on gh.sandboxapis.dev and gl.sandboxapis.dev, and GitLab's project-level PyPI registry lists the same files. The organization's report tool (parthenon-report) is on GitLab's registry only, as a source archive with no PKG-INFO that PyPI would not accept. NOT SERVED: the web UI (/project/...), search, the stats, RSS, integrity (provenance) and XML-RPC APIs. Every write (twine upload, any non-GET) answers a 405 saying this universe is read-only. Live host only, and only on a data set from hello-29 on: before that every path answers a generation-gap 404. Check ${baseUrl.replace(/^https:\/\/[^/]+/, "https://sandboxapis.dev")}/providers/pypi for the row-by-row picture.`,
  nextSteps: (baseUrl) => [
    `PyPI: curl "${baseUrl}/pypi/parthenon-client/json"`,
    `PyPI (the Simple API as JSON): curl -H "Accept: application/vnd.pypi.simple.v1+json" "${baseUrl}/simple/parthenon-client/"`,
    `PyPI (a real install): pip install --index-url ${baseUrl}/simple/ parthenon-client`,
  ],
  notGitReason:
    "A package index publishes distributions, not repositories: each release of parthenon-client is built from one directory of the repository on gh.sandboxapis.dev, at the commit its release points to.",
  noIssuesReason: "A package index has no issue tracker. The repository the package is built from has one, on gh. and gl.",
  exampleCurl: (baseUrl) => `curl "${baseUrl}/pypi/parthenon-client/json"`,
};

const oci: McpProviderDef = {
  id: "oci",
  howTo: (baseUrl) =>
    `Pull from ${baseUrl.replace(/^https:\/\//, "")} as a container registry with no configuration: docker pull ${baseUrl.replace(/^https:\/\//, "")}/olympus-labs/parthenon:latest (or a release tag; crane, skopeo, podman, containerd and oras work the same). The /v2/ check answers 200 with no authentication challenge, so no login and no token exchange happen. WHAT IS SERVED: the image the parthenon repository's Dockerfile builds (its default target is FROM scratch plus COPY . /app/), one per release tag plus latest, each an OCI image index for linux/amd64 and linux/arm64 whose two manifests share a single layer holding the repository's files under /app at the tagged commit, rebuilt byte for byte, with a config per platform. No base-image layer is in it: it is a source image, not a runtime, so copy /app into a Node image to run it. Reads: GET /v2/, /v2/_catalog, /v2/<name>/tags/list (n and last pagination with a Link header), /v2/<name>/manifests/<tag or digest> and /v2/<name>/blobs/<digest> (HEAD too, with Docker-Content-Digest), and /v2/<name>/referrers/<digest>, an empty index because nothing refers to these images. The same index digests are what GitHub's container packages and GitLab's container registry list. NOT SERVED: pushes, mounts and deletes answer 405 UNSUPPORTED saying this universe is read-only. Live host only, and only on a data set from hello-29 on: before that every /v2/<name> path answers a generation-gap 404. Check ${baseUrl.replace(/^https:\/\/[^/]+/, "https://sandboxapis.dev")}/providers/oci for the row-by-row picture.`,
  nextSteps: (baseUrl) => [
    `OCI: curl "${baseUrl}/v2/olympus-labs/parthenon/tags/list"`,
    `OCI (the manifest): curl -H "Accept: application/vnd.oci.image.manifest.v1+json" "${baseUrl}/v2/olympus-labs/parthenon/manifests/latest"`,
    `OCI (a real pull): docker pull ${baseUrl.replace(/^https:\/\//, "")}/olympus-labs/parthenon:latest`,
  ],
  notGitReason:
    "A registry stores images, not repositories: each tag of olympus-labs/parthenon is the parthenon repository's files at the commit its release points to, on gh.sandboxapis.dev.",
  noIssuesReason: "A container registry has no issue tracker. The repository the image is built from has one, on gh. and gl.",
  exampleCurl: (baseUrl) => `curl "${baseUrl}/v2/olympus-labs/parthenon/tags/list"`,
};

const cloudflare: McpProviderDef = {
  id: "cloudflare",
  orientNote: "Paths under /client/v4.",
  howTo: (baseUrl) =>
    `Point a Cloudflare API client at ${baseUrl}/client/v4 (the base it would otherwise take as https://api.cloudflare.com/client/v4): the cloudflare npm SDK's baseURL option or CLOUDFLARE_BASE_URL, cloudflare-go's option.WithBaseURL. Send an API token as Authorization: Bearer <any value> (or the legacy X-Auth-Email + X-Auth-Key pair); Cloudflare answers a request with no credential with its own 400 or 403, and so does this host. WHAT IS RENDERED: the token (GET /user/tokens/verify answers active), one account (the organization), one zone (olympus-labs' own domain) and its DNS records: one A record per service and environment the organization has deployed, named <service>.<domain> for production and <service>.staging.<domain> for staging. Each record's content is that workload's Kubernetes Service load-balancer IP, an address from the documentation ranges (RFC 5737) that no real machine answers at, and its created_on is the workload's first deployment, the same deployment GitHub, GitLab, Datadog and Argo CD show. Lists page with page and per_page, as on Cloudflare. NOT SERVED: Workers, R2, KV, Pages, WAF, rulesets, analytics and the rest of Cloudflare's 2,000-odd read operations answer a 404 naming the coverage manifest. Cloudflare's official MCP servers are remote and sign in with OAuth to Cloudflare itself, so they cannot be pointed here; use the SDK or plain HTTP. Every write answers a 403 saying this universe is read-only. Live host only, and only on a data set from hello-23 on: before that the zone answers a generation-gap 404. Check ${baseUrl.replace(/^https:\/\/[^/]+/, "https://sandboxapis.dev")}/providers/cloudflare for the row-by-row picture.`,
  nextSteps: (baseUrl) => [
    `Cloudflare: curl -H "Authorization: Bearer x" "${baseUrl}/client/v4/zones"`,
    `Cloudflare (take the zone id from that): curl -H "Authorization: Bearer x" "${baseUrl}/client/v4/zones/<zone_id>/dns_records"`,
  ],
  notGitReason:
    "Cloudflare serves DNS for the services that live somewhere else: each record names a workload whose repository is on gh.sandboxapis.dev, and its created_on is that repository's first deployment of it.",
  noIssuesReason:
    "Cloudflare has no tracked work items. The work behind each DNS record is tracked on jira., linear. or gh., and its deployments on gh., gl. and argocd.",
  exampleCurl: (baseUrl) => `curl -H 'Authorization: Bearer x' "${baseUrl}/client/v4/zones"`,
};

const kubernetes: McpProviderDef = {
  id: "kubernetes",
  orientNote: "Paths under /api, /apis, /openapi and /version; Authorization: Bearer <any>, and a request without one answers 401.",
  howTo: (baseUrl) =>
    `Point a Kubernetes client at ${baseUrl} as the cluster's server. kubectl: a kubeconfig whose cluster has server: ${baseUrl} and whose user has token: <your key> (or kubectl --server ${baseUrl} --token <key>). mcp-server-kubernetes: K8S_SERVER=${baseUrl} and K8S_TOKEN=<key>. @kubernetes/client-node: a KubeConfig with that cluster and user. Any bearer token is accepted; a request with none answers the API server's 401. The server reports v1.37.4. WHAT IS SERVED: /version; discovery (/api, /api/v1, /apis, /apis/apps/v1) in both the legacy and the aggregated apidiscovery.k8s.io/v2 forms, chosen by Accept as a real server does; /openapi/v2 and /openapi/v3 (with each group's document by ?hash=), the Kubernetes v1.37.4 documents byte for byte, so kubectl explain works; namespaces (default, kube-system, kube-public, kube-node-lease, argocd, production, staging) and nodes, one per machine the organization's services run on, named as Datadog names those hosts, list and get, with label and field selectors, limit/continue paging, and the server-side Table kubectl get and describe print. Events list empty: the server keeps an event one hour and nothing happened in the cluster in the last hour of the data set. WORKLOADS (the hello-30 cluster data set): Deployments, ReplicaSets (current plus ten), Pods and LoadBalancer Services in production and staging, list and get with the same selectors, paging and Table, plus each Deployment's and ReplicaSet's scale; a Service's external IP is its Cloudflare record, production runs one pod per host of the service on that host's node, and each pod runs node:20.11.0-alpine by digest with the service's oci.sandboxapis.dev image mounted read-only at /app as an image volume (port 80/http is a convention, not data). The live host carries it; an older data set answers these with a 404 naming hello-30. NOT SERVED: pod logs (none recorded), exec, port-forward, every watch, Secrets and ConfigMaps answer the coverage 404. Every write answers the API server's 403 Forbidden Status saying this universe is read-only. Live host only: no pinned snapshot exists for this provider yet. Check ${baseUrl.replace(/^https:\/\/[^/]+/, "https://sandboxapis.dev")}/providers/kubernetes for the row-by-row picture.`,
  nextSteps: (baseUrl) => [
    `Kubernetes: curl -H 'Authorization: Bearer x' "${baseUrl}/api/v1/nodes"`,
    `Kubernetes: curl -H 'Authorization: Bearer x' "${baseUrl}/api/v1/namespaces"`,
    `Kubernetes (kubectl): kubectl --server ${baseUrl} --token x get nodes -o wide`,
  ],
  notGitReason:
    "A Kubernetes cluster runs what is built elsewhere: the services it will run come from the repositories on gh.sandboxapis.dev, deployed into the production and staging namespaces by the Argo CD replica.",
  noIssuesReason:
    "A Kubernetes API server has no issue surface. The machines it lists are the hosts Datadog monitors, and the incidents about them live on pagerduty., jira. and the git hosts.",
  exampleCurl: (baseUrl) => `curl -H 'Authorization: Bearer x' "${baseUrl}/api/v1/nodes"`,
};

const tfc: McpProviderDef = {
  id: "tfc",
  orientNote: "Paths under /api/v2 (HCP Terraform's own); service discovery at /.well-known/terraform.json.",
  howTo: (baseUrl) =>
    `Point an HCP Terraform (Terraform Cloud) client at ${baseUrl}: terraform-mcp-server's TFE_ADDRESS (with TFE_TOKEN set to any value), go-tfe's Config.Address, or plain HTTP under ${baseUrl}/api/v2. Send Authorization: Bearer <any value>; a request with no token gets HCP Terraform's own 401, and so does this host. WHAT IS RENDERED: the token's account (athena), one organization (olympus-labs) with its Default Project, and one CLI/API-driven workspace per repository and environment the organization deploys to the cluster (parthenon-production, parthenon-staging): no VCS connection, runs sourced from the API. Each workspace has one run per deployment that reached the cluster (applied, errored, applying or pending as the deployment succeeded, failed, is in progress or is queued), its plan and apply, its variables (sensitive values come back null, as on HCP Terraform), and a state version per completed apply whose resources are the Kubernetes Deployment and Service, the Cloudflare DNS record and the Vault KV secret of each workload. A run's commit_sha and image_tag variables name the commit and image it deployed, the same ones GitHub, Argo CD and the registries show. Lists page with page[number] and page[size]. NOT SERVED: raw state downloads, plan JSON and run logs (their URLs are null), teams, tags, policies, stacks and the private registry answer a 404 naming the coverage manifest. Every write answers a 403 saying this universe is read-only. Live host only, and only on a data set from hello-30 on: before that every workspace route answers a generation-gap 404 naming hello-30. Check ${baseUrl.replace(/^https:\/\/[^/]+/, "https://sandboxapis.dev")}/providers/tfc for the row-by-row picture.`,
  nextSteps: (baseUrl) => [
    `Terraform Cloud: curl -H "Authorization: Bearer x" "${baseUrl}/api/v2/organizations/olympus-labs/workspaces"`,
    `Terraform Cloud (take a workspace id from that): curl -H "Authorization: Bearer x" "${baseUrl}/api/v2/workspaces/<workspace_id>/runs"`,
  ],
  notGitReason:
    "Terraform Cloud's workspaces here are API-driven and connect to no repository: the code each run deployed lives on gh.sandboxapis.dev, named by the run's commit_sha variable.",
  noIssuesReason:
    "Terraform Cloud has no tracked work items. The work behind each run is tracked on jira., linear. or gh., and its deployments on gh., gl. and argocd.",
  exampleCurl: (baseUrl) => `curl -H 'Authorization: Bearer x' "${baseUrl}/api/v2/organizations/olympus-labs/workspaces"`,
};

const vault: McpProviderDef = {
  id: "vault",
  orientNote: "Paths under /v1; the token rides in X-Vault-Token.",
  howTo: (baseUrl) =>
    `Point a Vault client at ${baseUrl}: set VAULT_ADDR=${baseUrl} (the vault CLI, HashiCorp's vault-mcp-server and every client built on github.com/hashicorp/vault/api read it) and VAULT_TOKEN to any value, which travels as X-Vault-Token (Authorization: Bearer works too). Vault answers a request with no token with its own 403 "permission denied", and so does this host; GET /v1/sys/health needs none. The server answers as Vault 2.2.3. WHAT IS RENDERED: the mount table (GET /v1/sys/mounts: the KV version 2 engine at secret/ plus Vault's built-in sys/, identity/, cubbyhole/ and agent-registry/), the CLI's mount preflight (GET /v1/sys/internal/ui/mounts/<path>), and one secret per deployed service and environment at secret/<service>/<environment>, with the keys api_token and db_password. Version 1 was written at that workload's first deployment, the same deployment Argo CD, GitHub and Cloudflare date it by; a later version is the db_password rotation made when a pull request that fixed a leaked password in that service's code merged. Read a secret with GET /v1/secret/data/<path> (?version=n for an older one), its versions with GET /v1/secret/metadata/<path>, and list with GET /v1/secret/metadata/<prefix>?list=true or the LIST method: vault kv get, vault kv list and vault kv metadata get all work. Every value is a sandboxapis-fake-secret-NNN-not-a-credential string, never a real credential and never one that leaked. NOT SERVED: PKI (no pki/ mount exists, so vault-mcp-server's PKI tools report the mount missing, as on a server without PKI), auth methods, policies, leases and every other engine answer a 404 naming the coverage manifest. Every write answers Vault's 403 plus a sentence saying this universe is read-only. Live host only, and only on a data set from hello-30 on (the live host carries it): an older data set answers a generation-gap 404 on everything but /v1/sys/health. Check ${baseUrl.replace(/^https:\/\/[^/]+/, "https://sandboxapis.dev")}/providers/vault for the row-by-row picture.`,
  nextSteps: (baseUrl) => [
    `Vault: curl -H "X-Vault-Token: x" "${baseUrl}/v1/secret/metadata?list=true"`,
    `Vault (take a folder from that): curl -H "X-Vault-Token: x" "${baseUrl}/v1/secret/metadata/<service>/?list=true"`,
    `Vault (then read one secret): curl -H "X-Vault-Token: x" "${baseUrl}/v1/secret/data/<service>/production"`,
  ],
  notGitReason:
    "Vault holds the secrets of services whose code lives somewhere else: each secret names a workload whose repository is on gh.sandboxapis.dev, and its first version is that repository's first deployment of it.",
  noIssuesReason:
    "Vault has no tracked work items. The leaks its rotations answer are secret-scanning alerts on gh.sandboxapis.dev, and the deployments its secrets belong to are on gh., gl. and argocd.",
  exampleCurl: (baseUrl) => `curl -H 'X-Vault-Token: x' "${baseUrl}/v1/secret/metadata?list=true"`,
};

export const MCP_PROVIDERS: readonly McpProviderDef[] = [github, slack, sentry, circleci, zendesk, gitlab, bitbucket, ado, jira, linear, anthropic, cursor, devin, openai, chatgpt, teams, pagerduty, salesforce, hubspot, buildkite, statuspage, antigravity, prometheus, grafana, datadog, confluence, argocd, snyk, npm, sonarqube, nexus, pypi, oci, cloudflare, kubernetes, tfc, vault];

export const mcpProviderById: Record<Provider, McpProviderDef> = Object.fromEntries(
  MCP_PROVIDERS.map((d) => [d.id, d]),
) as Record<Provider, McpProviderDef>;
