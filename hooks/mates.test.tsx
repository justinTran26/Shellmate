/** Runs inside Claude Code's own test kit: claude plugin test . (see CONTRIBUTING.md). */
import { describe, expect, test } from 'claude-code/testing'

import { DETAIL_MAX } from '../src/labels.js'
import { OTHERS_MAX, REST_MS, ROOM } from '../src/mates.js'
import { HATCH_SHOW_MS } from '../src/svg.js'
import { BAND, BO, HERE, START, THERE, WELCOME, card, engine, pictures } from './testkit'

describe('the mates', () => {
  test('of your other sessions stand beside yours, and leave when their session does', async ($, on) => {
    const { clock, kept } = engine(on, { store: { ...WELCOME, 'out:a': card('Zed'), 'out:b': card('Fig', { since: 2 }, { needsYou: true, label: 'Needs you' }) } })
    await $.session.start(START)
    await clock.settle()
    const ui = await $.ui.mount({ ...BAND, surface: 'desktop' })
    expect(await pictures(ui)).toHaveLength(3)
    expect((await ui.find({ type: 'Text', text: /^Needs you$/ }))?.props).toMatchObject({ color: 'warning' })

    delete kept['out:a']
    await clock.advance(1000)
    expect(await pictures(ui)).toHaveLength(2)
    await clock.advance(60000)   // the other one's session stopped without a word
    expect(await pictures(ui)).toHaveLength(1)
    await ui.unmount()
  })

  test('a click on another one takes you to his chat, and opens nothing else', { timeoutMs: 15000 }, async ($, on) => {
    const { seen, clock, kept } = engine(on, { store: { ...WELCOME, 'out:a': card('Zed', { link: THERE, title: 'Fix the till' }), 'out:b': card('Fig', { since: 2, link: 'https://evil.example' }) } })
    await $.session.start(START)
    await clock.settle()
    const ui = await $.ui.mount({ ...BAND, surface: 'desktop' })
    expect(await ui.find({ type: 'Text', text: /Fix the till/ })).toBeDefined()
    expect(await ui.find({ key: 'go:b' })).toBeUndefined()   // there is no such chat
    // His picture is part of the button, which takes no other than a plain one; that one still moves.
    const inside = async (key: string) => JSON.stringify((await ui.find({ key }))?.children ?? '')
    expect(await inside('go:a')).toMatch(/"type":"Svg"/)
    expect(await inside('go:a')).toMatch(/<animate /)
    // Yours looks up when you point at him, once he is out of his egg, and so does one there is no way to.
    for (const out = Date.now() + HATCH_SHOW_MS + 100; Date.now() < out;) await clock.settle()   // he goes by the real time
    await clock.advance(250)
    for (const key of ['pet:mine', 'pet:b']) expect(await inside(key)).toMatch(/"display":"none"\},"hover":\{"display":"flex"\}/)
    expect(await inside('go:a')).not.toMatch(/"hover"/)
    await ui.press({ key: 'go:a' })
    expect(seen.ran).toEqual([['open', 'claude://code/continue?session=' + THERE]])
    expect(kept['out:me']).toMatchObject({ link: HERE })
    await ui.unmount()
  })

  test('stand by the name you gave a chat, also when you rename it and nothing is going on there', async ($, on) => {
    const named = (customTitle: string) => JSON.stringify({ type: 'custom-title', customTitle, sessionId: 'me' }) + '\n'
    const transcript = { text: 'x'.repeat(200000) + '\n' + named('New shop') }
    const { seen, clock, kept } = engine(on, { store: { ...WELCOME, 'out:a': card('Zed', { title: 'Fix the till', at: 0 }) }, transcript })
    await $.session.start(START)
    await clock.settle()
    const ui = await $.ui.mount({ ...BAND, surface: 'desktop' })
    expect(await ui.find({ type: 'Text', text: /^shop$/ })).toBeDefined()   // over yours: the project, until the chat has a name
    await clock.advance(2000)
    expect(kept['out:me']).toMatchObject({ title: 'New shop' })
    expect(await ui.find({ type: 'Text', text: /^New shop$/ })).toBeDefined()
    const { bytes } = seen
    expect(bytes).toBeLessThan(100000)   // the end of it, not all of it
    await clock.advance(5000)
    expect(seen.bytes).toBe(bytes)   // nothing was added, so there is nothing to read

    transcript.text += named('Till repairs')
    await clock.advance(2000)
    expect(kept['out:me']).toMatchObject({ title: 'Till repairs' })
    expect(await ui.find({ type: 'Text', text: /^Till repairs$/ })).toBeDefined()
    transcript.text += 'y'.repeat(100000) + '\n'   // so much at once that the name is out of sight
    await clock.advance(2000)
    expect(kept['out:me']).toMatchObject({ title: 'Till repairs' })

    // And the other way round: a chat that was renamed over there is called that here.
    expect(await ui.find({ type: 'Text', text: /Fix the till/ })).toBeDefined()
    kept['out:a'] = card('Zed', { title: 'Spring sale', at: clock.now() })
    await clock.advance(1000)
    expect(await ui.find({ type: 'Text', text: /Spring sale/ })).toBeDefined()
    expect(await ui.find({ type: 'Text', text: /Fix the till/ })).toBeUndefined()
    await ui.unmount()
  })

  test('of your other chats are there by name, and three of them fit beside yours', async ($, on) => {
    const { clock, kept } = engine(on, { store: { ...WELCOME, 'out:a': card('Zed', { link: THERE, title: 'Fix the till' }) } })
    await $.session.start(START)
    await clock.settle()
    const ui = await $.ui.mount({ ...BAND, props: { ...BAND.props, bodyColumns: 75 }, surface: 'desktop' })
    for (const text of [/^In other chats$/, /^Zed ·$/]) expect(await ui.find({ type: 'Text', text })).toBeDefined()
    expect((await ui.find({ key: 'go:a' }))?.props).toMatchObject({ label: 'Fix the till. Zed: Running the tests. Go to this chat' })
    expect((await ui.find({ key: 'menu' }))?.children).toMatchObject([{ type: 'Box' }])   // without one the app draws it over the line below
    for (const id of ['b', 'c']) kept['out:' + id] = card('Fig ' + id, { at: clock.now() })
    await clock.advance(1000)
    expect(await pictures(ui)).toHaveLength(4)
    expect(await ui.find({ type: 'Text', text: /more$/ })).toBeUndefined()
    await ui.unmount()
  })

  test('have room held for their pictures, so that nothing moves when the app has them ready', async ($, on) => {
    const { clock } = engine(on, { store: { ...WELCOME, mates: [{ ...BO, id: 'zed', look: { ...BO.look, name: 'Zed' } }, BO], 'out:a': card('Fig', { link: THERE }) } })
    await $.session.start(START)
    await clock.settle()
    const ui = await $.ui.mount({ ...BAND, surface: 'desktop' })
    /** How many pictures there are, and that each has a Box to itself, about as big as it is and never bigger. The one that lies over another needs none. */
    const held = async () => {
      const boxes = (await ui.findAll({ type: 'Box' })).filter(box => box.props['minHeight'])
      for (const { props, children } of boxes) {
        const picture = (children?.[0] as { props: Record<string, unknown> }).props, [, width, height] = /width="(\d+)" height="(\d+)"/.exec(String(picture['source'])) ?? []
        const lines = Number(picture['height'] ?? height) / 20, cells = Number(picture['width'] ?? width) / 9.27
        expect(Number(props['minHeight']) <= lines && Number(props['minHeight']) > lines * 0.95).toBe(true)
        expect(Number(props['minWidth']) <= cells && Number(props['minWidth']) > cells * 0.95).toBe(true)
      }
      expect(boxes).toHaveLength((await pictures(ui)).length)

      return boxes.length
    }
    expect(await held()).toBe(2)   // yours, and the other chat's
    await ui.press({ key: 'menu' })
    await ui.press({ key: 'swap' })
    expect(await held()).toBe(2)   // yours, and the one you can choose
    await ui.press({ key: 'design' })
    expect(await held() > 6).toBe(true)   // and everybody he can be
    await ui.unmount()
  })

  test('step aside while his menu is open or what you open from it, and are back when it closes; those you can choose are pictures too', async ($, on) => {
    const ZED = { ...BO, id: 'zed', look: { ...BO.look, name: 'Zed' } }, FIG = { ...BO, id: 'fig', look: { ...BO.look, name: 'Fig' } }
    const { clock, kept } = engine(on, { store: { ...WELCOME, mates: [ZED, FIG, BO], 'out:a': card('Zed', { title: 'Fix the till' }) } })
    await $.session.start(START)
    await clock.settle()
    const ui = await $.ui.mount({ ...BAND, surface: 'desktop' }), count = async () => (await pictures(ui)).length
    expect(await count()).toBe(2)
    const isThere = async () => Boolean(await ui.find({ type: 'Text', text: /Fix the till/ }))
    await ui.press({ key: 'menu' })
    expect([await count(), await isThere()]).toEqual([1, false])
    await ui.press({ key: 'cancel' })
    expect([await count(), await isThere()]).toEqual([2, true])
    await ui.press({ key: 'menu' })
    await ui.press({ key: 'edit' })
    expect(await isThere()).toBe(false)
    await ui.press({ key: 'back' })
    expect(await isThere()).toBe(true)
    await ui.press({ key: 'menu' })
    await ui.press({ key: 'swap' })
    expect([await count(), await isThere()]).toEqual([3, false])   // yours and the two you can choose
    expect(await ui.find({ key: 'bring:bo' })).toBeUndefined()   // he is here already
    await ui.press({ key: 'menu' })   // his name closes the list, as it does his menu
    expect(await count()).toBe(2)
    await ui.press({ key: 'menu' })
    await ui.press({ key: 'swap' })
    await ui.press({ key: 'bring:zed' })
    expect(await count()).toBe(2)
    expect(await ui.find({ type: 'Text', text: /^Zed$/ })).toBeDefined()
    await clock.advance(1000)   // the other chats are told at most once a second
    expect(kept['out:me']).toMatchObject({ mate: 'zed' })
    await ui.unmount()
  })

  test('of a thousand chats only those that matter are shown, and nobody has to tidy them', async ($, on) => {
    const lots = Object.fromEntries(Array.from({ length: 1000 }, (_, i) => ['out:' + i, card('Zed' + i, { since: i, quiet: 1 + i, project: 'chat ' + i }, { state: 'asleep', label: 'Done' })]))
    lots['out:500'] = card('Fig', { project: 'the urgent one' }, { needsYou: true, label: 'Needs you' })
    const { clock } = engine(on, { store: { ...WELCOME, ...lots } })
    await $.session.start(START)
    await clock.settle()
    const ui = await $.ui.mount({ ...BAND, props: { ...BAND.props, bodyColumns: 120 }, surface: 'desktop' })
    expect(await pictures(ui)).toHaveLength(1 + OTHERS_MAX)
    for (const text of [/the urgent one/, /chat 999/, /^\+996 more$/]) expect(await ui.find({ type: 'Text', text })).toBeDefined()
    expect(await ui.find({ type: 'Text', text: /chat 7$/ })).toBeUndefined()
    await ui.unmount()
  })

  test('those there is no room for are counted, and it says when one of them needs you', async ($, on) => {
    const { clock, kept } = engine(on, { store: { ...WELCOME, 'out:a': card('A'), 'out:b': card('B'), 'out:c': card('C') } })
    await $.session.start(START)
    await clock.settle()
    const ui = await $.ui.mount({ ...BAND, props: { ...BAND.props, bodyColumns: 70 }, surface: 'desktop' })
    expect(await pictures(ui)).toHaveLength(2)
    expect((await ui.find({ type: 'Text', text: /^\+2 more$/ }))?.props).toMatchObject({ dimColor: true })
    expect(await ui.find({ type: 'Text', text: /need/ })).toBeUndefined()
    for (const id of ['a', 'b']) kept['out:' + id] = card(id, { at: clock.now() }, { needsYou: true })
    await clock.advance(1000)
    expect((await ui.find({ type: 'Text', text: /^1 needs you$/ }))?.props).toMatchObject({ color: 'warning' })
    await ui.unmount()
  })

  test('a narrow chat has two of them at most, in one row, and the rest behind a word in the corner', async ($, on) => {
    const { clock, kept } = engine(on, { store: { ...WELCOME, 'out:a': card('A', { since: 1 }), 'out:b': card('B', { since: 2 }) } })
    await $.session.start(START)
    await clock.settle()
    const at = (bodyColumns: number) => $.ui.mount({ ...BAND, props: { ...BAND.props, bodyColumns }, surface: 'desktop' })
    let ui = await at(55)
    expect(await pictures(ui)).toHaveLength(2)
    expect(await ui.find({ type: 'Text', text: /^\+1 more$/ })).toBeDefined()
    await ui.unmount()

    ui = await at(37)
    expect(await pictures(ui)).toHaveLength(1)
    expect((await ui.find({ type: 'Text', text: /^\+2 more$/ }))?.props).toMatchObject({ dimColor: true })
    kept['out:b'] = card('B', { at: clock.now(), since: 2 }, { needsYou: true })
    await clock.advance(1000)
    expect((await ui.find({ type: 'Text', text: /^1 needs you$/ }))?.props).toMatchObject({ color: 'warning' })
    expect((await ui.find({ key: 'more-chats' }))?.props).toMatchObject({ label: '2 more chats, 1 needs you: show them' })
    await ui.press({ key: 'more-chats' })
    expect(await pictures(ui)).toHaveLength(3)   // you asked for them
    await ui.press({ key: 'more-chats' })
    expect(await pictures(ui)).toHaveLength(1)
    await ui.unmount()
  })

  test('yours has the room for his words that nobody else needs', async ($, on) => {
    const { clock, kept } = engine(on, { store: { ...WELCOME } })
    await $.session.start(START)
    await clock.settle()
    const ui = await $.ui.mount({ ...BAND, surface: 'desktop' })
    const width = async () => Math.max(...(await ui.findAll({ type: 'Box' })).map(box => Number(box.props.width) || 0))
    expect(await width()).toBe(DETAIL_MAX)
    kept['out:a'] = card('Zed', { at: clock.now() })
    await clock.advance(1000)
    expect(Math.abs(await width() - (ROOM.words + BAND.props.bodyColumns - ROOM.close - ROOM.mine - ROOM.roomy)) < 0.001).toBe(true)
    for (const id of ['b', 'c', 'd']) kept['out:' + id] = card('Zed ' + id, { at: clock.now() })
    await clock.advance(1000)
    expect(Math.abs(await width() - (ROOM.words + BAND.props.bodyColumns - ROOM.close - ROOM.mine - 4 * ROOM.compactMost)) < 0.001).toBe(true)   // the others have theirs first
    await ui.unmount()
  })

  test('yours says that he needs you, also in a terminal and to a screen reader', async ($, on) => {
    const { clock } = engine(on, { store: { ...WELCOME } })
    on('classic.PermissionRequest', () => ({}))
    await $.session.start(START)
    await clock.settle()
    const ui = await $.ui.mount({ ...BAND, surface: 'desktop' }), terminal = await $.ui.mount({ ...BAND, surface: 'terminal' })
    expect((await terminal.find({ type: 'Text', text: /^Bo: / }))?.props).toMatchObject({ dimColor: true })
    expect((await ui.find({ type: 'Svg' }))?.props).toMatchObject({ alt: 'Bo' })
    await $.classic.PermissionRequest({ tool_name: 'Bash', tool_input: { command: 'npm test' } })
    await clock.advance(1000)
    expect((await terminal.find({ type: 'Text', text: /^Bo: Needs you$/ }))?.props).toMatchObject({ color: 'warning' })
    expect((await ui.find({ type: 'Svg' }))?.props).toMatchObject({ alt: 'Bo needs you' })
    await ui.unmount()
    await terminal.unmount()
  })

  test('yours sleeps on here when the chat has been quiet for long, and only the others lose him until you use it', { timeoutMs: 30000 }, async ($, on) => {   // it lives through every tick of that time
    const { clock, kept } = engine(on, { store: { ...WELCOME } })
    on('classic.UserPromptSubmit', () => ({}))
    await $.session.start(START)
    await clock.settle()
    const ui = await $.ui.mount({ ...BAND, surface: 'desktop' })
    await clock.advance(REST_MS - 1000)
    expect(await ui.find({ key: 'menu' })).toBeDefined()
    await clock.advance(1500)
    await clock.advance(5000)
    expect(await ui.find({ key: 'menu' })).toBeDefined()   // whichever of your chats you open, he is in it
    expect(kept['out:me']).toBeUndefined()

    await $.classic.UserPromptSubmit({ prompt: 'hello again' })
    await clock.advance(300)
    expect(await ui.find({ key: 'menu' })).toBeDefined()
    expect(kept['out:me']).toMatchObject({ quiet: 0 })
    await ui.unmount()
  })

  test('yours leaves when you use him in another chat, in the middle of his work too, and is back when you use this one again', async ($, on) => {
    const { clock, kept } = engine(on, { store: { ...WELCOME } }), isHere = async () => Boolean(await ui.find({ key: 'menu' }))
    on('classic.UserPromptSubmit', () => ({}))
    await clock.advance(5000)
    await $.session.start(START)
    await clock.settle()
    const ui = await $.ui.mount({ ...BAND, surface: 'desktop' })
    await $.classic.UserPromptSubmit({ prompt: 'build it' })
    await clock.advance(5000)
    expect(await isHere()).toBe(true)
    const there = (more = {}) => { kept['out:a'] = card('Bo', { mate: 'bo', used: 10000, at: clock.now(), title: 'Fix the till', ...more }) }
    there()
    await clock.advance(1500)
    expect(await isHere()).toBe(false)
    expect(kept['out:me']).toBeUndefined()   // so he is gone from here in the other chats too
    expect(await ui.find({ type: 'Text', text: /Fix the till/ })).toBeDefined()   // and here you see where he is

    there()
    await $.classic.UserPromptSubmit({ prompt: 'back to this one' })
    await clock.advance(1500)
    expect(await isHere()).toBe(true)
    expect(await pictures(ui)).toHaveLength(1)   // now it is the other one that he has left

    there({ used: clock.now() })
    await clock.advance(1500)
    expect(await isHere()).toBe(false)
    delete kept['out:a']   // he is free again, and there is still work here
    await clock.advance(1500)
    expect(await isHere()).toBe(true)
    await ui.unmount()
  })

  test('words you can press have room around them to light up in, and are still in line with the rest', async ($, on) => {
    const { clock } = engine(on, { store: { ...WELCOME, 'out:a': card('Zed', { title: 'Fix the till', link: 'local_a' }) } })
    await $.session.start(START)
    await clock.settle()
    const ui = await $.ui.mount({ ...BAND, surface: 'desktop' })
    await clock.advance(1500)
    type Sides = Record<string, number | undefined>
    const room = async (where: typeof ui, key: string) => {
      const inner = ((await where.find({ key }))?.children?.[0] as { props: Sides }).props
      const outer = (await where.findAll({ type: 'Box' })).find(box => (box.children?.[0] as { props?: { key?: string } } | undefined)?.props?.key === key)!.props as Sides
      const up = inner['paddingTop'] ?? inner['paddingY']!, down = inner['paddingBottom'] ?? inner['paddingY']!
      // The Box around the button gives back exactly what the one in it takes.
      expect([outer['marginX']! + inner['paddingX']!, (outer['marginTop'] ?? outer['marginY']!) + up, (outer['marginBottom'] ?? outer['marginY']!) + down].map(rest => Math.abs(rest))).toEqual([0, 0, 0])
      expect(inner['paddingX']! > 0).toBe(true)
      return up + down
    }
    expect(await room(ui, 'go:a') > 0).toBe(true)
    expect(await room(ui, 'menu')).toBe(0)   // his name is tall enough by itself, with other words right above and below it
    await ui.unmount()

    const narrow = await $.ui.mount({ ...BAND, props: { ...BAND.props, bodyColumns: 37 }, surface: 'desktop' })
    expect(await room(narrow, 'more-chats') > 0).toBe(true)
    await narrow.unmount()
  })

  test('somebody who is free takes over when yours leaves in the middle of the work, and stays', async ($, on) => {
    const ZED = { ...BO, id: 'zed', look: { ...BO.look, name: 'Zed' } }, FIG = { ...BO, id: 'fig', look: { ...BO.look, name: 'Fig' } }
    const { clock, kept } = engine(on, { store: { ...WELCOME, mates: [ZED, FIG, BO] } }), who = async () => (await ui.find({ key: 'menu' }))?.text ?? ''
    const there = (id: string, more = {}) => { kept['out:' + id] = card(id, { mate: id, at: clock.now(), used: clock.now(), ...more }) }
    on('classic.UserPromptSubmit', () => ({}))
    on('classic.Stop', () => ({}))
    await clock.advance(5000)
    await $.session.start(START)
    await clock.settle()
    const ui = await $.ui.mount({ ...BAND, surface: 'desktop' })
    await $.classic.UserPromptSubmit({ prompt: 'build it' })
    await clock.advance(5000)
    expect(await who()).toMatch(/Bo/)
    const before = kept['mates']
    there('fig', { quiet: 1 })   // he is done, but that is where you see that he is
    there('bo')
    await clock.advance(1500)
    expect(await who()).toMatch(/Zed/)
    expect(kept['out:me']).toMatchObject({ mate: 'zed' })
    expect(kept['mates']).toEqual(before)   // nobody was asked, so whose project this is has not changed

    delete kept['out:bo']
    await $.classic.UserPromptSubmit({ prompt: 'go on' })
    await clock.advance(1500)
    expect(await who()).toMatch(/Zed/)

    await $.classic.Stop({ stop_hook_active: false } as never)
    delete kept['out:fig']
    there('zed')
    await clock.advance(1500)
    expect(await who()).toBe('')   // the work is done: there is nothing to take over
    await ui.unmount()
  })

  test('whoever comes to a chat that needs you says so too, whether he takes over or you chose him', async ($, on) => {
    const ZED = { ...BO, id: 'zed', look: { ...BO.look, name: 'Zed' } }, { clock, kept } = engine(on, { store: { ...WELCOME, mates: [ZED, BO] } })
    on('classic.UserPromptSubmit', () => ({}))
    on('classic.PermissionRequest', () => ({}))
    await clock.advance(5000)
    await $.session.start(START)
    await clock.settle()
    const ui = await $.ui.mount({ ...BAND, surface: 'desktop' })
    await $.classic.UserPromptSubmit({ prompt: 'build it' })
    await $.tool.call({ tool: 'Bash', command: 'npm run build', tool_use_id: 'build' } as const)
    await $.classic.PermissionRequest({ tool_name: 'Bash', tool_input: { command: 'npm run build' } })
    await clock.advance(5000)
    expect(kept['out:me']).toMatchObject({ mate: 'bo', scene: { needsYou: true } })
    const { since } = kept['out:me'] as { since: number }
    kept['out:a'] = card('Bo', { mate: 'bo', at: clock.now(), used: clock.now() })
    await clock.advance(5000)
    expect(kept['out:me']).toMatchObject({ mate: 'zed', since, scene: { needsYou: true } })   // in the same place in the row
    await ui.press({ key: 'menu' })
    await ui.press({ key: 'swap' })
    await ui.press({ key: 'bring:bo' })
    await clock.advance(5000)
    expect(kept['out:me']).toMatchObject({ mate: 'bo', scene: { needsYou: true } })
    await ui.unmount()
  })

  test('nobody takes over while you are choosing', async ($, on) => {
    const ZED = { ...BO, id: 'zed', look: { ...BO.look, name: 'Zed' } }, { clock, kept } = engine(on, { store: { ...WELCOME, mates: [ZED, BO] } })
    on('classic.UserPromptSubmit', () => ({}))
    await clock.advance(5000)
    await $.session.start(START)
    await clock.settle()
    const ui = await $.ui.mount({ ...BAND, surface: 'desktop' })
    await $.classic.UserPromptSubmit({ prompt: 'build it' })
    await ui.press({ key: 'menu' })
    await ui.press({ key: 'swap' })
    await clock.advance(1000)
    kept['out:a'] = card('Bo', { mate: 'bo', at: clock.now(), used: clock.now() })
    await clock.advance(1500)
    expect(await ui.find({ key: 'bring:zed' })).toBeDefined()
    expect(await ui.find({ key: 'bring:bo' })).toBeUndefined()
    await ui.press({ key: 'keep' })   // "Keep Bo", who was called away meanwhile: then he is to come back
    await clock.advance(1500)
    expect((await ui.find({ key: 'menu' }))?.text).toMatch(/Bo/)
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

  test('yours needs you only until you have said yes, not until the command is done', async ($, on) => {
    const { clock, kept } = engine(on, { store: { ...WELCOME } }), call = { tool: 'Bash', command: 'npm run build', tool_use_id: 'build' } as const
    on('classic.UserPromptSubmit', () => ({}))
    on('classic.PermissionRequest', () => ({}))
    on('tool.run', () => ({ result: { stdout: 'fine', stderr: '' } }) as never)
    await $.session.start(START)
    await clock.settle()
    await $.classic.UserPromptSubmit({ prompt: 'build it' })
    await $.tool.call(call)   // nothing says it has ended: as far as he knows it is still going
    await $.classic.PermissionRequest({ tool_name: 'Bash', tool_input: { command: call.command } })
    await clock.advance(5000)
    expect(kept['out:me']).toMatchObject({ scene: { needsYou: true } })
    await $.tool.run(call as never)
    await clock.advance(5000)
    expect(kept['out:me']).toMatchObject({ scene: { needsYou: false } })   // his pose follows in real time, which stands still here: see test/panel.test.js
  })

  test('yours swarms while the helpers he sent out are still at work, and is done when they are', async ($, on) => {
    const { clock, kept } = engine(on, { store: { ...WELCOME } })
    on('classic.UserPromptSubmit', () => ({}))
    on('classic.Stop', () => ({}))
    on('classic.SubagentStop', () => ({}))
    await $.session.start(START)
    await clock.settle()
    const quiet = () => (kept['out:me'] as { quiet: number }).quiet
    await $.classic.UserPromptSubmit({ prompt: 'review it, all of you' })
    await $.classic.Stop({ stop_hook_active: false, background_tasks: [{ id: 'a', type: 'subagent', status: 'running', description: '' }] } as never)
    await clock.advance(5000)
    expect(quiet()).toBe(0)   // at work, as the other chats see it. (How he looks meanwhile: test/panel.test.js, which can wind his own clock on.)
    await $.classic.SubagentStop({ stop_hook_active: false, agent_id: 'a', agent_type: 'general-purpose', agent_transcript_path: '' } as never)
    await clock.advance(5000)
    expect(quiet()).toBeGreaterThan(0)
  })

  test('yours is at work while a command still runs in the background, and done when Claude Code says that it is over', async ($, on) => {
    const { clock, kept } = engine(on, { store: { ...WELCOME } })
    on('classic.UserPromptSubmit', () => ({}))
    on('classic.Stop', () => ({}))
    await $.session.start(START)
    await clock.settle()
    const quiet = () => (kept['out:me'] as { quiet: number }).quiet
    const row = (text: string, door = 'queue', kind = 'engine') => $.session.append({ message: { type: 'user', role: 'user', content: [{ type: 'text', text }] }, door, origin: { kind }, uuid: 'u' } as never)
    const over = (status: string) => `<task-notification>\n<task-id>b1</task-id>\n<status>${status}</status>\n</task-notification>`
    await $.classic.UserPromptSubmit({ prompt: 'build it' })
    await $.classic.Stop({ stop_hook_active: false, background_tasks: [{ id: 'b1', type: 'shell', status: 'running', description: '', command: 'npm run build' }] } as never)
    await clock.advance(60000)
    expect(quiet()).toBe(0)
    await row(over('killed'), 'prompt')            // the same words, but not Claude Code's own notice
    await row(over('killed'), 'queue', 'user')
    await row(over('running'))
    await clock.advance(5000)
    expect(quiet()).toBe(0)
    await row(over('killed'))                      // you stopped it: no turn begins
    await clock.advance(5000)
    expect(quiet()).toBeGreaterThan(0)
  })

  test('a turn that something in the background begins is not you writing', async ($, on) => {
    const { clock, kept } = engine(on, { store: { ...WELCOME } })
    on('classic.UserPromptSubmit', () => ({}))
    on('classic.Stop', () => ({}))
    await $.session.start(START)
    await clock.settle()
    const used = () => (kept['out:me'] as { used: number }).used, before = used()
    await clock.advance(60000)
    await $.classic.UserPromptSubmit({ prompt: '<task-notification>\n<task-id>b1</task-id>\n<status>completed</status>\n</task-notification>' })
    await clock.advance(5000)
    expect(used()).toBe(before)
    await $.classic.UserPromptSubmit({ prompt: 'thanks' })
    await clock.advance(5000)
    expect(used()).toBeGreaterThan(before)
  })

  test('yours has nothing beside him to send him home with while he is at work', async ($, on) => {
    const { clock } = engine(on, { store: { ...WELCOME } })
    on('classic.UserPromptSubmit', () => ({}))
    await $.session.start(START)
    await clock.settle()
    const ui = await $.ui.mount({ ...BAND, surface: 'desktop' })
    await $.classic.UserPromptSubmit({ prompt: 'go' })
    await clock.advance(3000)
    expect(await ui.find({ key: 'home' })).toBeUndefined()
    expect(await ui.find({ key: 'menu' })).toBeDefined()
    await ui.unmount()
  })

  test('yours can be sent home beside him as soon as nothing goes on', async ($, on) => {
    const { clock, kept } = engine(on, { store: { ...WELCOME } })
    on('classic.UserPromptSubmit', () => ({}))
    on('classic.Interrupt', () => ({}))
    on('classic.Stop', () => ({}))
    await $.session.start(START)
    await clock.settle()
    const ui = await $.ui.mount({ ...BAND, surface: 'desktop' }), home = () => ui.find({ key: 'home' })
    expect(await home()).toBeUndefined()           // he waits for your first prompt
    // His pose follows in real time, so nothing is looked at in between: the test must not depend on how busy the computer is.
    await $.classic.UserPromptSubmit({ prompt: 'go' })
    await $.classic.Interrupt({ source: 'user', reason: 'stop' } as never)
    await clock.advance(1000)
    expect(await home()).toBeDefined()
    await ui.press({ key: 'menu' })                // his menu has it as well: it is there once
    expect(await home()).toBeUndefined()
    expect(await ui.find({ key: 'hide' })).toBeDefined()
    await ui.press({ key: 'menu' })
    await ui.press({ key: 'home' })
    expect(kept['out:me']).toBeUndefined()
    await clock.advance(2500)
    expect(await ui.find({ type: 'Svg' })).toBeUndefined()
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
    expect(kept['out:me']).toBeUndefined()   // the other chats need not see him go
    await clock.advance(2500)
    expect(await ui.find({ type: 'Svg' })).toBeUndefined()
    await ui.unmount()
  })

  test('yours waves goodbye when he is sent home, unless Shellmate is turned off or he is asked back', async ($, on) => {
    const { clock } = engine(on, { store: { ...WELCOME } })
    await $.session.start(START)
    await clock.settle()
    const ui = await $.ui.mount({ ...BAND, surface: 'desktop' }), isWaving = async () => Boolean(await ui.find({ type: 'Text', text: /^Off home$/ }))
    const say = (args: string) => $.command.run({ command: 'shellmate', args, origin: { kind: 'composer' }, presentation: { isFullscreen: false, columns: 100 } } as never)
    await say('hide')
    expect(await isWaving()).toBe(true)
    expect((await ui.findAll({ type: 'Button' })).map(one => one.props['key'])).toEqual(['close'])   // there is nothing more to do with him
    await clock.advance(2500)
    expect(await ui.find({ type: 'Svg' })).toBeUndefined()

    await say('')
    await say('hide')
    await say('')   // no, come back
    expect(await isWaving()).toBe(false)
    await clock.advance(2500)
    expect(await ui.find({ key: 'menu' })).toBeDefined()

    await say('hide')
    await say('off')
    await clock.advance(300)
    expect(await ui.find({ type: 'Svg' })).toBeUndefined()
    await ui.unmount()
  })

  test('yours is never gone for a moment before he waves goodbye', async ($, on) => {
    const { clock } = engine(on, { store: { ...WELCOME } }), drawn: number[] = []
    let count: undefined | (() => Promise<number>)
    // Your answer is being written down, which takes a moment, and in that moment it is time to look again whether the picture should change.
    on('state.set', async (_, e, next) => {
      if (count && e.key === 'choice') await clock.advance(300)
      const done = await next(e)
      if (count) drawn.push(await count())

      return done
    })
    await $.session.start(START)
    await clock.settle()
    const ui = await $.ui.mount({ ...BAND, surface: 'desktop' })
    await clock.advance(6000)
    await ui.press({ key: 'menu' })
    count = async () => (await ui.findAll({ type: 'Svg' })).length
    await ui.press({ key: 'hide' })
    await clock.advance(1000)
    count = undefined
    expect(drawn.length).toBeGreaterThan(0)
    expect(Math.min(...drawn)).toBeGreaterThan(0)
    await ui.unmount()
  })

  test('yours looks over to one in another chat who needs you, until he does not', async ($, on) => {
    const zed = (doing: object) => ({ ...card('Zed', {}, doing), at: clock.now() }), { clock, kept } = engine(on, { store: { ...WELCOME } })
    await $.session.start(START)
    await clock.settle()
    const ui = await $.ui.mount({ ...BAND, surface: 'desktop' }), isLooking = async () => Boolean(await ui.find({ type: 'Text', text: /^Zed needs you$/ }))
    kept['out:a'] = zed({})
    await clock.advance(1500)
    expect(await isLooking()).toBe(false)
    kept['out:a'] = zed({ state: 'waiting', tool: '', variant: 'notice', needsYou: true })
    await clock.advance(1500)
    expect(await isLooking()).toBe(true)
    expect(kept['out:me']).toMatchObject({ scene: { needsYou: false } })   // it is not he who needs you
    kept['out:a'] = zed({})
    await clock.advance(1500)
    expect(await isLooking()).toBe(false)
    await ui.unmount()
  })

  test('yours is stuffed when there is hardly any room left, which can be well before the window is full', async ($, on) => {
    const breakdown = { rawMaxTokens: 120000 }, { clock, kept } = engine(on, { store: { ...WELCOME }, context: { breakdown } })
    await $.session.start(START)
    await clock.advance(1500)
    expect(kept['out:me']).toMatchObject({ scene: { stuffed: true } })   // 100,000 of 200,000 is half, but he has room for 120,000
  })

  test('no picture is in a frame of its own, which is empty for a moment whenever he does something else', async ($, on) => {
    const { clock } = engine(on, { store: { ...WELCOME, 'out:a': card('Zed', { link: THERE }), 'out:b': card('Fig'), 'egg:c': card('', { mate: '' }) } })
    await $.session.start(START)
    await clock.settle()
    const ui = await $.ui.mount({ ...BAND, surface: 'desktop' }), framed = async () => (await ui.findAll({ type: 'Svg' })).filter(svg => svg.props['isInteractive'])
    expect(await pictures(ui)).toHaveLength(4)
    expect(await framed()).toEqual([])
    for (const key of ['menu', 'swap', 'new', 'back', 'menu', 'edit']) {
      if (await ui.find({ key })) await ui.press({ key })
      expect(await framed()).toEqual([])
    }
    await ui.unmount()
  })

  test('Cancel gets you out of his menu, and out of the designer with his look as it was', async ($, on) => {
    const { clock, kept } = engine(on, { store: { ...WELCOME } })
    await $.session.start(START)
    await clock.settle()
    const ui = await $.ui.mount({ ...BAND, surface: 'desktop' }), before = JSON.stringify(kept['mates'])
    await ui.press({ key: 'menu' })
    expect((await ui.find({ key: 'cancel' }))?.props).toMatchObject({ label: 'Cancel' })
    await ui.press({ key: 'cancel' })
    expect(await ui.find({ key: 'edit' })).toBeUndefined()
    expect(await ui.find({ key: 'menu' })).toBeDefined()   // he is still here

    await ui.press({ key: 'menu' })
    await ui.press({ key: 'edit' })
    await ui.press({ key: 'part:color' })
    await ui.press({ key: 'color:mint' })
    expect((await ui.find({ key: 'back' }))?.props).toMatchObject({ label: 'Cancel' })
    await ui.press({ key: 'back' })
    expect(await ui.find({ key: 'done' })).toBeUndefined()
    expect(await ui.find({ key: 'edit' })).toBeUndefined()
    expect(JSON.stringify(kept['mates'])).toBe(before)
    await ui.unmount()
  })

  test('every screen can be drawn on every surface', async ($, on) => {
    const { clock } = engine(on, { store: { ...WELCOME, ...Object.fromEntries(['a', 'b', 'c', 'd', 'e'].map(id => ['out:' + id, card(id)])) } })
    await $.session.start(START)
    await clock.settle()
    const all = await Promise.all((['desktop', 'vscode', 'mobile', 'terminal'] as const).map(surface => $.ui.mount({ ...BAND, surface })))
    const [ui] = all
    for (const one of all.slice(0, 3)) expect((await one.find({ key: 'more-chats' }))?.props).toMatchObject({ label: '1 more chat: show them' })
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
