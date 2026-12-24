import { atom, read, update } from 'claude-code'
import type { EngineInterface, Register } from 'claude-code'

import type { Node, Process, Report, Snapshot, Stop } from '../types'
import { enterHoldingIdleNotices } from './idle-notices'
import { stopKey, stopsContext } from './stops'

const PANE = 'wsl-memory'
const TITLE = 'WSL memory'
const REFRESH_MS = 10_000
// Written by the dotfiles (root/(eq .chezmoi.os `linux`)/usr/local/libexec/memory-report).
const REPORT = '/usr/local/libexec/memory-report'
// A wait above this share of the last 10 seconds, or a use above this share of a limit, is drawn as a warning.
const WAITING_WARNS = 5
const LIMIT_WARNS = 0.9
// Less than this rounds to 0.0 GB: a group holding less is folded into its parent's "more" line, and swap is left out.
const NOTABLE_BYTES = 64 * 2 ** 20
// A see-through grey, so a card inside a card comes out a step darker or lighter in either theme.
const CARD_FILL = 'rgba(128, 128, 128, 0.08)'

// Change the tag when the report's shape changes: it declines what an earlier version stored.
const snapshot = atom({ plugin: 'performance-optimizer', key: 'snapshot' } as const, { kind: 'loading' } as Snapshot, {
  shape: 'snapshot-2',
})

const expanded = atom({ plugin: 'performance-optimizer', key: 'expanded' } as const, [] as string[])

const toggle = ($: EngineInterface, key: string) =>
  update($, expanded, keys => (keys.includes(key) ? keys.filter(one => one !== key) : [...keys, key]))

// Written by the dotfiles (root/(eq .chezmoi.os `linux`)/usr/local/libexec/claude-command-stops).
const STOPS = '/usr/local/libexec/claude-command-stops'
// The stops Claude was told of, newest last, enough to outlast any window a later look covers.
const TOLD_KEPT = 200
// A background command has surely ended past the max age claude-shell-prefix gives it (wsl.claude.command.maxAge in
// root/.chezmoidata/system.yaml), so a task notice looks back no further than this.
const BACKGROUND_KEPT_MS = 9 * 3600 * 1000

const told = atom({ plugin: 'performance-optimizer', key: 'told' } as const, [] as string[])
const background = atom({ plugin: 'performance-optimizer', key: 'background' } as const, [] as number[])

// What stopped this session's commands since `since` that Claude has not been told of, marked told. Only a session
// running in WSL has commands claude-shell-prefix puts in a slice; any other has none.
async function untoldStops($: EngineInterface, since: number): Promise<Stop[]> {
  const machine = await $.session.machine()
  if (machine.sysname !== 'Linux') return []
  const session = (await $.session.id()).replaceAll('-', '')
  const ran = await $.process.run([STOPS, session, String(Math.floor(since / 1000))], { timeoutMs: 5000 })
  if (ran.exitCode !== 0) {
    throw new Error(ran.stderr.trim() || `${STOPS} exited with ${ran.exitCode}`)
  }
  const known = new Set(await read($, told))
  const stops = (JSON.parse(ran.stdout) as Stop[]).filter(stop => !known.has(stopKey(stop)))
  await update($, told, keys => [...keys, ...stops.map(stopKey)].slice(-TOLD_KEPT))
  return stops
}

// What Claude reads about the untold stops since `since`, under `lead`. A failed look leaves the command's result as it
// was and says why on screen, rather than failing the hook around a result that already arrived.
async function stopsSince($: EngineInterface, since: number, lead: string): Promise<string | null> {
  try {
    return stopsContext(await untoldStops($, since), lead)
  } catch (error) {
    await $.ui.log(`Couldn't read what stopped this session's commands: ${String(error)}`)
    return null
  }
}

async function refresh($: EngineInterface): Promise<void> {
  const machine = await $.session.machine()
  const argv = machine.sysname === 'Windows_NT' ? ['wsl.exe', '--exec', REPORT] : [REPORT]
  const at = await $.clock.now()
  const next = await $.process
    .run(argv, { timeoutMs: 8000 })
    .then((ran): Snapshot => {
      if (ran.exitCode !== 0) {
        return { kind: 'failed', error: ran.stderr.trim() || `${REPORT} exited with ${ran.exitCode}`, at }
      }
      return { kind: 'read', report: JSON.parse(ran.stdout) as Report, at }
    })
    .catch((error: unknown): Snapshot => ({ kind: 'failed', error: String(error), at }))
  await update($, snapshot, () => next)
}

