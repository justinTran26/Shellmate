/** Runs inside Claude Code's own test kit: claude plugin test . (see CONTRIBUTING.md). */
import { describe, expect, test } from 'claude-code/testing'

import { BAND, START, WELCOME, card, engine } from './testkit'

const run = (args: string) => ({ command: 'shellmate', args, origin: { kind: 'composer' }, presentation: { isFullscreen: false, columns: 100 } }) as never

describe('/shellmate', () => {
  const say = async ($: { command: { run: (e: never) => Promise<unknown> } }, args: string) => (await $.command.run(run(args)) as { text: string }).text

  test('goes straight to the designer when you have no mates, turned off or not, and sends him home', async ($, on) => {
    const { clock, kept } = engine(on, { store: { when: 'never' } })
    await $.session.start(START)
    await clock.settle()
    const ui = await $.ui.mount({ ...BAND, surface: 'desktop' })
    expect(await ui.find({ type: 'Svg' })).toBeUndefined()
    expect(await say($, '')).toMatch(/above the message box/)
    await ui.press({ key: 'done' })
    expect(await ui.find({ key: 'menu' })).toBeDefined()
    expect(kept['when']).toBe('ask')   // you asked for him, so it is on again
    expect(await say($, 'hide')).toMatch(/left this chat/)
    expect(await ui.find({ type: 'Svg' })).toBeUndefined()
    await say($, '')   // and back, with nothing to choose
    expect(await ui.find({ key: 'menu' })).toBeDefined()
    await ui.unmount()
  })

  test('turns Shellmate off and on, here and in every other chat', async ($, on) => {
    const { clock, kept } = engine(on, { store: { ...WELCOME, 'out:a': card('Zed') } })
    await $.session.start(START)
    await clock.settle()
    const ui = await $.ui.mount({ ...BAND, surface: 'desktop' }), count = async () => (await ui.findAll({ type: 'Svg' })).length
    expect(await count()).toBe(2)
    for (const [no, yes] of [['off', 'on'], ['never', 'always']]) {
      await say($, no!)
      expect(await count()).toBe(0)
      expect(kept['out:me']).toBeUndefined()
      expect(await say($, yes!)).toMatch(/is on|by himself/)
      expect(await count()).toBe(2)
    }
    kept['when'] = 'never'   // turned off in another chat
    await clock.advance(1500)
    expect(await count()).toBe(0)
    kept['when'] = 'ask'
    await clock.advance(1500)
    expect(await count()).toBe(2)
    await ui.unmount()
  })

  test('does not guess at a word it does not know', async ($, on) => {
    engine(on)
    expect(await say($, 'dance')).toMatch(/does not know "dance"/)
  })
})
