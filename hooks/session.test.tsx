/** What the plugin makes of the session it is in. Runs inside Claude Code's own test kit: claude plugin test . */
import { describe, expect, test } from 'claude-code/testing'

import { STALE_MS } from '../src/mates.js'
import { BAND, BO, START, WELCOME, card, engine } from './testkit'

const ZED = { ...BO, id: 'zed', look: { ...BO.look, name: 'Zed' } }

describe('the session', () => {
  test('a prompt that nobody typed is work here, but does not call yours back from the chat you use', async ($, on) => {
    const { clock, kept } = engine(on, { store: { ...WELCOME } }), mine = () => kept['out:me'] as { quiet: number } | undefined
    on('classic.UserPromptSubmit', () => ({}))
    await $.session.start(START)
    await clock.advance(5000)
    kept['out:a'] = card('Bo', { mate: 'bo', at: clock.now(), used: clock.now() })   // you use him there now
    await clock.advance(2000)
    expect(mine()).toBeUndefined()
    for (const source of ['system', 'loop_wakeup', 'schedule_wakeup'] as const) await $.classic.UserPromptSubmit({ prompt: 'the build is done', source })
    await clock.advance(5000)
    expect(mine()).toBeUndefined()
    expect(kept['egg:me']).toMatchObject({ quiet: 0 })   // at work, without him
    await $.classic.UserPromptSubmit({ prompt: 'thanks', source: 'user' })
    await clock.advance(5000)
    expect(mine()).toMatchObject({ mate: 'bo' })
  })

  test('a prompt that nobody typed leaves the question as it is', async ($, on) => {
    const { clock } = engine(on, { store: { mates: [BO] } })
    on('classic.UserPromptSubmit', () => ({}))
    await $.session.start(START)
    await clock.settle()
    const ui = await $.ui.mount({ ...BAND, surface: 'desktop' })
    for (let i = 0; i < 3; i++) await $.classic.UserPromptSubmit({ prompt: 'wake up', source: 'loop_wakeup' })
    expect(await ui.find({ key: 'yes' })).toBeDefined()
    await ui.unmount()
  })

  test('a prompt another hook turns down starts nothing, and a stop it turns down ends nothing', async ($, on) => {
    const { clock, kept } = engine(on, { store: { ...WELCOME } }), says = { prompt: {} as object, stop: {} as object }, quiet = () => (kept['out:me'] as { quiet: number }).quiet
    on('classic.UserPromptSubmit', () => says.prompt)
    on('classic.Stop', () => says.stop)
    await clock.advance(1000)
    await $.session.start(START)
    await clock.settle()
    says.prompt = { block: 'not on a Friday' }
    await $.classic.UserPromptSubmit({ prompt: 'ship it' })
    await clock.advance(3000)
    expect(quiet()).toBeGreaterThan(0)
    says.prompt = {}
    await $.classic.UserPromptSubmit({ prompt: 'test it' })
    says.stop = { block: 'the tests have not run yet' }
    await $.classic.Stop({ stop_hook_active: false } as never)
    await clock.advance(3000)
    expect(quiet()).toBe(0)
    says.stop = {}
    await $.classic.Stop({ stop_hook_active: true } as never)
    await clock.advance(3000)
    expect(quiet()).toBeGreaterThan(0)
  })

  test('the other chats still see this one after /clear or a resume in it, and not once it is over or the plugin is turned off', async ($, on) => {
    const { clock, kept } = engine(on, { store: { ...WELCOME } })
    on('classic.SessionEnd', () => ({}))
    on('session.end', () => ({ sessionId: 'me' }) as never)
    await $.session.start(START)
    await clock.settle()
    for (const reason of ['clear', 'resume'] as const) {
      await $.classic.SessionEnd({ reason })
      await clock.advance(20000)
      expect(kept['out:me']).toBeDefined()
    }
    await $.session.end({ reason: 'unload' } as never)
    await clock.advance(20000)
    expect(kept['out:me']).toBeUndefined()
  })

  test('your answer in this chat outlives /clear', async ($, on) => {
    const { clock } = engine(on, { store: { mates: [BO] } }), saved: unknown[] = []
    on('classic.SessionStart', () => ({}))
    on('state.set', (_, e, next) => { if (e.lasts && e.key === 'choice') saved.push((e.value as { value: unknown }).value); return next(e) })
    await $.session.start(START)
    await clock.settle()
    const ui = await $.ui.mount({ ...BAND, surface: 'desktop' })
    await $.classic.SessionStart({ source: 'clear' } as never)
    expect(saved).toEqual([])   // you have not said anything yet
    await ui.press({ key: 'close' })
    await $.classic.SessionStart({ source: 'clear' } as never)
    expect(saved).toEqual(['closed', 'closed'])
    await ui.unmount()
  })

  test('a new chat gets a mate who is in no other, and leaves one who is done to show you that', async ($, on) => {
    const { clock, kept } = engine(on, { store: { ...WELCOME, mates: [ZED, BO], 'out:a': card('Bo', { mate: 'bo', quiet: 1 }) } })
    await $.session.start(START)
    await clock.advance(2000)
    expect(kept['out:me']).toMatchObject({ mate: 'zed' })
  })

  test('an old card is cleared away, but not one that has been written again meanwhile', async ($, on) => {
    const { clock, kept } = engine(on, { store: { ...WELCOME, 'out:gone': card('Fig') } })
    let looks = 0   // that session wakes up between the first look at its card and the second
    Object.defineProperty(kept, 'out:back', { enumerable: true, configurable: true, get: () => card('Zed', { at: ++looks > 1 ? clock.now() : 0 }) })
    await clock.advance(STALE_MS + 1000)
    await $.session.start(START)
    await clock.advance(2000)
    expect(kept['out:gone']).toBeUndefined()
    expect(kept['out:back']).toBeDefined()
  })

  test('a card this version cannot read is left alone for as long as it is kept up', async ($, on) => {
    const later = (at: number) => ({ from: 'a later version', at }), { clock, kept } = engine(on, { store: { ...WELCOME, 'out:newer': later(STALE_MS), 'out:gone': later(0), 'out:odd': 7 } })
    await clock.advance(STALE_MS + 1000)
    await $.session.start(START)
    await clock.advance(3000)
    expect(Object.keys(kept).filter(key => key.startsWith('out:')).sort()).toEqual(['out:me', 'out:newer'])
  })

  test('when the computer wakes up, nobody is taken to be gone before he has had time to say that he is there', async ($, on) => {
    const trouble = { slept: 0 }, { clock, kept } = engine(on, { store: { ...WELCOME }, trouble })
    await $.session.start(START)
    await clock.settle()
    const ui = await $.ui.mount({ ...BAND, surface: 'desktop' }), isZedHere = async () => Boolean(await ui.find({ type: 'Text', text: /blog/ }))
    kept['out:a'] = card('Zed', { at: clock.now() })
    await clock.advance(1500)
    expect(await isZedHere()).toBe(true)
    trouble.slept = 8 * 3_600_000
    for (let i = 0; i < 8; i++) {
      await clock.advance(250)
      expect(await isZedHere()).toBe(true)
      expect(kept['out:a']).toBeDefined()
    }
    kept['out:a'] = card('Zed', { at: clock.now() + trouble.slept })
    await clock.advance(4000)
    expect(await isZedHere()).toBe(true)
    await ui.unmount()
  })

  test('a name of which nothing can be kept leaves him the one he had', async ($, on) => {
    const { clock, kept } = engine(on, { store: { ...WELCOME } })
    await $.session.start(START)
    await clock.settle()
    const ui = await $.ui.mount({ ...BAND, surface: 'desktop' })
    await ui.press({ key: 'menu' })
    await ui.press({ key: 'edit' })
    await ui.input({ key: 'name', text: '🐧', kind: 'change' })
    await ui.press({ key: 'done' })
    expect(kept['mates']).toMatchObject([{ look: { name: 'Bo' } }])
    await ui.unmount()
  })
})
