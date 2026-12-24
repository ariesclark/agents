/** What /usr/local/libexec/memory-report prints. Sizes are bytes; waits are percents of the last 10 seconds. */

/** A slice or service (or WSL's non-systemd group), with its limits as systemd set them: null for none. */
export type Node = {
  name: string
  label: string | null
  current: number
  high: number | null
  max: number | null
  low: number | null
  swap: number
  waiting: number
  tasks: number
  children: Node[]
  /** The commands a Claude Code session's slice runs, largest first; empty for every other group. */
  commands: Command[]
}

/**
 * One command a session runs: its scope, its memory, how long it has run in seconds, and every process in it with
 * its parent, oldest first. A process whose parent is not among them started the command; claude-shell-prefix's shell
 * is named `claude-command`.
 */
export type Command = {
  unit: string
  current: number
  age: number
  processes: Process[]
}

export type Process = {
  pid: number
  ppid: number
  rss: number
  /**
   * `program` is argv[0] without its folder (`node`, `go`) and `args` the arguments after it; when the process ended
   * mid-read, `program` is empty and `args` its whole command line as one.
   */
  program: string
  args: string[]
}

export type Report = {
  memory: { total: number; available: number }
  swap: { total: number; free: number; zram: { stored: number; compressed: number } }
  waiting: { avg10: number; avg60: number }
  /** The home folder of the user the report ran as, which the pane writes as `~` in command lines. */
  home: string
  tree: Node[]
  kills: { at: number; unit: string; title: string | null }[]
}

export type Snapshot =
  | { kind: 'loading' }
  | { kind: 'read'; report: Report; at: number }
  | { kind: 'failed'; error: string; at: number }

/**
 * What /usr/local/libexec/claude-command-stops prints for each command of a session stopped since a time: by
 * systemd-oomd, by the kernel's OOM killer at the cgroup `limit`, or at its RuntimeMaxSec (`limit` as systemd writes
 * it, "8h"); and each process of the user earlyoom stopped, in whichever session. `at` is in milliseconds.
 */
export type Stop =
  | { cause: 'systemd-oomd'; at: number; unit: string; reason: string }
  | { cause: 'kernel'; at: number; unit: string; process: string; pid: number; limit: string }
  | { cause: 'runtime'; at: number; unit: string; limit: string }
  | { cause: 'earlyoom'; at: number; process: string; pid: number; rss: number }

declare module 'claude-code' {
  interface PluginState {
    /**
     * `expanded` holds the keys of what the person opened: a command's processes, a parent's folded groups.
     * `told` holds the stops Claude has been told of, by `stopKey`, so each is told once; `background` the times the
     * session's background commands started, so a task notice can look back to them.
     * `lastPromptAt` is when the person last sent a prompt, and `held` the task notices held since the session went
     * idle, each with what was attached to it.
     */
    'performance-optimizer': {
      snapshot: Shaped<Snapshot>
      expanded: string[]
      told: string[]
      background: number[]
      lastPromptAt: number | null
      held: readonly string[]
    }
  }
}
