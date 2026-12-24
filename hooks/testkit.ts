/** What the plugin's tests share: a stand-in for Claude Code beneath the plugin. */
import type { On, RenderSurface } from 'claude-code'
import { mock } from 'claude-code/testing'

export const BAND = {
  plugin: 'shellmate',
  component: 'AbovePrompt',
  requestId: 'above-prompt',
  props: { hasSurvey: false, isCollapsed: false, isWorking: false, maxRows: 40, bodyColumns: 100, scroll: { offset: 0, bodyRows: 40 }, view: {} },
} as const
/** The same band on the app's page for a new chat, where there is no chat yet. */
export const NEW_CHAT = { ...BAND, requestId: 'above-prompt-draft', props: { ...BAND.props, maxRows: 12, bodyColumns: 60 } } as const
export const START = { cwd: '/work/shop', surface: 'desktop', isInteractive: true } as const
export const LOOK = { name: 'Bo', guy: 'dino', color: 'coral', eyes: 'big', hat: 'cap' }
export const BO = { id: 'bo', homes: [] as string[], look: LOOK }
/** The app's own ids for two chats. */
export const HERE = 'local_here', THERE = 'local_there'
const DOING = { state: 'working', tool: 'Bash', variant: 'test', settled: false, hatching: false, babies: 0, mood: 1, energy: 1, label: 'Running the tests', needsYou: false }
/** A mate in another session, as that session describes him. */
export const card = (name: string, more = {}, doing = {}) =>
  ({ mate: name, look: { ...LOOK, name }, project: 'blog', since: 1, at: 0, scene: { ...DOING, ...doing }, ...more })

type Node = { props: Record<string, unknown>; children?: readonly unknown[] }
/** The pictures on screen: not the ones that only come up when you point at a mate. */
export async function pictures(ui: { findAll: (what: { type: string }) => Promise<readonly Node[]> }) {
  const hidden = (await ui.findAll({ type: 'Box' })).filter(box => box.props['display'] === 'none').map(box => (box.children?.[0] as Node | undefined)?.props['source'])

  return (await ui.findAll({ type: 'Svg' })).filter(svg => svg.props['alt'] !== '' || !hidden.includes(svg.props['source']))
}

type Drawn = string | { type: string; props: Record<string, unknown>; children?: readonly Drawn[]; press?: unknown }
const PAGE_MAX = 65536
/** Those of its properties that are plain values: the rest does not get there. */
const plain = (props: Record<string, unknown> = {}) => Object.fromEntries(Object.entries(props).filter(([, value]) => typeof value !== 'object' && typeof value !== 'function'))
/**
 * What is left of a drawing on the page for a new chat. The app sends it there as text and leaves out what it does not take: a picture that is
 * in a button, and all of them where the text is too long. This is its rule as of December 2026; `length` is how long the text was.
 */
export function asNewChat(tree: unknown) {
  const pass = (node: Drawn, hasPictures: boolean): Drawn[] => {
    if (typeof node === 'string') return [node]
    const { type, props } = node, children = (isIn: boolean) => (node.children ?? []).flatMap(child => pass(child, isIn))
    if (type === 'Box' || type === 'Text') return [{ ...node, props: plain(props), children: children(hasPictures) }]
    if (type === 'Button') return [{ type, props: plain(props), press: node.press, children: children(false) }]
    if (type === 'Input') return [{ type, props: plain(props), press: node.press }]

    return type === 'Svg' && hasPictures ? [{ type, props: { source: props['source'], alt: props['alt'], width: props['width'], height: props['height'] } }] : []
  }
  const text = (hasPictures: boolean) => JSON.stringify(pass(tree as Drawn, hasPictures)[0]), whole = text(true), sent = whole.length > PAGE_MAX ? text(false) : whole

  return { length: whole.length, tree: sent.length > PAGE_MAX ? null : (JSON.parse(sent) as Drawn) }
}

/** Everything of this kind in a drawing, whatever it is in. */
export const inside = (node: unknown, type: string): Exclude<Drawn, string>[] => {
  if (!node || typeof node !== 'object') return []
  const one = node as Exclude<Drawn, string>

  return [...(one.type === type ? [one] : []), ...(one.children ?? []).flatMap(child => inside(child, type))]
}

type Trouble = { isStoreHeld?: boolean; slept?: number; noPanes?: boolean; during?: (call: string) => unknown }

/** He may come without asking: for tests about what happens once he is there. */
export const WELCOME = { when: 'always', mates: [BO] }

