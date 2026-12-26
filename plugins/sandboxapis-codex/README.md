# SandboxAPIs for Codex

A Codex plugin that gives Codex read-only, API-compatible replicas of GitHub, GitLab, Jira, Slack, Sentry, Datadog and more of the services you build with, to test an agent or an integration against. All of them are preloaded with one simulated data set, `olympus-labs`, whose references resolve across every service, and every write is refused with the provider's own error shape, so there is nothing to seed and nothing to clean up.

The plugin is two things:

| Part | File | What it does |
|---|---|---|
| MCP server | [`mcp.json`](mcp.json) | Registers `@sandboxapis/mcp` as a stdio server named `sandboxapis`, started with `npx`. Ten tools; `orient` first. |
| Skill | [`skills/sandboxapis-test/SKILL.md`](skills/sandboxapis-test/SKILL.md) | Tells Codex when to reach for SandboxAPIs, to call `orient` first, to pin a snapshot host for anything a test asserts, and never to send a real vendor credential. |

This plugin tracks `@sandboxapis/mcp` 0.3.34. It needs Node.js, for `npx`.

## Install

From your shell:

```bash
codex plugin marketplace add driftwork-llc/sandboxapis-mcp
codex plugin add sandboxapis@sandboxapis
```

Or add the marketplace as above, then open the Plugins Directory in the ChatGPT desktop app, choose the SandboxAPIs marketplace and install from there. Start a new session and the `sandboxapis` server and the `sandboxapis-test` skill are there. `codex plugin marketplace upgrade sandboxapis` picks up a new version.

## A key is optional

With no key the server runs on the anonymous budget of 60 requests an hour. A free key from [sandboxapis.dev/login](https://sandboxapis.dev/login) raises that to 600.

The plugin's own server entry sets no key, and Codex does not pass variables from your shell to a plugin's server. To use a key, add the server to `~/.codex/config.toml` yourself with `env_vars`, which tells Codex to forward `SANDBOXAPIS_API_KEY` from the shell you start it in, and turn the plugin's copy of the server off so there is only one:

```toml
[plugins."sandboxapis@sandboxapis".mcp_servers.sandboxapis]
enabled = false

[mcp_servers.sandboxapis]
command = "npx"
args = ["-y", "@sandboxapis/mcp"]
env_vars = ["SANDBOXAPIS_API_KEY"]
```

```bash
export SANDBOXAPIS_API_KEY=sk_live_…
codex
```

Nothing secret is written into the file. The skill still comes from the plugin. The same `[mcp_servers.sandboxapis]` entry is where a `SANDBOXAPIS_BASE_URL_<PROVIDER>` variable goes, under `[mcp_servers.sandboxapis.env]`, to point the tools at a pinned snapshot host.

The key is a SandboxAPIs key. Never give the plugin, or code pointed at a SandboxAPIs host, a real GitHub, Jira, Slack or other provider token: the replicas do not need one.

## Try it

Ask Codex:

> Call orient, then find the incident the agent tutorials read: the Jira issue, the pull request that fixed it, and whether anyone other than its author approved it. Use the pinned -g12 hosts.

More at [sandboxapis.dev/docs/mcp](https://sandboxapis.dev/docs/mcp).
