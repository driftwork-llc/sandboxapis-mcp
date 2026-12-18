// The summarised form of the list tools and `get_pull_request`, returned when
// the caller passes `summary: true`.
//
// The REST hosts stay byte-faithful to the vendors (invariant #2), and so do
// the MCP tool results by default: by founder ruling (2026-12-17) a tool
// returns what the provider's API returns, and summaries are optional, set by
// the user. They exist because complete entries are large: a GitHub
// pull-request list entry is about 18,000 characters, of which `head` and
// `base` (each embedding a whole repository object) are about 7,000 each, so
// `list_pull_requests` on the flagship repository returns 54,000 characters for
// three entries and 434,000 for `state: "all"`. With `summary: true` each list
// entry is reduced to the fields a model needs to choose what to read next,
// under the provider's own field names and nesting (`user.login` on GitHub,
// `author.username` on GitLab, `fields.status.name` on Jira).
// decisions/2026-12-17-1650-mcp-compact-list-results.md.
//
// Every function here returns `undefined` when a body is not in the shape it
// expects, and the tool then returns the body unchanged: an unexpected body is
// passed on, never dropped or turned into an error.

import type { Provider } from "./provider-ids.js";

/** The fields kept from an object: a name keeps the value as it is; a
 *  `[name, Keep]` pair keeps that value narrowed to the nested fields (each
 *  element, when the value is an array). A field the entry does not carry is
 *  left out rather than written as null. */
export type Keep = ReadonlyArray<string | readonly [string, Keep]>;

/** Narrow a value to `keep`, preserving the provider's names and nesting. */
export function pick(value: unknown, keep: Keep): unknown {
  if (Array.isArray(value)) return value.map((v) => pick(v, keep));
  if (value === null || typeof value !== "object") return value;
  const src = value as Record<string, unknown>;
  const out: Record<string, unknown> = {};
  for (const k of keep) {
    const [name, nested] = typeof k === "string" ? [k, undefined] : k;
    if (!Object.prototype.hasOwnProperty.call(src, name)) continue;
    const v = src[name];
    out[name] = nested !== undefined && v !== null && typeof v === "object" ? pick(v, nested) : v;
  }
  return out;
}

/**
 * Where a provider's list body holds its entries, and which fields of each
 * entry are kept. `entriesKey` is null for a body that is itself the array
 * (GitHub, GitLab); otherwise the envelope's own key (`values` on Bitbucket,
 * `value` on Azure DevOps, `issues` on Jira), and every other envelope field
 * (paging, counts) is kept as it is.
 */
export interface ListShape {
  entriesKey: string | null;
  keep: Keep;
}

/** Pull/merge-request list entries, per git host. */
export const PULL_LIST_SHAPES: Partial<Record<Provider, ListShape>> = {
  github: {
    entriesKey: null,
    keep: ["number", "title", "state", "draft", ["user", ["login"]], ["labels", ["name"]], "created_at", "updated_at", "closed_at", "merged_at", "html_url"],
  },
  gitlab: {
    entriesKey: null,
    keep: ["iid", "title", "state", "draft", ["author", ["username"]], "labels", "created_at", "updated_at", "merged_at", "closed_at", "web_url"],
  },
  bitbucket: {
    entriesKey: "values",
    keep: ["id", "title", "state", "draft", ["author", ["display_name", "uuid"]], "created_on", "updated_on", ["links", [["html", ["href"]]]]],
  },
  ado: {
    entriesKey: "value",
    keep: ["pullRequestId", "title", "status", "isDraft", ["createdBy", ["displayName", "uniqueName"]], ["labels", ["name"]], "creationDate", "closedDate", "url"],
  },
};

/** Issue list entries, per provider with a REST issue list. Linear is absent:
 *  its GraphQL query (`McpProviderDef.issuesGraphql`) already selects only
 *  these kinds of fields, so its body is returned as the query answers it. */
