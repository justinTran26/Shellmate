/** Runs inside Claude Code's own test kit: claude plugin test . (see CONTRIBUTING.md). */
import { describe, expect, test } from 'claude-code/testing'

import { homeOf } from '../src/mates.js'
import { BAND, BO, HERE, LOOK, START, THERE, card, engine, pictures } from './testkit'

describe('later sessions', () => {
  /** A new chat, with these mates made in earlier ones. */
  const open = async ($: any, on: any, store: Record<string, unknown>, chat = { id: HERE }) => {
    const { clock, kept } = engine(on, { store, chat }), start = async () => { await $.session.start(START); await clock.settle() }
    await start()

    return { clock, kept, start, ui: await $.ui.mount({ ...BAND, surface: 'desktop' }) }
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

  for (const steps of [['yes'], ['always'], ['other', 'bring:bo']]) {
    test(`bring him as he looks now, not as he did when you were asked (${steps.join(', ')})`, async ($, on) => {
      // Asked about Bo; or about Zed, with Bo among the others.
      const rest = steps.length > 1 ? [ZED] : [], { ui, kept } = await open($, on, { mates: [BO, ...rest] }), look = { ...LOOK, name: 'Bobby', color: 'mint' }
      const last = steps.at(-1)!
      for (const key of steps.slice(0, -1)) await ui.press({ key })
      kept['mates'] = [{ ...BO, look }, ...rest]   // changed in another chat, with the question still up here
      await ui.press({ key: last })
      expect((kept['mates'] as { id: string }[]).find(one => one.id === 'bo')).toMatchObject({ look })
      expect(await ui.find({ type: 'Text', text: /^Bobby/ })).toBeDefined()
      await ui.unmount()
    })
  }

  test('the question, and the list of others, show a mate as he looks now', async ($, on) => {
    const { clock, kept } = engine(on, { store: { mates: [ZED, BO] } })
    await $.session.start(START)
    await clock.settle()
    const ui = await $.ui.mount({ ...BAND, surface: 'desktop' }), picture = async () => (await ui.find({ type: 'Svg' }))?.props.source
    const before = await picture()
    kept['mates'] = [ZED, { ...BO, look: { ...LOOK, name: 'Bobby', color: 'mint' } }]   // changed in another chat
    await clock.advance(1500)
    expect(await ui.find({ type: 'Text', text: /Bring Bobby into this chat/ })).toBeDefined()
    expect((await ui.find({ key: 'yes' }))?.props).toMatchObject({ label: 'Bring Bobby' })
    expect(await picture()).not.toBe(before)

    await ui.press({ key: 'other' })
    kept['mates'] = [{ ...ZED, look: { ...ZED.look, name: 'Zoe' } }, { ...BO, look: { ...LOOK, name: 'Bobby' } }]
    await clock.advance(1500)
    expect((await ui.find({ key: 'bring:zed' }))?.props).toMatchObject({ label: 'Bring Zoe' })
    await ui.unmount()
  })

  test('the question is not drawn again while nothing about him changes', async ($, on) => {
    const { clock, kept } = engine(on, { store: { mates: [BO] } })
    let changes = 0
    on('state.set', (_, e, next) => { changes += 1; return next(e) })
    await $.session.start(START)
    await clock.settle()
    const ui = await $.ui.mount({ ...BAND, surface: 'desktop' }), before = changes
    expect(before).toBeGreaterThan(0)
    kept['mates'] = [{ ...BO, homes: ['elsewhere'] }]   // he went to another project: nothing to see
    await clock.advance(5000)
    expect(changes).toBe(before)
    await ui.unmount()
  })

  test('what you said in another chat goes for a question that is still up here', async ($, on) => {
    const { ui, clock, kept } = await open($, on, { mates: [BO] })
    expect(await ui.find({ key: 'yes' })).toBeDefined()
    kept['when'] = 'always'   // "Always bring him", pressed in another chat
    await clock.advance(1000)
    expect(await ui.find({ key: 'yes' })).toBeUndefined()
    expect(await ui.find({ key: 'menu' })).toBeDefined()
    await ui.unmount()
  })

  test('the list of the others stays until you choose or close it too, and goes when Shellmate is turned off', async ($, on) => {
    on('classic.UserPromptSubmit', () => ({}))
    const { ui, clock, kept } = await open($, on, { mates: [BO, ZED] })
    await ui.press({ key: 'other' })
    expect(await ui.find({ key: 'bring:bo' })).toBeDefined()
    await $.classic.UserPromptSubmit({ prompt: 'hello' })
    await $.classic.UserPromptSubmit({ prompt: 'and another thing' })
    expect(await ui.find({ key: 'bring:bo' })).toBeDefined()
    kept['when'] = 'never'   // turned off in another chat
    await clock.advance(1000)
    expect(await ui.find({ type: 'Button' })).toBeUndefined()
    await ui.unmount()
  })

  test('the mates to choose from are all as wide, whatever their names, and as many as fill the line beside the X', async ($, on) => {
    const names = ['Al', 'Maximilianus', 'Zed', 'Kit', 'Gus', 'Ada', 'Mo', 'Pip', 'Bit', 'Lou', 'Ivy', 'Sam'], mates = names.map((name, i) => ({ ...BO, id: 'm' + i, look: { ...LOOK, name } }))
    const { ui, start } = await open($, on, { mates })
    await ui.unmount()
    for (const [bodyColumns, count] of [[59, 5], [78, 7], [123, 11]] as const) {
      await start()
      const narrow = await $.ui.mount({ ...BAND, props: { ...BAND.props, bodyColumns }, surface: 'desktop' })
      await narrow.press({ key: 'other' })
      const cards = (await narrow.findAll({ type: 'Button' })).filter(button => /^bring:/.test(String(button.props['key'])))
      expect(cards).toHaveLength(count)
      expect(new Set(cards.map(one => (one.children?.[0] as { props: { width: number } }).props.width)).size).toBe(1)
      expect(Boolean(await narrow.find({ key: 'more' }))).toBe(count < 11)   // the one you were asked about is not among them
      await narrow.unmount()
    }
  })

  test('"Someone else" offers the others, not the one you were just asked about', async ($, on) => {
    const { ui } = await open($, on, { mates: [BO, ZED] })   // asked about Zed, the latest
    await ui.press({ key: 'other' })
    expect(await ui.find({ key: 'bring:bo' })).toBeDefined()
    expect(await ui.find({ key: 'bring:zed' })).toBeUndefined()
    await ui.press({ key: 'keep' })   // back to the question
    expect(await ui.find({ key: 'yes' })).toBeDefined()
    await ui.unmount()
  })

  /** Zed, at work in another chat. */
  const atWork = card('Zed', { mate: 'zed', title: 'Fix the till' })

  test('a mate who is at work in another chat can be brought here, and leaves that one', async ($, on) => {
    const { ui, clock, kept } = await open($, on, { mates: [BO, ZED], 'out:a': atWork })
    expect(await ui.find({ type: 'Text', text: /Bring Bo into this chat/ })).toBeDefined()   // Zed was seen later, but Bo is free
    await ui.press({ key: 'other' })
    expect(await ui.find({ type: 'Text', text: /^Working$/ })).toBeDefined()
    expect((await ui.find({ key: 'bring:zed' }))?.props).toMatchObject({ label: 'Bring Zed. He is working in another chat, and will leave it' })
    await clock.advance(5000)
    await ui.press({ key: 'bring:zed' })
    await clock.advance(1500)
    expect(await ui.find({ key: 'menu' })).toBeDefined()
    expect(await pictures(ui)).toHaveLength(1)   // he is here, and not there any more
    expect(kept['out:me']).toMatchObject({ mate: 'zed', used: 5000 })
    await ui.unmount()
  })

  test('the question says so when the only mate you have would have to leave his work', async ($, on) => {
    const { ui, clock, kept } = await open($, on, { mates: [ZED], 'out:a': atWork })
    expect(await ui.find({ type: 'Text', text: /will leave it to come here/ })).toBeDefined()
    delete kept['out:a']
    await clock.advance(1500)
    expect(await ui.find({ type: 'Text', text: /act out what Claude is doing/ })).toBeDefined()
    await ui.unmount()
  })

  test('where he may always come, a free mate comes, and one at work is not taken away until you write here', async ($, on) => {
    on('classic.UserPromptSubmit', () => ({}))
    const { ui, clock, kept, start } = await open($, on, { when: 'always', mates: [BO, ZED], 'out:a': atWork })
    expect(await ui.find({ type: 'Text', text: /^Bo$/ })).toBeDefined()
    await ui.unmount()

    kept['mates'] = [ZED]
    await start()
    const again = await $.ui.mount({ ...BAND, surface: 'desktop' })
    await clock.advance(1500)
    expect(await again.find({ key: 'menu' })).toBeUndefined()
    expect(await again.find({ type: 'Text', text: /Fix the till/ })).toBeDefined()
    await $.classic.UserPromptSubmit({ prompt: 'hello' })
    await clock.advance(1500)
    expect(await again.find({ key: 'menu' })).toBeDefined()
    expect(await again.find({ type: 'Text', text: /Fix the till/ })).toBeUndefined()
    await again.unmount()
  })

  test('"Someone else" with nobody else to offer is the designer, and Back is the question again', async ($, on) => {
    const { ui } = await open($, on, { mates: [BO] })
    await ui.press({ key: 'other' })
    expect(await ui.find({ key: 'done' })).toBeDefined()
    await ui.press({ key: 'back' })
    expect(await ui.find({ key: 'yes' })).toBeDefined()
    await ui.unmount()
  })

  test('where he may always come, your first comes by himself once he is designed in another chat, with no question first', async ($, on) => {
    const { ui, clock, kept } = await open($, on, { when: 'always' })
    expect(await ui.find({ key: 'design' })).toBeDefined()
    kept['mates'] = [BO]
    await clock.advance(1000)
    expect(await ui.find({ key: 'yes' })).toBeUndefined()
    expect(await ui.find({ key: 'menu' })).toBeDefined()
    await ui.unmount()
  })

  test('take no for an answer in this chat', async ($, on) => {
    const { ui, start } = await open($, on, { mates: [BO] })
    await ui.press({ key: 'close' })
    await start()
    expect(await ui.find({ type: 'Svg' })).toBeUndefined()
    await ui.unmount()
  })

  for (const said of ['close', 'yes'] as const) test(`a chat that began as a copy of another asks for itself, though you said ${said} there`, async ($, on) => {
    const chat = { id: HERE }, { ui, start } = await open($, on, { mates: [BO] }, chat)
    await ui.press({ key: said })
    await start()
    expect(await ui.find({ key: 'yes' })).toBeUndefined()   // the same chat, opened again: you have answered
    chat.id = THERE
    await start()
    expect(await ui.find({ type: 'Text', text: 'Bring Bo into this chat?' })).toBeDefined()
    await ui.press({ key: 'close' })
    await start()
    expect(await ui.find({ key: 'yes' })).toBeUndefined()   // and what you say here goes for this one
    await ui.unmount()
  })

  test('ask again where an older version was told no, which left the others there without yours', async ($, on) => {
    on('state.set', (_, e, next) => {
      const kept = e.value as { value?: unknown }

      return next(e.key === 'choice' && kept.value === 'closed' ? { ...e, value: { ...kept, value: 'no' } as never } : e)
    })
    const { ui, start } = await open($, on, { mates: [BO] })
    await ui.press({ key: 'close' })
    expect(await ui.find({ type: 'Button' })).toBeUndefined()
    await start()
    expect(await ui.find({ key: 'yes' })).toBeDefined()
    await ui.unmount()
  })

  test('a copy asks for itself also where the app has no name for a chat', async ($, on) => {
    const chat = { id: '', session: 'me' }, { clock } = engine(on, { store: { mates: [BO] }, chat })
    const start = async () => { await $.session.start(START); await clock.settle() }
    await start()
    const ui = await $.ui.mount({ ...BAND, surface: 'desktop' })
    await ui.press({ key: 'close' })
    await start()
    expect(await ui.find({ key: 'yes' })).toBeUndefined()
    chat.session = 'copy'
    await start()
    expect(await ui.find({ key: 'yes' })).toBeDefined()
    await ui.unmount()
  })

  test('ask a moment later when another session has the store just as the chat begins', async ($, on) => {
    const trouble = { isStoreHeld: true }, { clock } = engine(on, { store: { mates: [BO] }, trouble })
    await $.session.start(START)
    await clock.advance(2500)
    const ui = await $.ui.mount({ ...BAND, surface: 'desktop' })
    expect(await ui.find({ key: 'yes' })).toBeUndefined()
    trouble.isStoreHeld = false
    await clock.advance(1500)
    expect(await ui.find({ key: 'yes' })).toBeDefined()
    await ui.unmount()
  })

  test('while Shellmate is off no chat asks, a new one or a copy', async ($, on) => {
    const chat = { id: HERE }, { ui, start } = await open($, on, { when: 'never', mates: [BO] }, chat)
    expect(await ui.find({ key: 'yes' })).toBeUndefined()
    chat.id = THERE
    await start()
    expect(await ui.find({ key: 'yes' })).toBeUndefined()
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
