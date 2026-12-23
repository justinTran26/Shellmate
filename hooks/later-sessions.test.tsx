/** Runs inside Claude Code's own test kit: claude plugin test . (see CONTRIBUTING.md). */
import { describe, expect, test } from 'claude-code/testing'

import { homeOf } from '../src/mates.js'
import { BAND, BO, LOOK, START, engine } from './testkit'

describe('later sessions', () => {
  /** A new chat, with these mates made in earlier ones. */
  const open = async ($: any, on: any, store: Record<string, unknown>) => {
    const { clock, kept } = engine(on, { store }), start = async () => { await $.session.start(START); await clock.settle() }
    await start()

    return { kept, start, ui: await $.ui.mount({ ...BAND, surface: 'desktop' }) }
  }
  const ZED = { ...BO, id: 'zed', look: { ...LOOK, name: 'Zed' } }

  test('ask whether he may come, and one click brings him in for good', async ($, on) => {
    const { ui, kept, start } = await open($, on, { mates: [BO] })
    expect(await ui.find({ type: 'Text', text: /Bring Bo into this chat/ })).toBeDefined()
    expect(await ui.find({ key: 'menu' })).toBeUndefined()
    expect(kept['out:me']).toBeUndefined()   // nor do the other chats see him yet
    await ui.press({ key: 'yes' })
    expect(await ui.find({ key: 'menu' })).toBeDefined()
    expect(kept['mates']).toMatchObject([{ id: 'bo', homes: [homeOf('shop')] }])   // from now on this is his project
    await start()   // coming back to the chat: you have answered
    expect(await ui.find({ key: 'menu' })).toBeDefined()
    await ui.unmount()
  })

  test('ask about the mate of this project first, also one the version before made, and offer the others', async ($, on) => {
    const { ui } = await open($, on, { mates: [{ id: 'bo', home: homeOf('shop'), look: LOOK }, ZED] })
    expect(await ui.find({ type: 'Text', text: /Bring Bo into/ })).toBeDefined()
    await ui.press({ key: 'other' })
    await ui.press({ key: 'keep' })   // back to the question
    await ui.press({ key: 'other' })
    await ui.press({ key: 'bring:zed' })
    expect(await ui.find({ type: 'Text', text: /^Zed/ })).toBeDefined()
    await ui.unmount()
  })

  test('take no for an answer in this chat', async ($, on) => {
    const { ui, start } = await open($, on, { mates: [BO] })
    await ui.press({ key: 'no' })
    await start()
    expect(await ui.find({ type: 'Svg' })).toBeUndefined()
    await ui.unmount()
  })

  test('do not ask once he may always come', async ($, on) => {
    const { ui, kept } = await open($, on, { mates: [BO] })
    await ui.press({ key: 'always' })
    expect(await ui.find({ key: 'menu' })).toBeDefined()
    expect(kept['when']).toBe('always')
    await ui.unmount()
  })

  test('let him in at once where he may always come', async ($, on) => {
    const { ui } = await open($, on, { when: 'always', mates: [ZED, BO] })
    expect(await ui.find({ type: 'Text', text: /^Bo/ })).toBeDefined()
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
