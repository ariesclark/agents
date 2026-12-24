import { expect, test } from 'claude-code/testing'

import type { Stop } from '../types'

test("a background command's notice held while the session is idle reaches Claude with the next prompt, with why the command was stopped", async ($, on) => {
  let now = 1_800_000_000_000
  const stops: Stop[] = [{ cause: 'runtime', at: now + 8 * 3600 * 1000, unit: 'run-p5-i6.scope', limit: '8h' }]
  on('session.machine', () => ({
    value: { sysname: 'Linux', release: '6.18', machine: 'x86_64', packageManagers: [], runtimes: [] },
  }))
  on('session.id', () => ({ value: 'a1b2' }))
  on('clock.now', () => ({ value: now }))
  on('process.run', () => ({
    value: { exitCode: 0, stdout: JSON.stringify(stops), stderr: '', isStdoutTruncated: false, isStderrTruncated: false },
  }))
  on('tool.run', { tool: 'Bash' }, () => ({
    result: { stdout: '', stderr: '', interrupted: false, backgroundTaskId: 'b1' },
  }))
  // The session, entering the prompt as it reached it.
  on('prompt.submit', (_$, e) => ({ text: e.text, context: e.context }))

  await $.prompt.submit({ text: 'start the dev server', wait: false, origin: { kind: 'composer' } })
  await $.tool.call({ tool: 'Bash', command: 'pnpm dev', run_in_background: true })
  now += 8 * 3600 * 1000
  const notice = await $.prompt.submit({
    text: '<task-notification>b1 killed</task-notification>',
    wait: false,
    origin: { kind: 'task-notification' },
  })
  expect(notice).toEqual({
    drop: 'Held a background task notice while this session is idle; it goes with your next message.',
  })

  const next = await $.prompt.submit({ text: 'back', wait: false, origin: { kind: 'composer' } })
  const context = ('context' in next ? (next.context ?? []) : []).join('\n')
  expect(context).toMatch(
    /^While this session was idle, these background task notices were held instead of starting a turn:\n\n<task-notification>b1 killed<\/task-notification>\n\nSince this session's background commands started, WSL's journal says these of its commands were stopped:\n- At \d\d:\d\d:\d\d, the command in run-p5-i6\.scope reached its maximum run time of 8h and was stopped/,
  )
})
