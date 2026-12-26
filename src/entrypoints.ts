// Notable entry points (SPEC "5–10 notable entry points"): concrete, real
// pointers into the universe — each with a ready-to-run GitHub REST path — so an
// agent's first action can be a correct API call.
//
// Everything here is derived from the PUBLIC API, the same way an agent would
// derive it. That constraint removed two entry points the artifact-backed
// version could compute and the public API genuinely cannot:
//   • "busiest repo by commit count" — no endpoint exposes a total commit
//     count, on our mirror OR on real GitHub. Replaced by most-recently-pushed,
//     which /orgs/{org}/repos does expose.
//   • "most active contributor" — /repos/.../contributors is UNCOVERED (404,
//     per the coverage manifest), and ranking authors by paginating every
//     commit is not a reasonable orientation cost. Dropped rather than faked.
// What remains is 6–9 entry points, all real, all cheap, none invented.

import type { McpUniverse } from "./universe.js";

export interface EntryPoint {
  /** Short label, e.g. "A merged pull request". */
  title: string;
  /** What this demonstrates / why it's interesting (real, measured). */
  what: string;
  /** Provider-relative GitHub REST path — fetch it directly. */
  path: string;
  /** Fully-qualified GitHub URL (base + path). */
  url: string;
  /** Optional follow-up paths worth fetching next. */
  related?: string[];
}

export interface RepoLite {
  name: string;
  default_branch?: string;
  pushed_at?: string;
}
interface PullLite {
  number: number;
  title: string;
  state?: string;
  draft?: boolean;
  merged_at?: string | null;
  body?: string | null;
}
interface IssueLite {
  number: number;
  title: string;
  pull_request?: unknown;
}
interface CommitLite {
  sha: string;
  commit?: { message?: string };
}
export interface TeamLite {
  slug: string;
  name: string;
}

/** Org-level facts discovery has already fetched. Passed in so orientation
 *  doesn't request the repo and team lists twice. */
export interface EntryPointContext {
  repos: RepoLite[];
  /** Teams with their member counts, already resolved. */
  teams: Array<{ team: TeamLite; members: number }>;
}

const asArray = <T>(body: unknown): T[] => (Array.isArray(body) ? (body as T[]) : []);

