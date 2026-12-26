// The discovery payload (SPEC "MCP discovery"), in two sizes.
//
// `buildOrientation` is the FULL catalog: every provider's whole `howTo`,
// every registered snapshot pin, and every provider's example requests. It is
// what apps/web/scripts/gen-content.ts renders (universe.json, the provider
// pages, the docs pin tables), and it is no longer what the `orient` tool
// returns: serialized, it was about 74,000 characters, and the Claude
// connectors directory asks for reasonably sized tool results.
//
// `buildOrientResult` is what `orient` returns: the same provider ids, base
// URLs, org map, entry points, access block and coverage pointer, with the
// per-provider detail replaced by one shared sentence, and the pin list
// replaced by the pinning rule. Each provider is ONE COMPACT ENTRY, `{id,
// baseUrl}`, filed under its category (`[{category, providers}]`, the catalog's
// lanes, so a category is written once per lane, not once per provider): its note (where its paths or auth header differ), its
// full client setup, its examples and its pins, or the fact that it has none,
// are all one `get_snapshot` call away, and the result's `detail` field says
// so. `orient-size.test.ts` holds the serialized result to
// `ORIENT_RESULT_MAX_CHARS` WITH HEADROOM for 25 more providers, and proves
// every fact this result leaves out is still served by a tool.
// decisions/2026-12-15-1230-orient-result-size.md and
// decisions/2026-12-22-*-orient-compact-providers.md.
//
// Composed entirely from the PUBLIC API, exactly as an agent would compose it.

import { snapshotBaseUrl, type McpConfig, type SnapshotPin } from "./config.js";
import { readBudget, toAccess, type Access } from "./budget.js";
import { computeEntryPoints, type EntryPoint, type RepoLite, type TeamLite } from "./entrypoints.js";
import { MCP_PROVIDERS, mcpProviderById } from "./providers.js";
import type { Provider } from "./provider-ids.js";
import { PROVIDER_CATEGORIES, PROVIDER_REGISTRY, type ProviderCategory } from "./provider-registry.js";
import type { McpUniverse } from "./universe.js";

export interface Orientation {
  service: string;
  readOnly: string;
  /**
   * WHAT THIS AGENT MAY SPEND, stated before it spends any.
   *
   * The one thing orientation used to leave out. An agent planning a sweep had
   * no way to learn it was anonymous at 60 requests/hour until request 61 was
   * refused mid-loop; the only nudge was a stderr line at startup that no agent
   * reads. `limit`/`remaining`/`reset` come from ONE free read of GitHub's
   * `GET /rate_limit` (exempt from the budget it reports), and are absent
   * rather than guessed when that read fails — `note` says so.
   */
  access: Access;
  universe: { name: string; theme: string; org: { login: string; name: string } };
  providers: Array<{ id: Provider; baseUrl: string; howTo: string }>;
  modes: {
    live: { description: string };
    snapshots: {
      description: string;
      howToPin: string;
      /** `generation` is OUR universe generation (orthogonal to the provider
       *  API version in the pin name); `files` says whether that generation
       *  serves repository file endpoints. Generations are DIFFERENT
       *  universes — never swap a suffix expecting the same data.
       *
       *  The generation union is TAKEN FROM `SnapshotPin` rather than repeated:
       *  it was repeated, and the copy went stale the moment generation 9 was
       *  registered, failing the build in a file that has nothing to do with
       *  the wave. One declaration, one place to widen. */
      available: Array<{ pin: string; provider: string; baseUrl: string; generation: SnapshotPin["generation"]; files: boolean }>;
    };
  };
  org: {
    login: string;
    name: string;
    teams: Array<{ slug: string; name: string; members: number }>;
    repos: Array<{ name: string; defaultBranch: string }>;
  };
  entryPoints: EntryPoint[];
  coverage: { manifestUrl: string; note: string };
  nextSteps: string[];
}

const asArray = <T>(body: unknown): T[] => (Array.isArray(body) ? (body as T[]) : []);

