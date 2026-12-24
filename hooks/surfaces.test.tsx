/** Runs inside Claude Code's own test kit: claude plugin test . (see CONTRIBUTING.md). */
import { describe, expect, test } from 'claude-code/testing'

import { GUYS } from '../src/guys.js'
import { MATES_MAX } from '../src/mates.js'
import { BAND, LOOK, NEW_CHAT, START, THERE, asNewChat, card, engine, inside, pictures } from './testkit'

/** As many mates as you like, one of each kind and round again, and other chats at the longest work there is. */
const KINDS = Object.keys(GUYS), who = (i: number) => ({ ...LOOK, name: `Mate ${i}`, guy: KINDS[i % KINDS.length]!, hat: 'cowboy' })
const mates = (count: number) => Array.from({ length: count }, (_, i) => ({ id: 'm' + i, homes: [], look: who(i) }))
const SEARCHING = { tool: 'WebSearch', variant: 'globe', label: 'Searching the web' }
const chats = (count: number, doing: object = SEARCHING) => Object.fromEntries(Array.from({ length: count }, (_, i) => ['out:s' + i, card('', { mate: 'm' + i, look: who(i), link: THERE, title: `Chat ${i}`, since: i }, doing)]))

/** Every screen a new chat can show: what is in the store, and what is pressed to get there. */
const SCREENS: Record<string, [store: object, ...keys: string[]]> = {
  'the question to somebody new': [{}],
  'the designer, for somebody new': [{}, 'design'],
  'its colours': [{}, 'design', 'part:color'],
  'its eyes': [{}, 'design', 'part:eyes'],
  'its hats': [{}, 'design', 'part:hat'],
  'the question': [{ mates: mates(1) }],
  'the question, with other chats': [{ mates: mates(6), ...chats(2) }],
  'the question, with every chat at work': [{ mates: mates(9), ...chats(9) }, 'more-chats'],
  'the others you made': [{ mates: mates(6), ...chats(2) }, 'other'],
  'all the others you made': [{ mates: mates(14), ...chats(3) }, 'other', 'more'],
  'a new one, with other chats': [{ mates: mates(6), ...chats(4) }, 'other', 'design', 'part:hat'],
  'the other chats alone': [{ mates: mates(6), ...chats(4) }, 'no'],
  'one who comes by himself': [{ when: 'always', mates: mates(6), ...chats(2) }],
  'his menu': [{ when: 'always', mates: mates(6), ...chats(2) }, 'menu'],
}