// Reads the report again while the pane is open, and does nothing while it is closed.
async function refreshIfOpen($: EngineInterface): Promise<void> {
  const panes = await $.ui.panes()
  if (panes.some(pane => pane.id === PANE)) {
    await refresh($)
  }
}

const gigabytes = (bytes: number) => `${(bytes / 2 ** 30).toFixed(1)} GB`
const percent = (share: number) => `${Math.round(share)}%`
const clockTime = (at: number) => new Date(at).toTimeString().slice(0, 5)
// Shortest an argument is cut to; past that, the line is cut at its end instead.
const ARGUMENT_MINIMUM = 12

// A command line's arguments fitted to `columns`, home written as ~: whole when the line fits, and otherwise the
// longest argument cut in the middle, then the next longest, a character at a time, until it fits. A cut keeps a third
// of what is left from the start and the rest from the end, which usually names it (a file, a package, a host).
function fitArguments(program: string, args: string[], home: string, columns: number): string[] {
  const homed = args.map(arg =>
    [...(arg === home ? '~' : arg.startsWith(`${home}/`) ? `~${arg.slice(home.length)}` : arg)],
  )
  const lengths = homed.map(characters => characters.length)
  const width = () => [...program].length + lengths.reduce((sum, length) => sum + 1 + length, 0)
  for (let over = width() - columns; over > 0; over -= 1) {
    const longest = lengths.reduce((best, length, index) => (length > (lengths[best] ?? 0) ? index : best), 0)
    if ((lengths[longest] ?? 0) <= ARGUMENT_MINIMUM) break
    lengths[longest]! -= 1
  }
  return homed.map((characters, index) => {
    const length = lengths[index]!
    if (length >= characters.length) return characters.join('')
    const head = Math.floor((length - 1) / 3)
    return `${characters.slice(0, head).join('')}…${characters.slice(characters.length - (length - 1 - head)).join('')}`
  })
}

const duration = (seconds: number) => {
  const minutes = Math.floor(seconds / 60)
  const hours = Math.floor(minutes / 60)
  if (hours >= 24) return `${Math.floor(hours / 24)} d ${hours % 24} h`
  if (hours >= 1) return `${hours} h ${minutes % 60} min`
  return `${minutes} min`
}

// What the dotfiles made each of these for, by the unit names they gave them.
const PURPOSES: Record<string, string> = {
  'non-systemd': 'Claude Code and older sessions',
  'system.slice': 'System services',
  'user.slice': 'Users',
  'claude.slice': 'Claude Code commands',
  'vscode.slice': 'VS Code server',
  'docker.service': 'Docker',
}

// The name a row reads by, and the unit name beside it where that says something more.
const isSessionSlice = (name: string) => name.startsWith('claude-') && name.endsWith('.slice')

function names(node: Node, parent: Node | null): { name: string; unit: string | null } {
  if (isSessionSlice(node.name)) {
    return { name: node.label ?? node.name, unit: null }
  }
  if (node.name.startsWith('user@') || node.name.startsWith('user-')) {
    return { name: node.label ?? node.name, unit: node.name }
  }
  if (node.name === 'user.slice' && parent?.name.startsWith('user@') && parent.label === 'dockerd') {
    return { name: 'Docker containers', unit: node.name }
  }
  const purpose = PURPOSES[node.name]
  return purpose === undefined ? { name: node.name, unit: null } : { name: purpose, unit: node.name }
}

const isShown = (node: Node): boolean =>
  node.current >= NOTABLE_BYTES ||
  node.low !== null ||
  (node.high !== null && node.tasks > 0) ||
  node.children.some(isShown)

const isStrained = (node: Node): boolean =>
  node.waiting > WAITING_WARNS ||
  (node.high !== null && node.current / node.high > LIMIT_WARNS) ||
  (node.max !== null && node.current / node.max > LIMIT_WARNS)

// A wait counts in every group above the one that waits, so only the lowest strained group is marked: where the
// strain starts, not each group it passes through.
const isWhereStrainStarts = (node: Node): boolean =>
  isStrained(node) && !node.children.some(child => isShown(child) && isStrained(child))

// The figures beside a row: what it holds against its limit, what it keeps, then swap and waiting when there are any.
const figures = (node: Node) =>
  [
    node.high !== null
      ? `${gigabytes(node.current)} of ${gigabytes(node.high)}`
      : node.max !== null
        ? `${gigabytes(node.current)} of ${gigabytes(node.max)} max`
        : gigabytes(node.current),
    node.low !== null ? `keeps ${gigabytes(node.low)}` : null,
    node.swap >= NOTABLE_BYTES ? `swap ${gigabytes(node.swap)}` : null,
    node.waiting >= 1 ? `waiting ${percent(node.waiting)}` : null,
  ]
    .filter(part => part !== null)
    .join(' · ')

