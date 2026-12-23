/** Runs inside Claude Code's own test kit: claude plugin test . (see CONTRIBUTING.md). */
import type { RenderSurface } from 'claude-code'
import { describe, expect, test } from 'claude-code/testing'

import { EGG_MS } from '../src/svg.js'
import { BAND, BO, START, engine } from './testkit'

describe('the first time', () => {
  test('you are asked, you design him, and he hatches: no pane, no dialog', { timeoutMs: 15000 }, async ($, on) => {
    const { seen, clock, kept } = engine(on)
    await $.session.start(START)
    await clock.settle()
    const ui = await $.ui.mount({ ...BAND, surface: 'desktop' })
    expect(await ui.find({ type: 'Text', text: /Want a Shellmate/ })).toBeDefined()
    expect(await ui.find({ key: 'menu' })).toBeUndefined()   // nobody is made up for you

    await ui.press({ key: 'design' })
    await ui.press({ key: 'guy:cat' })
    await ui.press({ key: 'part:hat' })
    await ui.press({ key: 'hat:cowboy' })
    await ui.input({ key: 'name', text: 'Mochi', kind: 'change' })
    await ui.press({ key: 'done' })
    await clock.advance(250)

    expect(await ui.find({ type: 'Text', text: /Mochi/ })).toBeDefined()
    expect(kept['mates']).toMatchObject([{ look: { name: 'Mochi', guy: 'cat', hat: 'cowboy' } }])
    expect(kept['out:me']).toMatchObject({ project: 'shop', scene: { state: 'egg' } })   // the other chats see the egg too
    for (const out = Date.now() + EGG_MS; Date.now() < out;) await clock.settle()   // the pet himself goes by the real time, not by the test's clock
    await clock.advance(1000)
    expect(kept['out:me']).toMatchObject({ scene: { state: 'idle', variant: 'still' } })   // and out he comes, with nobody touching anything
    expect(seen).toMatchObject({ panes: 0, asked: 0 })
    await ui.unmount()
  })

  test('there is one Hatch, and it is above the choices, where it stays in sight', async ($, on) => {
    const { clock } = engine(on)
    await $.session.start(START)
    await clock.settle()
    for (const bodyColumns of [37, 56, 100]) {
      const ui = await $.ui.mount({ ...BAND, props: { ...BAND.props, bodyColumns }, surface: 'desktop' })
      if (await ui.find({ key: 'design' })) await ui.press({ key: 'design' })
      const keys = (await ui.findAll({ type: 'Button' })).map(button => String(button.props['key']))
      expect(keys.indexOf('done')).toBeGreaterThan(-1)
      expect(keys.indexOf('done')).toBeLessThan(keys.findIndex(key => key.startsWith('guy:')))
      expect((await ui.find({ type: 'Input' }))?.props['submitLabel']).toBeUndefined()
      await ui.unmount()
    }
  })

  test('two quick clicks on Hatch make one mate', async ($, on) => {
    const { clock, kept } = engine(on)
    await $.session.start(START)
    await clock.settle()
    const ui = await $.ui.mount({ ...BAND, surface: 'desktop' })
    await ui.press({ key: 'design' })
    await Promise.all([ui.press({ key: 'done' }), ui.press({ key: 'done' })])
    expect(kept['mates']).toHaveLength(1)
    expect(await ui.find({ key: 'menu' })).toBeDefined()
    await ui.unmount()
  })

  test('what you typed survives choosing something else', async ($, on) => {
    const { clock } = engine(on)
    await $.session.start(START)
    await clock.settle()
    const ui = await $.ui.mount({ ...BAND, surface: 'desktop' })
    await ui.press({ key: 'design' })
    await ui.input({ key: 'name', text: 'Mochi', kind: 'change' })
    await ui.press({ key: 'random' })
    expect((await ui.find({ key: 'name' }))?.props).toMatchObject({ value: 'Mochi' })
    await ui.unmount()
  })

  test('a first mate designed in another chat is the one you are asked about here', async ($, on) => {
    const { clock, kept } = engine(on)
    await $.session.start(START)
    await clock.settle()
    const ui = await $.ui.mount({ ...BAND, surface: 'desktop' })
    expect(await ui.find({ key: 'design' })).toBeDefined()
    kept['mates'] = [BO]
    await clock.advance(1000)
    expect(await ui.find({ type: 'Text', text: /Bring Bo into this chat/ })).toBeDefined()
    expect(await ui.find({ key: 'design' })).toBeUndefined()   // nothing steers you into making a second
    await ui.unmount()
  })

  test('the question steps aside when you go on working, and is not taken for a no', async ($, on) => {
    const { clock, kept } = engine(on)
    on('classic.UserPromptSubmit', () => ({}))
    await $.session.start(START)
    await clock.settle()
    const ui = await $.ui.mount({ ...BAND, surface: 'desktop' })
    await $.classic.UserPromptSubmit({ prompt: 'hello' })
    expect(await ui.find({ key: 'design' })).toBeDefined()   // you may only just have seen it
    await $.classic.UserPromptSubmit({ prompt: 'and another thing' })
    expect(await ui.find({ type: 'Svg' })).toBeUndefined()
    expect(kept['when']).toBeUndefined()
    await $.session.start(START)
    await clock.settle()
    expect(await ui.find({ key: 'design' })).toBeDefined()
    await ui.unmount()
  })

  for (const [key, when] of [['no', undefined], ['never', 'never']] as const) {
    test(`"${key}" leaves you be`, async ($, on) => {
      const { clock, kept } = engine(on)
      await $.session.start(START)
      await clock.settle()
      const ui = await $.ui.mount({ ...BAND, surface: 'desktop' })
      await ui.press({ key })
      expect(await ui.find({ type: 'Svg' })).toBeUndefined()
      expect(kept['when']).toBe(when)
      await $.session.start(START)   // coming back to the session
      await clock.settle()
      expect(await ui.find({ type: 'Svg' })).toBeUndefined()
      await ui.unmount()
    })
  }

  // A cloud chat runs on another computer: nothing is stored there yet, the app has no id for the chat, and it joins late.
  test('in a chat on another computer you are asked too, and can call for him and design him there', async ($, on) => {
    const surfaces: RenderSurface[] = [], { clock, kept } = engine(on, { surfaces, chat: { id: '' } })
    on('session.attach', (_, e) => ({ clientId: e.clientId }))
    await $.session.start({ ...START, surface: null } as never)
    await clock.settle()
    surfaces.push('desktop')
    await $.session.attach({ surface: 'desktop', clientId: 'app' } as never)
    await clock.settle()
    const ui = await $.ui.mount({ ...BAND, surface: 'desktop' })
    expect(await ui.find({ type: 'Text', text: /Want a Shellmate/ })).toBeDefined()

    await ui.press({ key: 'no' })
    expect(await ui.find({ key: 'design' })).toBeUndefined()
    await $.prompt.submit({ text: 'shellmate', origin: { kind: 'sdk' } } as never)
    await ui.press({ key: 'done' })
    expect(await ui.find({ key: 'menu' })).toBeDefined()
    expect(kept['mates']).toHaveLength(1)
    await ui.unmount()
  })
})