export async function buildOrientation(u: McpUniverse): Promise<Orientation> {
  const cfg = u.config;
  const orgLogin = cfg.orgLogin;

  // Everything the org section needs, in parallel — plus the budget read,
  // which is free (GitHub excludes `/rate_limit` from the window it reports)
  // and so adds nothing to what orientation already costs.
  const [orgRes, teamsRes, reposRes, budget] = await Promise.all([
    u.restGet("github", `/orgs/${orgLogin}`),
    u.restGet("github", `/orgs/${orgLogin}/teams?per_page=100`),
    u.restGet("github", `/orgs/${orgLogin}/repos?sort=pushed&per_page=100`),
    readBudget(u),
  ]);

  const orgBody = (typeof orgRes.body === "object" && orgRes.body !== null ? orgRes.body : {}) as {
    login?: string;
    name?: string;
  };
  const orgName = orgBody.name ?? cfg.universe;

  // Team member counts: one call each, and teams are few. Resolved here so
  // entry points can reuse them instead of re-fetching.
  const teamList = asArray<TeamLite>(teamsRes.body);
  const teams = await Promise.all(
    teamList.map(async (team) => {
      const m = await u.restGet("github", `/orgs/${orgLogin}/teams/${team.slug}/members`);
      return { team, members: asArray<unknown>(m.body).length };
    }),
  );

  const repos = asArray<RepoLite>(reposRes.body);
  const flagship = repos[0]?.name ?? cfg.flagshipRepo;

  const snapshots = cfg.snapshotPins.map((s) => ({
    pin: s.pin,
    provider: s.provider,
    baseUrl: snapshotBaseUrl(cfg, s.pin),
    generation: s.generation,
    // Stated per-pin so an agent never has to guess which pin serves files —
    // and never assumes the two generations hold the same data.
    files: s.files,
  }));

  return {
    // Generic by design — the providers[] list right below is the factual
    // enumeration, so this line never goes stale on a provider launch.
    service: "SandboxAPIs: read-only, API-compatible replicas of the developer tools you already use, all pre-loaded with the same simulated data set. It does not run code and does not serve an LLM.",
    readOnly: "Every universe is READ-ONLY. Mutations (writes, GraphQL mutations) return the provider's error shape with a friendly message.",
    access: toAccess(budget),
    universe: { name: cfg.universe, theme: cfg.theme, org: { login: orgBody.login ?? orgLogin, name: orgName } },
    providers: MCP_PROVIDERS.map((d) => {
      const baseUrl = cfg.providers[d.id].baseUrl;
      return { id: d.id, baseUrl, howTo: d.howTo(baseUrl) };
    }),
    modes: {
      live: { description: "The current, continuously-fresh universe served on the provider hosts (newest activity within hours)." },
      snapshots: {
        description: "Pinned, reproducible universes for CI. A snapshot regenerates byte-identically on every request, so pinned tests never drift.",
        howToPin: `Point your client's base URL at a snapshot host instead of the live host, e.g. ${snapshotBaseUrl(cfg, "gh-2026-03")}. Use the get_snapshot tool to fetch the exact hostname for a provider.`,
        available: snapshots,
      },
    },
    org: {
      login: orgBody.login ?? orgLogin,
      name: orgName,
      teams: teams.map((t) => ({ slug: t.team.slug, name: t.team.name, members: t.members })),
      repos: repos.map((r) => ({ name: r.name, defaultBranch: r.default_branch ?? "main" })),
    },
    entryPoints: await computeEntryPoints(u, { repos, teams }),
    coverage: {
      manifestUrl: cfg.coverageUrl,
      note: "The coverage manifest is the plan-of-record for what's served. Uncovered REST endpoints return 404 + an X-SandboxAPIs-Coverage header; uncovered GraphQL fields return an explicit coverage error.",
    },
    nextSteps: [
      ...MCP_PROVIDERS.flatMap((d) => d.nextSteps(cfg.providers[d.id].baseUrl, orgLogin, flagship)),
      "Or call the query tools (list_repositories, get_pull_request, search_commits_by_author, …). Results are identical to the REST APIs and carry provider-form ids.",
      "Before any loop of more than a handful of requests, call check_budget. It is free (the budget endpoint is exempt from the budget it reports) and says how many requests are left in this hour.",
    ],
  };
}

/**
 * The upper bound on the serialized `orient` tool result, in characters of the
 * text the tool returns (JSON without indentation, as `compactJson()` in
 * tools.ts writes it), with all 25 providers. One named number so the test and
 * the decision file cite the same figure. The result measured 8,722 against
 * the default data set when this was set; the headroom is for a provider or an
 * entry point added later. A change that needs more than this is a change to
 * the result, not to this number.
 */
export const ORIENT_RESULT_MAX_CHARS = 10_000;

