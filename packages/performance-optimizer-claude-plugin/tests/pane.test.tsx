import { expect, test } from 'claude-code/testing'

import type { Node, Report } from '../types'

const PANE = {
  plugin: 'performance-optimizer',
  component: 'Pane',
  requestId: 'wsl-memory',
  props: {
    title: 'WSL memory',
    isFocused: false,
    bodyColumns: 60,
    placement: 'dock',
    scroll: { offset: 0, bodyRows: 40 },
    view: {},
  },
} as const

const GB = 2 ** 30
const node = (name: string, current: number, extra: Partial<Node> = {}): Node => ({
  name,
  label: null,
  current,
  high: null,
  max: null,
  low: null,
  swap: 0,
  waiting: 0,
  tasks: 1,
  children: [],
  commands: [],
  ...extra,
})

const REPORT: Report = {
  memory: { total: 16 * GB, available: 4 * GB },
  swap: { total: 12 * GB, free: 6 * GB, zram: { stored: 4 * GB, compressed: 1 * GB } },
  waiting: { avg10: 7, avg60: 4 },
  home: '/home/aries',
  tree: [
    node('non-systemd', 8 * GB),
    node('user.slice', 4 * GB, {
      children: [
        node('user-1000.slice', 4 * GB, {
          label: 'aries',
          children: [
            node('user@1000.service', 4 * GB, {
              label: 'aries',
              children: [
                node('claude.slice', 4 * GB, {
                  high: 8 * GB,
                  children: [
                    node('claude-a1.slice', 4 * GB, {
                      label: 'Spike OpenTofu',
                      high: 4 * GB,
                      waiting: 7,
                      commands: [
                        {
                          unit: 'run-p7-i8.scope',
                          current: 3 * GB,
                          age: 2 * 3600 + 5 * 60,
                          // claude-shell-prefix's shell runs `go build … | (tail -20)`: go and a subshell, which
                          // runs tail.
                          processes: [
                            { pid: 8, ppid: 1, rss: GB / 64, program: 'claude-command', args: ['-c', 'go build …'] },
                            {
                              pid: 9,
                              ppid: 8,
                              rss: 3 * GB,
                              program: 'go',
                              args: ['build', '/home/aries/.cache/pnpm/dlx/603d64e1a79548491a1296a9db38ea61/mwzrptt9-jszb/node_modules/.bin/vite'],
                            },
                            { pid: 11, ppid: 8, rss: GB / 64, program: 'bash', args: ['-c', 'the pipeline'] },
                            { pid: 10, ppid: 11, rss: GB / 8, program: 'tail', args: ['-20'] },
                          ],
                        },
                      ],
                    }),
                    node('claude-b2.slice', 4096, { label: 'Idle one', high: 4 * GB, tasks: 0 }),
                  ],
                }),
                node('vscode.slice', 0, { high: 4 * GB, low: GB, tasks: 0 }),
              ],
            }),
          ],
        }),
        node('user-999.slice', GB / 4, {
          label: 'dockerd',
          children: [node('user@999.service', GB / 4, { label: 'dockerd' })],
        }),
      ],
    }),
    node('system.slice', GB / 8, { children: [node('cron.service', 4096), node('dbus.service', 4096)] }),
  ],
  kills: [{ at: 0, unit: 'run-p1-i2.scope', title: 'Spike OpenTofu' }],
}

test('the report draws as nested groups on every surface: pass-through levels merged, idle ones folded, kills by session', async ($, on) => {
  // The engine and WSL, as the mod reaches them: the report script's output is the one fixed input.
  on('session.machine', () => ({ value: { sysname: 'Linux', release: '6.18', machine: 'x86_64', packageManagers: [] } }))
  on('process.run', () => ({ value: { exitCode: 0, stdout: JSON.stringify(REPORT), stderr: '' } }))
  on('ui.open', () => ({ value: { isPlaced: true } }))
  on('session.id', () => ({ value: 'not-a-listed-session' }))
  on('clock.now', () => ({ value: 0 }))
  await $.command.run({ command: 'wsl-memory', args: '' })

  for (const surface of ['terminal', 'desktop', 'vscode', 'mobile'] as const) {
    const ui = await $.ui.mount({ ...PANE, surface })
    await ui.drawn()
    const texts = (await ui.findAll({ type: 'Text' })).map(found => found.text)
    // user-1000.slice only passes its memory down to user@1000.service, so the two are one entry.
    expect(texts).toContain('user-1000.slice › user@1000.service')
    // A phone keeps a Progress as itself; every other surface draws it as Box and Text.
    if (surface !== 'mobile') expect(texts).toContain('aries 4.0 GB')
    // A command reads by its largest process, program first, home as ~, and its long argument cut in the middle to
    // the room left inside the four cards around it (Users, aries, Claude Code commands, the session).
    const line = texts.find(text => text.startsWith('go build ')) ?? ''
    expect(line.startsWith('go build ~/.cache/')).toBe(true)
    expect(line.endsWith('/.bin/vite')).toBe(true)
    expect(line).toContain('…')
    expect([...line].length).toBeLessThanOrEqual(60 - 4 * (surface === 'terminal' ? 4 : 2))
    expect(texts).toContain('3.0 GB · running 2 h 5 min')
    expect(texts).not.toContain('tail -20')
    const openers = (await ui.findAll({ type: 'Button' })).map(found => found.text)
    // The wrapping shell is not one of the command's processes.
    expect(openers).toEqual(['3 processes', '1 more', '2 more'])
    expect(texts).not.toContain(expect.stringMatching(/Idle one|run-p1-i2/))
    await ui.unmount()
  }
})