export const ISSUE_LIST_SHAPES: Partial<Record<Provider, ListShape>> = {
  github: {
    entriesKey: null,
    keep: [
      "number",
      "title",
      "state",
      "state_reason",
      "draft",
      ["user", ["login"]],
      ["labels", ["name"]],
      ["assignee", ["login"]],
      "comments",
      "created_at",
      "updated_at",
      "closed_at",
      "html_url",
      // The marker that an entry is a pull request, as GitHub's issue list
      // carries it; `merged_at` is the one field of it that says more.
      ["pull_request", ["merged_at"]],
    ],
  },
  gitlab: {
    entriesKey: null,
    keep: ["iid", "title", "state", ["author", ["username"]], ["assignee", ["username"]], "labels", "created_at", "updated_at", "closed_at", "web_url"],
  },
  jira: {
    entriesKey: "issues",
    keep: [
      "id",
      "key",
      "self",
      [
        "fields",
        [
          "summary",
          ["status", ["name", ["statusCategory", ["key", "name"]]]],
          ["issuetype", ["name"]],
          ["assignee", ["displayName", "accountId"]],
          "labels",
          "created",
          "updated",
        ],
      ],
    ],
  },
};

/** A list body with every entry narrowed by `shape`, and how many entries it
 *  holds; undefined when the body is not in that shape. */
export function summariseList(body: unknown, shape: ListShape): { body: unknown; count: number } | undefined {
  const isEntryArray = (v: unknown): v is unknown[] => Array.isArray(v) && v.every((e) => e !== null && typeof e === "object" && !Array.isArray(e));
  if (shape.entriesKey === null) {
    return isEntryArray(body) ? { body: pick(body, shape.keep), count: body.length } : undefined;
  }
  if (body === null || typeof body !== "object" || Array.isArray(body)) return undefined;
  const envelope = body as Record<string, unknown>;
  const entries = envelope[shape.entriesKey];
  if (!isEntryArray(entries)) return undefined;
  return { body: { ...envelope, [shape.entriesKey]: pick(entries, shape.keep) }, count: entries.length };
}

/** The `summary` field of a summarised list result: that entries are
 *  summarised, how many there are, and where the complete entries are. */
export function listSummaryNote(count: number, provider: Provider, alsoFull?: string): string {
  return `${count} ${count === 1 ? "entry" : "entries"}, each summarised. summary: false returns the complete entries, as GET path returns them at the ${provider} base URL${alsoFull ? `; ${alsoFull}` : ""}.`;
}

/** What `head` and `base` keep in a GitHub pull request by default: the
 *  branch, its commit and which repository it is in. */
const GITHUB_BRANCH_KEEP: Keep = ["label", "ref", "sha", ["repo", ["full_name"]]];

/**
 * The `get_pull_request` payload with the large embedded objects collapsed
 * (`summary: true`), or undefined when there is nothing to collapse.
 *
 * Only GitHub's is collapsed: `pull.head` and `pull.base` each embed a whole
 * repository object (with its owner), about 7,000 characters apiece, and keep
 * `label`, `ref`, `sha` and `repo.full_name`. The other hosts' bundles were
 * measured against the default data set when this was written (GitLab 2,105
 * characters in all, Bitbucket 6,411, Azure DevOps 5,564) and carry no
 * embedded object of that size, so they are returned whole.
 */
export function compactPullBundle(provider: Provider, payload: Record<string, unknown>): Record<string, unknown> | undefined {
  if (provider !== "github") return undefined;
  const pull = payload["pull"];
  if (pull === null || typeof pull !== "object" || Array.isArray(pull)) return undefined;
  const p = pull as Record<string, unknown>;
  const collapse = (v: unknown): unknown => (v !== null && typeof v === "object" && !Array.isArray(v) ? pick(v, GITHUB_BRANCH_KEEP) : v);
  if (!("head" in p) && !("base" in p)) return undefined;
  return {
    ...payload,
    pull: { ...p, ...("head" in p ? { head: collapse(p["head"]) } : {}), ...("base" in p ? { base: collapse(p["base"]) } : {}) },
  };
}