/**
 * The upper bound on every other tool's result, in characters of the text the
 * tool returns (compact JSON, `json()` in tools.ts): each of the three tools
 * with a summarised form called with `summary: true`, every other tool with
 * its default arguments. The three tools' default, complete form is the
 * provider's own response and is not bounded here (founder ruling 2026-12-17:
 * accurate to how the APIs return their responses by default; summaries
 * optional, set by the user). `tool-result-size.test.ts` calls each tool
 * against the default data set, whose entries are production-sized (a GitHub
 * pull-request entry is about 18,000 characters there as in production). The
 * largest result measured 17,184 characters (Linear's `list_issues`, which has
 * no shorter form) when this was set. A result that needs more than this is a
 * change to the result, not to this number.
 * decisions/2026-12-17-1650-mcp-compact-list-results.md.
 */
export const TOOL_RESULT_MAX_CHARS = 20_000;

/** The `orient` tool result. See the file header for what moved out of it. */
export interface OrientResult {
  service: string;
  readOnly: string;
  /** Unchanged from `Orientation.access`. */
  access: Access;
  universe: Orientation["universe"];
  /** One sentence that holds for every provider below; a provider whose paths
   *  or auth header differ says so in `get_snapshot`'s `live.note`. */
  clients: string;
  /** Every provider, filed under its category in `PROVIDER_CATEGORIES` order
   *  (empty lanes omitted), as one compact `{id, baseUrl}` entry in
   *  `PROVIDER_IDS` order. Everything else about a provider is
   *  `get_snapshot`'s: see `detail`. */
  providers: Array<{ category: ProviderCategory; providers: Array<{ id: Provider; baseUrl: string }> }>;
  modes: {
    live: { description: string };
    snapshots: {
      description: string;
      howToPin: string;
      /** How many pins are registered, across every provider. Which provider
       *  has none is `get_snapshot`'s answer (an error naming it, with `live`). */
      pinCount: number;
    };
  };
  org: Orientation["org"];
  entryPoints: EntryPoint[];
  coverage: Orientation["coverage"];
  /** Where the per-provider detail this result leaves out is served. */
  detail: string;
  nextSteps: string[];
}

/** The first `nextSteps` lines `orient` keeps from these providers' defs. */
const ORIENT_EXAMPLE_PROVIDERS: readonly Provider[] = ["github", "jira", "slack"];

/** Narrow the full orientation to the `orient` tool result. Pure: no requests. */
export function toOrientResult(o: Orientation, cfg: McpConfig): OrientResult {
  const flagship = o.org.repos[0]?.name ?? cfg.flagshipRepo;
  return {
    service: o.service,
    readOnly: o.readOnly,
    access: o.access,
    universe: o.universe,
    clients:
      "Each provider's baseUrl replaces the vendor's API host in the vendor's own client or in curl; paths, bodies, headers, status codes and errors follow the vendor's API. Any credential value is accepted: send a SandboxAPIs key or a made-up value, never a real vendor token, as Authorization: Bearer unless get_snapshot's live.note for the provider names another header or a path prefix.",
    providers: PROVIDER_CATEGORIES.map((category) => ({
      category,
      providers: o.providers.filter((p) => PROVIDER_REGISTRY[p.id].category === category).map(({ id, baseUrl }) => ({ id, baseUrl })),
    })).filter((lane) => lane.providers.length > 0),
    modes: {
      live: o.modes.live,
      snapshots: {
        description: o.modes.snapshots.description,
        howToPin:
          "A snapshot host, https://<pin>.snap.sandboxapis.dev, replaces a provider's baseUrl and serves one pinned generation of the data set; get_snapshot with a provider id lists its pins, newest first. Generations are different data sets, not the same data with more endpoints.",
        pinCount: o.modes.snapshots.available.length,
      },
    },
    org: o.org,
    entryPoints: o.entryPoints,
    coverage: o.coverage,
    detail:
      "get_snapshot with a provider id returns its note (a path prefix or auth header that differs), full client setup, example requests and snapshot hosts, or an error naming a provider with no pin.",
    nextSteps: [
      ...ORIENT_EXAMPLE_PROVIDERS.map((id) => mcpProviderById[id].nextSteps(cfg.providers[id].baseUrl, o.org.login, flagship)[0]!),
      "The query tools (list_repositories, get_pull_request, …) return what the REST APIs return, with provider-form ids.",
      "check_budget costs nothing against the budget and returns the requests left this hour.",
    ],
  };
}

/** The `orient` tool result: `buildOrientation` narrowed by `toOrientResult`. */
export async function buildOrientResult(u: McpUniverse): Promise<OrientResult> {
  return toOrientResult(await buildOrientation(u), u.config);
}
