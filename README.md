# agents

Tooling that gives a coding agent a smaller, sharper surface to work through.

## The packages

A single `code` tool. The agent writes an ES module instead of making a tool call per step; it
runs in a V8 isolate with no process and no filesystem of its own, reaching the machine only
through what it imports: `virtual:fs` for the filesystem — the real one, the files a shell sees at
the same paths — and `virtual:codemode` for a shell to run on it. Each module's declarations are a
real file the agent reads on demand, beside a scratch directory of its own.

| | |
| --- | --- |
| [`codemode-sandbox`](packages/codemode-sandbox) | The isolate and its capabilities: workerd through Miniflare, the providers, the declarations, the module parser |
| [`codemode-mcp`](packages/codemode-mcp) | The MCP server that runs the code and serves the `code` tool |
| [`codemode-claude-plugin`](packages/codemode-claude-plugin) | The Claude Code plugin: its manifest registers the MCP server, its hooks module draws the tool's row |

Prompt suggestions. Pause while typing a prompt and a sharper version of it appears above the prompt box,
put into its domain's precise terms: a fork of the session names what its words point to, a fresh
completion streams the rewrite from that alone, drawn as a diff against your draft. Accept, or the up
arrow at the end of the draft, takes it. Each rewrite is saved, rated by what you send: taken
unchanged is good, edited is bad with your edit kept, so live use becomes the test set.

| | |
| --- | --- |
| [`prompt-suggestions-claude-plugin`](packages/prompt-suggestions-claude-plugin) | The Claude Code plugin: suggests on a half-second pause, Accept or the up arrow takes the suggestion; rewrites are saved under the plugin's data folder |

Writing. Rules for clear, concise text, for people and for agents, as a skill you run on a draft or an
output style that applies them to everything.

| | |
| --- | --- |
| [`writing-claude-plugin`](packages/writing-claude-plugin) | The Claude Code plugin: `/writing:writing` and the Writing output style |

Workflow and domain plugins. Hooks that steer the agent off habits that waste a session, and skills for
the work it gets wrong from memory.

| | |
| --- | --- |
| [`elixir-phoenix-claude-plugin`](packages/elixir-phoenix-claude-plugin) | Skills for idiomatic Elixir and Phoenix: conventions, OTP, Ecto, Oban, JSON APIs, authorization, security, observability, deployment and testing |
| [`fly-claude-plugin`](packages/fly-claude-plugin) | Fly.io operations: Prometheus and VictoriaLogs queries, commands on live machines over SSH, the production database |
| [`github-claude-plugin`](packages/github-claude-plugin) | Hooks that send GitHub page fetches to a local clone or `gh` |
| [`guardrails-claude-plugin`](packages/guardrails-claude-plugin) | Hooks that block noisy or unrecoverable Bash habits, each an ast-grep rule with its own switch |
| [`papercuts-claude-plugin`](packages/papercuts-claude-plugin) | Logs small frictions to `PAPERCUTS.jsonl` as they happen; `/papercut` mines a whole session |
| [`prior-art-claude-plugin`](packages/prior-art-claude-plugin) | A skill to find and reuse an existing solution before writing one |
| [`why-claude-plugin`](packages/why-claude-plugin) | A skill that explains what drove an action, and proposes a fix to its source |
| [`performance-optimizer-claude-plugin`](packages/performance-optimizer-claude-plugin) | A `/wsl-memory` pane, the reason each command was stopped, and task notices held while a session is idle. The pane and the reasons need scripts in `/usr/local/libexec` that [dotfiles](https://github.com/ariesclark/dotfiles) installs |
| [`renamer-claude-plugin`](packages/renamer-claude-plugin) | A skill that retitles the chat as its goals change |
| [`core-claude-plugin`](packages/core-claude-plugin) | Shell and jq helpers the hook plugins share through a symlink; nothing to install |

```sh
pnpm install && pnpm -r build && pnpm -r test
```

Built on Cloudflare's [`@cloudflare/codemode`](https://www.npmjs.com/package/@cloudflare/codemode),
running inside a local [`workerd`](https://github.com/cloudflare/workerd) isolate driven
by Miniflare, and [`@cloudflare/shell`](https://www.npmjs.com/package/@cloudflare/shell),
whose `state.*` stdlib runs on the host over an adapter for real disk. No Cloudflare
account, no network, entirely local.

## Docs

| | |
| --- | --- |
| [architecture.md](docs/architecture.md) | How one call travels, and what is ours versus Cloudflare's |
| [decisions.md](docs/decisions.md) | Why this shape, and every option tried and rejected |
| [gotchas.md](docs/gotchas.md) | Hard-won facts, each verified by running it |
| [setup.md](docs/setup.md) | Host wiring that lives outside this repo, and the single point of failure |
| [roadmap.md](docs/roadmap.md) | What is next, with the work sized |
| [resources.md](docs/resources.md) | Prior art and upstream, pinned to what runs |

**Start with [setup.md](docs/setup.md)** if you are picking this up cold: most of
what makes it work is Claude Code configuration, not code in this repo.
