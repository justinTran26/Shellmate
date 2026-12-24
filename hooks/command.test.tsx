/** Runs inside Claude Code's own test kit: claude plugin test . (see CONTRIBUTING.md). */
import { describe, expect, test } from 'claude-code/testing'

import { BAND, START, WELCOME, card, engine, pictures } from './testkit'

const run = (args: string, command = 'shellmate') => ({ command, args, origin: { kind: 'composer' }, presentation: { isFullscreen: false, columns: 100 } }) as never

describe('/shellmate', () => {
  const say = async ($: { command: { run: (e: never) => Promise<unknown> } }, args: string, command?: string) => (await $.command.run(run(args, command)) as { text: string }).text

  test('goes straight to the designer when you have no mates, turned off or not, and sends him home', async ($, on) => {
    const { clock, kept } = engine(on, { store: { when: 'never' } })
    await $.session.start(START)
    await clock.settle()
    const ui = await $.ui.mount({ ...BAND, surface: 'desktop' })
    expect(await ui.find({ type: 'Svg' })).toBeUndefined()
    expect(await say($, '')).toMatch(/above the message box/)
    await ui.press({ key: 'done' })
    expect(await ui.find({ key: 'menu' })).toBeDefined()
    expect(kept['when']).toBe('ask')   // you asked for him, so it is on again
    expect(await say($, 'hide')).toMatch(/sent home from this chat/)
    expect(await ui.find({ key: 'menu' })).toBeUndefined()
    await clock.advance(2500)   // he waves first
    expect(await ui.find({ type: 'Svg' })).toBeUndefined()
    await say($, '')   // and back, with nothing to choose
    expect(await ui.find({ key: 'menu' })).toBeDefined()
    await ui.unmount()
  })

  test('turns Shellmate off and on, here and in every other chat', async ($, on) => {
    const { clock, kept } = engine(on, { store: { ...WELCOME, 'out:a': card('Zed') } })
    await $.session.start(START)
    await clock.settle()
    const ui = await $.ui.mount({ ...BAND, surface: 'desktop' }), count = async () => (await pictures(ui)).length
    expect(await count()).toBe(2)
    for (const [no, yes] of [['off', 'on'], ['never', 'always']]) {
      await say($, no!)
      expect(await count()).toBe(0)
      expect(kept['out:me']).toBeUndefined()
      expect(await say($, yes!)).toMatch(/is on|by himself/)
      expect(await count()).toBe(2)
    }
    kept['when'] = 'never'   // turned off in another chat
    await clock.advance(1500)
    expect(await count()).toBe(0)
    kept['when'] = 'ask'
    await clock.advance(1500)
    expect(await count()).toBe(2)
    await ui.unmount()
  })

  test('has a switch of its own in the list of commands, and turned on it offers you a mate rather than bringing him', async ($, on) => {
    const { seen, clock, kept } = engine(on, { store: { mates: WELCOME.mates } })
    await $.session.start(START)
    await clock.settle()
    expect(seen.commands).toEqual(['shellmate', 'shellmate-on', 'shellmate-off', 'shellmate-dashboard'])
    const ui = await $.ui.mount({ ...BAND, surface: 'desktop' })
    await ui.press({ key: 'no' })   // not now, in this chat
    expect(await say($, '', 'shellmate-off')).toMatch(/off in every chat\. Type \/shellmate-on/)
    expect(await ui.find({ type: 'Button' })).toBeUndefined()
    expect(kept['when']).toBe('never')
    expect(await say($, '', 'shellmate-on')).toMatch(/asks in each new chat/)
    expect(kept['when']).toBe('ask')
    expect(await ui.find({ key: 'menu' })).toBeUndefined()
    await ui.press({ key: 'yes' })
    expect(await ui.find({ key: 'menu' })).toBeDefined()

    await say($, '', 'shellmate-off')   // with him here it takes him away, and brings back him and nobody else
    expect(await ui.find({ type: 'Svg' })).toBeUndefined()
    await say($, '', 'shellmate-on')
    expect(await ui.find({ key: 'menu' })).toBeDefined()
    await ui.unmount()
  })

  for (const [when, key] of [['ask', 'yes'], ['always', '']] as const) {
    test(`turned on in another chat, one that was opened while it was off ${key ? 'asks too' : 'leaves him where he is'}: ${when}`, async ($, on) => {
      const { clock, kept } = engine(on, { store: { mates: WELCOME.mates, when: 'never' } })
      await $.session.start(START)
      await clock.settle()
      const ui = await $.ui.mount({ ...BAND, surface: 'desktop' })
      expect(await ui.find({ type: 'Button' })).toBeUndefined()
      kept['when'] = when
      await clock.advance(1500)
      expect(Boolean(await ui.find({ type: 'Button' }))).toBe(Boolean(key))
      if (key) {
        await ui.press({ key: 'no' })
        kept['when'] = 'never'
        await clock.advance(1500)
        kept['when'] = when
        await clock.advance(1500)
        expect(await ui.find({ type: 'Button' })).toBeUndefined()   // your no in this chat stands
      }
      await ui.unmount()
    })
  }

  for (const [before, after] of [['always', 'always'], ['ask', 'ask'], [undefined, 'ask']] as const) {
    test(`turned off and on again, it is as it was: ${before ?? 'never set'}`, async ($, on) => {
      const { clock, kept } = engine(on, { store: { mates: WELCOME.mates, ...(before && { when: before }) } })
      await $.session.start(START)
      await clock.settle()
      for (const back of ['', 'on']) {
        await say($, 'off')
        await say($, 'off')   // once more changes nothing
        expect(kept['when']).toBe('never')
        await say($, back)
        expect(kept['when']).toBe(after)
      }
    })
  }

  test('"ask" still means ask, whatever it was before it was turned off', async ($, on) => {
    const { clock, kept } = engine(on, { store: { ...WELCOME } })
    await $.session.start(START)
    await clock.settle()
    await say($, 'off')
    expect(await say($, 'ask')).toMatch(/asks in each new chat/)
    expect(kept['when']).toBe('ask')
    await say($, 'off')
    await say($, '')
    expect(kept['when']).toBe('ask')
  })

  test('"/shellmate" turns it on again where he cannot be shown, as it says when it is turned off', async ($, on) => {
    const { clock, kept } = engine(on, { surfaces: ['terminal'], store: { ...WELCOME } })
    await $.session.start({ ...START, surface: 'terminal' })
    await clock.settle()
    expect(await say($, 'off')).toMatch(/Type \/shellmate-on to turn it on again/)
    expect(await say($, '')).toMatch(/by himself/)
    expect(kept['when']).toBe('always')
    expect(await say($, '')).toMatch(/desktop app/)   // on already: all there is to say is where he lives
  })

  test('designing a mate while it is off turns it on the way it was', async ($, on) => {
    const { clock, kept } = engine(on, { store: { ...WELCOME } })
    await $.session.start(START)
    await clock.settle()
    const ui = await $.ui.mount({ ...BAND, surface: 'desktop' })
    await say($, 'off')
    await say($, 'design')
    expect(kept['when']).toBe('never')   // not yet: you may still go back
    await ui.press({ key: 'done' })
    expect(kept['when']).toBe('always')
    await ui.unmount()
  })

  test('a mate sent home stays home when you look at the designer and go back, also where he may always come', async ($, on) => {
    const { clock } = engine(on, { store: { ...WELCOME } })
    await $.session.start(START)
    await clock.settle()
    const ui = await $.ui.mount({ ...BAND, surface: 'desktop' })
    await say($, 'hide')
    await say($, 'design')
    await ui.press({ key: 'back' })
    await clock.advance(1500)
    expect(await ui.find({ type: 'Button' })).toBeUndefined()   // no question, and he has not walked back in
    await ui.unmount()
  })

  test('turning it off closes the designer too', async ($, on) => {
    const { clock } = engine(on, { store: { ...WELCOME } })
    await $.session.start(START)
    await clock.settle()
    const ui = await $.ui.mount({ ...BAND, surface: 'desktop' })
    await say($, 'design')
    expect(await ui.find({ key: 'done' })).toBeDefined()
    await say($, 'off')
    expect(await ui.find({ type: 'Button' })).toBeUndefined()
    await ui.unmount()
  })

  test('"ask" asks: he does not walk in, the question gets its time again, and a no in this chat stands', async ($, on) => {
    on('classic.UserPromptSubmit', () => ({}))
    const { clock } = engine(on, { store: { mates: WELCOME.mates } })
    await $.session.start(START)
    await clock.settle()
    const ui = await $.ui.mount({ ...BAND, surface: 'desktop' })
    await $.classic.UserPromptSubmit({ prompt: 'one' })   // one more and the question would step aside
    expect(await say($, 'ask')).toMatch(/asks in each new chat/)
    expect(await ui.find({ key: 'menu' })).toBeUndefined()
    await $.classic.UserPromptSubmit({ prompt: 'two' })
    expect(await ui.find({ key: 'yes' })).toBeDefined()
    await ui.press({ key: 'no' })
    await say($, 'ask')
    expect(await ui.find({ type: 'Button' })).toBeUndefined()
    await ui.unmount()
  })

  test('with no mate to bring, "always" promises nothing yet and opens the designer', async ($, on) => {
    const { clock, kept } = engine(on)
    await $.session.start(START)
    await clock.settle()
    const ui = await $.ui.mount({ ...BAND, surface: 'desktop' })
    expect(await say($, 'always')).toMatch(/above the message box/)
    expect(await ui.find({ key: 'done' })).toBeDefined()
    expect(kept['when']).toBe('always')
    await ui.unmount()
  })

  test('brings him back from another chat you used him in', async ($, on) => {
    const { clock, kept } = engine(on, { store: { ...WELCOME } })
    await clock.advance(5000)
    await $.session.start(START)
    await clock.settle()
    const ui = await $.ui.mount({ ...BAND, surface: 'desktop' })
    await clock.advance(1000)
    kept['out:a'] = card('Bo', { mate: 'bo', used: clock.now(), at: clock.now() })
    await clock.advance(1500)
    expect(await ui.find({ key: 'menu' })).toBeUndefined()
    await say($, '')
    await clock.advance(1500)
    expect(await ui.find({ key: 'menu' })).toBeDefined()
    await ui.unmount()
  })

  test('leaves the mate you are designing as he is', async ($, on) => {
    const { clock } = engine(on, { store: { ...WELCOME } })
    await $.session.start(START)
    await clock.settle()
    const ui = await $.ui.mount({ ...BAND, surface: 'desktop' })
    await say($, 'design')
    await ui.press({ key: 'part:color' })
    await ui.press({ key: 'color:mint' })
    const picture = (await ui.find({ type: 'Svg' }))?.props['source']
    expect(await say($, '')).toMatch(/above the message box/)
    expect(await ui.find({ key: 'done' })).toBeDefined()
    expect((await ui.find({ type: 'Svg' }))?.props['source']).toBe(picture)
    await ui.unmount()
  })

  test('sending nobody home says so', async ($, on) => {
    const { clock } = engine(on, { store: { mates: WELCOME.mates } })
    await $.session.start(START)
    await clock.settle()
    expect(await say($, 'hide')).toMatch(/No Shellmate is in this chat/)
  })

  test('does not guess at a word it does not know', async ($, on) => {
    engine(on)
    expect(await say($, 'dance')).toMatch(/does not know "dance".* design, hide, ask, always\. \/shellmate-on and \/shellmate-off/)
  })
})

