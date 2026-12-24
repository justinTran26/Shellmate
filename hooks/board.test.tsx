/** Runs inside Claude Code's own test kit: claude plugin test . (see CONTRIBUTING.md). */
import { describe, expect, test } from 'claude-code/testing'

import { BAND, BO, LOOK, NEW_CHAT, START, THERE, WELCOME, card, engine, inside } from './testkit'

const MIN = 60000, T = 5 * 60 * MIN, ago = (minutes: number) => T - minutes * MIN
const BOARD = 'shellmate-chats'
/** After the computer has slept, nobody is taken for gone until every session has had the time to say that it is there. */
const WAKING_MS = 2500
const PANE = { plugin: 'shellmate', component: 'Pane', requestId: BOARD, props: { title: 'All chats', isFocused: false, bodyColumns: 44, placement: 'dock', scroll: { offset: 0, bodyRows: 40 }, view: {} }, surface: 'desktop' } as const
const DONE = { state: 'idle', tool: '', variant: 'done', label: 'Waiting for your next prompt', settled: true }
const NEEDS = { state: 'waiting', variant: 'permission', needsYou: true, label: 'Waiting for you', wants: 'Wants your OK to run a command' }
const other = (id: string, more: object = {}, doing: object = {}) => ({ ['out:' + id]: card(id, { at: T, link: 'local_' + id, title: 'Chat ' + id, ...more }, doing) })
const run = ($: any, command: string, args = '') => $.command.run({ command, args, origin: { kind: 'composer' }, presentation: { isFullscreen: false, columns: 100 } } as never)

/** Everything written in a drawing, in the order it is in. */
const words = (node: unknown): string[] => (typeof node === 'string' ? [node] : ((node as { children?: unknown[] } | null)?.children ?? []).flatMap(words))
const buttons = (tree: unknown) => inside(tree, 'Button').map(one => String(one.props['key']))

