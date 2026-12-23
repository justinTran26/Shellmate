/** Runs inside Claude Code's own test kit: claude plugin test . (see CONTRIBUTING.md). */
import { describe, expect, test } from 'claude-code/testing'

import { homeOf } from '../src/mates.js'
import { BAND, BO, LOOK, START, card, engine } from './testkit'

describe('later sessions', () => {
  test('bring your mate by themselves, with no question, whatever else he is doing', async ($, on) => {
    const { clock, kept } = engine(on, { store: { mates: [BO], 'out:other': card('bo') } })
    await $.session.start(START)
    await clock.settle()
    const ui = await $.ui.mount({ ...BAND, surface: 'desktop' })
    expect(await ui.find({ key: 'menu' })).toBeDefined()
    expect(kept['mates']).toMatchObject([{ id: 'bo', homes: [homeOf('shop')] }])   // from now on this is his project
    await ui.unmount()
  })

  test('bring the mate of this project first, also one the version before made', async ($, on) => {
    const { clock } = engine(on, { store: { mates: [{ id: 'bo', home: homeOf('shop'), look: LOOK }, { ...BO, id: 'zed', look: { ...LOOK, name: 'Zed' } }] } })
    await $.session.start(START)
    await clock.settle()
    const ui = await $.ui.mount({ ...BAND, surface: 'desktop' })
    expect(await ui.find({ type: 'Text', text: /^Bo/ })).toBeDefined()
    await ui.unmount()
  })

  test('leave you be in a chat you sent him home from', async ($, on) => {
    const { clock } = engine(on, { store: { mates: [BO] } })
    await $.session.start(START)
    await clock.settle()
    const ui = await $.ui.mount({ ...BAND, surface: 'desktop' })
    await ui.press({ key: 'menu' })
    await ui.press({ key: 'hide' })
    await $.session.start(START)
    await clock.settle()
    expect(await ui.find({ type: 'Svg' })).toBeUndefined()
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
