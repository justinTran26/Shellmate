/** Runs inside Claude Code's own test kit: claude plugin test . (see CONTRIBUTING.md). */
import { describe, expect, test } from 'claude-code/testing'

import { OTHERS_MAX, REST_MS } from '../src/mates.js'
import { BAND, BO, START, THERE, WELCOME, card, engine, pictures } from './testkit'

const DONE = { state: 'idle', tool: '', variant: 'done', label: 'Waiting for your next prompt' }

describe('the row', () => {
  test('shows a chat that has no mate as an egg, by its own name', async ($, on) => {
    const { seen, clock } = engine(on, { store: { ...WELCOME, 'egg:a': card('', { mate: '', title: 'Fix the till', link: THERE }) } })
    await $.session.start(START)
    await clock.settle()
    const ui = await $.ui.mount({ ...BAND, surface: 'desktop' })
    expect((await pictures(ui)).map(svg => svg.props['alt'])).toEqual(['Bo', 'An egg: no Shellmate is in this chat'])
    expect((await ui.find({ key: 'go:a' }))?.props).toMatchObject({ label: 'Fix the till. Running the tests. Go to this chat' })
    expect(await ui.find({ type: 'Text', text: /·$/ })).toBeUndefined()   // nobody's name
    await ui.press({ key: 'go:a' })
    expect(seen.ran).toHaveLength(1)
    await ui.unmount()
  })

  test('still has a chat in it when its only mate has left for another one, and one mate is never in two', async ($, on) => {
    const { clock, kept } = engine(on, { store: { ...WELCOME } })
    on('classic.UserPromptSubmit', () => ({}))
    await clock.advance(5000)
    await $.session.start(START)
    await clock.settle()
    const ui = await $.ui.mount({ ...BAND, surface: 'desktop' })
    await $.classic.UserPromptSubmit({ prompt: 'build it' })
    await clock.advance(5000)
    expect(kept['out:me']).toMatchObject({ mate: 'bo' })
    const there = () => { kept['out:a'] = card('Bo', { mate: 'bo', used: 10000, at: clock.now() }) }
    there()
    await clock.advance(1500)
    expect(kept['out:me']).toBeUndefined()
    expect(kept['egg:me']).toMatchObject({ mate: '', quiet: 0, project: 'shop' })
    expect(JSON.stringify(kept['egg:me'])).not.toMatch(/Bo|build it/)

    there()
    await $.classic.UserPromptSubmit({ prompt: 'back to this one' })   // and he is back
    await clock.advance(1500)
    expect(kept['egg:me']).toBeUndefined()
    expect(kept['out:me']).toMatchObject({ mate: 'bo' })
    await ui.unmount()
  })

  test('stays while you are asked, while you design and after "Not now", which is no reason to hide the work here', async ($, on) => {
    const { clock, kept } = engine(on, { store: { mates: [BO], 'out:a': card('Zed', { title: 'Fix the till' }, { needsYou: true }) } })
    on('classic.UserPromptSubmit', () => ({}))
    await clock.advance(5000)
    kept['out:a'] = { ...(kept['out:a'] as object), at: clock.now() }
    await $.session.start(START)
    await clock.settle()
    const ui = await $.ui.mount({ ...BAND, surface: 'desktop' }), isThere = async () => Boolean(await ui.find({ type: 'Text', text: /Fix the till/ }))
    expect(await ui.find({ key: 'yes' })).toBeDefined()
    expect(await isThere()).toBe(true)
    expect(kept['egg:me']).toBeUndefined()   // nothing has happened here yet
    await ui.press({ key: 'no' })
    expect(await ui.find({ key: 'yes' })).toBeUndefined()
    expect(await isThere()).toBe(true)
    expect(kept['egg:me']).toBeUndefined()
    await $.classic.UserPromptSubmit({ prompt: 'build it' })
    await clock.advance(1500)
    expect(kept['egg:me']).toMatchObject({ mate: '', quiet: 0 })

    await $.command.run({ command: 'shellmate', args: 'design', origin: { kind: 'composer' }, presentation: { isFullscreen: false, columns: 100 } } as never)
    expect(await ui.find({ key: 'done' })).toBeDefined()
    expect(await isThere()).toBe(true)
    await ui.unmount()
  })

  test('says nothing about this chat to anybody before you have designed your first', async ($, on) => {
    const { clock, kept } = engine(on)
    on('classic.UserPromptSubmit', () => ({}))
    await clock.advance(5000)
    await $.session.start(START)
    await $.classic.UserPromptSubmit({ prompt: 'build it' })
    await clock.advance(3000)
    expect(Object.keys(kept).filter(key => /^(out|egg|home):/.test(key))).toEqual([])
  })

  test('shows who the rest are when you ask, those who need you first, until you go to one or write', async ($, on) => {
    const lots = Object.fromEntries(['a', 'b', 'c', 'd', 'e', 'f'].map((id, i) => ['out:' + id, card(id, { since: i, title: 'Chat ' + id, link: THERE }, { needsYou: id !== 'f' })]))
    const { seen, clock } = engine(on, { store: { ...WELCOME, ...lots } })
    on('classic.UserPromptSubmit', () => ({}))
    await $.session.start(START)
    await clock.settle()
    const ui = await $.ui.mount({ ...BAND, props: { ...BAND.props, bodyColumns: 120 }, surface: 'desktop' }), count = async () => (await pictures(ui)).length
    expect(await count()).toBe(1 + OTHERS_MAX)
    expect((await ui.find({ key: 'more-chats' }))?.props).toMatchObject({ label: '2 more chats, 1 needs you: show them' })
    await ui.press({ key: 'more-chats' })
    expect(await count()).toBe(7)
    expect((await ui.find({ key: 'more-chats' }))?.props).toMatchObject({ label: '2 more chats, 1 needs you: hide them' })
    await ui.press({ key: 'more-chats' })
    expect(await count()).toBe(1 + OTHERS_MAX)

    await ui.press({ key: 'more-chats' })
    await ui.press({ key: 'go:e' })
    expect(seen.ran).toHaveLength(1)
    expect(await count()).toBe(1 + OTHERS_MAX)
    await ui.press({ key: 'more-chats' })
    await $.classic.UserPromptSubmit({ prompt: 'go on' })
    await clock.advance(1000)
    expect(await count()).toBe(1 + OTHERS_MAX)
    await ui.unmount()
  })

  test('says what stopped a chat, and does not take it for one that is done', { timeoutMs: 30000 }, async ($, on) => {   // it lives through every tick of that time
    const { clock, kept } = engine(on, { store: { ...WELCOME } })
    on('classic.UserPromptSubmit', () => ({}))
    on('classic.StopFailure', () => ({}))
    await $.session.start(START)
    await clock.settle()
    await $.classic.UserPromptSubmit({ prompt: 'build it' })
    await $.classic.StopFailure({ error: 'rate_limit' } as never)
    // He finishes what he was doing first, and that goes by the real time.
    const isSick = () => (kept['out:me'] as { scene: { state: string } }).scene.state === 'sick'
    for (const end = Date.now() + 10000; !isSick() && Date.now() < end;) await clock.advance(1000)
    expect(kept['out:me']).toMatchObject({ scene: { state: 'sick', needsYou: true, label: 'Stopped: rate limit' } })
    expect((kept['out:me'] as { quiet: number }).quiet).toBeGreaterThan(0)
    await clock.advance(REST_MS + 5000)
    expect(kept['out:me']).toMatchObject({ scene: { needsYou: true } })   // still there
  })

  test('brings up "Send home" on a mate who is done, which takes him out of the row and out of his chat', async ($, on) => {
    const { seen, clock, kept } = engine(on, { store: { ...WELCOME, 'out:a': card('Zed', { title: 'Fix the till', link: THERE }) } })
    await clock.advance(5000)
    kept['out:a'] = { ...(kept['out:a'] as object), at: clock.now() }
    await $.session.start(START)
    await clock.settle()
    const ui = await $.ui.mount({ ...BAND, surface: 'desktop' })
    expect(await ui.find({ key: 'off:a' })).toBeUndefined()   // he is at work
    kept['out:a'] = card('Zed', { title: 'Fix the till', link: THERE, at: clock.now(), quiet: 4000 }, DONE)
    await clock.advance(1000)
    expect((await ui.find({ key: 'off:a' }))?.props).toMatchObject({ label: 'Send Zed home. He is back when you write there' })
    expect((await ui.find({ type: 'Text', text: /^Done$/ }))?.props).toMatchObject({ color: 'success' })
    await ui.press({ key: 'go:a' })   // the rest of him still takes you there
    expect(seen.ran).toHaveLength(1)
    await ui.press({ key: 'off:a' })
    expect(await pictures(ui)).toHaveLength(1)
    expect(kept['home:a']).toBe(clock.now())
    kept['out:a'] = card('Zed', { at: clock.now(), quiet: 0 })   // you wrote there again
    await clock.advance(1000)
    expect(await pictures(ui)).toHaveLength(2)
    await ui.unmount()
  })

  test('says "Send home" on an egg that is done too, and means the same by it', async ($, on) => {
    const { clock, kept } = engine(on, { store: { ...WELCOME } })
    await clock.advance(5000)
    kept['egg:a'] = card('', { mate: '', title: 'Fix the till', link: THERE, at: clock.now(), quiet: 4000 }, DONE)
    await $.session.start(START)
    await clock.settle()
    const ui = await $.ui.mount({ ...BAND, surface: 'desktop' })
    expect((await ui.find({ key: 'off:a' }))?.props).toMatchObject({ label: 'Send the egg in Fix the till home. It is back when you write there' })
    expect(await ui.findAll({ type: 'Text', text: /^Send home$/ })).toHaveLength(1)
    await ui.press({ key: 'off:a' })
    expect(await pictures(ui)).toHaveLength(1)
    expect(kept['home:a']).toBe(clock.now())
    await ui.unmount()
  })

  test('has one button for all of a chat, done or not, and "Send home" over it and not in it', async ($, on) => {
    const cards = { 'out:a': card('Zed', { link: THERE, quiet: 1 }, DONE), 'out:b': card('Kit', { link: THERE }) }
    const { clock } = engine(on, { store: { ...WELCOME, ...cards } })
    await $.session.start(START)
    await clock.settle()
    for (const bodyColumns of [75, 120]) {   // under the picture, and beside it
      const ui = await $.ui.mount({ ...BAND, props: { ...BAND.props, bodyColumns }, surface: 'desktop' })
      const keys = (await ui.findAll({ type: 'Button' })).map(button => String(button.props['key'])).filter(key => /:[ab]$/.test(key))
      expect(keys.sort()).toEqual(['go:a', 'go:b', 'off:a'])
      const over = (await ui.findAll({ type: 'Box' })).filter(box => box.props['position'] === 'absolute' && JSON.stringify(box).includes('off:a'))
      expect(over).toHaveLength(1)   // so the two never share a place that only one of them can be pressed in
      await ui.unmount()
    }
  })

  test('has room for "Send home" in a narrow window too', async ($, on) => {
    const done = Object.fromEntries(['a', 'b', 'c'].map(id => ['out:' + id, card(id, { quiet: 1 }, DONE)])), { clock } = engine(on, { store: { ...WELCOME, ...done } })
    await $.session.start(START)
    await clock.settle()
    for (const [bodyColumns, words] of [[75, 0], [84, 3]] as const) {
      const ui = await $.ui.mount({ ...BAND, props: { ...BAND.props, bodyColumns }, surface: 'desktop' })
      expect(await ui.findAll({ type: 'Text', text: /^Send home$/ })).toHaveLength(3)
      expect(await ui.findAll({ type: 'Text', text: /^Done$/ })).toHaveLength(words)   // rather no word than half of one
      await ui.unmount()
    }
  })

  test('stays one row in a narrow window: yours, one other where there is room, and a count of the rest', async ($, on) => {
    const some = Object.fromEntries(['a', 'b', 'c'].map(id => ['out:' + id, card(id)])), { clock } = engine(on, { store: { ...WELCOME, ...some } })
    await $.session.start(START)
    await clock.settle()
    for (const [bodyColumns, count] of [[56, 1], [75, 3], [37, 0]] as const) {
      const ui = await $.ui.mount({ ...BAND, props: { ...BAND.props, bodyColumns }, surface: 'desktop' })
      expect(await pictures(ui)).toHaveLength(1 + count)
      expect(Boolean(await ui.find({ key: 'more-chats' }))).toBe(count < 3)
      await ui.unmount()
    }
  })

  test('hears that yours was sent home from another chat: he goes, and is back when you write here', async ($, on) => {
    const { clock, kept } = engine(on, { store: { ...WELCOME } })
    on('classic.UserPromptSubmit', () => ({}))
    await $.session.start(START)
    await clock.advance(5000)
    const ui = await $.ui.mount({ ...BAND, surface: 'desktop' }), isHere = async () => Boolean(await ui.find({ key: 'menu' }))
    expect(await isHere()).toBe(true)
    kept['home:me'] = clock.now()
    await clock.advance(1500)
    expect(await isHere()).toBe(false)
    expect(Object.keys(kept).filter(key => key.endsWith(':me'))).toEqual([])   // nothing is left of it
    await clock.advance(5000)
    expect(await isHere()).toBe(false)
    await $.classic.UserPromptSubmit({ prompt: 'one more thing' })
    await clock.advance(1500)
    expect(await isHere()).toBe(true)
    expect(kept['out:me']).toMatchObject({ mate: 'bo' })
    await ui.unmount()
  })
})
