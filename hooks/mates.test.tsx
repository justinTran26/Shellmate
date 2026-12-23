/** Runs inside Claude Code's own test kit: claude plugin test . (see CONTRIBUTING.md). */
import { describe, expect, test } from 'claude-code/testing'

import { OTHERS_MAX, REST_MS } from '../src/mates.js'
import { BAND, BO, HERE, START, THERE, WELCOME, card, engine } from './testkit'

describe('the mates', () => {
  test('of your other sessions stand beside yours, and leave when their session does', async ($, on) => {
    const { clock, kept } = engine(on, { store: { ...WELCOME, 'out:a': card('Zed'), 'out:b': card('Fig', { since: 2 }, { needsYou: true, label: 'Needs you' }) } })
    await $.session.start(START)
    await clock.settle()
    const ui = await $.ui.mount({ ...BAND, surface: 'desktop' })
    expect(await ui.findAll({ type: 'Svg' })).toHaveLength(3)
    expect((await ui.find({ type: 'Text', text: /^Needs you$/ }))?.props).toMatchObject({ color: 'warning' })

    delete kept['out:a']
    await clock.advance(1000)
    expect(await ui.findAll({ type: 'Svg' })).toHaveLength(2)
    await clock.advance(60000)   // the other one's session stopped without a word
    expect(await ui.findAll({ type: 'Svg' })).toHaveLength(1)
    await ui.unmount()
  })

  test('a click on another one takes you to his chat, and opens nothing else', async ($, on) => {
    const { seen, clock, kept } = engine(on, { store: { ...WELCOME, 'out:a': card('Zed', { link: THERE, title: 'Fix the till' }), 'out:b': card('Fig', { since: 2, link: 'https://evil.example' }) } })
    await $.session.start(START)
    await clock.settle()
    const ui = await $.ui.mount({ ...BAND, surface: 'desktop' })
    expect(await ui.find({ type: 'Text', text: /Fix the till/ })).toBeDefined()
    expect(await ui.find({ key: 'go:b' })).toBeUndefined()   // there is no such chat
    await ui.press({ key: 'go:a' })
    expect(seen.ran).toEqual([['open', 'claude://code/continue?session=' + THERE]])
    expect(kept['out:me']).toMatchObject({ link: HERE })
    await ui.unmount()
  })

  test('of a thousand chats only those that matter are shown, and nobody has to tidy them', async ($, on) => {
    const lots = Object.fromEntries(Array.from({ length: 1000 }, (_, i) => ['out:' + i, card('Zed' + i, { since: i, quiet: 1 + i, project: 'chat ' + i }, { state: 'asleep', label: 'Done' })]))
    lots['out:500'] = card('Fig', { project: 'the urgent one' }, { needsYou: true, label: 'Needs you' })
    const { clock } = engine(on, { store: { ...WELCOME, ...lots } })
    await $.session.start(START)
    await clock.settle()
    const ui = await $.ui.mount({ ...BAND, props: { ...BAND.props, bodyColumns: 120 }, surface: 'desktop' })
    expect(await ui.findAll({ type: 'Svg' })).toHaveLength(1 + OTHERS_MAX)
    for (const text of [/the urgent one/, /chat 999/]) expect(await ui.find({ type: 'Text', text })).toBeDefined()
    expect(await ui.find({ type: 'Text', text: /chat 7$/ })).toBeUndefined()
    await ui.unmount()
  })

  test('yours goes when the chat has been quiet for long, here and in the others, and comes back when you use it', { timeoutMs: 30000 }, async ($, on) => {   // it lives through every tick of that time
    const { clock, kept } = engine(on, { store: { ...WELCOME } })
    on('classic.UserPromptSubmit', () => ({}))
    await $.session.start(START)
    await clock.settle()
    const ui = await $.ui.mount({ ...BAND, surface: 'desktop' })
    await clock.advance(REST_MS - 1000)
    expect(await ui.find({ key: 'menu' })).toBeDefined()
    await clock.advance(1500)
    expect(await ui.find({ type: 'Svg' })).toBeUndefined()
    expect(kept['out:me']).toBeUndefined()

    kept['out:a'] = { ...card('Zed'), at: clock.now() }   // another chat is at work: that is still worth seeing
    await clock.advance(1000)
    expect(await ui.findAll({ type: 'Svg' })).toHaveLength(1)

    await $.classic.UserPromptSubmit({ prompt: 'hello again' })
    await clock.advance(300)
    expect(await ui.find({ key: 'menu' })).toBeDefined()
    expect(kept['out:me']).toMatchObject({ quiet: 0 })
    await ui.unmount()
  })

  test('a look you change in another chat is changed here too', async ($, on) => {
    const { clock, kept } = engine(on, { store: { ...WELCOME } })
    await $.session.start(START)
    await clock.settle()
    const ui = await $.ui.mount({ ...BAND, surface: 'desktop' })
    kept['mates'] = [{ ...BO, look: { ...BO.look, name: 'Bobby' } }]
    await clock.advance(1500)
    expect(await ui.find({ type: 'Text', text: /Bobby/ })).toBeDefined()
    await ui.unmount()
  })

  test('yours acts out what the session does, and changes none of it', async ($, on) => {
    const { clock, kept } = engine(on, { store: { ...WELCOME } })
    on('classic.UserPromptSubmit', () => ({}))
    on('classic.SessionEnd', () => ({}))
    await $.classic.UserPromptSubmit({ prompt: 'hello' })
    await $.session.start(START)   // in the middle of a turn: he joins in
    await clock.settle()
    const ui = await $.ui.mount({ ...BAND, surface: 'desktop' })
    expect(await ui.find({ type: 'Text', text: /Thinking/ })).toBeDefined()

    expect((await $.tool.call({ tool: 'Bash', command: 'npm test' })).result).toEqual({ stdout: 'fine', stderr: '' })
    await $.classic.SessionEnd({ reason: 'other' })
    await clock.advance(20000)   // and he stays gone
    expect(kept['out:me']).toBeUndefined()
    await ui.unmount()
  })

  test('yours can be changed, swapped or sent home', async ($, on) => {
    const { clock, kept } = engine(on, { store: { ...WELCOME } })
    await $.session.start(START)
    await clock.settle()
    const ui = await $.ui.mount({ ...BAND, surface: 'desktop' })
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
    const { clock } = engine(on, { store: { ...WELCOME, 'out:a': card('Zed') } })
    await $.session.start(START)
    await clock.settle()
    const all = await Promise.all((['desktop', 'vscode', 'mobile', 'terminal'] as const).map(surface => $.ui.mount({ ...BAND, surface })))
    const [ui] = all
    await ui!.press({ key: 'menu' })
    for (const part of [null, 'guy', 'color', 'eyes', 'hat']) {
      await ui!.press({ key: part ? `part:${part}` : 'edit' })
      for (const one of all.slice(0, 3)) expect(await one.find({ key: 'done' })).toBeDefined()
    }
    await ui!.press({ key: 'back' })
    await ui!.press({ key: 'menu' })
    await ui!.press({ key: 'swap' })
    for (const one of all.slice(0, 3)) expect(await one.find({ key: 'keep' })).toBeDefined()
    await ui!.press({ key: 'keep' })
    for (const one of all) { expect(await one.find({ type: 'Text' })).toBeDefined(); await one.unmount() }
  })
})
