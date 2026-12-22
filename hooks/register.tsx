/**
 * Shellmate as a Claude Code plugin: a pet in a small panel beside the chat,
 * acting out what this session is doing. This file is only the wiring between
 * Claude Code and the engine in src/, which knows nothing about plugins.
 *
 * It watches and never decides: every hook passes on what it was given,
 * unchanged. Nothing leaves the session. What is kept on disk, in the plugin's
 * own store, is when to ask you and what each project's pet looks like.
 */
import { atom, read, update } from 'claude-code'
import type { EngineInterface, Register } from 'claude-code'

import { DEFAULT_APPEARANCE, randomAppearance } from '../src/appearance.js'
import { Crew } from '../src/crew.js'
import { PLUGIN } from '../src/labels.js'
import { projectName } from '../src/live.js'
import { PanelPet } from '../src/panel.js'
import { animatedSvg } from '../src/svg.js'
import type { Choice, Look, Scene, Shown } from '../types'

const PANE = 'pet'
/** How often to look whether the picture should change. The picture moves by itself in between. */
const LOOK_MS = 250
/** Brought into a running turn, he is an egg for this long before he joins in. */
const EGG_MS = 1500
/** Screen pixels to one of his: small when he floats over the chat, larger in a panel of his own. */
const SCALE = { widget: 3, panel: 4 }

const ANSWERS = PLUGIN.answers

/** Kept in the store: "ask" at the start of each session (the default), "always" bring a pet, or "never" ask. */
type When = 'ask' | 'always' | 'never'
const WHEN_KEY = 'when'
const CREW_KEY = 'crew'

// Change a tag when the shape of its value changes: a value an older version left is then ignored.
const shown = atom({ plugin: 'shellmate', key: 'shown' } as const, null as Shown, { shape: 'shown-1' })
const choice = atom({ plugin: 'shellmate', key: 'choice' } as const, '' as Choice, { shape: 'choice-2' })

// One session, one pet. All of this starts over when the plugin is reloaded.
const pet = new PanelPet()
let look: Look | null = null   // set once there is a pet in this session
let drawn = ''                 // what is on screen, to tell whether anything changed
let greeted = false
let asking = false             // our own question is on screen, which is not something for him to act out

/** Read the crew, let `change` work on it, and write it back if it changed. A project keeps its pet (src/crew.js). */
async function withCrew($: EngineInterface, change: (crew: Crew, place: string, current: Look) => Look): Promise<Look> {
  const saved = await $.store.get(CREW_KEY)
  const project = projectName(await $.session.root()) || 'project'
  let next: string | undefined
  const crew = new Crew({
    getItem: () => (typeof saved === 'string' ? saved : null),
    setItem: (_: string, value: string) => { next = value },
  })
  const { place, look: current } = crew.join(project, [], DEFAULT_APPEARANCE)
  const result = change(crew, place, current as Look)
  if (next !== undefined && next !== saved) await $.store.set(CREW_KEY, next)

  return result
}

/** Put what he is doing now on screen, if that is any different from what is there. */
async function refresh($: EngineInterface) {
  if (!look) return
  const now = { scene: pet.scene() as Scene, look }, key = JSON.stringify(now)
  if (key === drawn) return
  drawn = key
  await update($, shown, () => now)
}

async function show($: EngineInterface) {
  if (!look) {
    pet.lay()
    look = await withCrew($, (_crew, _place, current) => current)
    $.clock.after(EGG_MS, () => pet.wake())
  }
  await refresh($)

  return $.ui.open({ id: PANE, title: look.name, placement: 'widget' })
}

async function hide($: EngineInterface) {
  look = null
  drawn = ''
  await $.ui.close({ id: PANE })
  await update($, shown, () => null)
}

/** Remember the answer with the conversation, so that coming back to it does not ask again. */
const decide = ($: EngineInterface, answer: Choice) => update($, choice, () => answer, { lasts: 'transcript' })

