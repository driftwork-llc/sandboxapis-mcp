// What the conformance suites assert about a provider AGAINST OTHER PROVIDERS
// — one entry per provider, each clause traceable to the expectation that
// proves it.
//
// Why this file exists. The catalog page's cross-provider sentence used to be
// keyed by CATEGORY: one sentence per `ProviderCategory`, naming that
// category's other members. That shape cannot state the claim that matters for
// half the catalog, because the interesting parity is rarely inside a
// category. Sentry's is against the git hosts — a stack frame's source context
// is the bytes of that file at that sha on `gh.` PagerDuty's is against the
// chat host — every note it prints is a message `slack.` serves. Copilot,
// Cursor, Devin, OpenAI and Codex Analytics reconcile against GitHub commits
// and pull requests, not against each other's dashboards. Filed by category,
// every one of those pages either said nothing or said something weaker than
// the truth.
//
// THE BAR, and it is not negotiable: every statement below restates an
// assertion that runs in CI. `guardedBy` names the file that runs it, and
// `provider-page.test.ts` fails the build if that file does not exist. No
// clause here may promise something no `expect` checks — a parity claim is a
// coverage claim (invariant #4), and an unfalsifiable one is marketing.
//
// A `Record<Provider, …>`, deliberately: a provider added to `PROVIDER_IDS`
// without a parity entry is a COMPILE error, and the completeness test
// additionally requires the array to be non-empty. A new provider therefore
// cannot ship a catalog page with nothing to say about the rest of the
// universe — it has to earn a cross-provider assertion first.

import type { Provider } from "./provider-ids.js";

/** One checkable cross-provider claim. */
export interface ParityClaim {
  /**
   * The claim, written as what the suite asserts and nothing more. Present
   * tense, concrete fields, no adjectives: "the same 40-character head SHA",
   * not "perfectly consistent data".
   */
  statement: string;
  /**
   * The other providers the statement is asserted against. Never contains the
   * subject itself, and never a provider the named suite does not exercise.
   */
  partners: Provider[];
  /**
   * Path of the suite that asserts it, relative to
   * `packages/conformance/src/`. Checked for existence by the catalog's own
   * test, so a renamed or deleted suite takes the claim off the page with it.
   */
  guardedBy: string;
}

const BRANCH = "parity/branch-parity.test.ts";
const COMMIT_DETAIL = "parity/commit-detail-parity.test.ts";
const MILESTONE = "parity/milestone-parity.test.ts";
/** One organization, one creation instant, and (A3) one canonical membership
 *  holding the same role on every host that prints a roster: org scope on
 *  eight hosts, team scope on six. */
const MEMBERSHIP = "parity/membership-parity.test.ts";
const TRACKER = "parity/tracker-parity.test.ts";
const MESSAGING = "parity/messaging-parity.test.ts";
const M3 = "parity/m3-parity.test.ts";
const INCIDENT = "parity/incident-parity.test.ts";
const FOUR_HOP = "parity/pinned-cross-category.test.ts";
/** The CI walk (B2.1, 2026-09-05): ONE canonical workflow run, rendered as a
 *  GitHub Actions run, a Bitbucket pipeline and a CircleCI workflow, asserted to
 *  be the same build — same SHA, same jobs, same verdicts, same person. A4 adds
 *  GitLab and ADO to the same file rather than opening a second one. */
const CI = "parity/ci-parity.test.ts";
/** The CI/CD lane's LOG suite (the buildkite wave, 2026-09-05): one canonical
 *  run, three dialects (Buildkite build, Bitbucket pipeline, Azure DevOps
 *  build), walked to the same SHA, the same job names and — the assertion the
 *  ops-detail wave exists for, and the one `CI` above cannot make because
 *  CircleCI's API declares no log endpoint — the same log BYTES. */
const CI_LOG = "parity/ci-log-parity.test.ts";
/** The status-page suite (the statuspage wave, 2026-09-06): ONE canonical
 *  published post, rendered as a PagerDuty status-page post and as an Atlassian
 *  Statuspage incident, asserted to be the same publication — the same title,
 *  the same update cadence at the same instants, the same affected services, and
 *  the same postmortem text. It is the sharpest instance of the
 *  one-artifact-many-dialects model in the repository: neither host holds any
 *  canon of its own, and the two vocabularies (post/post_update/page-service vs
 *  incident/incident_update/component) are pure translation. */
const STATUS_PAGE = "parity/status-page-parity.test.ts";
/** The agent-run suite (the antigravity provider, 2026-10-22): every
 *  Antigravity interaction that names a pull request is walked to the git host
 *  and the tracker, the vendor partition is asserted against the other agent
 *  hosts, a trigger's time zone against the owner's chat profile, and an
 *  environment's file listing against the git tree at the run's commit. */
const AGENT_RUN = "parity/agent-run-parity.test.ts";
/**
 * The CRM-TO-CRM walk (2026-09-05), which replaced the prep FENCE
 * `parity/crm-prep-parity.test.ts` when the last of the three CRM hosts began
 * serving.
 *
 * It walks ONE customer company across Salesforce (`Account` + SOQL), HubSpot
 * (v3 objects + associations) and Zendesk (`organization` + end users +
 * tickets), found on each host by that host's own search grammar, then
 * field-mapped: the same name, description, domain, address, created instant,
 * contact email set, ticket subjects and arrival instants — and the places
 * where the three products' schemas genuinely differ asserted to differ in a
 * documented way rather than quietly normalised.
 *
 * It also carries the fence's claims forward, restated as what they now are: a
 * property of the PRE-CRM GENERATION (hello-13, the one `sf-v67-g8` and
 * `hubspot-v3-g8` are frozen on), where both hosts must refuse a CRM read with
 * a coverage-pointing 404 rather than an empty collection.
 */
const CRM_CRM = "parity/crm-crm-parity.test.ts";
/** The documents suite (the confluence provider, 2026-12-17): every page's
 *  author and every person it mentions is the account id Jira serves for that
 *  person, every issue key a page links resolves on Jira, and every pull
 *  request it links resolves on the git host with the same number. */
const DOCUMENTS = "parity/documents-parity.test.ts";
/** The Salesforce serving wave's walk: one incident, from the pager to the
 *  support queue, across PagerDuty, Salesforce and the git host. */
const CRM_WALK = "parity/crm-parity.test.ts";
/** The security-finding suite (B3.1; B3.3 adds SonarQube): one provider-neutral
 *  finding read as a GitHub alert and as a Snyk issue. */
const FINDING = "parity/finding-parity.test.ts";
const PACKAGE = "parity/package-parity.test.ts";
const CLUSTER = "parity/cluster-parity.test.ts";
/** The B5 infrastructure suite (B5.3 first): the one cluster, read as DNS,
 *  as Argo CD Applications and as GitHub deployments. */
