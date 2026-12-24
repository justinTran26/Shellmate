/** Runs inside Claude Code's own test kit: claude plugin test . (see CONTRIBUTING.md). */
import { describe, expect, test } from 'claude-code/testing'

import { HATCH_SHOW_MS } from '../src/svg.js'
import { BAND, START, THERE, WELCOME, card, engine, pictures } from './testkit'

/** What melts away in a picture: what was on screen before it. */
const veil = (source: unknown) => /<g class="m" opacity="0">(.*)<animate [^>]*\/><\/g><\/svg>$/.exec(String(source))?.[1] ?? ''
/** The drawing that is there all the time. */
const still = (source: unknown) => /<g transform="translate\(0 \.5\)"[^>]*>(?:<animateTransform [^>]*\/>)?((?:<path [^>]*\/>)*)/.exec(String(source))?.[1] ?? ''

describe('his picture', () => {
  test('melts into the next one, and is the same to the letter for as long as he does the same', async ($, on) => {
    const { clock } = engine(on, { store: { ...WELCOME } })
    on('classic.UserPromptSubmit', () => ({}))
    await $.session.start(START)
    await clock.settle()
    const ui = await $.ui.mount({ ...BAND, surface: 'desktop' }), source = async () => (await pictures(ui))[0]?.props['source']
    for (const out = Date.now() + HATCH_SHOW_MS + 100; Date.now() < out;) await clock.settle()   // he comes out of his egg by the real time
    await clock.advance(2000)
    const standing = await source()
    await clock.advance(1000)
    expect(await source()).toBe(standing)

    await $.classic.UserPromptSubmit({ prompt: 'build it' })
    await clock.advance(500)
    const next = await source()   // whatever that is: the pet goes by the real time, and the test does not
    expect(next).not.toBe(standing)
    expect(still(standing).length).toBeGreaterThan(0)
    expect(veil(next)).toContain(still(standing))
    expect(String(next)).toMatch(/<animateTransform /)   // he stood in the middle, and goes to his place
    await clock.advance(1000)
    expect(await source()).toBe(next)
    await ui.press({ key: 'menu' })   // something else in the row changes: his picture does not
    expect(await source()).toBe(next)
    await ui.unmount()
  })

  test('melts in the other chats\' part of the row too, where it is in a button', async ($, on) => {
    const { clock, kept } = engine(on, { store: { ...WELCOME, 'out:a': card('Zed', { title: 'Fix the till', link: THERE }, { take: 1, from: 0 }) } })
    await $.session.start(START)
    await clock.settle()
    const ui = await $.ui.mount({ ...BAND, surface: 'desktop' }), his = async () => (await pictures(ui)).find(svg => svg.props['alt'] === 'Zed')?.props['source']
    const testing = await his()
    expect(veil(testing)).toBe('')
    kept['out:a'] = card('Zed', { title: 'Fix the till', link: THERE, at: clock.now() }, { tool: 'Read', variant: 'code', label: 'Reading', take: 2, from: 0 })
    await clock.advance(1500)
    const reading = await his()
    expect(reading).not.toBe(testing)
    expect(veil(reading)).toContain(still(testing))
    await clock.advance(1500)
    expect(await his()).toBe(reading)
    await ui.unmount()
  })
})
