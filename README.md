# agents

Aries Clark's Claude Code plugins, and the instructions every session starts from.

## The plugins

Instructions. What every session starts from, as a plugin, so turning it on for a claude.ai account brings it to
cloud sessions with nothing to set up. A machine that has its own `~/.claude/CLAUDE.md` keeps using that.

| | |
| --- | --- |
| [`instructions`](packages/instructions) | Loads [`instructions.md`](packages/instructions/instructions.md) at the start of each session and subagent |

Prompt suggestions. Pause while typing a prompt and a sharper version of it appears above the prompt box,
put into its domain's precise terms: a fork of the session names what its words point to, a fresh
completion streams the rewrite from that alone, drawn as a diff against your draft. Accept, or the up
arrow at the end of the draft, takes it. Each rewrite is saved, rated by what you send: taken
unchanged is good, edited is bad with your edit kept, so live use becomes the test set.

| | |
| --- | --- |
| [`prompt-suggestions`](packages/prompt-suggestions) | The Claude Code plugin: suggests on a half-second pause, Accept or the up arrow takes the suggestion; rewrites are saved under the plugin's data folder |

Writing. Rules for clear, concise text, for people and for agents, as a skill you run on a draft or an
output style that applies them to everything.

| | |
| --- | --- |
| [`writing`](packages/writing) | The Claude Code plugin: `/writing:writing` and the Writing output style |

Workflow and domain plugins. Hooks that steer the agent off habits that waste a session, and skills for
the work it gets wrong from memory.

| | |
| --- | --- |
| [`elixir-phoenix`](packages/elixir-phoenix) | Skills for idiomatic Elixir and Phoenix: conventions, OTP, Ecto, Oban, JSON APIs, authorization, security, observability, deployment and testing |
| [`fly`](packages/fly) | Fly.io operations: Prometheus and VictoriaLogs queries, commands on live machines over SSH, the production database |
| [`github`](packages/github) | Hooks that send GitHub page fetches to a local clone or `gh` |
| [`prior-art`](packages/prior-art) | A skill to find and reuse an existing solution before writing one |
| [`why`](packages/why) | A skill that explains what drove an action, and proposes a fix to its source |
| [`core`](packages/core) | Shell and jq helpers the hook plugins share through a symlink; nothing to install |

Experimental. Unfinished, or only useful with my own setup, so they have a marketplace of their own, which is
added by the link to its [file](.claude-plugin/experimental.json):

```sh
claude plugin marketplace add https://raw.githubusercontent.com/ariesclark/agents/main/.claude-plugin/experimental.json
```

| | |
| --- | --- |
| [`sandbox`](packages/sandbox) | Hooks that push every commit Claude makes to its own branch in the private `ariesclark/kralcseira` repository, and give a link to compare it |
| [`performance-optimizer`](packages/performance-optimizer) | A `/wsl-memory` pane, the reason each command was stopped, and task notices held while a session is idle. The pane and the reasons need scripts in `/usr/local/libexec` that [dotfiles](https://github.com/ariesclark/dotfiles) installs |

```sh
pnpm install && pnpm test
```

[gotchas.md](docs/gotchas.md) records what writing hooks modules taught.
