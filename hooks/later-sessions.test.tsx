/** Runs inside Claude Code's own test kit: claude plugin test . (see CONTRIBUTING.md). */
import { describe, expect, test } from 'claude-code/testing'

import { BAND, BO, LOOK, START, card, engine } from './testkit'

describe('later sessions', () => {
  test('offer the mates you made, but not one who is out already', async ($, on) => {
    const { clock } = engine(on, { store: { mates: [BO, { ...BO, id: 'zed', look: { ...LOOK, name: 'Zed' } }], 'out:other': card('zed') } })
    await $.session.start(START)
    await clock.settle()
    const ui = await $.ui.mount({ ...BAND, surface: 'desktop' })
    expect(await ui.find({ key: 'bring:zed' })).toBeUndefined()
    await ui.press({ key: 'bring:bo' })
    expect(await ui.find({ key: 'menu' })).toBeDefined()
    await ui.unmount()
  })

  test('"always" brings the mate of this project, and asks where there is none', async ($, on) => {
    const { clock } = engine(on, { store: { when: 'always', mates: [BO] } })
    await $.session.start(START)
    await clock.settle()
    const ui = await $.ui.mount({ ...BAND, surface: 'desktop' })
    await ui.press({ key: 'bring:bo' })   // from now on this is his project
    await $.session.start(START)
    await clock.settle()
    expect(await ui.find({ key: 'menu' })).toBeDefined()
    await ui.unmount()
  })

  test('nobody is asked in a terminal', async ($, on) => {
    const { clock } = engine(on, { surfaces: ['terminal'] })
    await $.session.start({ ...START, surface: 'terminal' })
    await clock.settle()
    const ui = await $.ui.mount({ ...BAND, surface: 'terminal' })
    expect(await ui.find({ type: 'Text', text: /Shellmate/ })).toBeUndefined()
    await ui.unmount()
  })
})
