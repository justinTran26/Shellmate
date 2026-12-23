/** Runs inside Claude Code's own test kit: claude plugin test . (see CONTRIBUTING.md). */
import { describe, expect, test } from 'claude-code/testing'

import { BAND, START, engine } from './testkit'

const run = (args: string) => ({ command: 'shellmate', args, origin: { kind: 'composer' }, presentation: { isFullscreen: false, columns: 100 } }) as never

describe('/shellmate', () => {
  const say = async ($: { command: { run: (e: never) => Promise<unknown> } }, args: string) => (await $.command.run(run(args)) as { text: string }).text

  test('goes straight to the designer when you have no mates, and sends him home', async ($, on) => {
    const { clock } = engine(on, { store: { when: 'never' } })
    await $.session.start(START)
    await clock.settle()
    const ui = await $.ui.mount({ ...BAND, surface: 'desktop' })
    expect(await ui.find({ type: 'Svg' })).toBeUndefined()
    expect(await say($, '')).toMatch(/above the message box/)
    await ui.press({ key: 'done' })
    expect(await ui.find({ key: 'menu' })).toBeDefined()
    expect(await say($, 'hide')).toMatch(/gone home/)
    expect(await ui.find({ type: 'Svg' })).toBeUndefined()
    await ui.unmount()
  })

  test('does not guess at a word it does not know', async ($, on) => {
    engine(on)
    expect(await say($, 'dance')).toMatch(/does not know "dance"/)
  })
})