describe('the page for a new chat', () => {
  for (const [name, [store, ...keys]] of Object.entries(SCREENS)) {
    test(`shows every picture: ${name}`, { timeoutMs: 15000 }, async ($, on) => {
      const { clock } = engine(on, { store: JSON.parse(JSON.stringify(store)) })
      await $.session.start(START)
      await clock.settle()
      const chat = await $.ui.mount({ ...BAND, props: { ...BAND.props, bodyColumns: NEW_CHAT.props.bodyColumns }, surface: 'desktop' }), page = await $.ui.mount({ ...NEW_CHAT, surface: 'desktop' })
      for (const key of keys) await page.press({ key })
      const usual = await chat.drawn(), { length, tree } = asNewChat(await page.drawn())
      expect(length).toBeLessThan(65536)
      const shown = inside(tree, 'Svg')
      expect(shown.length).toBeGreaterThan(0)
      // Whatever is a picture in a chat is one here: the one that comes up under the pointer aside, which is not.
      const kinds = (all: { props: Record<string, unknown> }[]) => all.map(one => String(one.props['alt'])).sort()
      const greetings = inside(usual, 'Box').filter(box => box.props['display'] === 'none').flatMap(box => inside(box, 'Svg'))
      expect(kinds(shown)).toEqual(kinds(inside(usual, 'Svg').filter(svg => !greetings.includes(svg))))
      // And every button is there, with room in it for the picture it lies over.
      // But the one for the dashboard, which this page has no place for.
      expect(inside(tree, 'Button').map(one => one.props['key'])).toEqual(inside(usual, 'Button').map(one => one.props['key']).filter(key => key !== 'board'))
      await chat.unmount()
      await page.unmount()
    })
  }

  test('keeps him moving where there is room, and the rest still where there is not', { timeoutMs: 15000 }, async ($, on) => {
    const { clock, kept } = engine(on, { store: { mates: mates(9), ...chats(1, {}) } })
    await $.session.start(START)
    await clock.settle()
    const page = await $.ui.mount({ ...NEW_CHAT, surface: 'desktop' })
    const moving = async () => inside(await page.drawn(), 'Svg').map(svg => /<animate/.test(String(svg.props['source'])))
    expect(await moving()).toEqual([true, true])
    Object.assign(kept, chats(4))
    await clock.advance(2000)
    const now = await moving()
    expect(now).toHaveLength(5)
    expect(now.includes(true) && now.includes(false)).toBe(true)
    await page.unmount()
  })

  test('has all the names and buttons even with more mates than there is room for', { timeoutMs: 15000 }, async ($, on) => {
    const { clock } = engine(on, { store: { mates: mates(MATES_MAX), ...chats(9) } })
    await $.session.start(START)
    await clock.settle()
    const page = await $.ui.mount({ ...NEW_CHAT, surface: 'desktop' })
    for (const key of ['more-chats', 'other', 'more']) await page.press({ key })
    const { length, tree } = asNewChat(await page.drawn()), brings = inside(tree, 'Button').filter(one => String(one.props['key']).startsWith('bring:'))
    expect(length).toBeLessThan(65536)
    expect(brings).toHaveLength(MATES_MAX - 1)
    expect(brings.every(one => String(one.props['label']).length > 0)).toBe(true)
    expect(inside(tree, 'Svg').length).toBeGreaterThan(6)   // as many as there is room for: the names are what counts
    await page.unmount()
  })

  test('takes a click on him as one on his button', async ($, on) => {
    const { clock } = engine(on, { store: { mates: mates(3) } })
    await $.session.start(START)
    await clock.settle()
    const page = await $.ui.mount({ ...NEW_CHAT, surface: 'desktop' })
    await page.press({ key: 'other' })
    const { tree } = asNewChat(await page.drawn()), over = inside(tree, 'Box').filter(box => inside(box, 'Button').some(one => one.props['key'] === 'bring:m1')).at(-1)
    // The button is not in the way of being seen through, and lies on top: it comes after the picture, in a Box that has something loose in it.
    expect(JSON.stringify(inside(tree, 'Button').filter(one => String(one.props['key']).startsWith('bring:')))).not.toMatch(/backgroundColor|Svg/)
    expect((over?.children as unknown as { props: object }[]).at(-1)?.props).toMatchObject({ position: 'absolute' })
    await page.press({ key: 'bring:m1' })
    expect(await page.find({ type: 'Text', text: /^Mate 1$/ })).toBeDefined()
    await page.unmount()
  })
})

describe('VS Code and the phone', () => {
  for (const surface of ['vscode', 'mobile'] as const) {
    test(`have no picture inside a button, which they would not show: ${surface}`, { timeoutMs: 15000 }, async ($, on) => {
      const { clock } = engine(on, { store: { when: 'always', mates: mates(8), ...chats(6), 'out:done': card('Zed', { link: THERE, quiet: 1, since: 9 }, { state: 'idle', tool: '', variant: 'done', settled: true }) } })
      await $.session.start(START)
      await clock.settle()
      const ui = await $.ui.mount({ ...BAND, surface }), desktop = await $.ui.mount({ ...BAND, surface: 'desktop' })
      for (const key of ['', 'more-chats', 'menu', 'swap', 'design', 'part:hat']) {
        if (key) await desktop.press({ key })
        const tree = await ui.drawn(), buttons = inside(tree, 'Button'), usual = await desktop.drawn()
        for (const button of buttons) expect([...inside(button, 'Svg'), ...inside(button, 'Box')]).toEqual([])
        expect(buttons.map(one => one.props['key']).sort()).toEqual(inside(usual, 'Button').map(one => one.props['key']).sort())
        expect(inside(tree, 'Svg').length >= inside(usual, 'Svg').length).toBe(true)
      }
      await ui.unmount()
      await desktop.unmount()
    })
  }
})

test('with many at work at once it is there quickly: some stand still for a moment, and then they move too', { timeoutMs: 20000 }, async ($, on) => {
  const { clock } = engine(on, { store: { when: 'always', mates: mates(8), ...chats(4) } })
  await $.session.start(START)
  await clock.settle()
  const ui = await $.ui.mount({ ...BAND, surface: 'desktop' }), all = async () => (await pictures(ui)).map(svg => /<animate/.test(String(svg.props['source'])))
  const first = await all()
  expect(first).toHaveLength(5)
  expect(first.includes(true) && first.includes(false)).toBe(true)
  await clock.advance(600)
  expect(await all()).toEqual([true, true, true, true, true])
  await ui.unmount()
})