async function whenToAsk($: EngineInterface): Promise<When> {
  const saved = await $.store.get(WHEN_KEY)

  return saved === 'always' || saved === 'never' ? saved : 'ask'
}

/** The start of a session somebody is looking at: bring the pet, ask whether to, or leave them be. */
async function greet($: EngineInterface) {
  // A terminal cannot show his picture yet, and with nothing attached there is nobody to ask.
  if (greeted || !(await $.session.surfaces()).some(surface => surface === 'desktop')) return
  greeted = true
  const before = await read($, choice), when = await whenToAsk($)
  if (before === 'yes' || (before === '' && when === 'always')) { await show($); return }
  if (before === 'no' || when !== 'ask') return

  asking = true
  let answer = ''
  try {
    answer = await $.ui.ask(PLUGIN.question, { header: 'Shellmate', options: [ANSWERS.yes, ANSWERS.always, ANSWERS.no, ANSWERS.never] })
  } catch {
    // Closed without an answer, which may not have been the person's doing: the app pauses a session nobody
    // is using, and an open question goes with it. That is not a no, so nothing is remembered, and coming
    // back to the session asks again.
    $.ui.log(PLUGIN.unanswered)

    return
  } finally { asking = false }

  if (answer === ANSWERS.always) await $.store.set(WHEN_KEY, 'always')
  if (answer === ANSWERS.never) await $.store.set(WHEN_KEY, 'never')
  const isWanted = answer === ANSWERS.yes || answer === ANSWERS.always
  await decide($, isWanted ? 'yes' : 'no')
  if (isWanted) await show($)
}

async function newLook($: EngineInterface) {
  const next = await withCrew($, (crew, place, current) => {
    // Somebody clearly else: as an egg, all there is to see of him is his colour.
    let other = randomAppearance(Math.random, current.name) as Look
    while (other.guy === current.guy || other.color === current.color) other = randomAppearance(Math.random, current.name) as Look
    crew.dress(place, other)

    return other
  })
  if (look) look = next
  await refresh($)
}

// The same picture is asked for again whenever the words under it change, and making one takes a moment.
let picture = { key: '', svg: '' }
function pictureOf(scene: Scene, who: Look, scale: number) {
  const { label, detail, needsYou, fullness, ...pose } = scene
  const key = JSON.stringify([pose, who, scale])
  if (key !== picture.key) picture = { key, svg: animatedSvg(pose, who, scale) }

  return picture.svg
}