/** `context` is how full the context is. `store` is what the plugin finds in its store; `kept` is what is in it now, for the test to read or change. `transcript` is this chat's own: `text` is all that is in it. `chat` is what the app calls the chat, for the test to change: started again under another name it is a copy. `trouble`, also for the test to change: whether another session is holding the store, for how long the computer has been asleep, whether there is no place for a panel, and what else happens while the plugin waits for an answer (`during`). */
export function engine(on: On, { surfaces = ['desktop'], store = {}, context = {}, transcript, chat = { id: HERE }, trouble = {} }: { chat?: { id: string; session?: string }; trouble?: Trouble; surfaces?: RenderSurface[]; store?: Record<string, unknown>; context?: Record<string, unknown>; transcript?: { text: string } } = {}) {
  const seen = { panes: 0, open: [] as string[], waiting: [] as string[], asked: 0, bytes: 0, ran: [] as (readonly string[])[], said: [] as string[], commands: [] as string[] }, kept: Record<string, unknown> = { ...store }, versions: Record<string, number> = {}
  const onSlept = ((event: string, ...rest: unknown[]) => (on as (...all: unknown[]) => unknown)(event, ...(event === 'clock.now' ? [() => ({ value: clock.now() + (trouble.slept ?? 0) })] : rest))) as unknown as On
  const clock: ReturnType<typeof mock.clock> = mock.clock(onSlept), versionOf = (key: string) => versions[key] ?? (key in kept ? 1 : 0)
  on('store.get', (_, e) => {
    if (trouble.isStoreHeld) throw new Error('The store is held by another session.')

    return { value: kept[e.key], ...(e.isVersioned && { version: versionOf(e.key) }) }
  })
  on('store.set', (_, e) => {
    if (trouble.isStoreHeld) throw new Error('The store is held by another session.')
    const isSet = e.ifVersion === undefined || e.ifVersion === versionOf(e.key)
    if (isSet) { versions[e.key] = versionOf(e.key) + 1; kept[e.key] = JSON.parse(JSON.stringify(e.value)) }

    return { value: e.ifVersion === undefined ? undefined : { isSet, version: versionOf(e.key) } } as never
  })
  on('store.delete', (_, e) => {
    if (trouble.isStoreHeld) throw new Error('The store is held by another session.')
    const isDeleted = e.ifVersion === undefined || e.ifVersion === versionOf(e.key)
    if (isDeleted) { delete kept[e.key]; delete versions[e.key] }

    return { value: e.ifVersion === undefined ? undefined : { isDeleted, version: versionOf(e.key) } } as never
  })
  on('store.keys', () => ({ value: Object.keys(kept) }))
  on('command.register', (_, e) => { seen.commands.push(e.name); return { value: { command: e.name } } })
  on('session.start', (_, e) => ({ cwd: e.cwd }))
  on('session.surfaces', () => ({ value: surfaces }))
  on('session.root', async () => { await trouble.during?.('session.root'); return { value: '/work/shop' } })
  on('session.id', () => ({ value: chat.session ?? 'me' }))
  on('session.usage', () => ({ value: { startedAt: 0, rateLimits: [], context: { tokens: 100000, window: 200000, ...context } } }))
  on('session.info', () => ({ value: { transcriptPath: transcript ? '/chats/me.jsonl' : '', platform: 'macos' } }))
  on('fs.stat', () => ({ value: { kind: 'file', size: transcript!.text.length, mtimeMs: 0, isLink: false, version: 1 } }) as never)
  on('fs.read', (_, e) => { seen.bytes += e.length ?? transcript!.text.length; return { value: transcript!.text.slice(e.offset ?? 0, (e.offset ?? 0) + (e.length ?? Infinity)) } })
  on('env.get', (_, e) => ({ value: e.name === 'CLAUDE_CODE_HOST_SESSION_ID' ? chat.id : undefined }))
  on('process.run', (_, e) => { seen.ran.push(e.argv); return { value: { exitCode: 0, stdout: '', stderr: '', isStdoutTruncated: false, isStderrTruncated: false } } })
  on('ui.toast', (_, e) => { seen.said.push(String(e.text)); return { value: undefined } as never })
  on('ui.open', (_, e) => {
    seen.panes += 1
    ;(trouble.noPanes ? seen.waiting : seen.open).push(e.id)   // one without a place is kept waiting for it

    return { value: { isPlaced: !trouble.noPanes } } as never
  })
  on('ui.close', (_, e) => { for (const list of ['open', 'waiting'] as const) seen[list] = seen[list].filter(id => id !== e.id); return { value: undefined } as never })
  on('ui.panes', async () => {
    await trouble.during?.('ui.panes')

    return { value: [...seen.open, ...seen.waiting].map((id, i) => ({ id, title: id, isShown: i < seen.open.length, isFocused: false, isPlaced: i < seen.open.length })) } as never
  })
  on('tool.call', (_, e) => { if (e.tool === 'AskUserQuestion') seen.asked += 1; return { result: { stdout: 'fine', stderr: '' } } })

  return { seen, clock, kept }
}