export async function computeEntryPoints(u: McpUniverse, ctx: EntryPointContext): Promise<EntryPoint[]> {
  const org = u.config.orgLogin;
  const ghBase = u.config.providers.github.baseUrl;
  const repoPath = (p: string): string => `/repos/${org}${p}`;
  const ep = (title: string, what: string, path: string, related?: string[]): EntryPoint => ({
    title,
    what,
    path,
    url: `${ghBase}${path}`,
    ...(related ? { related } : {}),
  });

  const eps: EntryPoint[] = [];

  // Most recently pushed repo — the closest public stand-in for "busiest".
  // `repos` arrives already sorted by pushed_at (discovery requests ?sort=pushed).
  const repo = ctx.repos[0] ?? { name: u.config.flagshipRepo };
  const rname = repo.name;
  if (!rname) return eps; // empty universe — nothing to point at

  eps.push(
    ep(
      "Flagship repository",
      `The org's most recently active repo${repo.default_branch ? ` (default branch ${repo.default_branch})` : ""}.`,
      repoPath(`/${rname}`),
      [repoPath(`/${rname}/commits`), repoPath(`/${rname}/pulls?state=all`)],
    ),
  );

  // One list call backs the merged/draft/richest entry points.
  const [pullsRes, issuesRes, commitsRes] = await Promise.all([
    u.restGet("github", repoPath(`/${rname}/pulls?state=all&per_page=100`)),
    u.restGet("github", repoPath(`/${rname}/issues?state=open&per_page=20`)),
    u.restGet("github", repoPath(`/${rname}/commits?per_page=100`)),
  ]);

  const pulls = asArray<PullLite>(pullsRes.body);
  const featured = new Set<number>();

  const merged = pulls.find((p) => p.merged_at != null);
  if (merged) {
    featured.add(merged.number);
    eps.push(
      ep(
        "A merged pull request",
        `PR #${merged.number} "${merged.title}": a completed arc from review to merge; its merge commit exists in history.`,
        repoPath(`/${rname}/pulls/${merged.number}`),
        [repoPath(`/${rname}/pulls/${merged.number}/commits`)],
      ),
    );
  }

  const draft = pulls.find((p) => p.draft === true && !featured.has(p.number));
  if (draft) {
    featured.add(draft.number);
    eps.push(
      ep(
        "A draft pull request (edge case)",
        `PR #${draft.number} "${draft.title}": draft state, useful for testing draft/ready handling.`,
        repoPath(`/${rname}/pulls/${draft.number}`),
        [repoPath(`/${rname}/pulls/${draft.number}/requested_reviewers`)],
      ),
    );
  }

  // Richest PR by review activity. The list payload carries no review counts,
  // so this costs a few detail fetches — capped, and only over PRs not already
  // featured, so orientation stays a handful of requests.
  const candidates = pulls.filter((p) => !featured.has(p.number)).slice(0, 5);
  const detailed = await Promise.all(
    candidates.map(async (p) => {
      const d = await u.restGet("github", repoPath(`/${rname}/pulls/${p.number}`));
      const b = (d.ok && typeof d.body === "object" && d.body !== null ? d.body : {}) as {
        review_comments?: number;
        comments?: number;
      };
      return { p, score: (b.review_comments ?? 0) + (b.comments ?? 0), reviewComments: b.review_comments ?? 0 };
    }),
  );
  detailed.sort((a, b) => b.score - a.score || a.p.number - b.p.number);
  const richest = detailed[0];
  if (richest && richest.score > 0) {
    featured.add(richest.p.number);
    eps.push(
      ep(
        "Richest pull request",
        `PR #${richest.p.number} "${richest.p.title}": ${richest.reviewComments} inline review comments across its discussion.`,
        repoPath(`/${rname}/pulls/${richest.p.number}`),
        [repoPath(`/${rname}/pulls/${richest.p.number}/reviews`), repoPath(`/${rname}/pulls/${richest.p.number}/comments`)],
      ),
    );
  }

  // An open issue. /issues includes PRs on GitHub — filter them out.
  const issue = asArray<IssueLite>(issuesRes.body).find((i) => i.pull_request === undefined);
  if (issue) {
    eps.push(
      ep(
        "An open issue",
        `Issue #${issue.number} "${issue.title}": cross-references authors, labels, and (often) a milestone.`,
        repoPath(`/${rname}/issues/${issue.number}`),
      ),
    );
  }

  // An ongoing incident (hello-32 on): an open pull request whose description
  // names an open issue, whose commits' combined status went red and then
  // green, and which nobody has reviewed yet. Derived from the same REST reads
  // an agent would make: the pull list above, then each candidate's commits,
  // their combined statuses and its reviews. Newest first (the list's order),
  // and at most three candidates, so orientation stays a handful of requests.
  const openIssues = new Set(asArray<IssueLite>(issuesRes.body).filter((i) => i.pull_request === undefined).map((i) => i.number));
  const namedIssue = (p: PullLite): number | undefined =>
    [...(p.body ?? "").matchAll(/#(\d+)\b/g)].map((m) => Number(m[1])).find((n) => openIssues.has(n));
  const fixCandidates = pulls.filter((p) => p.state === "open" && p.draft !== true && namedIssue(p) !== undefined).slice(0, 3);
  for (const p of fixCandidates) {
    const base = repoPath(`/${rname}/pulls/${p.number}`);
    const [prCommitsRes, reviewsRes] = await Promise.all([u.restGet("github", `${base}/commits`), u.restGet("github", `${base}/reviews`)]);
    const prCommits = asArray<CommitLite>(prCommitsRes.body);
    if (prCommits.length < 2 || asArray<unknown>(reviewsRes.body).length > 0) continue;
    const states = await Promise.all(
      prCommits.map(async (c) => {
        const st = await u.restGet("github", repoPath(`/${rname}/commits/${c.sha}/status`));
        return st.ok && typeof st.body === "object" && st.body !== null ? (st.body as { state?: string }).state : undefined;
      }),
    );
    if (states[states.length - 1] !== "success" || !states.slice(0, -1).includes("failure")) continue;
    const issueNo = namedIssue(p)!;
    eps.push(
      ep(
        "An ongoing incident",
        `Issue #${issueNo} is open and PR #${p.number} "${p.title}" is its open fix: CI went red then green on its commits, and no review has approved it yet.`,
        repoPath(`/${rname}/issues/${issueNo}`),
        [base, `${base}/commits`, `${base}/reviews`, repoPath(`/${rname}/commits/${prCommits[prCommits.length - 1]!.sha}/status`)],
      ),
    );
    break;
  }

  const commits = asArray<CommitLite>(commitsRes.body);

  // An incident/revert arc, if the simulation produced one in recent history.
  const revert = commits.find((c) => /^revert\b/i.test(c.commit?.message ?? ""));
  if (revert) {
    eps.push(
      ep(
        "An incident (revert) arc",
        `Commit ${revert.sha.slice(0, 12)} reverts earlier work: a storyline that ships a change, breaks, and rolls it back, spanning commits and review.`,
        repoPath(`/${rname}/commits/${revert.sha}`),
      ),
    );
  }

  const recent = commits[0];
  if (recent) {
    eps.push(
      ep(
        "A recent commit",
        `${recent.sha.slice(0, 12)}: the latest commit; the SHA is identical on every provider rendering.`,
        repoPath(`/${rname}/commits/${recent.sha}`),
      ),
    );
  }

  // Largest team — member counts already resolved by discovery.
  const bigTeam = [...ctx.teams].sort((a, b) => b.members - a.members || a.team.slug.localeCompare(b.team.slug))[0];
  if (bigTeam && bigTeam.members > 0) {
    eps.push(
      ep(
        "Largest team",
        `${bigTeam.team.name} (@${org}/${bigTeam.team.slug}): ${bigTeam.members} members.`,
        `/orgs/${org}/teams/${bigTeam.team.slug}`,
        [`/orgs/${org}/teams/${bigTeam.team.slug}/members`],
      ),
    );
  }

  return eps;
}
