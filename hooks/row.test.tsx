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

  test('stays while you are asked and while you design, and goes with your answer when you close it', async ($, on) => {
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
    await ui.press({ key: 'close' })
    expect(await ui.find({ type: 'Button' })).toBeUndefined()   // never the others by themselves
    expect(await isThere()).toBe(false)
    expect(kept['egg:me']).toBeUndefined()
    await $.classic.UserPromptSubmit({ prompt: 'build it' })
    await clock.advance(1500)
    expect(kept['egg:me']).toMatchObject({ mate: '', quiet: 0, isOut: true })   // for the other chats' dashboards, and not for their rows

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

  test('has one button for a chat, done or not, and "Send home" beside it or under it, never on top of it', async ($, on) => {
    const cards = { 'out:a': card('Zed', { link: THERE, quiet: 1 }, DONE), 'out:b': card('Kit', { link: THERE }) }
    const { clock } = engine(on, { store: { ...WELCOME, ...cards } })
    await $.session.start(START)
    await clock.settle()
    for (const bodyColumns of [75, 120]) {   // under the picture, and beside it
      const ui = await $.ui.mount({ ...BAND, props: { ...BAND.props, bodyColumns }, surface: 'desktop' })
      const keys = (await ui.findAll({ type: 'Button' })).map(button => String(button.props['key'])).filter(key => /:[ab]$/.test(key))
      expect(keys.sort()).toEqual(['go:a', 'go:b', 'off:a'])
      const over = (await ui.findAll({ type: 'Box' })).filter(box => box.props['position'] === 'absolute').map(box => /"key":"([^"]*)"/.exec(JSON.stringify(box.children))?.[1])
      expect(over.filter(key => key && !key.startsWith('pet:'))).toEqual(['close'])   // so what lights up for the one is never under the other
      expect(JSON.stringify(await ui.find({ key: 'go:a' }))).not.toContain('Send home')
      await ui.unmount()
    }
  })

  test('has room for "Send home" in a narrow window too', async ($, on) => {
    const done = Object.fromEntries(['a', 'b', 'c'].map(id => ['out:' + id, card(id, { quiet: 1 }, DONE)])), { clock } = engine(on, { store: { ...WELCOME, ...done } })
    await $.session.start(START)
    await clock.settle()
    for (const [bodyColumns, words] of [[75, 0], [85, 3]] as const) {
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
    expect(Object.keys(kept).filter(key => key.endsWith(':me') || key.startsWith('in:'))).toEqual([])   // nothing is left of it
    await clock.advance(5000)
    expect(await isHere()).toBe(false)
    await $.classic.UserPromptSubmit({ prompt: 'one more thing' })
    await clock.advance(1500)
    expect(await isHere()).toBe(true)
    expect(kept['out:me']).toMatchObject({ mate: 'bo' })
    await ui.unmount()
  })

  test('has an X that closes all of it at once, in this chat only and until you call for him', async ($, on) => {
    const { seen, clock, kept } = engine(on, { store: { ...WELCOME, 'out:a': card('Zed', { title: 'Fix the till' }) } })
    await $.session.start(START)
    await clock.settle()
    const ui = await $.ui.mount({ ...BAND, surface: 'desktop' }), page = await $.ui.mount({ ...BAND, surface: 'vscode' })
    expect(await pictures(ui)).toHaveLength(2)
    expect((await ui.find({ key: 'close' }))?.props).toMatchObject({ label: 'Close Shellmate in this chat' })
    expect(await page.find({ key: 'close' })).toBeDefined()
    await ui.press({ key: 'close' })
    expect(await ui.find({ type: 'Svg' })).toBeUndefined()   // you want to start: nobody waves first
    expect(seen.said.at(-1)).toMatch(/^Bo was sent home from this chat\. \/shellmate brings him back/)
    expect(kept['out:a']).toBeDefined()
    expect(kept['when']).toBe('always')
    await $.session.start(START)   // opened again: it stays closed
    await clock.advance(3000)
    expect(await ui.find({ type: 'Svg' })).toBeUndefined()
    await $.command.run({ command: 'shellmate', args: '', origin: { kind: 'composer' }, presentation: { isFullscreen: false, columns: 100 } } as never)
    expect(await pictures(ui)).toHaveLength(2)
    await ui.unmount()
    await page.unmount()
  })

  test('closes what you opened from his menu first, and he stays', async ($, on) => {
    const { clock } = engine(on, { store: { ...WELCOME, mates: [BO, { ...BO, id: 'zed', look: { ...BO.look, name: 'Zed' } }] } })
    await $.session.start(START)
    await clock.settle()
    const ui = await $.ui.mount({ ...BAND, surface: 'desktop' })
    for (const [key, inIt] of [['edit', 'done'], ['swap', 'keep']] as const) {
      await ui.press({ key: 'menu' })
      await ui.press({ key })
      expect(await ui.find({ key: inIt })).toBeDefined()
      await ui.press({ key: 'close' })
      expect(await ui.find({ key: inIt })).toBeUndefined()
      expect(await ui.find({ key: 'menu' })).toBeDefined()
    }
    await ui.press({ key: 'close' })
    expect(await ui.find({ type: 'Button' })).toBeUndefined()
    await ui.unmount()
  })

  test('asks whether he should come back when yours is in another chat, and never has only the others', async ($, on) => {
    const { clock, kept } = engine(on, { store: { ...WELCOME, 'out:z': card('Zed') } })
    on('classic.UserPromptSubmit', () => ({}))
    await $.session.start(START)
    await clock.advance(2000)
    const ui = await $.ui.mount({ ...BAND, surface: 'desktop' })
    expect(kept['in:bo']).toBe('local_here')
    kept['in:bo'] = 'local_there'   // you brought him in there, and that chat has been quiet for so long that it says nothing else
    await clock.advance(1500)
    expect(await ui.find({ type: 'Text', text: /^Off to your other chat$/ })).toBeDefined()
    for (let i = 0; i < 12; i++) {
      await clock.advance(250)
      expect(Boolean(await ui.find({ key: 'yes' })) || Boolean(await ui.find({ type: 'Text', text: /^Off to your other chat$/ }))).toBe(true)   // not nothing for a moment
    }
    expect(await ui.find({ type: 'Text', text: 'He is in another chat, and comes here when you write.' })).toBeDefined()
    expect(kept['in:bo']).toBe('local_there')
    await $.classic.UserPromptSubmit({ prompt: 'go on' })
    await clock.advance(1500)
    expect(await ui.find({ key: 'yes' })).toBeUndefined()
    expect(await ui.find({ key: 'menu' })).toBeDefined()
    expect(kept['in:bo']).toBe('local_here')

    kept['in:bo'] = 'local_there'
    await clock.advance(5000)
    await ui.press({ key: 'yes' })
    expect(await ui.find({ key: 'menu' })).toBeDefined()
    expect(kept['in:bo']).toBe('local_here')
    await ui.unmount()
  })

  test('is only the question in a narrow window, and both where there is room', async ($, on) => {
    const { clock } = engine(on, { store: { mates: [BO], 'out:a': card('Zed'), 'out:b': card('Fig') } })
    await $.session.start(START)
    await clock.settle()
    for (const [bodyColumns, count] of [[37, 0], [59, 0], [60, 2], [100, 2]] as const) {
      const ui = await $.ui.mount({ ...BAND, props: { ...BAND.props, bodyColumns }, surface: 'desktop' })
      expect(await ui.find({ key: 'yes' })).toBeDefined()
      expect(await pictures(ui)).toHaveLength(1 + count)
      await ui.unmount()
    }
  })

  test('has no chat in it that you closed Shellmate in', async ($, on) => {
    const { clock } = engine(on, { store: { ...WELCOME, 'egg:a': card('', { mate: '', title: 'Fix the till', isOut: true }), 'egg:b': card('', { mate: '', title: 'Paint the door' }) } })
    await $.session.start(START)
    await clock.settle()
    const ui = await $.ui.mount({ ...BAND, surface: 'desktop' })
    expect(await ui.find({ type: 'Text', text: /Fix the till/ })).toBeUndefined()
    expect(await ui.find({ type: 'Text', text: /Paint the door/ })).toBeDefined()
    await ui.unmount()
  })
})
