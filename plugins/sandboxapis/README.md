# SandboxAPIs for Claude Code

A Claude Code plugin that gives Claude read-only, API-compatible replicas of GitHub, GitLab, Jira, Slack, Sentry, Datadog and more of the services you build with, to test an agent or an integration against. All of them are preloaded with one simulated data set, `olympus-labs`, whose references resolve across every service, and every write is refused with the provider's own error shape, so there is nothing to seed and nothing to clean up.

The plugin is two things:

| Part | File | What it does |
|---|---|---|
| MCP server | [`.mcp.json`](.mcp.json) | Registers `@sandboxapis/mcp` as a stdio server named `sandboxapis`. Ten tools; `orient` first. |
| Skill | [`skills/sandboxapis-test/SKILL.md`](skills/sandboxapis-test/SKILL.md) | Tells Claude when to reach for SandboxAPIs, to call `orient` first, to pin a snapshot host for anything a test asserts, and never to send a real vendor credential. |

This plugin tracks `@sandboxapis/mcp` 0.3.34.

## Install

In Claude Code:

```
/plugin marketplace add driftwork-llc/sandboxapis-mcp
/plugin install sandboxapis@sandboxapis
```

Or from your shell:

```bash
claude plugin marketplace add driftwork-llc/sandboxapis-mcp
claude plugin install sandboxapis@sandboxapis
```

Start a new session, or run `/reload-plugins`, and the `sandboxapis` server and the `sandboxapis:sandboxapis-test` skill are there.

## A key is optional

With no key the server runs on the anonymous budget of 60 requests an hour. A free key from [sandboxapis.dev/login](https://sandboxapis.dev/login) raises that to 600. The plugin passes `SANDBOXAPIS_API_KEY` through from the environment you start Claude Code in, so export it in your shell and nothing is written into a config file:

```bash
export SANDBOXAPIS_API_KEY=sk_live_…
claude
```

The key is a SandboxAPIs key. Never give the plugin, or code pointed at a SandboxAPIs host, a real GitHub, Jira, Slack or other provider token: the replicas do not need one.

## Try it

Ask Claude:

> Call orient, then find the incident the agent tutorials read: the Jira issue, the pull request that fixed it, and whether anyone other than its author approved it. Use the pinned -g12 hosts.

More at [sandboxapis.dev/docs/mcp](https://sandboxapis.dev/docs/mcp).
