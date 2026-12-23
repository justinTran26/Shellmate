/** Runs inside Claude Code's own test kit: claude plugin test . (see CONTRIBUTING.md). */
import { describe, expect, test } from 'claude-code/testing'

import { BAND, BO, START, card, engine } from './testkit'

describe('the mates', () => {
  test('of your other sessions stand beside yours, and leave when their session does', async ($, on) => {
    const { clock, kept } = engine(on, { store: { mates: [BO], 'out:a': card('Zed'), 'out:b': card('Fig', { since: 2 }, { needsYou: true, label: 'Needs you' }) } })
    await $.session.start(START)
    await clock.settle()
    const ui = await $.ui.mount({ ...BAND, surface: 'desktop' })
    await ui.press({ key: 'bring:bo' })
    expect(await ui.findAll({ type: 'Svg' })).toHaveLength(3)
    expect((await ui.find({ type: 'Text', text: /^Needs you$/ }))?.props).toMatchObject({ color: 'warning' })

    delete kept['out:a']
    await clock.advance(1000)
    expect(await ui.findAll({ type: 'Svg' })).toHaveLength(2)
    await clock.advance(60000)   // the other one's session stopped without a word
    expect(await ui.findAll({ type: 'Svg' })).toHaveLength(1)
    await ui.unmount()
  })

  test('yours acts out what the session does, and changes none of it', async ($, on) => {
    const { clock, kept } = engine(on, { store: { mates: [BO] } })
    on('classic.UserPromptSubmit', () => ({}))
    on('classic.SessionEnd', () => ({}))
    await $.session.start(START)
    await clock.settle()
    const ui = await $.ui.mount({ ...BAND, surface: 'desktop' })
    await $.classic.UserPromptSubmit({ prompt: 'hello' })
    await ui.press({ key: 'bring:bo' })   // in the middle of a turn: he joins in
    expect(await ui.find({ type: 'Text', text: /Thinking/ })).toBeDefined()

    expect((await $.tool.call({ tool: 'Bash', command: 'npm test' })).result).toEqual({ stdout: 'fine', stderr: '' })
    await $.classic.SessionEnd({ reason: 'other' })
    await clock.advance(20000)   // and he stays gone
    expect(kept['out:me']).toBeUndefined()
    await ui.unmount()
  })

  test('yours can be changed, swapped or sent home', async ($, on) => {
    const { clock, kept } = engine(on, { store: { mates: [BO] } })
    await $.session.start(START)
    await clock.settle()
    const ui = await $.ui.mount({ ...BAND, surface: 'desktop' })
    await ui.press({ key: 'bring:bo' })
    await ui.press({ key: 'menu' })
    await ui.press({ key: 'edit' })
    await ui.press({ key: 'part:color' })
    await ui.press({ key: 'color:mint' })
    await ui.press({ key: 'done' })
    expect(kept['mates']).toMatchObject([{ id: 'bo', look: { name: 'Bo', color: 'mint' } }])

    await ui.press({ key: 'menu' })
    await ui.press({ key: 'swap' })
    await ui.press({ key: 'keep' })
    await ui.press({ key: 'menu' })
    await ui.press({ key: 'hide' })
    expect(await ui.find({ type: 'Svg' })).toBeUndefined()
    expect(kept['out:me']).toBeUndefined()
    await ui.unmount()
  })

  test('every screen can be drawn on every surface', async ($, on) => {
    const { clock } = engine(on, { store: { mates: [BO], 'out:a': card('Zed') } })
    await $.session.start(START)
    await clock.settle()
    const all = await Promise.all((['desktop', 'vscode', 'mobile', 'terminal'] as const).map(surface => $.ui.mount({ ...BAND, surface })))
    const [ui] = all
    for (const part of [null, 'guy', 'color', 'eyes', 'hat']) {
      await ui!.press({ key: part ? `part:${part}` : 'design' })
      for (const one of all.slice(0, 3)) expect(await one.find({ key: 'done' })).toBeDefined()
    }
    await ui!.press({ key: 'done' })
    for (const one of all) { expect(await one.find({ type: 'Text' })).toBeDefined(); await one.unmount() }
  })
})