describe('the dashboard', () => {
  test('comes up when you ask for it, and never by itself', async ($, on) => {
    const { clock, seen } = engine(on, { store: { ...WELCOME, ...other('a') }, trouble: { slept: T } })
    await $.session.start(START)
    await clock.settle()
    await clock.advance(20000)
    expect(seen.open).toEqual([])
    expect(seen.commands).toContain('shellmate-dashboard')
    expect(await run($, 'shellmate-dashboard')).toMatchObject({ text: 'All your chats are in the panel beside this one.' })
    expect(await run($, 'shellmate', 'dashboard')).toMatchObject({ text: 'All your chats are in the panel beside this one.' })
    expect(seen.open).toEqual([BOARD, BOARD])
  })

  test('says so where there is no place for it', async ($, on) => {
    const { clock } = engine(on, { store: WELCOME, trouble: { noPanes: true } })
    await $.session.start(START)
    await clock.settle()
    expect(await run($, 'shellmate-dashboard')).toMatchObject({ text: 'This window has no room for a panel. The dashboard opens in the Claude desktop app.' })
  })

  test('sorts your chats by who needs you, and says since when', async ($, on) => {
    const trouble = { slept: T }
    const { clock, kept } = engine(on, { store: { ...WELCOME, ...other('done', { quiet: ago(4) }, DONE), ...other('busy', { used: ago(6) }), ...other('asks', { waits: ago(2) }, NEEDS) }, trouble })
    await $.session.start(START)
    await clock.settle()
    await run($, 'shellmate-dashboard')
    const ui = await $.ui.mount(PANE)
    expect(words(await ui.drawn()).filter(word => word.trim())).toEqual([
      'All your chats',
      'Needs you', '1', 'Chat asks', '2 min', 'asks ·', 'Wants your OK to run a command',
      'Working', '1', 'Chat busy', '6 min', 'busy ·', 'Running the tests',
      'Done', '1', 'Chat done', '4 min ago', 'done ·', 'Done', 'Send home',
      'Ready', '1', 'shop', 'This chat', 'Bo ·', expect.any(String),
    ])
    // One for each chat but this one, which you are in already.
    expect(buttons(await ui.drawn())).toEqual(['go:asks', 'go:busy', 'go:done', 'off:done'])
    trouble.slept += 3 * MIN
    Object.assign(kept['out:busy'] as object, { at: T + 3 * MIN })   // still at it, unlike the other two
    await clock.advance(WAKING_MS + 2000)
    expect(words(await ui.drawn())).toContain('9 min')
    expect(buttons(await ui.drawn())).toEqual(['go:busy'])
    await ui.unmount()
  })

  test('is left alone while nothing on it changes', async ($, on) => {
    const { clock, kept } = engine(on, { store: { ...WELCOME, ...other('a', { used: ago(6) }) }, trouble: { slept: T } })
    await $.session.start(START)
    await clock.settle()
    await run($, 'shellmate-dashboard')
    const ui = await $.ui.mount(PANE)
    await clock.advance(10000)
    const before = JSON.stringify(await ui.drawn())
    kept['out:a'] = { ...(kept['out:a'] as object), at: T + 11000 }   // he is still there, and says so
    await clock.advance(5000)
    expect(JSON.stringify(await ui.drawn())).toEqual(before)
    await ui.unmount()
  })

  test('takes you to a chat, and comes along', async ($, on) => {
    const { clock, seen, kept } = engine(on, { store: { ...WELCOME, ...other('a') }, trouble: { slept: T } })
    await $.session.start(START)
    await clock.settle()
    await run($, 'shellmate-dashboard')
    const ui = await $.ui.mount(PANE)
    await ui.press({ key: 'go:a' })
    expect(seen.ran).toEqual([['open', 'claude://code/continue?session=local_a']])
    expect(kept['panel:a']).toEqual(expect.any(Number))
    await ui.unmount()
  })

  test('is not brought along by a click on a mate in the row', async ($, on) => {
    const { clock, seen, kept } = engine(on, { store: { ...WELCOME, ...other('a') }, trouble: { slept: T } })
    await $.session.start(START)
    await clock.settle()
    const ui = await $.ui.mount({ ...BAND, surface: 'desktop' })
    await ui.press({ key: 'go:a' })
    expect(seen.ran.length).toEqual(1)
    expect(Object.keys(kept).filter(key => key.startsWith('panel:'))).toEqual([])
    await ui.unmount()
  })

  test('opens in the chat you came to, once, and only if that was just now', async ($, on) => {
    const trouble = { slept: T }
    const { clock, seen, kept } = engine(on, { store: WELCOME, trouble })
    await $.session.start(START)
    await clock.settle()
    kept['panel:me'] = T - MIN
    kept['panel:other'] = T
    await clock.advance(3000)
    expect(seen.open).toEqual([])
    expect(kept['panel:me']).toBeUndefined()
    kept['panel:me'] = T + 3000
    await clock.advance(3000)
    expect(seen.open).toEqual([BOARD])
    expect(kept['panel:me']).toBeUndefined()
    expect(kept['panel:other']).toEqual(T)   // that is for another chat to see
    seen.open.length = 0   // you close it
    await clock.advance(20000)
    expect(seen.open).toEqual([])
    trouble.slept += 120 * MIN
    await clock.advance(WAKING_MS + 2000)
    expect(kept['panel:other']).toBeUndefined()   // nobody came for it
  })

  test('is there or the row is, never both', async ($, on) => {
    const trouble = { slept: T, noPanes: true }, { clock, seen } = engine(on, { store: { ...WELCOME, ...other('a') }, trouble })
    await $.session.start(START)
    await clock.settle()
    const ui = await $.ui.mount({ ...BAND, surface: 'desktop' }), terminal = await $.ui.mount({ ...BAND, surface: 'terminal' }), isRow = async () => Boolean(await ui.find({ key: 'menu' }))
    await run($, 'shellmate-dashboard')
    expect(await isRow()).toBe(true)   // no place for it, so the row stays
    trouble.noPanes = false
    await run($, 'shellmate-dashboard')
    expect(await isRow()).toBe(false)
    expect(await ui.find({ type: 'Svg' })).toBeUndefined()
    expect(await terminal.find({ type: 'Text', text: /^Bo: / })).toBeUndefined()
    await clock.advance(3000)
    expect(await isRow()).toBe(false)
    seen.open.length = 0   // you close it
    await clock.advance(1500)
    expect(await isRow()).toBe(true)

    await ui.press({ key: 'menu' })
    await ui.press({ key: 'board' })
    expect(await isRow()).toBe(false)
    await run($, 'shellmate')   // calling for him is asking for the row
    expect(seen.open).toEqual([])
    expect(await isRow()).toBe(true)
    await ui.unmount()
    await terminal.unmount()
  })

  test('lets you bring one in where this chat has none, and asks who in the row', async ($, on) => {
    const { clock, seen } = engine(on, { store: { mates: [BO], ...other('a') }, trouble: { slept: T } })
    on('classic.UserPromptSubmit', () => ({}))
    await $.session.start(START)
    await clock.settle()
    const band = await $.ui.mount({ ...BAND, surface: 'desktop' })
    await band.press({ key: 'close' })
    await clock.advance(1000)
    await $.classic.UserPromptSubmit({ prompt: 'go on' })   // there is something to see here again
    await clock.advance(1500)
    expect(await band.find({ type: 'Button' })).toBeUndefined()
    await run($, 'shellmate-dashboard')
    const ui = await $.ui.mount(PANE)
    expect(buttons(await ui.drawn())).toContain('bring-here')
    await ui.press({ key: 'bring-here' })
    expect(seen.open).toEqual([])
    expect(await band.find({ key: 'yes' })).toBeDefined()
    await ui.unmount()
    await band.unmount()
  })

  test('is in his menu, but not on the page for a new chat, which cannot show it', async ($, on) => {
    const { clock, seen } = engine(on, { store: WELCOME })
    await $.session.start(START)
    await clock.settle()
    const ui = await $.ui.mount({ ...BAND, surface: 'desktop' }), page = await $.ui.mount({ ...NEW_CHAT, surface: 'desktop' })
    await ui.press({ key: 'menu' })
    expect(buttons(await page.drawn())).not.toContain('board')
    await ui.press({ key: 'board' })
    expect(seen.open).toEqual([BOARD])
    expect(buttons(await ui.drawn())).not.toContain('board')   // the menu has gone
    await ui.unmount()
    await page.unmount()
  })

  test('sends a mate home', async ($, on) => {
    const { clock, kept } = engine(on, { store: { ...WELCOME, ...other('a', { quiet: ago(1) }, DONE) }, trouble: { slept: T } })
    await $.session.start(START)
    await clock.settle()
    await run($, 'shellmate-dashboard')
    const ui = await $.ui.mount(PANE)
    await ui.press({ key: 'off:a' })
    await clock.advance(2000)
    expect(buttons(await ui.drawn())).toEqual([])
    expect(kept['home:a']).toEqual(expect.any(Number))
    await ui.unmount()
  })

  test('says why it is empty, and shows the way out', async ($, on) => {
    const { clock, kept } = engine(on, { store: { when: 'never', mates: [BO], ...other('a') }, trouble: { slept: T } })
    await $.session.start(START)
    await clock.settle()
    await run($, 'shellmate-dashboard')
    const ui = await $.ui.mount(PANE)
    expect(words(await ui.drawn())).toContain('Shellmate is off, so there is nothing to see here.')
    await ui.press({ key: 'on' })
    await clock.advance(2000)
    expect(kept['when']).not.toEqual('never')
    expect(words(await ui.drawn())).toContain('Chat a')
    await ui.unmount()
  })

  test('offers somebody new to design one', async ($, on) => {
    const { clock } = engine(on, {})
    await $.session.start(START)
    await clock.settle()
    await run($, 'shellmate-dashboard')
    const ui = await $.ui.mount(PANE)
    expect(words(await ui.drawn())).toContain('Once you have a Shellmate, your chats show up here, and what each one is doing.')
    expect(buttons(await ui.drawn())).toEqual(['design'])
    await ui.unmount()
  })

  test('holds any number of chats: twelve move, and the rest stand still', { timeoutMs: 20000 }, async ($, on) => {
    const many = Object.assign({}, ...Array.from({ length: 45 }, (_, i) => other('s' + i, { mate: 'm' + i, look: { ...LOOK, name: 'Mate ' + i }, since: i })))
    const { clock } = engine(on, { store: { ...WELCOME, ...many }, trouble: { slept: T } })
    await $.session.start(START)
    await clock.settle()
    await run($, 'shellmate-dashboard')
    const ui = await $.ui.mount(PANE)
    for (let i = 0; i < 20; i++) await clock.advance(250)
    const tree = await ui.drawn(), svgs = inside(tree, 'Svg').map(svg => String(svg.props['source']))
    expect(svgs.length).toEqual(40)
    expect(svgs.filter(svg => /<animate/.test(svg)).length).toEqual(12)
    expect(words(tree)).toContain('+6 more')
    expect(words(tree).reduce((sum, word) => sum + word.length, 0)).toBeLessThan(100000)   // what Claude Code takes
    await ui.unmount()
  })

  test('is a glance when you make it small, with nothing to click', async ($, on) => {
    const { clock } = engine(on, { store: { ...WELCOME, ...other('a', {}, NEEDS), ...other('b') }, trouble: { slept: T } })
    await $.session.start(START)
    await clock.settle()
    await run($, 'shellmate-dashboard')
    const ui = await $.ui.mount({ ...PANE, props: { ...PANE.props, placement: 'widget', bodyColumns: 34 } } as never)
    expect(words(await ui.drawn())).toEqual(['1 needs you', '1 working', '1 ready'])
    expect(buttons(await ui.drawn())).toEqual([])
    await ui.unmount()
  })

  // In a terminal there are no pictures, and in the other two none in a button.
  for (const surface of ['terminal', 'vscode', 'mobile'] as const) test('says as much on ' + surface, async ($, on) => {
    const { clock } = engine(on, { surfaces: ['desktop', surface], store: { ...WELCOME, ...other('a') }, trouble: { slept: T } })
    await $.session.start(START)
    await clock.settle()
    await run($, 'shellmate-dashboard')
    const ui = await $.ui.mount({ ...PANE, surface } as never), tree = await ui.drawn()
    expect(inside(tree, 'Svg').length).toEqual(surface === 'terminal' ? 0 : 2)
    expect(inside(tree, 'Button').flatMap(button => inside(button, 'Svg'))).toEqual([])
    expect(words(tree).join(' ')).toMatch(/Chat a.*Running the tests/)
    expect(buttons(tree)).toEqual(surface === 'terminal' ? [] : ['go:a'])
    await ui.unmount()
  })
})

test('nothing that you wrote, Claude asked or a tool was given is in what other chats are told', async ($, on) => {
  const { clock, kept } = engine(on, { store: WELCOME })
  await $.session.start(START)
  await clock.settle()
  void $.tool.call({ tool: 'AskUserQuestion', tool_use_id: 'q', input: { questions: [{ question: 'Is SECRETWORD right?', header: 'x', options: [{ label: 'SECRETWORD', description: '' }], multiSelect: false }] } } as never)
  await clock.advance(3000)
  expect(JSON.stringify(kept['out:me'])).not.toMatch(/SECRETWORD/)
  expect(kept['out:me']).toMatchObject({ mate: 'bo' })
})