test('a command line that fits the pane is drawn whole', async ($, on) => {
  on('session.machine', () => ({ value: { sysname: 'Linux', release: '6.18', machine: 'x86_64', packageManagers: [] } }))
  on('process.run', () => ({ value: { exitCode: 0, stdout: JSON.stringify(REPORT), stderr: '' } }))
  on('ui.open', () => ({ value: { isPlaced: true } }))
  on('session.id', () => ({ value: 'not-a-listed-session' }))
  on('clock.now', () => ({ value: 0 }))
  await $.command.run({ command: 'wsl-memory', args: '' })

  const ui = await $.ui.mount({ ...PANE, surface: 'desktop', props: { ...PANE.props, bodyColumns: 200 } })
  const texts = (await ui.findAll({ type: 'Text' })).map(found => found.text)
  expect(texts).toContain(
    'go build ~/.cache/pnpm/dlx/603d64e1a79548491a1296a9db38ea61/mwzrptt9-jszb/node_modules/.bin/vite',
  )
  await ui.unmount()
})

test("a command's other processes and a parent's folded groups open on a press, and close again", async ($, on) => {
  on('session.machine', () => ({ value: { sysname: 'Linux', release: '6.18', machine: 'x86_64', packageManagers: [] } }))
  on('process.run', () => ({ value: { exitCode: 0, stdout: JSON.stringify(REPORT), stderr: '' } }))
  on('ui.open', () => ({ value: { isPlaced: true } }))
  on('session.id', () => ({ value: 'not-a-listed-session' }))
  on('clock.now', () => ({ value: 0 }))
  await $.command.run({ command: 'wsl-memory', args: '' })

  const ui = await $.ui.mount({ ...PANE, surface: 'desktop' })
  const texts = async () => (await ui.findAll({ type: 'Text' })).map(found => found.text)

  await ui.press({ key: 'processes:run-p7-i8.scope' })
  expect(await texts()).toContain('tail -20')
  expect(await texts()).not.toContain(expect.stringMatching(/claude-command/))
  // The opened tree takes the place of the command's heading, so its largest process is drawn once, not twice.
  expect((await texts()).filter(text => text.startsWith('go build '))).toHaveLength(1)
  // tail is drawn inside the subshell that started it, and not inside go, its subshell's sibling.
  type Drawn = string | { children?: Drawn[] }
  const textOf = (drawn: Drawn): string =>
    typeof drawn === 'string' ? drawn : (drawn.children ?? []).map(textOf).join('')
  const boxes = await ui.findAll({ type: 'Box' })
  // The last row a process's line opens: the go line also heads the whole command, above its tree.
  const rowOf = (line: string) => boxes.findLast(box => box.children.some(child => textOf(child as Drawn) === line))
  expect(textOf(rowOf('bash -c the pipeline') as Drawn)).toContain('tail -20')
  const goLine = (await texts()).findLast(text => text.startsWith('go build ')) ?? ''
  expect(textOf(rowOf(goLine) as Drawn)).not.toContain('tail -20')
  await ui.press({ key: '/user.slice/user-1000.slice/user@1000.service/claude.slice/more' })
  expect(await texts()).toContain('Idle one 0.0 GB of 4.0 GB')

  await ui.press({ key: 'processes:run-p7-i8.scope' })
  expect(await texts()).not.toContain('tail -20')
  await ui.unmount()
})
