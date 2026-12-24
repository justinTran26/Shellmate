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

  test('says so where there is no place for it, and the row stays', async ($, on) => {
    const { clock } = engine(on, { store: WELCOME, trouble: { noPanes: true } })
    await $.session.start(START)
    await clock.settle()
    const band = await $.ui.mount({ ...BAND, surface: 'desktop' })
    expect(await run($, 'shellmate-dashboard')).toMatchObject({ text: 'This window has no room for a panel. The dashboard opens in the Claude desktop app.' })
    await clock.advance(3000)
    expect(await band.find({ key: 'menu' })).toBeDefined()
    await band.unmount()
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
      'Needs you', '1', 'Chat asks', '2 min', 'asks ·', 'Wants your OK to run a command', 'Edit',
      'Working', '1', 'Chat busy', '6 min', 'busy ·', 'Running the tests', 'Edit',
      'Done', '1', 'Chat done', '4 min ago', 'done ·', 'Done', 'Edit', 'Send home',
      'Ready', '1', 'shop', 'This chat', 'Bo ·', expect.any(String), 'Edit',
    ])
    // One for each chat but this one, which you are in already, and one to change each mate.
    expect(buttons(await ui.drawn())).toEqual(['go:asks', 'edit:asks', 'go:busy', 'edit:busy', 'go:done', 'edit:done', 'off:done', 'edit:me'])
    trouble.slept += 3 * MIN
    Object.assign(kept['out:busy'] as object, { at: T + 3 * MIN })   // still at it, unlike the other two
    await clock.advance(WAKING_MS + 2000)
    expect(words(await ui.drawn())).toContain('9 min')
    expect(buttons(await ui.drawn())).toEqual(['go:busy', 'edit:busy', 'edit:me'])   // this chat stays, however quiet it is
    await ui.unmount()
  })

  test('is left alone while nothing on it changes', async ($, on) => {
    const { clock, kept } = engine(on, { store: { ...WELCOME, ...other('a', { used: ago(6) }) }, trouble: { slept: T } })
    await $.session.start(START)
    await clock.settle()
    await run($, 'shellmate-dashboard')
    const ui = await $.ui.mount(PANE)
    await clock.advance(10000)
    // Your own mate goes by the real clock and not by the test's: on a slow computer he may be done hatching in between, so look at the other one.
    const seen = async () => { const tree = await ui.drawn(); return [words(tree).slice(0, 8), inside(tree, 'Svg')[0]!.props['source']] }, before = await seen()
    expect(before[0]).toContain('Chat a')
    kept['out:a'] = { ...(kept['out:a'] as object), at: T + 11000 }   // he is still there, and says so
    await clock.advance(5000)
    expect(await seen()).toEqual(before)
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

  test('gives the row back, also when it goes in the middle of being filled', async ($, on) => {
    let step = ''
    const during = async (call: string) => {
      if (step === 'look' && call === 'ui.panes') step = 'fill'
      else if (step === 'fill') { step = 'gone'; await run($, 'shellmate') }
    }
    on('classic.UserPromptSubmit', () => ({}))
    const { clock, seen } = engine(on, { store: WELCOME, trouble: { during } })
    await $.session.start(START)
    await clock.settle()
    const band = await $.ui.mount({ ...BAND, surface: 'desktop' })
    await run($, 'shellmate-dashboard')
    await clock.advance(2000)
    await $.classic.UserPromptSubmit({ prompt: 'go' })   // so that there is something new on it
    step = 'look'
    await clock.advance(3000)
    expect([step, seen.open]).toEqual(['gone', []])
    expect(await band.find({ key: 'menu' })).toBeDefined()
    await band.unmount()
  })

  test('lets you bring one in where this chat has none, and asks who right there', async ($, on) => {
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
    expect(buttons(await ui.drawn())).toEqual(['yes', 'other', 'always', 'close', 'go:a', 'edit:a'])
    expect([seen.open, await band.find({ type: 'Button' })]).toEqual([[BOARD], undefined])   // not in the row as well
    await ui.press({ key: 'close' })
    expect(buttons(await ui.drawn())).toEqual(['bring-here', 'go:a', 'edit:a'])
    await ui.press({ key: 'bring-here' })
    await ui.press({ key: 'yes' })
    expect(buttons(await ui.drawn())).toEqual(['go:a', 'edit:a', 'edit:me'])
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
    expect(buttons(await ui.drawn())).toEqual(['edit:me'])
    expect(kept['home:a']).toEqual(expect.any(Number))
    await ui.unmount()
  })

  test('has all you can do with your own mate, and stays open', async ($, on) => {
    const { clock, kept, seen } = engine(on, { store: { ...WELCOME, mates: [{ id: 'zed', homes: [], look: { ...LOOK, name: 'Zed' } }, BO], ...other('a') }, trouble: { slept: T } })
    await $.session.start(START)
    await clock.settle()
    await run($, 'shellmate-dashboard')
    const ui = await $.ui.mount(PANE), list = ['go:a', 'edit:a', 'edit:me'], has = async () => buttons(await ui.drawn()), names = () => (kept['mates'] as { look: { name: string } }[]).map(one => one.look.name)
    expect(await has()).toEqual(list)
    await ui.press({ key: 'edit:me' })
    expect(await has()).toEqual([...list, 'edit', 'swap', 'hide', 'cancel'])
    await ui.press({ key: 'cancel' })
    expect(await has()).toEqual(list)

    await ui.press({ key: 'edit:me' })
    await ui.press({ key: 'edit' })
    expect(words(await ui.drawn())).toContain("Change Bo's look")
    expect(words(await ui.drawn())).not.toContain('All your chats')
    await ui.press({ key: 'back' })
    expect([await has(), names()]).toEqual([list, ['Zed', 'Bo']])
    await ui.press({ key: 'edit:me' })
    await ui.press({ key: 'edit' })
    await ui.input({ key: 'name', text: 'Bob', kind: 'change' })
    await ui.press({ key: 'done' })
    expect([await has(), names()]).toEqual([list, ['Zed', 'Bob']])
    expect(words(await ui.drawn())).toContain('Bob ·')

    await ui.press({ key: 'edit:me' })
    await ui.press({ key: 'swap' })
    await ui.press({ key: 'bring:zed' })
    expect(await has()).toEqual(list)
    expect(words(await ui.drawn())).toContain('Zed ·')

    await ui.press({ key: 'edit:me' })
    await ui.press({ key: 'hide' })
    await clock.advance(5000)
    expect(await has()).toEqual(['go:a', 'edit:a', 'bring-here'])
    expect(seen.open).toEqual([BOARD])
    await ui.unmount()
  })

  test('goes on in the row with what was open, when you close it in the middle', async ($, on) => {
    const { clock, seen } = engine(on, { store: { ...WELCOME, ...other('a') }, trouble: { slept: T } })
    await $.session.start(START)
    await clock.settle()
    const band = await $.ui.mount({ ...BAND, surface: 'desktop' })
    await run($, 'shellmate-dashboard')
    const ui = await $.ui.mount(PANE)
    await ui.press({ key: 'edit:a' })
    expect(await band.find({ type: 'Button' })).toBeUndefined()
    await ui.unmount()
    seen.open.length = 0
    await clock.advance(1500)
    expect(words(await band.drawn())).toContain("Change a's look")
    await band.press({ key: 'back' })
    expect(await band.find({ key: 'menu' })).toBeDefined()
    await band.unmount()
  })

  test('brings back the one you sent home from another chat', async ($, on) => {
    const { clock, kept } = engine(on, { store: WELCOME })
    await $.session.start(START)
    await clock.advance(5000)
    await run($, 'shellmate-dashboard')
    kept['home:me'] = clock.now()
    await clock.advance(5000)
    const ui = await $.ui.mount(PANE)
    expect(buttons(await ui.drawn())).toEqual(['bring-here'])
    await ui.press({ key: 'bring-here' })
    expect(buttons(await ui.drawn())).toEqual(['edit:me'])
    await ui.unmount()
  })

  test('lets you out of the list of your other mates without taking yours from his work', async ($, on) => {
    const { clock, kept } = engine(on, { store: { ...WELCOME, mates: [{ id: 'zed', homes: [], look: { ...LOOK, name: 'Zed' } }, BO] } })
    await $.session.start(START)
    await clock.advance(3000)
    kept['in:bo'] = 'local_there'
    await clock.advance(5000)
    await run($, 'shellmate-dashboard')
    const ui = await $.ui.mount(PANE)
    await ui.press({ key: 'other' })
    expect(buttons(await ui.drawn())).toEqual(['design', 'keep', 'bring:zed', 'close'])
    await ui.press({ key: 'close' })
    expect(buttons(await ui.drawn())).toContain('yes')
    expect(kept['in:bo']).toBe('local_there')
    await ui.unmount()
  })

  test('never shows for a moment how it was before', async ($, on) => {
    let look: (() => Promise<void>) | null = null, isLooking = false
    const during = async () => { if (!look || isLooking) return; isLooking = true; try { await look() } finally { isLooking = false } }
    const { clock } = engine(on, { store: { ...WELCOME, mates: [{ id: 'zed', homes: [], look: { ...LOOK, name: 'Zed' } }, BO] }, trouble: { during } })
    await $.session.start(START)
    await clock.advance(3000)
    await run($, 'shellmate-dashboard')
    const ui = await $.ui.mount(PANE), seen: string[] = []
    await ui.press({ key: 'edit:me' })
    await ui.press({ key: 'swap' })
    look = async () => { const there = words(await ui.drawn()); if (there.includes('All your chats')) seen.push(there.find(word => / ·$/.test(word)) ?? 'nobody') }
    await ui.press({ key: 'bring:zed' })
    await look()
    expect([...new Set(seen)]).toEqual(['Zed ·'])
    look = null
    await ui.unmount()
  })

  test("changes another chat's mate too, who stays where he is", async ($, on) => {
    const PIP = { id: 'pip', homes: [], look: { ...LOOK, name: 'Pip' } }
    const { clock, kept } = engine(on, { store: { ...WELCOME, mates: [PIP, BO], ...other('a', { mate: 'pip', look: PIP.look }) }, trouble: { slept: T } })
    await $.session.start(START)
    await clock.settle()
    await run($, 'shellmate-dashboard')
    const ui = await $.ui.mount(PANE)
    await ui.press({ key: 'edit:a' })
    expect(words(await ui.drawn())).toContain("Change Pip's look")
    await ui.input({ key: 'name', text: 'Pippa', kind: 'change' })
    await ui.press({ key: 'part:hat' })
    await ui.press({ key: 'hat:cowboy' })
    await ui.press({ key: 'done' })
    expect(buttons(await ui.drawn())).toEqual(['go:a', 'edit:a', 'edit:me'])
    expect(words(await ui.drawn())).toContain('Pippa ·')   // at once, though his chat has not said so yet
    expect(kept['mates']).toEqual([{ ...PIP, look: { ...PIP.look, name: 'Pippa', hat: 'cowboy' } }, expect.objectContaining({ id: BO.id })])
    expect([kept['in:pip'], (kept['out:me'] as { mate: string }).mate]).toEqual([undefined, BO.id])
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
    expect(buttons(await ui.drawn())).toContain('yes')   // on again, it asks here as it does in every other chat
    await ui.unmount()
  })

  test('offers somebody new to design one', async ($, on) => {
    const { clock } = engine(on, {})
    await $.session.start(START)
    await clock.settle()
    await run($, 'shellmate-dashboard')
    const ui = await $.ui.mount(PANE)
    expect(words(await ui.drawn())).toContain('Once you have a Shellmate, your chats show up here, and what each one is doing.')
    expect(buttons(await ui.drawn())).toEqual(['design', 'never', 'close'])   // as in the row
    await ui.press({ key: 'close' })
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
    expect(buttons(tree)).toEqual(surface === 'terminal' ? [] : ['go:a', 'edit:a', 'edit:me'])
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