const INFRA = "parity/infra-parity.test.ts";
/** The B5.5 deployment suite: one canonical deployment resolved across the
 *  CI hosts (GitHub, GitLab, CircleCI, Datadog DORA, Terraform Cloud) and the
 *  cluster hosts (Argo CD, Kubernetes, oci., Cloudflare, Vault). */
const DEPLOY = "parity/deploy-parity.test.ts";


/**
 * Every provider's cross-provider claims.
 *
 * Statements are written from the SUBJECT provider's point of view, so the
 * same underlying assertion reads correctly on both pages it appears on
 * rather than being phrased once and rendered backwards on one of them.
 */
export const PROVIDER_PARITY: Record<Provider, ParityClaim[]> = {
  github: [
    {
      statement:
        "The newest deployment in each state and environment is a GitLab deployment with the same commit, ref, status and instants to the second, and a Terraform Cloud run carrying that commit, created at the same second",
      partners: ["gitlab", "tfc"],
      guardedBy: DEPLOY,
    },
    {
      statement: "Every pull request that fixed a leaked password merged at the instant Vault records a db_password rotation for each workload of the component it fixed",
      partners: ["vault"],
      guardedBy: DEPLOY,
    },
    {
      statement:
        "The first deployment of each service to each environment is the creation instant of that workload's Cloudflare DNS record",
      partners: ["cloudflare"],
      guardedBy: DEPLOY,
    },
    {
      statement:
        "Every container package version this organization's packages API lists is a tag the OCI replica serves for the same image path, under the same image-index digest",
      partners: ["oci"],
      guardedBy: PACKAGE,
    },
    {
      statement:
        "Every code-scanning, secret-scanning and Dependabot alert here is an issue in the Snyk replica with the same location, commit SHA, advisory and state, and every Snyk issue is one of these alerts",
      partners: ["snyk"],
      guardedBy: FINDING,
    },
    {
      statement:
        "Every code-scanning alert on a line SonarQube's rules also flag is one SonarQube issue at the same file and line, introduced by the same commit SHA, and fixed, dismissed or open in step with it",
      partners: ["sonarqube"],
      guardedBy: FINDING,
    },
    {
      statement:
        "Every sync in the Argo CD replica's history is a successful deployment this host serves with the same SHA, ref, creator and start and finish instants, and a Synced Application's revision is the newest of them",
      partners: ["argocd"],
      guardedBy: DEPLOY,
    },
    {
      statement:
        "Every organization member's `/orgs/{org}/memberships/{username}` role and every team member's `/orgs/{org}/teams/{team_slug}/memberships/{username}` role is the same canonical role the other hosts print in their own words (an `admin` here is an Owner on GitLab's organization, an `owner` on the Bitbucket workspace, a Grafana `Admin`; a team `maintainer` is an Azure DevOps team admin and a Jira project `Maintainers` actor), and a pending team membership is `pending` here and absent from every other host's team roster",
      partners: ["gitlab",  "bitbucket",  "buildkite",  "grafana",  "jira",  "datadog",  "openai",  "ado"],
      guardedBy: MEMBERSHIP,
    },
    {
      statement:
        "Every pull request a Confluence page links (a postmortem's fix, a design page's change) is a pull request this host serves with the same repository and number",
      partners: ["confluence"],
      guardedBy: DOCUMENTS,
    },
    {
      statement:
        "The issue and the fix pull request a Datadog incident attaches as links are the ones this host serves at those numbers with those titles, and the Datadog DORA failure for the incident names the fix pull request's merge commit SHA",
      partners: ["datadog"],
      guardedBy: INCIDENT,
    },
    {
      statement:
        "Every pull request in the repository has ONE head-branch name: this host's `head.ref` and GraphQL `headRefName`, GitLab's `source_branch` and `sourceBranch`, Bitbucket's `source.branch.name` and Azure DevOps' `refs/heads/…` `sourceRefName` all print the same string, and that string resolves as a real branch",
      partners: ["gitlab", "bitbucket", "ado"],
      guardedBy: BRANCH,
    },
    {
      statement:
        "The engineer a Salesforce Case was escalated to is a member of this organization and fetchable as a user here: the one place this org's go-to-market cast and its engineering roster share a human, which is why the CRM host reports the FACT of an escalation and never invents a custom field naming the person",
      partners: ["salesforce"],
      guardedBy: CRM_WALK,
    },
    {
      statement:
        "For one commit sha, the pull requests it is attributed to, the CI job names and their pass/fail verdicts, and the per-file added/deleted counts are identical to what Bitbucket serves for the same sha",
      partners: ["bitbucket"],
      guardedBy: COMMIT_DETAIL,
    },
    {
      statement:
        "Milestone numbers and their created/updated instants are identical to GitLab's, on the live generation and on the frozen-pin generation both",
      partners: ["gitlab"],
      guardedBy: MILESTONE,
    },
    {
      statement:
        "The organisation was created at ONE instant: `/orgs/{org}`, GitLab's group, Linear's `organization.createdAt` and the Zendesk account's own locale records all return it, and every Linear team carries the same one",
      partners: ["gitlab", "linear", "zendesk"],
      guardedBy: MEMBERSHIP,
    },
    {
      statement:
        "Every identity the AI-telemetry hosts bill for resolves as a user here with the same name; Cursor's reported commit hashes fetch here with the same sha and an author login equal to the reported email's localpart; and a finished Cursor agent's PR URL is a pull request here whose head branch is the branch the agent reported",
      partners: ["anthropic", "cursor", "devin", "openai", "chatgpt"],
      guardedBy: M3,
    },
    {
      statement:
        "The commit a Sentry stack frame resolves against is a commit this host serves, and the source lines Sentry ships in that frame's `context` are the bytes this host returns for that file at that sha",
      partners: ["sentry"],
      guardedBy: INCIDENT,
    },
    {
      statement:
        "One incident walked over four hosts (the Slack thread, the Jira and Linear issue, the pull request here and the GitLab merge request) carries the same issue key, the same branch name and the same 40-character head SHA, on the live hosts and on the frozen `-g6` pins",
      partners: ["slack", "jira", "linear", "gitlab"],
      guardedBy: FOUR_HOP,
    },
    {
      statement:
        "The Actions run on a commit is the same build CircleCI reports for that commit: the same head SHA, the same job names with the same pass/fail verdicts, the same head branch, and an `actor.login` equal to the user CircleCI's workflow names as `started_by`",
      partners: ["circleci"],
      guardedBy: CI,
    },
    {
      statement:
        "Every pull request a Google Antigravity interaction names in its labels is a pull request this host serves in the same repository, with the same number, the same head SHA and the same author, and the files that run's environment lists at its commit are this host's tree at that SHA",
      partners: ["antigravity"],
      guardedBy: AGENT_RUN,
    },
  ],

  gitlab: [
    {
      statement:
        "The newest GitHub deployment in each state and environment is a deployment here with the same commit, ref and instants to the second, whose status is the same row of one status table as GitHub's state and the Terraform Cloud run's status",
      partners: ["github", "tfc"],
      guardedBy: DEPLOY,
    },
    {
      statement:
        "Every npm package this host's project-level npm registry serves is the npm replica's package and the Nexus replica's hosted npm package: the same versions, dist-tags, sha512 integrity and sha1 shasum, and the same tarball bytes",
      partners: ["npm", "nexus"],
      guardedBy: PACKAGE,
    },
    {
      statement:
        "Every tag this host's project container registry lists is a tag the OCI replica serves under the same image-index digest",
      partners: ["oci"],
      guardedBy: PACKAGE,
    },
    {
      statement:
        "Every PyPI distribution file this host's project-level PyPI registry lists for parthenon-client is a file the PyPI replica serves: the same file names, the same sha256 in each URL's #sha256 fragment and path, and byte-identical wheel and sdist downloads",
      partners: ["pypi"],
      guardedBy: PACKAGE,
    },
    {
      statement:
        "The revision the Argo CD replica reports as synced is a commit this host serves under the same SHA",
      partners: ["argocd"],
      guardedBy: DEPLOY,
    },
    {
      statement:
        "Each organization user's `access_level` (`owner` or `default`) is the same canonical org role GitHub prints as `admin`/`member`, Bitbucket as the workspace `permission`, Buildkite, Grafana, Jira, Datadog and OpenAI in theirs, for the same set of people, and an invitation nobody accepted is a member on none of them",
      partners: ["github",  "bitbucket",  "buildkite",  "grafana",  "jira",  "datadog",  "openai"],
      guardedBy: MEMBERSHIP,
    },
    {
      statement:
        "Every merge request's `source_branch` (and GraphQL `sourceBranch`) is the same string GitHub serves as `head.ref`, Bitbucket as `source.branch.name` and Azure DevOps as `refs/heads/…`, and it resolves as a real branch",
      partners: ["github", "bitbucket", "ado"],
      guardedBy: BRANCH,
    },
    {
      statement:
        "Milestone `iid`s and their created/updated instants are identical to GitHub's milestone numbers and instants, on the live generation and on the frozen-pin generation both",
      partners: ["github"],
      guardedBy: MILESTONE,
    },
    {
      statement:
        "The group's `created_at` is the same instant GitHub's `/orgs/{org}`, Linear's `organization.createdAt` and the Zendesk account's locale records return; every group member's `created_at` is that member's first-seen instant, and never later than a pull request or issue GitHub renders them as authoring",
      partners: ["github", "linear", "zendesk"],
      guardedBy: MEMBERSHIP,
    },
    {
      statement:
        "The merge request at the end of the four-hop walk carries the same `source_branch` and the same 40-character `sha` the GitHub pull request served, for a story that started as a Slack thread and a Jira/Linear issue, on the live hosts and on the frozen `-g6` pins",
      partners: ["slack", "jira", "linear", "github"],
      guardedBy: FOUR_HOP,
    },
  ],

  bitbucket: [
    {
      statement:
        "The workspace `permission` (`owner` or `member`) each member holds is the same canonical org role GitHub, GitLab, Buildkite, Grafana, Jira, Datadog and OpenAI print in their own vocabularies, for the same set of people",
      partners: ["github",  "gitlab",  "buildkite",  "grafana",  "jira",  "datadog",  "openai"],
      guardedBy: MEMBERSHIP,
    },
    {
      statement:
        "Every pull request's `source.branch.name` is the same string GitHub serves as `head.ref`, GitLab as `source_branch` and Azure DevOps as `refs/heads/…`",
      partners: ["github", "gitlab", "ado"],
      guardedBy: BRANCH,
    },
    {
      statement:
        "For one commit sha, the pull request ids it is attributed to match GitHub's, each pipeline step matches a GitHub check run by name, `SUCCESSFUL`/`FAILED` matches GitHub's `success`/`failure` per job, and the PR diffstat's per-file added/deleted counts equal GitHub's compare",
      partners: ["github"],
      guardedBy: COMMIT_DETAIL,
    },
    {
      statement:
        "The pipeline that ran on a commit here is the CircleCI pipeline for the same 40-character SHA, and the two hosts name the same jobs with the same verdicts",
      partners: ["circleci"],
      guardedBy: CI,
    },
    {
      statement:
        "A pipeline here and a Buildkite build are the same CI run (the same build number at the same commit SHA), and the step's log is BYTE-IDENTICAL to the job log Buildkite serves for it, because neither host builds the text",
      partners: ["buildkite"],
      guardedBy: CI_LOG,
    },
  ],

  ado: [
    {
      statement:
        "A team member's `isTeamAdmin` is true exactly when GitHub's team membership says `maintainer`, Buildkite's team member `role` says `maintainer`, Grafana's team member `permission` is Admin and Jira lists them among that project's `Maintainers`, and a pending team membership is a member on none of these hosts",
      partners: ["github",  "buildkite",  "grafana",  "jira",  "openai"],
      guardedBy: MEMBERSHIP,
    },
    {
      statement:
        "Every pull request's `sourceRefName` is `refs/heads/` plus the exact branch name GitHub serves as `head.ref`, GitLab as `source_branch` and Bitbucket as `source.branch.name`",
      partners: ["github", "gitlab", "bitbucket"],
      guardedBy: BRANCH,
    },
    {
      statement:
        "A Boards work item's revision instants are the same instants Jira records in that issue's changelog, its `Microsoft.VSTS.Scheduling.StoryPoints` is the estimate Jira and Linear serve, and its relations name the pull request Linear reports as that issue's closing branch",
      partners: ["jira", "linear"],
      guardedBy: TRACKER,
    },
    {
      statement:
        "A Build here is the same CI run Buildkite serves as a build: the same `buildNumber`, and a `sourceVersion` that is the same 40-character commit SHA Buildkite reports as that build's `commit`",
      partners: ["buildkite"],
      guardedBy: CI_LOG,
    },
  ],

  jira: [
    {
      statement:
        "The actors of each global role and of each project's roles (`Owners`, `Administrators`, `Maintainers`, `Developers`, `Users`) are the people the other hosts print with the same canonical role: GitHub's org `admin` is an `Administrators` actor here, a GitHub team `maintainer` is a `Maintainers` actor in that team's project and an Azure DevOps team admin",
      partners: ["github",  "gitlab",  "bitbucket",  "buildkite",  "grafana",  "datadog",  "openai",  "ado"],
      guardedBy: MEMBERSHIP,
    },
    {
      statement:
        "Every user a Confluence page names (its author, a version's author, a commenter, a mention) is a user this host serves under the same accountId and display name, and every issue key a page links is an issue this host serves",
      partners: ["confluence"],
      guardedBy: DOCUMENTS,
    },
    {
      statement:
        "The same issue key and summary, the same story-point estimate, the same changelog instants in the same order, and the same comment count and comment instants as Linear serves for that issue; per team, the board's sprint names and start/end dates equal Linear's cycle names and windows, and a sprint's issue keys equal that cycle's",
      partners: ["linear"],
      guardedBy: TRACKER,
    },
    {
      statement:
        "The changelog instants for an issue equal the revision instants Azure Boards serves for the same work item, and `customfield_10016` equals its `StoryPoints`",
      partners: ["ado"],
      guardedBy: TRACKER,
    },
    {
      statement:
        "The issue at hop 2 of the four-hop walk carries the key and summary the Slack thread opened about, the estimate and status Linear serves, and resolution instants that bracket the GitHub pull request's merge, on the live hosts and on the frozen `-g6` pins",
      partners: ["slack", "linear", "github", "gitlab"],
      guardedBy: FOUR_HOP,
    },
    {
      statement:
        "The issue key a Google Antigravity interaction names in its labels resolves on this host as the issue that pull request closed",
      partners: ["antigravity"],
      guardedBy: AGENT_RUN,
    },
  ],

  linear: [
    {
      statement:
        "The same issue identifier and title, the same `estimate`, the same history instants in the same order, and the same comment count and comment instants as Jira serves for that issue; per team, cycle names and `startsAt`/`endsAt` equal the Jira board's sprint names and windows",
      partners: ["jira"],
      guardedBy: TRACKER,
    },
    {
      statement:
        "The history instants for an issue equal the revision instants Azure Boards serves for the same work item, and the `estimate` equals its `StoryPoints`",
      partners: ["ado"],
      guardedBy: TRACKER,
    },
    {
      statement:
        "`issue.branchName` is the head branch of the pull request that closed the issue, it round-trips through `issueVcsBranchSearch`, and GitHub serves a branch under that exact name",
      partners: ["github"],
      guardedBy: BRANCH,
    },
    {
      statement:
        "`organization.createdAt`, and every team's `createdAt`, is the same instant GitHub's `/orgs/{org}`, GitLab's group and the Zendesk account's locale records return",
      partners: ["github", "gitlab", "zendesk"],
      guardedBy: MEMBERSHIP,
    },
    {
      statement:
        "The issue at hop 2 of the four-hop walk carries the same identifier, title, estimate and state Jira serves, and the `branchName` at hop 3 is the head branch of the GitHub pull request and the GitLab merge request, on the live hosts and on the frozen `-g6` pins",
      partners: ["slack", "jira", "github", "gitlab"],
      guardedBy: FOUR_HOP,
    },
  ],

  slack: [
    {
      statement:
        "Every message body, every whole-second timestamp, the whole top-level/reply partition, the per-message reaction sets and the user directory are the same on this host and on Microsoft Graph, each dialect's own documented ordering normalised away first, and the residue asserted identical over full cursor walks, not samples. The channel roster served here is the canonical roster exactly; the Graph team holding that channel contains every one of them",
      partners: ["teams"],
      guardedBy: MESSAGING,
    },
    {
      statement:
        "Every note PagerDuty prints on an incident is a message this host serves in that incident's channel, byte for byte",
      partners: ["pagerduty"],
      guardedBy: INCIDENT,
    },
    {
      statement:
        "Hop 1 of the four-hop walk: the incidents channel, its thread opener and every reply are served here, and the burst's timestamps ascend and fall between the Jira issue's creation and its resolution, the same window the GitHub merge lands in",
      partners: ["jira", "linear", "github", "gitlab"],
      guardedBy: FOUR_HOP,
    },
    {
      statement:
        "A Google Antigravity trigger's `time_zone` is the IANA zone this host's user profile gives the person who owns that trigger",
      partners: ["antigravity"],
      guardedBy: AGENT_RUN,
    },
  ],

  teams: [
    {
      statement:
        "Every `body.content`, every `createdDateTime` second, the whole chain/reply partition, the per-message reaction sets and the user directory are the same on this host and on Slack, each dialect's own documented ordering normalised away first, and the residue asserted identical over full `@odata.nextLink` walks, not samples. A team's `/members` contains every member of the Slack channel roster, and any extra holds no channel membership anywhere",
      partners: ["slack"],
      guardedBy: MESSAGING,
    },
  ],

  anthropic: [
    {
      statement:
        "This vendor's seat cohort is disjoint from the GitHub Copilot cohort and from Cursor's, Devin's and OpenAI's, so nobody holds two vendors' seats; it equals its own slice of the canonical seat table, and the token totals summed across the paged usage report equal that slice's totals",
      partners: ["github", "cursor", "devin", "openai"],
      guardedBy: M3,
    },
    {
      statement: "Every identity this host bills for resolves as a user on the GitHub host with the same name",
      partners: ["github"],
      guardedBy: M3,
    },
  ],

  cursor: [
    {
      statement:
        "This vendor's team roster is disjoint from the GitHub Copilot cohort and from Anthropic's, Devin's and OpenAI's, so nobody holds two vendors' seats; it equals its own slice of the canonical seat table, and the token totals summed across the paged event stream equal that slice's totals",
      partners: ["github", "anthropic", "devin", "openai"],
      guardedBy: M3,
    },
    {
      statement:
        "Every `commitHash` on `/analytics/ai-code/commits` fetches on the GitHub host with the same `sha` and an `author.login` equal to the reported `userEmail`'s localpart, and every FINISHED agent's `target.prUrl` is a GitHub pull request whose `head.ref` is that agent's `target.branchName`",
      partners: ["github"],
      guardedBy: M3,
    },
    {
      statement:
        "No cloud agent this host serves is a Google Antigravity run: the two hosts partition the canonical agent-session table, and no pull request is claimed by both",
      partners: ["antigravity"],
      guardedBy: AGENT_RUN,
    },
  ],

  devin: [
    {
      statement:
        "This vendor's user roster is disjoint from the GitHub Copilot cohort and from Anthropic's, Cursor's and OpenAI's, so nobody holds two vendors' seats; and it equals its own slice of the canonical seat table",
      partners: ["github", "anthropic", "cursor", "openai"],
      guardedBy: M3,
    },
    {
      statement:
        "Every identity this host bills for resolves as a user on the GitHub host with the same name, and the session count here plus Cursor's agents plus GitHub's own agent tasks sum to the whole canonical agent-session table",
      partners: ["github", "cursor"],
      guardedBy: M3,
    },
    {
      statement:
        "No session this host serves is a Google Antigravity run: the two hosts partition the canonical agent-session table, and no pull request is claimed by both",
      partners: ["antigravity"],
      guardedBy: AGENT_RUN,
    },
  ],

  openai: [
    {
      statement:
        "An organization user's `role` (`owner`/`reader`) and a project user's `role` (`owner`/`member`) are the same canonical org and team roles every other roster host prints for the same person; the people listed are this vendor's seat holders and the roles are theirs, not a seat-order heuristic",
      partners: ["github",  "gitlab",  "bitbucket",  "buildkite",  "grafana",  "jira",  "datadog",  "ado"],
      guardedBy: MEMBERSHIP,
    },
    {
      statement:
        "This surface and the Codex Analytics surface serve ONE cohort: the set of `actor.user_id` in Codex usage equals the set of `/v1/organization/users` ids, the emails match per id, and the two hosts' uncached-input and output token totals are equal",
      partners: ["chatgpt"],
      guardedBy: M3,
    },
    {
      statement:
        "This vendor's user roster is disjoint from the GitHub Copilot cohort and from Anthropic's, Cursor's and Devin's, so nobody holds two vendors' seats; and the token totals summed across the paged usage endpoint equal its own slice of the canonical seat table",
      partners: ["github", "anthropic", "cursor", "devin"],
      guardedBy: M3,
    },
    {
      statement: "Every identity this host bills for resolves as a user on the GitHub host with the same name",
      partners: ["github"],
      guardedBy: M3,
    },
  ],

  chatgpt: [
    {
      statement:
        "This surface and the OpenAI platform surface serve ONE cohort: one vendor, one set of seats: every usage row's `actor.user_id` is an id `/v1/organization/users` returns, `actor.email` matches that user's email, and the uncached-input and output token totals of the two hosts are equal",
      partners: ["openai"],
      guardedBy: M3,
    },
    {
      statement: "Every identity this host reports usage for resolves as a user on the GitHub host with the same name",
      partners: ["github"],
      guardedBy: M3,
    },
  ],

  sentry: [
    {
      statement:
        "The project the incident's error group sits on is the service the Prometheus host labels the incident's alert with, and that alert fires at the instant the incident opens",
      partners: ["prometheus"],
      guardedBy: INCIDENT,
    },
    {
      statement:
        "The sha an error group's stack frames resolve against is a commit the GitHub host serves, and the source lines shipped in each frame's `context` are the bytes GitHub returns for that file at that sha: same path, same line numbers, same text",
      partners: ["github"],
      guardedBy: INCIDENT,
    },
    {
      statement:
        "The pull request whose merge flips an issue here to `resolved` is merged on the GitHub host at that same merge-commit sha, on the branch the git canon named",
      partners: ["github"],
      guardedBy: INCIDENT,
    },
    {
      statement:
        "The issue assigned here and the incident PagerDuty paged for name the same person and the same service; PagerDuty's trigger entry is at or before this host's `lastSeen`, and its resolve entry is after the fix commit",
      partners: ["pagerduty"],
      guardedBy: INCIDENT,
    },
    {
      statement:
        "The error group behind the incident is the Datadog error-tracking issue for the same service with the same type and message, its sampled events are Datadog's error logs, and Datadog's error-count series peaks inside the window this host gives as first and last seen",
      partners: ["datadog"],
      guardedBy: INCIDENT,
    },
  ],

  zendesk: [
    {
      statement:
        "The support account's own creation instant (the `created_at` on every locale this host serves) is the same instant GitHub's `/orgs/{org}`, GitLab's `/groups/{id}` and Linear's `Organization.createdAt` print, to the second",
      partners: ["github", "gitlab", "linear"],
      guardedBy: MEMBERSHIP,
    },
    {
      statement:
        "An organization here is the Salesforce Account and the HubSpot company of the same name: `domain_names` carries the domain the Account's `Website` spells as a URL, `details` is their description, its end users are exactly the contacts those hosts serve for that account, and its tickets are their Cases and tickets with the same subjects and arrival instants",
      partners: ["salesforce", "hubspot"],
      guardedBy: CRM_CRM,
    },
    {
      statement:
        "This host's organization deliberately carries no industry, revenue, headcount, address or owner and no opportunity object at all. The commercial fields Salesforce and HubSpot serve are absent here rather than invented into `organization_fields`, and a caller who goes looking for a deals endpoint gets a coverage refusal instead of a plausible empty collection",
      partners: ["salesforce", "hubspot"],
      guardedBy: CRM_CRM,
    },
  ],

  circleci: [
    {
      statement:
        "The newest GitHub deployment in each state and environment is one deploy version here: named by its release tag in production and its 7-character SHA in staging, finished at the same second, and live exactly when it is the newest success",
      partners: ["github"],
      guardedBy: DEPLOY,
    },
    {
      statement:
        "Every GitHub Actions run on a revision the Argo CD replica deployed has a pipeline here whose `vcs.revision` is that same SHA",
      partners: ["argocd", "github"],
      guardedBy: DEPLOY,
    },
    {
      statement:
        "A pipeline's `vcs.revision` is the 40-character SHA of a commit GitHub really serves, and the GitHub Actions run and the Bitbucket pipeline on that same SHA carry the same job names with the same verdicts",
      partners: ["github", "bitbucket"],
      guardedBy: CI,
    },
    {
      statement:
        "A workflow's `started_by` resolves to a user on this host whose login is the actor GitHub names on the Actions run for the same commit, and that person is a fetchable member of the organization there",
      partners: ["github"],
      guardedBy: CI,
    },
    {
      statement:
        "A project's `vcs_info.vcs_url` is byte-identical to the `html_url` GitHub prints for that repository, and both hosts report the same default branch",
      partners: ["github"],
      guardedBy: CI,
    },
  ],

  buildkite: [
    {
      statement:
        "An organization member's `role` (`admin`/`member`) and a team member's `role` (`maintainer`/`member`) are the same canonical roles the GitHub org and team memberships, GitLab, Bitbucket, Grafana, Jira, Datadog, OpenAI and Azure DevOps print, and a team's roster is exactly its active members on every one of those hosts",
      partners: ["github",  "gitlab",  "bitbucket",  "grafana",  "jira",  "datadog",  "openai",  "ado"],
      guardedBy: MEMBERSHIP,
    },
    {
      statement:
        "A build here is the same CI run Bitbucket serves as a pipeline and Azure DevOps serves as a build: the same build number, and the same 40-character `commit` SHA, which is a commit the git hosts really have",
      partners: ["bitbucket", "ado"],
      guardedBy: CI_LOG,
    },
    {
      statement:
        "A job's log output is BYTE-IDENTICAL to the same job's step log on Bitbucket (neither host builds the text, both serve the bytes the canon baked), and the `git checkout` line inside it names a commit that really exists at that SHA",
      partners: ["bitbucket"],
      guardedBy: CI_LOG,
    },
  ],

  pagerduty: [
    {
      statement:
        "The incident here and the Sentry issue name the same person and the same service; the trigger log entry is at or before Sentry's `lastSeen` for the error group, and the resolve entry is after the commit that fixed it",
      partners: ["sentry"],
      guardedBy: INCIDENT,
    },
    {
      statement:
        "An incident here opens at the instant the Prometheus host starts reporting its opening alert as firing (ALERTS{alertstate=\"firing\"}), on the service that alert is labelled with",
      partners: ["prometheus"],
      guardedBy: INCIDENT,
    },
    {
      statement:
        "An incident here opens at the instant the Grafana host writes its opening rule's Alerting annotation, on the service that rule's service label names, and the incident is an annotation region on that service's Grafana dashboard",
      partners: ["grafana"],
      guardedBy: INCIDENT,
    },
    {
      statement:
        "The incident that paged here is the one customers wrote in about: the Salesforce Cases filed during the outage carry this incident's id, none of them was opened before it was, and each resolves to an Account and a Contact the canon names",
      partners: ["salesforce"],
      guardedBy: CRM_WALK,
    },
    {
      statement: "Every note on an incident is a message the Slack host serves in that incident's channel, byte for byte",
      partners: ["slack"],
      guardedBy: INCIDENT,
    },
    {
      statement:
        "The incident here is the incident Datadog serves: the same title, Datadog's `declared` at this incident's `created_at`, the same commander, and the Datadog monitor event that triggered it at the instant the alert fired",
      partners: ["datadog"],
      guardedBy: INCIDENT,
    },
    {
      statement:
        "A status-page post here and the Statuspage incident for it are one publication in two dialects: the same title, the same number of updates at the same instants with the same text, and the same affected services: a post_update's impacted page-service is the same business service as the incident_update's affected component",
      partners: ["statuspage"],
      guardedBy: STATUS_PAGE,
    },
  ],
  // All three CRM hosts SERVE now, so every claim below resolves a shared fact
  // rather than a shared refusal — the walk `CRM_CRM` guards. The two
  // refusal-shaped claims that remain are scoped to the pre-CRM generation the
  // frozen pins ride, which is what they were always really about.
  salesforce: [
    {
      statement:
        "The support Cases this host serves for the outage name the same incident PagerDuty paged on, and every one of them resolves to an Account and a Contact that are the same company and the same person the canon names",
      partners: ["pagerduty"],
      guardedBy: CRM_WALK,
    },
    {
      statement:
        "An escalated Case's engineer is a member of the same organization the git host serves: the one place this org's go-to-market cast and its engineering roster share a human, and the reason no `EscalatedTo__c` custom field was invented to advertise it",
      partners: ["github"],
      guardedBy: CRM_WALK,
    },
    {
      statement:
        "One account found here by SOQL on `Website`, on HubSpot by a `domain` search and on Zendesk by name is ONE company: the same `Name`, the same description, the same postal address, the same created and last-modified instant to the second, the same set of contact email addresses and the same tickets, with `NumberOfEmployees` and `AnnualRevenue` equal to HubSpot's string-valued properties and canon's ticket states collapsed onto this host's standard four-value `Case.Status` rather than a widened picklist",
      partners: ["hubspot", "zendesk"],
      guardedBy: CRM_CRM,
    },
    {
      statement:
        "On the pre-CRM generation the frozen pin rides, neither this host nor HubSpot answers a CRM read with an empty collection: both refuse in their own dialect and both carry the coverage header, so 'no accounts on this snapshot' can never be read as 'no accounts'",
      partners: ["hubspot"],
      guardedBy: CRM_CRM,
    },
  ],
  hubspot: [
    {
      statement:
        "The company a `domain` search returns here is the Salesforce Account whose `Website` is that domain and the Zendesk organization whose `domain_names` carries it: one name, one description, one address, one created instant, and a `contacts` association resolving to exactly the email addresses the other two hosts serve for that account",
      partners: ["salesforce", "zendesk"],
      guardedBy: CRM_CRM,
    },
    {
      statement:
        "Every ticket associated to that company here is a Salesforce Case and a Zendesk ticket with the same subject, the same customer message and the same arrival instant, and this host's `hs_pipeline_stage` is canon's finer state (the one Zendesk serves) rather than Salesforce's four-value collapse of it",
      partners: ["salesforce", "zendesk"],
      guardedBy: CRM_CRM,
    },
    {
      statement:
        "A write is refused by this host's read-only boundary in HubSpot's own Error envelope and by Salesforce's in its array envelope, never by either host's coverage 404, which would say the endpoint does not exist rather than that the universe does not accept writes, and on the pre-CRM generation both refuse a CRM read with a coverage-pointing 404 rather than an empty collection",
      partners: ["salesforce"],
      guardedBy: CRM_CRM,
    },
  ],

  statuspage: [
    {
      statement:
        "An incident here is the same publication PagerDuty serves as a status-page post: the same title, the same updates in the same order at the same instants with the same text, the same postmortem, and the same affected services: an `incident_update.affected_components` entry and a `post_update.impacted` entry name one business service, and the two hosts' impact vocabularies (`major_outage` / `full-outage`) are two spellings of one canonical level",
      partners: ["pagerduty"],
      guardedBy: STATUS_PAGE,
    },
    {
      statement:
        "The outage a page told customers about is the one responders were paged for: every incident post here resolves to a canonical incident PagerDuty serves, and the page never announced an outage before that incident opened, so the customer-facing story and the responder-facing one are the same event, not two",
      // Sentry is deliberately NOT named. The claim would be true of it too, but
      // `status-page-parity.test.ts` drives only the PagerDuty and Statuspage
      // renderers, and a claim may only name a provider the suite guarding it
      // actually exercises (provider-page.test.ts enforces this). Naming Sentry
      // for narrative reach would be a promise no test keeps.
      partners: ["pagerduty"],
      guardedBy: STATUS_PAGE,
    },
  ],

  prometheus: [
    {
      statement:
        "The spike in a service's error ratio is the canon's error-rate series sample for sample; ALERTS{alertstate=\"firing\"} is 1 exactly from the canon fire time until the alert resolves, and the alert's activeAt is that fire time minus the monitor's for_sec",
      partners: ["pagerduty", "sentry"],
      guardedBy: INCIDENT,
    },
    {
      statement:
        "The service an alert is labelled with is the project the Sentry host serves the incident's error group on and the service PagerDuty paged for, and the incident opens at the alert's fire time on both",
      partners: ["sentry", "pagerduty"],
      guardedBy: INCIDENT,
    },
    {
      statement:
        "Grafana's Prometheus datasource is this host: its resource API and its data frames answer the same series with the same values, and its alert rules watch the series this host's alerting rules watch",
      partners: ["grafana"],
      guardedBy: INCIDENT,
    },
  ],

  grafana: [
    {
      statement:
        "An org user's `role` (`Admin`/`Editor`/`Viewer`) and a team member's `permission` (4 for a team admin) are the same canonical roles GitHub, GitLab, Bitbucket, Buildkite, Jira, Datadog, OpenAI and Azure DevOps print for the same people",
      partners: ["github",  "gitlab",  "bitbucket",  "buildkite",  "jira",  "datadog",  "openai",  "ado"],
      guardedBy: MEMBERSHIP,
    },
    {
      statement:
        "The dashboard for the incident's service charts the Prometheus host's own series through its datasource, sample for sample, and the alert rule watching that series is linked to the panel that charts it",
      partners: ["prometheus"],
      guardedBy: INCIDENT,
    },
    {
      statement:
        "A rule's Alerting annotation is written at the canon fire time, which is the instant the incident opens on PagerDuty and the instant Prometheus starts reporting the alert as firing, on the service the rule's service label names",
      partners: ["pagerduty", "prometheus"],
      guardedBy: INCIDENT,
    },
  ],

  confluence: [
    {
      statement:
        "Every page author, version author, comment author and person a page mentions carries the Atlassian account id the Jira host serves for the same person",
      partners: ["jira"],
      guardedBy: DOCUMENTS,
    },
    {
      statement:
        "Every issue key a page links resolves on the Jira host, and every pull request it links resolves on the GitHub host with the same repository and number; a postmortem's incident issue is the one the incident filed",
      partners: ["jira", "github"],
      guardedBy: DOCUMENTS,
    },
  ],
  datadog: [
    {
      statement:
        "A DORA deployment exists for the newest GitHub deployment in each state and environment exactly when it is a production success: one per service Argo CD synced, with the same commit, release tag and start and finish seconds",
      partners: ["github", "argocd"],
      guardedBy: DEPLOY,
    },
    {
      statement:
        "Every Kubernetes pod is scheduled on a node this replica lists as a host",
      partners: ["kubernetes"],
      guardedBy: DEPLOY,
    },
    {
      statement:
        "Every host this replica lists is a Node of the Kubernetes replica's cluster under the same name, with the same CPU count and platform, and every Node is one of these hosts",
      partners: ["kubernetes"],
      guardedBy: CLUSTER,
    },
    {
      statement:
        "A user's v1 `access_role` (`adm`/`st`/`ro`) is the same canonical org role GitHub, GitLab, Bitbucket, Buildkite, Grafana, Jira and OpenAI print for the same person",
      partners: ["github",  "gitlab",  "bitbucket",  "buildkite",  "grafana",  "jira",  "openai"],
      guardedBy: MEMBERSHIP,
    },
    {
      statement:
        "The monitor over the incident's series fired at the instant PagerDuty's incident opened: its triggered event's `date_happened` is the canon alert's fire time, the incident's `declared` is PagerDuty's `created_at`, and the incident commander is the same person on both hosts",
      partners: ["pagerduty"],
      guardedBy: INCIDENT,
    },
    {
      statement:
        "A metrics query over the incident window returns the spike: the error-count series for the incident's service peaks inside the window in which Sentry's error group was first and last seen, and the error logs here are that group's own sampled events",
      partners: ["sentry"],
      guardedBy: INCIDENT,
    },
    {
      statement:
        "The incident's link attachments are the GitHub issue and the fix pull request the git host serves, at the same numbers and titles, and its DORA failure names the fix pull request's merge commit SHA",
      partners: ["github"],
      guardedBy: INCIDENT,
    },
  ],

  antigravity: [
    {
      statement:
        "Every interaction that names a pull request in its labels names one the GitHub host serves with the same number, head SHA and author, and an issue key Jira resolves as the issue that pull request closed",
      partners: ["github", "jira"],
      guardedBy: AGENT_RUN,
    },
    {
      statement:
        "No Antigravity run appears among Devin's sessions or Cursor's cloud agents, and no pull request is claimed by two agent vendors",
      partners: ["devin", "cursor"],
      guardedBy: AGENT_RUN,
    },
    {
      statement:
        "A trigger's `time_zone` is the IANA zone Slack's user profile gives the trigger's owner, and an environment's file listing is the GitHub tree at the commit the run worked on",
      partners: ["slack", "github"],
      guardedBy: AGENT_RUN,
    },
  ],
  argocd: [
    {
      statement:
        "The newest GitHub deployment in each state and environment started a sync of its ref and commit at its creation second on every Application it shipped, and those Applications are the services Datadog DORA records for a production success",
      partners: ["github", "datadog"],
      guardedBy: DEPLOY,
    },
    {
      statement:
        "Each Application's sync history is the applied Terraform Cloud runs of its workspace that rolled it out, newest commit first, and its health maps the newest run's status",
      partners: ["tfc"],
      guardedBy: DEPLOY,
    },
    {
      statement:
        "On the hello-30 cluster, every Application is a Deployment of the Kubernetes replica whose conditions agree with its health (a queued newest deployment, which Kubernetes has not applied, is the one ruled exception)",
      partners: ["kubernetes"],
      guardedBy: DEPLOY,
    },
    {
      statement:
        "Every Application's destination namespace is a Namespace of the Kubernetes replica's cluster, created no later than the Application's first sync, and Argo CD's own argocd namespace is one too",
      partners: ["kubernetes"],
      guardedBy: CLUSTER,
    },
    {
      statement:
        "Every Application has exactly one Cloudflare A record, named after its service and environment, created at the Application's creation",
      partners: ["cloudflare"],
      guardedBy: DEPLOY,
    },
    {
      statement: "Every Application has exactly one Vault secret at secret/<service>/<environment>",
      partners: ["vault"],
      guardedBy: INFRA,
    },
    {
      statement: "Each Vault secret's version 1 was written at its Application's creation",
      partners: ["vault"],
      guardedBy: DEPLOY,
    },
    {
      statement:
        "The revision an Application reports as Synced is the newest successful GitHub deployment of its service to its environment, and every sync in its history is a GitHub deployment with the same SHA, ref, creator and finish instant",
      partners: ["github"],
      guardedBy: DEPLOY,
    },
    {
      statement:
        "An Application's source repoURL is the GitHub replica's own repository, and its synced revision is a commit both GitHub and GitLab serve under the same SHA",
      partners: ["github", "gitlab"],
      guardedBy: DEPLOY,
    },
    {
      statement:
        "Every GitHub Actions run on a revision an Application deployed has a CircleCI pipeline on that same SHA",
      partners: ["github", "circleci"],
      guardedBy: DEPLOY,
    },
  ],
  snyk: [
    {
      statement:
        "Every Snyk issue is a GitHub code-scanning, secret-scanning or Dependabot alert on the same repository, with the same file, line and commit SHA (or the same GHSA advisory and package), the same severity and the same open, fixed or ignored state",
      partners: ["github"],
      guardedBy: FINDING,
    },
    {
      statement: "The repository Snyk monitors as a target is the GitHub replica's own repository, at the URL that host serves it from",
      partners: ["github"],
      guardedBy: FINDING,
    },
    {
      statement: "A Snyk code issue on a line SonarQube's rules also flag is that SonarQube issue: the same file, the same introducing commit SHA and the same resolved, ignored or open state",
      partners: ["sonarqube"],
      guardedBy: FINDING,
    },
  ],
  npm: [
    {
      statement:
        "Every package version this registry serves is a version GitLab's project-level npm registry and the Nexus replica's hosted npm repository serve, with the same dist-tags, sha512 integrity and sha1 shasum and byte-identical tarballs, and each version's tarball holds the package.json the release's commit set in the repository",
      partners: ["gitlab", "nexus"],
      guardedBy: PACKAGE,
    },
  ],
  oci: [
    {
      statement:
        "The newest deployment in each state and environment runs the image index this registry serves for its tag (the release tag in production, sha-<7> in staging, as the Terraform Cloud run names it), and that index's layer is the repository tree GitHub serves at the deployed commit, blob for blob",
      partners: ["kubernetes", "github", "tfc"],
      guardedBy: DEPLOY,
    },
    {
      statement:
        "Every application image a Kubernetes pod runs is pinned by the digest of an image index this registry serves",
      partners: ["kubernetes"],
      guardedBy: DEPLOY,
    },
    {
      statement:
        "Every image this registry serves is a container tag GitHub's organization container packages and GitLab's project container registry list for the same path: the same tag names and the same image-index digest, and the index, both platform manifests, both configs and the shared layer this host serves hash to the stored digests",
      partners: ["github", "gitlab"],
      guardedBy: PACKAGE,
    },
  ],
  pypi: [
    {
      statement:
        "Every wheel and sdist this index serves is a file GitLab's project-level PyPI registry lists for the same project and version, with the same name, sha256 and bytes, and each file's METADATA/PKG-INFO carries the version the release's commit set in packages/parthenon-client/pyproject.toml",
      partners: ["gitlab"],
      guardedBy: PACKAGE,
    },
  ],
  nexus: [
    {
      statement:
        "Every component in this host's hosted npm repository is a version the npm replica and GitLab's project-level npm registry serve: the same versions and latest dist-tag, asset sha1 checksums equal to their shasum, and byte-identical tarballs at the npm format endpoint and at each asset's downloadUrl",
      partners: ["npm", "gitlab"],
      guardedBy: PACKAGE,
    },
  ],
  sonarqube: [
    {
      statement:
        "Every SonarQube issue is a GitHub code-scanning alert and a Snyk code issue on the same file and line, whose line SonarQube blames on the same commit SHA Snyk names, and it is CLOSED when GitHub's alert is fixed, RESOLVED when the alert is dismissed (the same person and instant) and OPEN otherwise",
      partners: ["github", "snyk"],
      guardedBy: FINDING,
    },
    {
      statement: "The file a SonarQube issue sits in is the file GitHub's contents API serves at the analysed commit, line for line",
      partners: ["github"],
      guardedBy: FINDING,
    },
  ],
  cloudflare: [
    {
      statement:
        "Every A record's content is the load-balancer ingress IP of the Kubernetes replica's Service for the same workload",
      partners: ["kubernetes"],
      guardedBy: DEPLOY,
    },
    {
      statement:
        "The zone holds exactly one A record per Argo CD Application, named after its service and environment, and each record's created_on is that Application's creation, a GitHub deployment of its repository to the same environment",
      partners: ["argocd", "github"],
      guardedBy: DEPLOY,
    },
    {
      statement: "Every A record is a cloudflare_dns_record in the current Terraform Cloud state of its repository's workspace for that environment, and no state names a record the zone lacks",
      partners: ["tfc"],
      guardedBy: DEPLOY,
    },
  ],
  kubernetes: [
    {
      statement:
        "On the hello-30 cluster, every Deployment is an Argo CD Application whose health its conditions agree with, production runs one Ready pod per host on nodes the Datadog replica lists, every Service's load-balancer IP is its Cloudflare A record, and every pod's application image is an image index the OCI registry serves by that digest",
      partners: ["argocd", "datadog", "cloudflare", "oci"],
      guardedBy: DEPLOY,
    },
    {
      statement:
        "Every Node is a host the Datadog replica lists under the same name, with the same CPU count and platform, and every Datadog host is a Node",
      partners: ["datadog"],
      guardedBy: CLUSTER,
    },
    {
      statement:
        "Every namespace an Argo CD Application deploys into is a Namespace created no later than the Application's first sync, and Argo CD's own argocd namespace is a Namespace",
      partners: ["argocd"],
      guardedBy: CLUSTER,
    },
  ],
  tfc: [
    {
      statement:
        "For the newest deployment in each state and environment, a run's commit_sha is the commit GitHub and GitLab serve for it, created at the same second, its status is the same row of one status table as theirs, and its image_tag is the tag whose oci. image index that deployment's ReplicaSet mounts",
      partners: ["github", "gitlab", "oci"],
      guardedBy: DEPLOY,
    },
    {
      statement:
        "One workspace per repository and environment, one run per deployment that reached the cluster: each run's commit_sha variable is its deployment's commit and its status maps the deployment's outcome, so a workspace's applied runs are exactly the matching Argo CD Application's sync history",
      partners: ["argocd"],
      guardedBy: DEPLOY,
    },
    {
      statement:
        "A workspace's current state lists exactly one kubernetes_deployment_v1, kubernetes_service_v1, cloudflare_dns_record and vault_kv_secret_v2 per workload it has applied, and those workloads are the Argo CD Applications and the Cloudflare A records of that repository and environment",
      partners: ["argocd", "cloudflare"],
      guardedBy: DEPLOY,
    },
  ],
  vault: [
    {
      statement: "Every Argo CD Application has exactly one secret at secret/<service>/<environment>",
      partners: ["argocd"],
      guardedBy: INFRA,
    },
    {
      statement:
        "Each secret's version 1 was written at its Argo CD Application's creation, and every later version is a db_password rotation at the merge of a GitHub pull request that fixed a leaked password in that service's component",
      partners: ["argocd", "github"],
      guardedBy: DEPLOY,
    },
  ],
};

/** A provider's parity claims. Never empty — `provider-parity.test.ts` and the
 *  catalog page's own test both require at least one. */
export function parityClaims(id: Provider): ParityClaim[] {
  return PROVIDER_PARITY[id];
}
