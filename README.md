# agents

Aries Clark's Claude Code plugins, and the instructions every session starts from.

## The plugins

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
pnpm install && pnpm test
```

[gotchas.md](docs/gotchas.md) records what writing hooks modules taught.