export const register: Register = on => {
  on('session.start', async ($, e, next) => {
    await $.command.register({
      name: 'shellmate',
      description: PLUGIN.command,
      argumentHint: '[hide | new look | always | ask | never]',
      immediate: true,
    })
    $.clock.every(LOOK_MS, () => void refresh($))
    const started = await next(e)
    greeted = false
    void greet($)   // not waited for: the session does not stand still for a pet

    return started
  })

  // The desktop app may join a session after it has started.
  on('session.attach', async ($, e, next) => {
    const attached = await next(e)
    void greet($)

    return attached
  })

  on('command.run', { command: 'shellmate' }, async ($, e) => {
    const what = e.args.trim().toLowerCase()
    if (what === 'hide') {
      await decide($, 'no')
      await hide($)

      return { text: PLUGIN.left }
    }
    if (what === 'ask' || what === 'never') {
      await $.store.set(WHEN_KEY, what)

      return { text: what === 'ask' ? PLUGIN.willAsk : PLUGIN.willNotAsk }
    }
    if (what === 'always') await $.store.set(WHEN_KEY, 'always')
    else if (what === 'new look') await newLook($)
    else if (what) return { text: PLUGIN.unknown(what) }

    greeted = true
    await decide($, 'yes')
    const opened = await show($)
    if (!opened.isPlaced) return { text: PLUGIN.noRoom }

    return { text: PLUGIN.here(look?.name ?? 'Your Shellmate', what === 'always') }
  })

  /* ---- what the session is doing: heard, and passed on as it was ---- */

  /** Our own question goes through the same hooks as Claude's: he has nothing to do with that. */
  const isOurs = (tool: unknown) => asking && tool === 'AskUserQuestion'

  on('tool.call', ($, e, next) => {
    // Everything else on `e` is what the tool is run with.
    const { tool, tool_use_id, agentId, consent, requestMeta, ...input } = e as Record<string, unknown>
    if (!isOurs(tool)) pet.hear({ hook_event_name: 'PreToolUse', tool_name: tool, tool_input: input, tool_use_id, agent_id: agentId })

    return next(e)
  })

  on('classic.UserPromptSubmit', ($, e, next) => { pet.hear(e); return next(e) })
  on('classic.PermissionRequest', ($, e, next) => { if (!isOurs(e.tool_name)) pet.hear(e); return next(e) })
  on('classic.PostToolUse', ($, e, next) => { pet.hear(e); return next(e) })
  on('classic.PostToolUseFailure', ($, e, next) => { pet.hear(e); return next(e) })
  on('classic.PostToolBatch', ($, e, next) => { pet.hear(e); return next(e) })
  on('classic.Notification', ($, e, next) => { if (!asking) pet.hear(e); return next(e) })
  on('classic.PostCompact', ($, e, next) => { pet.hear(e); return next(e) })
  on('classic.Stop', ($, e, next) => { pet.hear(e); return next(e) })
  on('classic.StopFailure', ($, e, next) => { pet.hear(e); return next(e) })
  on('classic.Interrupt', ($, e, next) => { pet.hear(e); return next(e) })
  on('classic.SessionEnd', ($, e, next) => { pet.hear(e); return next(e) })

  /** How full the context window is, and what was newly spent on this turn (not what the cache served again). */
  on('turn.complete', async ($, e, next) => {
    const done = await next(e)
    const { context } = await $.session.usage()
    const usage = e.agentId ? undefined : e.usage
    const spent = usage ? usage.input_tokens + usage.cache_creation_input_tokens + usage.output_tokens : 0
    pet.measure({ context: context.tokens, window: context.window, spent })

    return done
  })

  /* ---- the panel ---- */

  on('ui.render', { component: 'Pane', requestId: PANE }, async ($, e) => {
    const now = await read($, shown)
    if (e.surface === 'terminal') {
      const { Text } = $.ui.resolve(e)

      return <Text dimColor>{now ? `${now.look.name}: ${now.scene.label}` : PLUGIN.nobody}</Text>
    }

    const { Box, Button, Progress, Svg, Text } = $.ui.resolve(e)
    if (!now) return <Text dimColor>{PLUGIN.nobody}</Text>

    const { scene, look: who } = now
    const isWidget = e.props.placement === 'widget'
    const says = scene.detail ? `${scene.label}: ${scene.detail}` : scene.label

    return (
      <Box flexDirection="column" alignItems="center" gap="sm">
        <Svg source={pictureOf(scene, who, isWidget ? SCALE.widget : SCALE.panel)} alt={`${who.name}. ${says}`} isInteractive />
        <Box flexDirection="column" alignItems="center">
          <Text weight="semibold" color={scene.needsYou ? 'warning' : 'text'}>{scene.label}</Text>
          <Text size="caption" dimColor wrap="truncate-end">{scene.detail || ' '}</Text>
        </Box>
        {!isWidget && <Progress label={PLUGIN.fullness} value={scene.fullness} />}
        {!isWidget && (
          <Box gap="sm">
            <Button key="look" label={PLUGIN.newLook} onPress={() => newLook($)} />
            <Button key="hide" label={PLUGIN.hide} onPress={async () => { await decide($, 'no'); await hide($) }} />
          </Box>
        )}
      </Box>
    )
  })
}
