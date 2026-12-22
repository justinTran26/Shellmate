/** Runs inside Claude Code's own test kit: claude plugin test . (see CONTRIBUTING.md). */
import type { On, RenderSurface } from 'claude-code'
import { describe, expect, mock, test } from 'claude-code/testing'

const PANE = {
  plugin: 'shellmate',
  component: 'Pane',
  requestId: 'pet',
  props: {
    title: 'Pip',
    isFocused: false,
    bodyColumns: 40,
    placement: 'widget',
    scroll: { offset: 0, bodyRows: 20 },
    view: {},
  },
} as const
const DOCKED = { ...PANE, props: { ...PANE.props, placement: 'dock' } } as const
const START = { cwd: '/work/shop', surface: 'desktop', isInteractive: true } as const

/** Stands for Claude Code beneath the plugin. `answer` is what the person picks when asked; without one they dismiss it. */
function engine(on: On, { answer, surfaces = ['desktop'], store = {} }: { answer?: string; surfaces?: RenderSurface[]; store?: Record<string, unknown> } = {}) {
  const seen = { asked: [] as string[], opened: [] as unknown[], closed: 0 }
  const clock = mock.clock(on)
  mock.store(on, store)
  on('command.register', () => ({ value: { command: 'shellmate' } }))
  on('session.start', (_, e) => ({ cwd: e.cwd }))
  on('session.surfaces', () => ({ value: surfaces }))
  on('session.root', () => ({ value: '/work/shop' }))
  on('session.usage', () => ({ value: { startedAt: 0, rateLimits: [], context: { tokens: 100000, window: 200000 } } }))
  on('ui.open', (_, e) => { seen.opened.push(e); return { value: { isPlaced: true } } })
  on('ui.close', () => { seen.closed += 1; return { value: undefined } })
  on('tool.call', (_, e) => {
    if (e.tool !== 'AskUserQuestion') return { result: { stdout: 'fine', stderr: '' } }
    const { question } = (e as unknown as { questions: { question: string }[] }).questions[0]!
    seen.asked.push(question)
    if (answer === undefined) return { deny: 'dismissed' }

    return { result: { questions: [], answers: { [question]: answer } } }
  })

  return { seen, clock }
}

describe('the question at the start', () => {
  test('yes brings the pet, as a small widget', async ($, on) => {
    const { seen, clock } = engine(on, { answer: 'Yes, this time' })
    await $.session.start(START)
    await clock.settle()
    expect(seen.asked).toEqual(['Want a Shellmate for this session?'])
    expect(seen.opened).toHaveLength(1)
    expect(seen.opened[0]).toMatchObject({ id: 'pet', title: 'Pip', placement: 'widget' })

    const ui = await $.ui.mount({ ...PANE, surface: 'desktop' })
    expect(await ui.find({ type: 'Svg' })).toBeDefined()
    expect(await ui.find({ type: 'Text', text: /Waiting to hatch/ })).toBeDefined()
    await ui.unmount()
  })

  for (const answer of ['Not this time', 'Never ask', undefined]) {
    test(`${answer ?? 'dismissing it'} leaves you be`, async ($, on) => {
      const { seen, clock } = engine(on, { answer })
      await $.session.start(START)
      await clock.settle()
      expect(seen.asked).toHaveLength(1)
      expect(seen.opened).toHaveLength(0)
    })
  }

  // The app pauses a session nobody is using, and the open question is closed with it.
  for (const [answer, times] of [[undefined, 2], ['Not this time', 1]] as const) {
    test(`coming back after ${answer ?? 'no answer'} asks ${times === 2 ? 'again' : 'no more'}`, async ($, on) => {
      const { seen, clock } = engine(on, { answer })
      await $.session.start(START)
      await clock.settle()
      await $.session.start(START)
      await clock.settle()
      expect(seen.asked).toHaveLength(times)
      expect(seen.opened).toHaveLength(0)
    })
  }

  test('"always" brings him without asking', async ($, on) => {
    const { seen, clock } = engine(on, { store: { when: 'always' } })
    await $.session.start(START)
    await clock.settle()
    expect(seen.asked).toHaveLength(0)
    expect(seen.opened).toHaveLength(1)
  })

  test('"never" stays away', async ($, on) => {
    const { seen, clock } = engine(on, { store: { when: 'never' } })
    await $.session.start(START)
    await clock.settle()
    expect(seen.asked).toHaveLength(0)
    expect(seen.opened).toHaveLength(0)
  })

  test('nobody is asked in a terminal, or with nothing attached', async ($, on) => {
    const { seen, clock } = engine(on, { surfaces: ['terminal'], answer: 'Always' })
    await $.session.start({ ...START, surface: 'terminal' })
    await clock.settle()
    expect(seen.asked).toHaveLength(0)
  })
})

describe('the pet', () => {
  test('acts out what the session does, and changes none of it', async ($, on) => {
    const { clock } = engine(on, { store: { when: 'always' } })
    on('classic.UserPromptSubmit', () => ({}))
    on('classic.PermissionRequest', () => ({}))
    await $.session.start(START)
    await clock.settle()
    await $.classic.UserPromptSubmit({ prompt: 'hello' })
    await clock.advance(250)

    const ui = await $.ui.mount({ ...DOCKED, surface: 'desktop' })
    expect(await ui.find({ type: 'Text', text: /Thinking/ })).toBeDefined()

    const ran = await $.tool.call({ tool: 'Bash', command: 'npm test' })
    expect(ran.deny).toBeUndefined()
    expect(ran.result).toEqual({ stdout: 'fine', stderr: '' })
    await ui.unmount()
  })

  test('a docked panel can give him another look, or send him away', async ($, on) => {
    const { seen, clock } = engine(on, { store: { when: 'always' } })
    await $.session.start(START)
    await clock.settle()
    const ui = await $.ui.mount({ ...DOCKED, surface: 'desktop' })
    const before = JSON.stringify(await ui.drawn())
    await ui.press({ key: 'look' })
    expect(JSON.stringify(await ui.drawn()) === before).toBe(false)
    await ui.press({ key: 'hide' })
    expect(seen.closed).toBe(1)
    expect(await ui.find({ type: 'Text', text: /No pet here/ })).toBeDefined()
    await ui.unmount()
  })

  test('every surface can draw the panel', async ($, on) => {
    const { clock } = engine(on, { store: { when: 'always' } })
    await $.session.start(START)
    await clock.settle()
    for (const surface of ['terminal', 'desktop', 'vscode', 'mobile'] as const) {
      const ui = await $.ui.mount({ ...DOCKED, surface })
      expect(await ui.find({ type: 'Text', text: /Waiting to hatch/ })).toBeDefined()
      await ui.unmount()
    }
  })
})

describe('/shellmate', () => {
  const run = (args: string) => ({ command: 'shellmate', args, origin: { kind: 'composer' }, presentation: { isFullscreen: false, columns: 100 } }) as never

  test('brings him in, and sends him away', async ($, on) => {
    const { seen, clock } = engine(on, { store: { when: 'never' } })
    await $.session.start(START)
    await clock.settle()
    expect((await $.command.run(run('')) as { text: string }).text).toBe('Pip is here.')
    expect(seen.opened).toHaveLength(1)
    expect((await $.command.run(run('hide')) as { text: string }).text).toMatch(/has left/)
    expect(seen.closed).toBe(1)
  })

  test('does not guess at a word it does not know', async ($, on) => {
    const { seen } = engine(on)
    expect((await $.command.run(run('dance')) as { text: string }).text).toMatch(/does not know "dance"/)
    expect(seen.opened).toHaveLength(0)
  })
})
