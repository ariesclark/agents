import { atom, read, update } from 'claude-code'
import type { EngineInterface, PromptSubmitInput, PromptSubmitResult } from 'claude-code'

// A background task's notice that arrives while the session has sat this long without a prompt from the person is
// held instead of starting a turn: past the prompt cache's one-hour lifetime, that turn would reread the whole
// conversation on a cold cache for nobody.
const IDLE_MS = 60 * 60 * 1000

const lastPromptAt = atom({ plugin: 'performance-optimizer', key: 'lastPromptAt' } as const, null)
const held = atom({ plugin: 'performance-optimizer', key: 'held' } as const, [])

/**
 * Enters a prompt, holding a task notice that arrives while the session is idle and handing the held ones to the
 * person's next prompt. What was attached to a held notice (why its command was stopped) is held with it.
 */
export async function enterHoldingIdleNotices(
  $: EngineInterface,
  e: PromptSubmitInput,
  next: (e: PromptSubmitInput) => Promise<PromptSubmitResult>,
): Promise<PromptSubmitResult> {
  const now = await $.clock.now()

  if (e.origin.kind === 'composer' || e.origin.kind === 'bridge') {
    await update($, lastPromptAt, () => now)
    const notices = await read($, held)
    if (notices.length === 0) {
      return next(e)
    }
    await update($, held, () => [])
    const context = `While this session was idle, these background task notices were held instead of starting a turn:\n\n${notices.join('\n\n')}`
    return next({ ...e, context: [...(e.context ?? []), context] })
  }

  const isIdleNotice = e.origin.kind === 'task-notification' && e.turnId === undefined
  if (!isIdleNotice) {
    return next(e)
  }
  const since = await read($, lastPromptAt)
  if (since !== null && now - since < IDLE_MS) {
    return next(e)
  }
  await update($, held, notices => [...notices, [e.text, ...(e.context ?? [])].join('\n\n')])
  return { drop: 'Held a background task notice while this session is idle; it goes with your next message.' }
}