// The program name claude-shell-prefix gives the shell that runs a command; the pane draws what that shell started.
const WRAPPER = 'claude-command'

type ProcessTree = { process: Process; memory: number; children: ProcessTree[] }

// A command's processes as the tree their parents make, the wrapping shell left out for what it started. Each holds
// its own memory and its descendants', largest first.
function processTrees(processes: Process[]): ProcessTree[] {
  const pids = new Set(processes.map(process => process.pid))
  const grow = (process: Process): ProcessTree => {
    const children = processes.filter(child => child.ppid === process.pid).map(grow)
    return {
      process,
      memory: process.rss + children.reduce((sum, child) => sum + child.memory, 0),
      children: children.sort((a, b) => b.memory - a.memory),
    }
  }
  const unwrap = (tree: ProcessTree): ProcessTree[] => (tree.process.program === WRAPPER ? tree.children : [tree])
  return processes
    .filter(process => !pids.has(process.ppid))
    .map(grow)
    .flatMap(unwrap)
    .sort((a, b) => b.memory - a.memory)
}

const countProcesses = (trees: ProcessTree[]): number =>
  trees.reduce((sum, tree) => sum + 1 + countProcesses(tree.children), 0)

// One thing the pane draws for the tree. A group that only passes its memory down to a single group below it
// (user-1000.slice to user@1000.service) is one entry with both units, so the nesting shows only real splits.
// The groups too small to show by themselves are folded into one entry, which opens to show them; `key` names it
// among everything the person can open, by the path of the group it sits in.
type View =
  | { kind: 'group'; name: string; units: string[]; node: Node; isThisSession: boolean; children: View[] }
  | { kind: 'folded'; key: string; count: number; bytes: number; groups: View[] }

function views(nodes: Node[], parent: Node | null, path: string, thisSession: string): View[] {
  const group = (top: Node): View => {
    const chain = [{ node: top, parent }]
    for (;;) {
      const last = chain[chain.length - 1]!.node
      const below = last.children.filter(isShown)
      if (below.length !== 1 || below.length !== last.children.length) break
      chain.push({ node: below[0]!, parent: last })
    }
    const named = chain.map(link => names(link.node, link.parent))
    // The innermost name that says what the group is for: "aries" for user.slice › user-1000.slice, "Docker" for
    // app.slice › docker.service.
    const meaningful = named.findLast(one => one.unit !== null) ?? named[0]!
    const deepest = chain[chain.length - 1]!.node
    return {
      kind: 'group',
      name: meaningful.name,
      units: chain.map(link => link.node.name).filter(name => !isSessionSlice(name)),
      node: top,
      isThisSession: top.name === `claude-${thisSession}.slice`,
      children: views(deepest.children, deepest, `${path}/${chain.map(link => link.node.name).join('/')}`, thisSession),
    }
  }
  const shown = nodes.filter(isShown).map(group)
  const folded = nodes.filter(node => !isShown(node))
  if (folded.length === 0) return shown
  return [
    ...shown,
    {
      kind: 'folded',
      key: `${path}/more`,
      count: folded.length,
      bytes: folded.reduce((sum, one) => sum + one.current, 0),
      groups: folded.map(group),
    },
  ]
}

