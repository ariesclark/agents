import type { Stop } from '../types'

/** Names a stop among the others, so Claude is told of each once. */
export const stopKey = (stop: Stop): string =>
  stop.cause === 'earlyoom' ? `${stop.cause}:${stop.pid}:${stop.at}` : `${stop.cause}:${stop.unit}`

const clockTime = (at: number) => new Date(at).toTimeString().slice(0, 8)

// A cgroup by its last part: "/user.slice/…/claude.slice" reads as "claude.slice".
const lastParts = (text: string) => text.replace(/\/\S*\//g, '')

// Whose limit the kernel's OOM killer acted at, by the cgroup it names: the command's own scope, the session's slice,
// or the slice of every session's commands.
function limitOf(stop: Extract<Stop, { cause: 'kernel' }>): string {
  if (stop.limit === stop.unit) return "the command's own memory limit"
  if (stop.limit.startsWith('claude-') && stop.limit.endsWith('.slice')) return "this session's commands' memory limit"
  if (stop.limit === 'claude.slice') return "the memory limit of all Claude Code sessions' commands"
  return `the memory limit of ${stop.limit}`
}

function sentence(stop: Stop): string {
  const at = clockTime(stop.at)
  switch (stop.cause) {
    case 'systemd-oomd':
      return (
        `At ${at}, systemd-oomd stopped the command in ${stop.unit} for ${lastParts(stop.reason)}. It stops the ` +
        `command using the most memory once Claude Code's commands stay under memory pressure for a minute.`
      )
    case 'kernel':
      return `At ${at}, the kernel's OOM killer stopped ${stop.process} (pid ${stop.pid}) in ${stop.unit}: it reached ${limitOf(stop)}.`
    case 'runtime':
      return (
        `At ${at}, the command in ${stop.unit} reached its maximum run time of ${stop.limit} and was stopped ` +
        `(RuntimeMaxSec, set by claude-shell-prefix). Start it again if it is still needed.`
      )
    case 'earlyoom':
      return (
        `At ${at}, earlyoom stopped ${stop.process} (pid ${stop.pid}, ${(stop.rss / 2 ** 30).toFixed(1)} GB) because ` +
        `WSL was nearly out of memory. earlyoom names no session, so it may have been another session's process.`
      )
  }
}

const ADVICE =
  'Before running it again, choose lighter work: fewer parallel jobs (such as cargo build -j 2), one build at a time, ' +
  'and stop dev servers and watchers that are no longer needed.'

/** What Claude reads about the stops: one line each, then what to do; none when there are none. */
export function stopsContext(stops: Stop[], lead: string): string | null {
  if (stops.length === 0) return null
  const isMemory = stops.some(stop => stop.cause !== 'runtime')
  return [lead, ...stops.map(stop => `- ${sentence(stop)}`), ...(isMemory ? [ADVICE] : [])].join('\n')
}
