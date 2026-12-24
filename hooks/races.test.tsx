/** Runs inside Claude Code's own test kit: claude plugin test . (see CONTRIBUTING.md). */
import { describe, expect, test } from 'claude-code/testing'

import { BAND, BO, LOOK, START, WELCOME, card, engine } from './testkit'

const ZED = { ...BO, id: 'zed', homes: [] as string[], look: { ...LOOK, name: 'Zed' } }

describe('when several things happen at once', () => {
  test('turning Shellmate off leaves every mate in the chat he is in', { timeoutMs: 20000 }, async ($, on) => {
    on('classic.UserPromptSubmit', () => ({}))
    let answers = 0
    on('state.set', (_, e, next) => { if (e.key === 'choice' && ++answers > 20) throw new Error('round and round'); return next(e) })
    const { clock, kept } = engine(on, { store: { mates: [ZED, BO] } })
    await clock.advance(5000)
    await $.session.start(START)
    await clock.settle()
    const ui = await $.ui.mount({ ...BAND, surface: 'desktop' })
    await ui.press({ key: 'yes' })
    await $.classic.UserPromptSubmit({ prompt: 'build it' })
    await clock.advance(3000)
    // Both are at work in other chats now, and this one is still at it without anybody.
    const there = (id: string, look: typeof LOOK) => card(look.name, { mate: id, look, used: clock.now(), at: clock.now(), link: 'local_' + id })
    Object.assign(kept, { 'out:a': there('bo', BO.look), 'out:b': there('zed', ZED.look), 'in:bo': 'local_bo', 'in:zed': 'local_zed' })
    await clock.advance(3000)
    const before = answers
    kept['when'] = 'never'
    await clock.advance(3000)
    expect([kept['in:bo'], kept['in:zed'], answers - before]).toEqual(['local_bo', 'local_zed', 0])
    await ui.unmount()
  })

  test('a cleared chat does not take itself for another one that he has gone to', { timeoutMs: 20000 }, async ($, on) => {
    const chat = { id: 'local_here', session: 'z-old' }, waved: number[] = []
    on('classic.SessionStart', () => ({}))
    on('classic.SessionEnd', () => ({}))
    const { clock } = engine(on, { store: WELCOME, chat })
    await $.session.start(START)
    await clock.settle()
    const ui = await $.ui.mount({ ...BAND, surface: 'desktop' })
    for (let at = 0; at < 1000; at += 250) {
      chat.session = 'z-old'
      await clock.advance(3000 + at)
      await $.classic.SessionEnd({ reason: 'clear' })
      chat.session = 'a-new'
      await $.classic.SessionStart({ source: 'clear' } as never)
      for (let i = 0; i < 10; i++) { await clock.advance(125); if (await ui.find({ type: 'Text', text: /Off to your other chat/ })) waved.push(at) }
      await clock.advance(3000 - at)
    }
    expect(waved).toEqual([])
    await ui.unmount()
  })

  test('whoever is on his way in when you close it does not come', async ($, on) => {
    let isComing = false
    const during = async (call: string) => { if (isComing && call === 'session.root') { isComing = false; await ui.press({ key: 'close' }) } }
    const { clock } = engine(on, { store: { mates: [BO] }, trouble: { during } })
    await $.session.start(START)
    await clock.settle()
    const ui = await $.ui.mount({ ...BAND, surface: 'desktop' })
    isComing = true
    await ui.press({ key: 'yes' })
    await clock.advance(3000)
    expect(await ui.find({ type: 'Button' })).toBeUndefined()
    await ui.unmount()
  })

  test('a new mate hatches once, also while another chat is holding the store', async ($, on) => {
    const trouble = { isStoreHeld: false, during: () => { if (kept['mates']) trouble.isStoreHeld = true } }, { clock, kept } = engine(on, { trouble })
    await $.session.start(START)
    await clock.settle()
    const ui = await $.ui.mount({ ...BAND, surface: 'desktop' })
    await ui.press({ key: 'design' })
    await ui.press({ key: 'done' })
    expect(await ui.find({ key: 'done' })).toBeUndefined()   // there is no button left to make his twin with
    expect(await ui.find({ key: 'menu' })).toBeDefined()
    trouble.during = () => {}
    trouble.isStoreHeld = false
    await clock.advance(3000)
    expect(kept['mates']).toHaveLength(1)
    expect(kept['out:me']).toBeDefined()   // and the others hear of him once it is free
    await ui.unmount()
  })

  test('a look you save is not undone by a list that was read before', async ($, on) => {
    let isReading = false
    const during = async (call: string) => { if (isReading && call === 'session.root') { isReading = false; await ui.press({ key: 'done' }) } }
    const { clock } = engine(on, { store: WELCOME, trouble: { during } })
    await $.session.start(START)
    await clock.advance(3000)
    const ui = await $.ui.mount({ ...BAND, surface: 'desktop' })
    await ui.press({ key: 'menu' })
    await ui.press({ key: 'edit' })
    await ui.input({ key: 'name', text: 'Bob', kind: 'change' })
    isReading = true
    for (let i = 0; i < 8; i++) {
      await clock.advance(250)
      if (!isReading) expect(await ui.find({ type: 'Text', text: /^Bob$/ })).toBeDefined()
    }
    expect(isReading).toBe(false)
    await ui.unmount()
  })
})