export const register: Register = on => {
  on('session.start', async ($, e, next) => {
    await $.command.register({ name: 'wsl-memory', description: "Show WSL's memory and who holds it in a pane" })
    $.clock.every(REFRESH_MS, () => void refreshIfOpen($))
    return next(e)
  })

  // A command that ends tells Claude what stopped it, if anything did. One moved to the background ends later, in a
  // task notice, so its start is kept for that notice to look back to. The look starts as the call is made, before
  // any wait for a person's approval, so it covers a little more than the command itself. Bash is a tool of the Linux
  // build, which a Windows build's types do not list, so it is matched by name.
  on('tool.call', async ($, e, next) => {
    if (String(e.tool) !== 'Bash') {
      return next(e)
    }
    const startedAt = await $.clock.now()
    const result = await next(e)
    if (result.result === undefined || result.isError) {
      return result
    }
    const output = result.result as { backgroundTaskId?: string }
    if (output.backgroundTaskId !== undefined) {
      await update($, background, starts => [...starts, startedAt])
      return result
    }
    const context = await stopsSince($, startedAt, "This command was stopped, by what WSL's journal says:")
    return context === null ? result : { ...result, context: [...(result.context ?? []), context] }
  })

  // A task notice first gets why its command was stopped, so a notice held while the session is idle is held with it.
  on('prompt.submit', async ($, e, next) => {
    if (e.origin.kind !== 'task-notification') {
      return enterHoldingIdleNotices($, e, next)
    }
    const now = await $.clock.now()
    const starts = await update($, background, all => all.filter(start => now - start < BACKGROUND_KEPT_MS))
    const context =
      starts.length === 0
        ? null
        : await stopsSince(
            $,
            Math.min(...starts),
            "Since this session's background commands started, WSL's journal says these of its commands were stopped:",
          )
    return enterHoldingIdleNotices($, context === null ? e : { ...e, context: [...(e.context ?? []), context] }, next)
  })

  on('command.run', { command: 'wsl-memory' }, async $ => {
    await $.ui.open({ id: PANE, title: TITLE })
    await refresh($)
    return { text: 'WSL memory pane opened.' }
  })

  on('ui.render', { component: 'Pane', requestId: PANE }, async ($, e) => {
    const { Box, Text, Progress, Button } = $.ui.resolve(e)
    const open = new Set(await read($, expanded))
    const current = await read($, snapshot)
    const thisSession = (await $.session.id()).replaceAll('-', '')

    if (current.kind === 'loading') {
      return <Text dimColor>Reading WSL's memory…</Text>
    }
    if (current.kind === 'failed') {
      return (
        <Box flexDirection="column">
          <Text color="error">Couldn't read WSL's memory at {clockTime(current.at)}:</Text>
          <Text>{current.error}</Text>
        </Box>
      )
    }

    const { report } = current
    const total = report.memory.total
    const used = total - report.memory.available
    const swapUsed = report.swap.total - report.swap.free
    const isWaiting = report.waiting.avg10 > WAITING_WARNS
    const waiting = `${percent(report.waiting.avg10)} of the last 10 s · ${percent(report.waiting.avg60)} of the minute`

    if (e.props.placement === 'widget') {
      return (
        <Text color={isWaiting ? 'warning' : undefined}>
          {gigabytes(used)} of {gigabytes(total)} · waiting {percent(report.waiting.avg10)}
        </Text>
      )
    }

    const heading = (text: string) => (
      <Text weight="semibold" size="heading">
        {text}
      </Text>
    )
    const line = (left: JSX.Element, right: string) => (
      <Box flexDirection="row" justifyContent="space-between" columnGap={2}>
        <Box flexShrink={1}>{left}</Box>
        <Text dimColor tabular>
          {right}
        </Text>
      </Box>
    )
    // A group that splits its memory further, or runs commands, is a card holding them; one that does neither is its
    // bar. Siblings take one shape: when any of them is a card, all are, so a bare bar never sits flush under a card
    // as if the card held it. Each bar runs to the group's own limit, or to the whole VM where it has none.
    const holdsMore = (view: View) =>
      view.kind === 'group' && (view.children.length > 0 || view.node.commands.length > 0)
    // The columns a line has: the pane's body, less what each card and each level of the process tree takes around it.
    const CARD_COLUMNS = e.surface === 'terminal' ? 4 : 2
    const PROCESS_INDENT = 2
    const drawAll = (siblings: View[], columns: number) => {
      const asCards = siblings.some(holdsMore)
      return siblings.map(view => draw(view, asCards, columns))
    }
    // What the person can open is a quiet button that names what it shows and turns into "hide" once open.
    const opener = (key: string, closed: string) => (
      <Box flexDirection="row">
        <Button key={key} plain dimColor onPress={() => toggle($, key)}>
          {open.has(key) ? 'Hide' : closed}
        </Button>
      </Box>
    )
    const commandLine = (program: string, args: string[], columns: number) => (
      <Text wrap="truncate">
        <Text weight="semibold">{program}</Text>
        <Text mono dimColor>
          {' '}
          {fitArguments(program, args, report.home, columns).join(' ')}
        </Text>
      </Text>
    )
    const draw = (view: View, asCard: boolean, outer: number): JSX.Element => {
      const columns = asCard ? outer - CARD_COLUMNS : outer
      if (view.kind === 'folded') {
        const size = view.bytes >= NOTABLE_BYTES ? `, ${gigabytes(view.bytes)}` : ''
        return (
          <Box flexDirection="column" gap={1}>
            {opener(view.key, `${view.count} more${size}`)}
            {open.has(view.key) && drawAll(view.groups, outer)}
          </Box>
        )
      }
      const { node } = view
      const isWarning = isWhereStrainStarts(node)
      const bar = (
        <Box flexDirection="column">
          <Progress
            label={`${view.name}${view.isThisSession ? ' (this session)' : ''}`}
            value={node.current}
            max={node.high ?? node.max ?? total}
            valueText={figures(node)}
            color={isWarning ? 'warning' : undefined}
          />
          {view.units.length > 0 && (
            <Text dimColor size="caption" wrap="truncate">
              {view.units.join(' › ')}
            </Text>
          )}
        </Box>
      )
      // A command reads by the process that holds the most with what it started; its processes open as their tree in
      // that line's place, each indented under the one that started it.
      const drawProcesses = (trees: ProcessTree[], outer: number): JSX.Element => (
        <Box flexDirection="column" paddingLeft={PROCESS_INDENT}>
          {trees.map(tree => (
            <Box flexDirection="column">
              {commandLine(tree.process.program, tree.process.args, outer - PROCESS_INDENT)}
              <Text dimColor size="caption">
                {gigabytes(tree.process.rss)} · pid {tree.process.pid}
              </Text>
              {tree.children.length > 0 && drawProcesses(tree.children, outer - PROCESS_INDENT)}
            </Box>
          ))}
        </Box>
      )
      const commands = node.commands.map(command => {
        const trees = processTrees(command.processes)
        const lead = trees[0]?.process
        const count = countProcesses(trees)
        const key = `processes:${command.unit}`
        const isOpen = open.has(key)
        return (
          <Box flexDirection="column">
            {lead === undefined ? (
              <Text weight="semibold">{command.unit}</Text>
            ) : (
              !isOpen && commandLine(lead.program, lead.args, columns)
            )}
            <Text dimColor size="caption" wrap="truncate">
              {gigabytes(command.current)} · running {duration(command.age)}
            </Text>
            {count > 1 && opener(key, `${count} processes`)}
            {isOpen && drawProcesses(trees, columns)}
          </Box>
        )
      })
      if (!asCard) {
        return bar
      }
      // The terminal outlines a card; the other surfaces fill it faintly instead, each level a little deeper than the
      // one around it, since the desktop app draws no border.
      const card =
        e.surface === 'terminal'
          ? ({
              borderStyle: 'round',
              borderColor: isWarning ? 'warning' : undefined,
              borderDimColor: !isWarning,
              paddingX: 1,
            } as const)
          : ({ backgroundColor: CARD_FILL, padding: 1 } as const)
      return (
        <Box flexDirection="column" gap={1} {...card}>
          {bar}
          {commands}
          {drawAll(view.children, columns)}
        </Box>
      )
    }

    return (
      <Box flexDirection="column" gap={1}>
        <Box flexDirection="column" gap={1}>
          <Progress
            label="Memory"
            value={used}
            max={total}
            valueText={`${gigabytes(used)} of ${gigabytes(total)}`}
            color={report.memory.available / total < 0.1 ? 'error' : undefined}
          />
          <Progress
            label="Swap"
            value={swapUsed}
            max={report.swap.total}
            valueText={`${gigabytes(swapUsed)} of ${gigabytes(report.swap.total)}`}
          />
          <Box flexDirection="column">
            {line(<Text color={isWaiting ? 'warning' : undefined}>Waiting on memory</Text>, waiting)}
            {line(
              <Text>zram</Text>,
              `${gigabytes(report.swap.zram.stored)} kept in ${gigabytes(report.swap.zram.compressed)}`,
            )}
          </Box>
        </Box>

        <Box flexDirection="column" gap={1}>
          {heading('Who holds it')}
          {drawAll(views(report.tree, null, '', thisSession), e.props.bodyColumns)}
        </Box>

        <Box flexDirection="column" gap={1}>
          {heading('Stopped for memory in the last day')}
          {report.kills.length === 0 ? (
            <Text dimColor>Nothing.</Text>
          ) : (
            <Box flexDirection="column">
              {report.kills.map(kill => line(<Text wrap="truncate">{kill.title ?? kill.unit}</Text>, clockTime(kill.at)))}
            </Box>
          )}
        </Box>

        <Text dimColor size="caption">
          Read at {clockTime(current.at)}, every 10 s while open
        </Text>
      </Box>
    )
  })
}