describe('his name in the middle of a reply', () => {
  type Submitted = { text?: string; drop?: string }
  type Engine = { prompt: { submit: (e: never) => Promise<unknown> } }
  /** As it comes in between two steps of a reply: `turnId` is the reply's. */
  const write = async ($: Engine, text: string, more = {}) => (await $.prompt.submit({ text, wait: false, origin: { kind: 'sdk' }, turnId: 'reply', ...more } as never)) as Submitted

  test('brings him in at once, already doing what Claude does, and Claude never sees the message', async ($, on) => {
    const reached: string[] = []
    on('prompt.submit', (_, e) => { reached.push(e.text); return { text: e.text } })
    on('classic.UserPromptSubmit', () => ({}))
    const { clock } = engine(on, { store: { mates: WELCOME.mates } })
    await $.session.start(START)
    await clock.settle()
    const ui = await $.ui.mount({ ...BAND, surface: 'desktop' })
    await ui.press({ key: 'no' })   // this chat was begun without one
    await $.classic.UserPromptSubmit({ prompt: 'Run the tests' })   // and Claude is at work on it
    await clock.advance(1500)
    expect(await ui.find({ type: 'Svg' })).toBeUndefined()
    const { drop } = await write($, 'Shellmate')
    expect(drop).toMatch(/above the message box\. That message was for Shellmate, so Claude did not see it/)
    expect(await ui.find({ key: 'menu' })).toBeDefined()
    await clock.advance(6000)   // out of his egg
    expect(await ui.find({ type: 'Text', text: /Thinking/ })).toBeDefined()
    expect(reached).toEqual([])
    await ui.unmount()
  })

  test('a command with a capital in it is his as well, with whatever comes after it', async ($, on) => {
    const { clock, kept } = engine(on, { store: { ...WELCOME } })
    await $.session.start(START)
    await clock.settle()
    expect((await write($, '/Shellmate hide', { turnId: undefined })).drop).toMatch(/Bo was sent home from this chat/)
    expect((await write($, '/Shellmate-Off')).drop).toMatch(/off in every chat/)
    expect(kept['when']).toBe('never')
    expect((await write($, ' /SHELLMATE ')).drop).toMatch(/above the message box/)
    expect(kept['when']).toBe('always')
  })

  test('is not taken for a message to Claude when another session has the store', async ($, on) => {
    const reached: string[] = [], trouble = { isStoreHeld: false }
    on('prompt.submit', (_, e) => { reached.push(e.text); return { text: e.text } })
    const { clock } = engine(on, { store: { ...WELCOME }, trouble })
    await $.session.start(START)
    await clock.settle()
    trouble.isStoreHeld = true
    expect((await write($, 'shellmate')).drop).toMatch(/could not do that just now\. Try it once more/)
    expect((await write($, '/Shellmate-off')).drop).toMatch(/Try it once more/)
    expect(reached).toEqual([])
  })

  test('every other message goes to Claude as it is', async ($, on) => {
    on('prompt.submit', (_, e) => ({ text: e.text }))
    const { clock, kept } = engine(on, { store: { mates: WELCOME.mates } })
    await $.session.start(START)
    await clock.settle()
    for (const text of ['shellmate is slow', 'Look at /shellmate', 'shellmate-off', 'shellmates', '/shellmates', 'shellmate\nhide'])
      expect(await write($, text)).toEqual({ text })
    for (const more of [{ origin: { kind: 'plugin', name: 'other' } }, { origin: { kind: 'peer' } }, { isMeta: true }, { command: { name: 'shellmate', args: '' } }, { attachments: [{ id: 'a', type: 'image' }] }])
      expect(await write($, 'shellmate', more)).toEqual({ text: 'shellmate' })
    expect(kept['out:me']).toBeUndefined()
  })

  test('where he cannot be shown, his name is only a word', async ($, on) => {
    on('prompt.submit', (_, e) => ({ text: e.text }))
    const { clock } = engine(on, { surfaces: ['terminal'], store: { ...WELCOME } })
    await $.session.start({ ...START, surface: 'terminal' })
    await clock.settle()
    expect(await write($, 'shellmate')).toEqual({ text: 'shellmate' })
    expect((await write($, '/Shellmate')).drop).toMatch(/desktop app/)
  })
})
