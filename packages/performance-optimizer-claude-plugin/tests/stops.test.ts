import { expect, test } from 'claude-code/testing'

import type { Stop } from '../types'

const STOPS = '/usr/local/libexec/claude-command-stops'
// 2027-01-15T08:00:00Z, and half a second into it, so the window's start is seen rounded down to whole seconds.
const STARTED = 1_800_000_000_500

test('a stopped command tells Claude what stopped it, read for its session from when it started, and only once', async ($, on) => {
  const stops: Stop[] = [
    {
      cause: 'systemd-oomd',
      at: STARTED + 70_000,
      unit: 'run-p1-i2.scope',
      reason:
        'memory pressure for /user.slice/user-1000.slice/user@1000.service/claude.slice being 96.95% > 80.00% for > 1min with reclaim activity',
    },
    {
      cause: 'kernel',
      at: STARTED + 80_000,
      unit: 'run-p3-i4.scope',
      process: 'python3',
      pid: 8106,
      limit: 'claude-a1b2.slice',
    },
  ]
  const looked: string[][] = []
  on('session.machine', () => ({ value: { sysname: 'Linux', release: '6.18', machine: 'x86_64', packageManagers: [], runtimes: [] } }))
  on('session.id', () => ({ value: 'a1-b2' }))
  on('clock.now', () => ({ value: STARTED }))
  on('process.run', (_$, e) => {
    looked.push([...e.argv])
    return { value: { exitCode: 0, stdout: JSON.stringify(stops), stderr: '', isStdoutTruncated: false, isStderrTruncated: false } }
  })
  on('tool.run', { tool: 'Bash' }, () => ({ result: { stdout: '', stderr: 'Killed', interrupted: false } }))

  const first = await $.tool.call({ tool: 'Bash', command: 'go build ./...' })
  expect(looked).toEqual([[STOPS, 'a1b2', '1800000000']])
  const lines = (first.context ?? []).join('\n').split('\n')
  expect(lines[0]).toBe("This command was stopped, by what WSL's journal says:")
  expect(lines[1]).toMatch(
    /^- At \d\d:\d\d:\d\d, systemd-oomd stopped the command in run-p1-i2\.scope for memory pressure for claude\.slice being 96\.95% > 80\.00% for > 1min with reclaim activity\. It stops the command using the most memory once Claude Code's commands stay under memory pressure for a minute\.$/,
  )
  expect(lines[2]).toMatch(
    /^- At \d\d:\d\d:\d\d, the kernel's OOM killer stopped python3 \(pid 8106\) in run-p3-i4\.scope: it reached this session's commands' memory limit\.$/,
  )
  expect(lines[3]).toBe(
    'Before running it again, choose lighter work: fewer parallel jobs (such as cargo build -j 2), one build at a time, and stop dev servers and watchers that are no longer needed.',
  )
  expect(lines).toHaveLength(4)

  const second = await $.tool.call({ tool: 'Bash', command: 'go build ./...' })
  expect(second.context ?? []).toEqual([])
})

test("a background command's stop is told with the task notice, read from when the command started", async ($, on) => {
  let now = STARTED
  let stops: Stop[] = []
  const looked: string[][] = []
  on('session.machine', () => ({ value: { sysname: 'Linux', release: '6.18', machine: 'x86_64', packageManagers: [], runtimes: [] } }))
  on('session.id', () => ({ value: 'a1b2' }))
  on('clock.now', () => ({ value: now }))
  on('process.run', (_$, e) => {
    looked.push([...e.argv])
    return { value: { exitCode: 0, stdout: JSON.stringify(stops), stderr: '', isStdoutTruncated: false, isStderrTruncated: false } }
  })
  on('tool.run', { tool: 'Bash' }, () => ({
    result: { stdout: '', stderr: '', interrupted: false, backgroundTaskId: 'b1' },
  }))
  // The session, entering the prompt as it reached it.
  on('prompt.submit', (_$, e) => ({ text: e.text, context: e.context }))

  const started = await $.tool.call({ tool: 'Bash', command: 'pnpm dev', run_in_background: true })
  expect(started.context ?? []).toEqual([])
  expect(looked).toEqual([])

  now = STARTED + 8 * 3600 * 1000
  stops = [{ cause: 'runtime', at: now, unit: 'run-p5-i6.scope', limit: '8h' }]
  // Delivered into a running turn, so it is not held as one arriving while the session is idle would be.
  const notice = await $.prompt.submit({
    text: '<task-notification><task-id>b1</task-id><status>killed</status></task-notification>',
    wait: false,
    turnId: 't1',
    origin: { kind: 'task-notification' },
  })
  expect(looked).toEqual([[STOPS, 'a1b2', '1800000000']])
  const lines = ('context' in notice ? (notice.context ?? []) : []).join('\n').split('\n')
  expect(lines[0]).toBe(
    "Since this session's background commands started, WSL's journal says these of its commands were stopped:",
  )
  // A run time limit is no shortage of memory, so no advice on lighter work follows it.
  expect(lines[1]).toMatch(
    /^- At \d\d:\d\d:\d\d, the command in run-p5-i6\.scope reached its maximum run time of 8h and was stopped \(RuntimeMaxSec, set by claude-shell-prefix\)\. Start it again if it is still needed\.$/,
  )
  expect(lines).toHaveLength(2)
})
