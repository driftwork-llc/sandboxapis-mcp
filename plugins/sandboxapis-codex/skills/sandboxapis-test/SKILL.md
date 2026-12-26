---
name: sandboxapis-test
description: Tests an agent, an MCP server or an integration against SandboxAPIs, read-only API-compatible replicas of GitHub, GitLab, Jira, Linear, Slack, Sentry, Datadog, PagerDuty and other services, plus the AI-telemetry admin APIs (Anthropic, OpenAI, Cursor, GitHub Copilot), all sharing one simulated data set. Use when the user wants to test, evaluate or debug code or an agent that reads one of those services without a real account, calls a sandboxapis.dev host, or uses any of the sandboxapis tools.
---

# Test against SandboxAPIs replicas

The `sandboxapis` MCP server answers through API-compatible, read-only replicas of the services you build with. Underneath all of them is one simulated data set, `olympus-labs`, so a pull request on the GitHub host, the issue it closes on the Jira host and the thread about it on the Slack host are the same incident. Use it to test an agent or an integration against data that is realistic, consistent across services and cannot be damaged; pin a snapshot when it must also never move. Drop-in: change the base URL.

## When to use it

- The user is building or testing code, an MCP server or an agent that reads GitHub, GitLab, Bitbucket, Azure DevOps, Jira, Linear, Confluence, Slack, Microsoft Teams, Sentry, Datadog, PagerDuty, Grafana, Prometheus, CircleCI, Buildkite, Salesforce, HubSpot, Zendesk or a similar service, and has no test account or does not want to touch real data.
- The code reads AI-telemetry admin APIs: the Anthropic Admin API, the OpenAI admin and usage APIs, Cursor team APIs, or GitHub Copilot metrics.
- The user needs fixed data to assert against in a test or an eval.

`orient` lists every service actually served, so check it rather than this list.

## Steps

1. Call `orient` first, before any other tool or any HTTP request. It returns the base URLs, the data set and its teams, ready-to-run entry points, how to pin a snapshot, where the coverage manifest lives, and an `access` block saying whether a key is set and how many requests are left this hour. Do not read docs or guess hostnames; `orient` is cheaper and correct.
2. Call `check_budget` before any loop of more than a few requests. It costs nothing against the budget and reads the real window: limit, remaining, and when it resets. If `remaining` is small, do fewer requests or ask the user for a key rather than running into a refusal.
3. For anything that will be asserted in a test or an eval, ask `get_snapshot` for a pinned host and send the requests there. Pinned hosts have the form `https://<pin>.snap.sandboxapis.dev` (for example `https://gh-2026-03-g12.snap.sandboxapis.dev` for GitHub). The live hosts roll their data forward daily; a pinned host never changes under the test. To point the tools themselves at a pin, set the matching `SANDBOXAPIS_BASE_URL_<PROVIDER>` variable (for example `SANDBOXAPIS_BASE_URL_GITHUB`) in the `env` of a `[mcp_servers.sandboxapis]` entry in Codex's `config.toml`, as the plugin's README shows; Codex does not pass shell variables to the plugin's own server.
4. To test the user's own code, change only its base URL to the host `orient` or `get_snapshot` gave, and leave its client library, auth and request code as they are. Run the code, then compare what it printed with what the matching tool returns for the same request.
5. Report what was asserted, which host answered it, and whether that host is pinned or live.

## Credentials

- Never send a real vendor credential to a SandboxAPIs host: no GitHub, GitLab, Jira, Slack, Sentry, Datadog or other provider token, and no real Anthropic or OpenAI admin key. The replicas do not need one. When the user's code requires a token to be present, use a SandboxAPIs key or an obvious dummy value.
- Never point a test that was written against SandboxAPIs at the real vendor without the user saying so.
- The only key that belongs here is a SandboxAPIs key, and it is optional.

## Budget

Anonymous callers get 60 requests an hour, shared by every caller on the same address across every host. A free key from https://sandboxapis.dev/login raises that to 600 requests an hour on the user's own account. This plugin starts the server without a key, so it runs anonymously. To use a key, list `SANDBOXAPIS_API_KEY` in `env_vars` on a `[mcp_servers.sandboxapis]` entry in Codex's `config.toml`, which forwards it from the shell Codex was started in; the plugin's README shows the entry. Never write the key into a file you commit. A refusal for budget keeps the provider's own error body and adds an `upgrade` field with `tier`, `url` and `retryAfterSeconds`; read the field, do not parse the sentence, and do not retry in a tight loop.

## What a response means

- Every host is read-only. A write (POST, PUT, PATCH, DELETE, or a GraphQL mutation) returns the provider's own error status and body with a plain message saying the data set is read-only and naming what was attempted. That is the designed answer. Do not retry it, do not try a different endpoint to achieve the same write, and do not report it as an outage. The one exception is the scratch layer, nine write operations for a key the user has turned it on for: on GitHub, create an issue, edit an issue (title, body, open or closed), and comment on an issue or on a pull request's conversation; on Jira, comment on an issue and transition it; on Slack, post a message into an existing channel or thread; on Linear, `issueCreate`, `issueUpdate` (which also moves an issue between workflow states) and `commentCreate`. Those writes last 24 hours and are visible only to that key. Do not assume it is on.
- A `404` carrying an `X-SandboxAPIs-Coverage` header means the endpoint is outside published coverage. It is a real answer, not a missing row and not a transient error. Do not retry it; report it, and point the user at https://sandboxapis.dev/coverage if they need that endpoint.
- A GraphQL field outside coverage returns an explicit error in `errors`, never a silent `null`. Treat it the same way.
- Values are never placeholders. If a field is present it is a real value from the data set, and ids are in the provider's own form, so a SHA, an issue key or a login from one tool can be passed straight to another tool or to a `curl`.

## The tools

- `orient`: start here. Base URLs, the data set and its teams, entry points, pinning, coverage, and the `access` block.
- `check_budget`: the real hourly window, free to call. Call it before loops.
- `list_repositories`: repositories on a host, provider-shaped, with provider-form ids.
- `get_repository`: one repository by owner and name.
- `list_pull_requests`: pull requests or merge requests on a repository.
- `get_pull_request`: one pull request or merge request, with its reviews or approvals.
- `list_issues`: issues. REST on the git hosts and Jira, GraphQL on Linear.
- `get_user`: a user by login or username; every author and reviewer in the data set resolves here.
- `search_commits_by_author`: commits by author, with SHAs that match across the git hosts.
- `get_snapshot`: the pinned hostname to use when a result must be the same on every run.

Results come from the same public API a person would point a client at, so anything learned through a tool transfers directly to an HTTP call against the same base URL.
