/**
 * Shellmate as a Claude Code plugin. You design a mate, and he stands right
 * above the message box and acts out what this session is doing, next to the
 * mates of the other sessions you have running. This file is only the wiring
 * between Claude Code and the engine in src/, which knows nothing of plugins.
 *
 * Everything is drawn in the band above the message box, never in a pane: a
 * pane can take the whole side of the window, and one mate is not worth that.
 *
 * It watches and never decides: every hook passes on what it was given,
 * unchanged. Nothing leaves this computer. What is kept on disk, in the
 * plugin's own store, is listed in SECURITY.md.
 */
import { atom, read, update } from 'claude-code'
import type { ElementTable, EngineInterface, Register } from 'claude-code'

import { NAME_MAX, PARTS, normalizeAppearance, randomAppearance, withGuy } from '../src/appearance.js'
import { PLUGIN } from '../src/labels.js'
import { projectName } from '../src/live.js'
import { BEAT_MS, STALE_MS, cardOf, crowd, draftFor, homeOf, isFresh, offers, readCard, readMates, withMate } from '../src/mates.js'
import { PanelPet } from '../src/panel.js'
import { SCREEN } from '../src/render.js'
import { animatedSvg, stillSvg, swatchSvg } from '../src/svg.js'
import { COLORS } from '../src/wardrobe.js'
import type { Card, Choice, Look, Mate, Pose, Scene, Shown, View } from '../types'

/** How often to look whether the picture should change. The picture moves by itself in between. */
const LOOK_MS = 250
/** How often to look at what the other sessions' mates are doing, and at most how often to tell them about ours. */
const CROWD_MS = 1000
/** Screen pixels to one of his. */
const SCALE = { mine: 1.5, other: 1, preview: 2 }
/** Said to the drawing's element and not in the drawing, so that one drawing does for every size. */
const sized = (scale: number) => ({ width: SCREEN.W * scale, height: SCREEN.H * scale })
/** Mates offered by name. The latest seen come first. */
const OFFERS = 3

/** Kept in the store: "ask" at the start of each session (the default), "always" bring the project's mate, or "never" ask. */
type When = 'ask' | 'always' | 'never'
const WHEN_KEY = 'when'
const MATES_KEY = 'mates'
/** One card for each running session, under its id. */
const CARD = 'out:'

// Change a tag when the shape of its value changes: a value an older version left is then ignored.
const shown = atom({ plugin: 'shellmate', key: 'shown' } as const, null as Shown, { shape: 'shown-2' })
const others = atom({ plugin: 'shellmate', key: 'others' } as const, { shown: [] as Card[], more: 0 }, { shape: 'others-1' })
const view = atom({ plugin: 'shellmate', key: 'view' } as const, { mode: 'off' } as View, { shape: 'view-1' })
const choice = atom({ plugin: 'shellmate', key: 'choice' } as const, '' as Choice, { shape: 'choice-3' })

// One session, one mate. All of this starts over when the plugin is reloaded.
const pet = new PanelPet()
let mate: Mate | null = null   // set once there is one in this session
let since = 0                  // when he came
let drawn = ''                 // what is on screen, to tell whether anything changed
let told = { id: '', key: '', at: 0 }   // the card the other sessions see
let greeted = false
let isOver = false             // the session has ended: nothing more to tell the others
let typed = ''                 // the name as it is being typed: kept out of the state, so that typing does not redraw the field

const setView = ($: EngineInterface, next: View) => update($, view, () => next)

/** Remember the answer with the conversation, so that coming back to it does not ask again. */
const decide = ($: EngineInterface, answer: Choice) => update($, choice, () => answer, { lasts: 'transcript' })

const project = async ($: EngineInterface) => projectName(await $.session.root()) || 'project'

/* ---- the store, which every session shares ---- */

const loadMates = async ($: EngineInterface): Promise<Mate[]> => readMates(await $.store.get(MATES_KEY))

/** Save a mate. Another session may be saving one at the same moment, so look again if the list has moved on. */
async function saveMate($: EngineInterface, saved: Mate) {
  for (let tries = 0; tries < 5; tries++) {
    const { value, version } = await $.store.get(MATES_KEY, { isVersioned: true })
    const { isSet } = await $.store.set(MATES_KEY, withMate(readMates(value), saved), { ifVersion: version })
    if (isSet) return
  }
  $.ui.log('Shellmate could not save ' + saved.look.name)
}

/** The cards of every session, this one's too. Those left behind by a session that is long gone are cleared away. */
async function loadCards($: EngineInterface, now: number): Promise<Card[]> {
  const cards: Card[] = []
  for (const key of await $.store.keys()) {
    if (!key.startsWith(CARD)) continue
    const card = readCard(key.slice(CARD.length), await $.store.get(key)) as Card | null
    if (card && now - card.at < STALE_MS) cards.push(card)
    else await $.store.delete(key)
  }

  return cards
}

/** Tell the other sessions what our mate is doing, when that has changed, and now and then that he is still here. */
async function tell($: EngineInterface, scene: Scene) {
  const who = mate
  if (!who || isOver) return
  const now = await $.clock.now(), id = await $.session.id()
  if (told.id && told.id !== id) await untell($)   // a cleared conversation goes on under another id
  const card = cardOf({ mate: who.id, look: who.look, project: await project($), since, scene }, now)
  const key = JSON.stringify({ ...card, at: 0 })
  if (told.id && now - told.at < (key === told.key ? BEAT_MS : CROWD_MS)) return
  if (mate !== who || isOver) return   // sent home, or the session ended, while this was being worked out
  told = { id, key, at: now }
  await $.store.set(CARD + id, card)
}

async function untell($: EngineInterface) {
  const { id } = told
  told = { id: '', key: '', at: 0 }
  if (id) await $.store.delete(CARD + id)
}

/** See what the other sessions' mates are doing. */
async function lookAround($: EngineInterface) {
  if (!mate) return
  const now = await $.clock.now(), next = crowd(await loadCards($, now), await $.session.id(), now)
  const strip = (all: { shown: Card[]; more: number }) => JSON.stringify([all.more, all.shown.map(card => ({ ...card, at: 0 }))])
  if (strip(next) !== strip(await read($, others))) await update($, others, () => next)
}

/** Put what he is doing now on screen, if that is any different from what is there. */
async function refresh($: EngineInterface) {
  if (!mate) return
  const now = { scene: pet.scene() as Scene, look: mate.look }, key = JSON.stringify(now)
  if (key !== drawn) {
    drawn = key
    await update($, shown, () => now)
  }
  await tell($, now.scene)
}

/** A job for the clock that never runs twice at once: the store can be slower than the clock. */
function alone(job: () => Promise<void>) {
  let isBusy = false

  return async () => {
    if (isBusy) return
    isBusy = true
    try { await job() } catch { /* the store was held by another session: the next round does it */ } finally { isBusy = false }
  }
}

/* ---- who is here ---- */

/** Bring a mate into this session, in place of whoever was here. This project is his home from now on. */
async function bring($: EngineInterface, who: Mate) {
  const isNew = mate?.id !== who.id
  mate = { ...who, home: homeOf(await project($)) }
  if (isNew) {
    since = await $.clock.now()
    pet.lay()
    pet.hatch()
  }
  await saveMate($, mate)
  await decide($, mate.id)
  await refresh($)
  await setView($, { mode: 'mate', isOpen: false })
  await lookAround($)
}

async function sendHome($: EngineInterface) {
  mate = null
  drawn = ''
  await decide($, 'no')
  await setView($, { mode: 'off' })
  await update($, shown, () => null)
  await untell($)
}

/** Who can come into this session: not the ones that are out in another. */
async function free($: EngineInterface): Promise<Mate[]> {
  const now = await $.clock.now(), out = (await loadCards($, now)).filter(card => isFresh(card, now)).map(card => card.mate)

  return offers(await loadMates($), homeOf(await project($)), out)
}

const invite = async ($: EngineInterface) => setView($, { mode: 'invite', mates: (await free($)).slice(0, OFFERS), isSwap: mate !== null })

/** Open the designer: for the mate who is here, or for a new one. */
async function design($: EngineInterface, who: Mate | null) {
  typed = who ? who.look.name : ''
  await setView($, { mode: 'design', id: who?.id ?? '', look: who?.look ?? (draftFor(await loadMates($)) as Look), part: 'guy', hasMate: mate !== null })
}

const redraw = ($: EngineInterface, change: { look?: Look; part?: string }) =>
  update($, view, now => (now.mode === 'design' ? { ...now, ...change } : now))

const leaveDesigner = ($: EngineInterface) => (mate ? setView($, { mode: 'mate', isOpen: false }) : invite($))

/** Done designing. A field left empty takes the name that was showing in it. */
async function finish($: EngineInterface) {
  const now = await read($, view)
  if (now.mode !== 'design') return
  const look = normalizeAppearance({ ...now.look, name: typed.trim() || now.look.name }) as Look
  const id = now.id || (await $.clock.now()).toString(36) + Math.random().toString(36).slice(2, 8)
  await bring($, { id, home: '', look })
}

async function whenToAsk($: EngineInterface): Promise<When> {
  const saved = await $.store.get(WHEN_KEY)

  return saved === 'always' || saved === 'never' ? saved : 'ask'
}

/** The start of a session somebody is looking at: bring the mate who belongs here, ask, or leave them be. */
async function greet($: EngineInterface) {
  // A terminal cannot show his picture yet, and with nothing attached there is nobody to ask.
  if (greeted || !(await $.session.surfaces()).some(surface => surface === 'desktop')) return
  greeted = true
  if ((await read($, view)).mode === 'design') return   // reloaded while you were at it: leave your work alone
  const before = await read($, choice), when = await whenToAsk($)
  if (before === 'no') { await setView($, { mode: 'off' }); return }

  const known = (await loadMates($)).find(one => one.id === before)
  if (known) { await bring($, known); return }
  if (when === 'always') {
    const home = homeOf(await project($)), regular = (await free($)).find(one => one.home === home)
    if (regular) { await bring($, regular); return }
  }
  if (when === 'never') { await setView($, { mode: 'off' }); return }
  await invite($)
}

/* ---- drawing ---- */

type Table = Pick<ElementTable<'desktop'>, 'Box' | 'Button' | 'Input' | 'Progress' | 'Svg' | 'Text'>

const EGG: Pose = { state: 'egg', tool: '', variant: '', settled: true, hatching: false, babies: 0, mood: 1, energy: 1, label: '', needsYou: false }
const STANDING: Pose = { ...EGG, state: 'idle', variant: 'still' }

// The same pictures are asked for again and again, and making one takes a moment.
const pictures = new Map<string, string>()
const PICTURES_MAX = 80
function remembered(key: string, make: () => string) {
  const svg = pictures.get(key) ?? make()
  pictures.delete(key)
  pictures.set(key, svg)
  if (pictures.size > PICTURES_MAX) pictures.delete(pictures.keys().next().value as string)

  return svg
}

function moving(scene: Pose, { name, ...body }: Look) {
  const { state, tool, variant, settled, hatching, babies, mood, energy } = scene, pose = { state, tool, variant, settled, hatching, babies, mood, energy }

  return remembered(JSON.stringify([pose, body]), () => animatedSvg(pose, body, 1))
}

const still = ({ name, ...body }: Look, options: { face?: boolean; scale?: number } = {}) =>
  remembered(JSON.stringify(['still', body, options]), () => stillSvg(body, options))

function drawInvite($: EngineInterface, { Box, Button, Svg, Text }: Table, now: View & { mode: 'invite' }) {
  const { mates, isSwap } = now

  return (
    <Box alignItems="center" gap="md" flexWrap="wrap">
      <Svg source={moving(EGG, (mates[0]?.look ?? draftFor([])) as Look)} {...sized(SCALE.other)} alt={PLUGIN.egg} isInteractive />
      <Box flexDirection="column">
        <Text weight="semibold">{PLUGIN.question}</Text>
        <Text size="caption" dimColor>{mates.length ? PLUGIN.pick : PLUGIN.pitch}</Text>
      </Box>
      <Box alignItems="center" gap="sm" flexWrap="wrap">
        {mates.map(one => (
          <Button key={`bring:${one.id}`} label={PLUGIN.bring(one.look.name)} onPress={() => bring($, one)}>
            <Box alignItems="center" gap="xs">
              <Svg source={still(one.look, { scale: 0.75 })} alt="" />
              <Text>{one.look.name}</Text>
            </Box>
          </Button>
        ))}
        <Button key="design" variant="primary" label={mates.length ? PLUGIN.designNew : PLUGIN.designFirst} onPress={() => design($, null)} />
        {isSwap
          ? <Button key="keep" label={PLUGIN.keep(mate?.look.name ?? '')} onPress={() => leaveDesigner($)} />
          : <Button key="no" label={PLUGIN.notNow} onPress={() => sendHome($)} />}
        {!isSwap && <Button key="never" dimColor plain label={PLUGIN.neverAsk} onPress={async () => { await $.store.set(WHEN_KEY, 'never'); await sendHome($) }} />}
      </Box>
    </Box>
  )
}

function drawDesigner($: EngineInterface, { Box, Button, Input, Svg, Text }: Table, now: View & { mode: 'design' }) {
  const { look, part, id, hasMate } = now
  const [, , options] = (PARTS.find(([key]: [string]) => key === part) ?? PARTS[0]) as [string, string, [string, string][]]
  /** What he would look like with this one on. */
  const picture = (option: string) => {
    if (part === 'color') return swatchSvg(COLORS[option as keyof typeof COLORS])
    if (part === 'guy') return still(withGuy(look, option) as Look)

    return still({ ...look, [part]: option }, { face: part === 'eyes', scale: part === 'eyes' ? 1.5 : 1 })
  }
  const choose = (option: string) => redraw($, { look: (part === 'guy' ? withGuy(look, option) : { ...look, [part]: option }) as Look })

  return (
    <Box gap="lg" flexWrap="wrap">
      <Svg source={moving(STANDING, look)} {...sized(SCALE.preview)} alt={PLUGIN.preview} isInteractive />
      <Box flexDirection="column" gap="sm" flexGrow={1}>
        <Box alignItems="center" gap="md" flexWrap="wrap">
          <Text weight="semibold">{id ? PLUGIN.editing(look.name) : PLUGIN.designing}</Text>
          <Input
            key="name"
            label={PLUGIN.name}
            placeholder={look.name}
            value={typed}
            submitLabel={id ? PLUGIN.save : PLUGIN.hatch}
            onInput={value => { typed = value.slice(0, NAME_MAX) }}
            onSubmit={async value => { typed = value; await finish($) }}
          />
        </Box>
        <Box gap="xs" flexWrap="wrap">
          {PARTS.map(([key, title]: [string, string]) => (
            <Button key={`part:${key}`} label={title} variant={key === part ? 'primary' : 'secondary'} onPress={() => redraw($, { part: key })} />
          ))}
        </Box>
        <Box gap="xs" flexWrap="wrap">
          {options.map(([option, label]) => {
            const isChosen = look[part as keyof Look] === option

            return (
              <Button key={`${part}:${option}`} plain label={isChosen ? PLUGIN.chosen(label) : label} onPress={() => choose(option)}>
                <Box flexDirection="column" alignItems="center" padding="xs" borderStyle="round" borderColor={isChosen ? 'claude' : 'promptBorder'}>
                  <Svg source={picture(option)} alt="" />
                  <Text size="caption" dimColor={!isChosen}>{label}</Text>
                </Box>
              </Button>
            )
          })}
        </Box>
        <Box gap="sm" justifyContent="flex-end" flexWrap="wrap">
          <Button key="random" label={PLUGIN.surprise} onPress={() => redraw($, { look: randomAppearance(Math.random, look.name) as Look })} />
          <Button key="cancel" label={hasMate ? PLUGIN.cancel : PLUGIN.notNow} onPress={() => (hasMate ? leaveDesigner($) : sendHome($))} />
          <Button key="done" variant="primary" label={id ? PLUGIN.save : PLUGIN.hatch} onPress={() => finish($)} />
        </Box>
      </Box>
    </Box>
  )
}

function drawMates($: EngineInterface, { Box, Button, Progress, Svg, Text }: Table, mine: NonNullable<Shown>, crew: { shown: Card[]; more: number }, isOpen: boolean, when: When) {
  const { scene, look } = mine, mood = (pose: Pose) => (pose.needsYou ? 'warning' : 'text')

  return (
    <Box flexDirection="column" gap="sm">
      <Box alignItems="flex-end" gap="lg" flexWrap="wrap">
        <Box alignItems="center" gap="sm">
          <Svg source={moving(scene, look)} {...sized(SCALE.mine)} alt={`${look.name}. ${scene.label}`} isInteractive />
          <Box flexDirection="column" alignItems="flex-start">
            <Button key="menu" plain label={PLUGIN.menu(look.name)} onPress={() => setView($, { mode: 'mate', isOpen: !isOpen })}>
              <Text weight="semibold">{look.name} {isOpen ? '▴' : '▾'}</Text>
            </Button>
            <Text color={mood(scene)}>{scene.label}</Text>
            <Text size="caption" dimColor wrap="truncate-end">{scene.detail || ' '}</Text>
          </Box>
        </Box>
        {crew.shown.map(card => (
          <Box key={card.id} alignItems="center" gap="sm">
            <Svg source={moving(card.scene, card.look)} {...sized(SCALE.other)} alt={`${card.look.name}, in ${card.project}. ${card.scene.label}`} isInteractive />
            <Box flexDirection="column">
              <Text size="caption" weight="semibold">{card.look.name}</Text>
              <Text size="caption" color={mood(card.scene)}>{card.scene.label}</Text>
              <Text size="caption" dimColor wrap="truncate-end">{card.project}</Text>
            </Box>
          </Box>
        ))}
        {crew.more > 0 && <Text size="caption" dimColor>{PLUGIN.more(crew.more)}</Text>}
      </Box>
      {isOpen && (
        <Box alignItems="center" gap="sm" flexWrap="wrap">
          <Button key="edit" label={PLUGIN.edit} onPress={() => design($, mate)} />
          <Button key="swap" label={PLUGIN.swap} onPress={() => invite($)} />
          <Button key="when" label={when === 'always' ? PLUGIN.ask : PLUGIN.every} onPress={async () => {
            await $.store.set(WHEN_KEY, when === 'always' ? 'ask' : 'always')
            await setView($, { mode: 'mate', isOpen: false })
          }} />
          <Button key="hide" label={PLUGIN.hide} onPress={() => sendHome($)} />
          <Progress label={PLUGIN.fullness} value={scene.fullness} />
        </Box>
      )}
    </Box>
  )
}

export const register: Register = on => {
  on('session.start', async ($, e, next) => {
    await $.command.register({
      name: 'shellmate',
      description: PLUGIN.command,
      argumentHint: '[design | hide | always | ask | never]',
      immediate: true,
    })
    $.clock.every(LOOK_MS, alone(() => refresh($)))
    $.clock.every(CROWD_MS, alone(() => lookAround($)))
    const started = await next(e)
    greeted = false
    isOver = false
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
      await sendHome($)

      return { text: PLUGIN.left }
    }
    if (what === 'ask' || what === 'never' || what === 'always') {
      await $.store.set(WHEN_KEY, what)

      return { text: what === 'ask' ? PLUGIN.willAsk : what === 'never' ? PLUGIN.willNotAsk : PLUGIN.willCome }
    }
    if (what && what !== 'design') return { text: PLUGIN.unknown(what) }
    if (!(await $.session.surfaces()).some(surface => surface !== 'terminal')) return { text: PLUGIN.desktopOnly }

    greeted = true
    if (what === 'design') await design($, null)
    else if (mate) await setView($, { mode: 'mate', isOpen: true })
    else if ((await free($)).length) await invite($)
    else await design($, null)

    return { text: PLUGIN.look }
  })

  /* ---- what the session is doing: heard, and passed on as it was ---- */

  on('tool.call', ($, e, next) => {
    // Everything else on `e` is what the tool is run with.
    const { tool, tool_use_id, agentId, consent, requestMeta, ...input } = e as Record<string, unknown>
    pet.hear({ hook_event_name: 'PreToolUse', tool_name: tool, tool_input: input, tool_use_id, agent_id: agentId })

    return next(e)
  })

  on('classic.UserPromptSubmit', ($, e, next) => { pet.hear(e); return next(e) })
  on('classic.PermissionRequest', ($, e, next) => { pet.hear(e); return next(e) })
  on('classic.PostToolUse', ($, e, next) => { pet.hear(e); return next(e) })
  on('classic.PostToolUseFailure', ($, e, next) => { pet.hear(e); return next(e) })
  on('classic.PostToolBatch', ($, e, next) => { pet.hear(e); return next(e) })
  on('classic.Notification', ($, e, next) => { pet.hear(e); return next(e) })
  on('classic.PostCompact', ($, e, next) => { pet.hear(e); return next(e) })
  on('classic.Stop', ($, e, next) => { pet.hear(e); return next(e) })
  on('classic.StopFailure', ($, e, next) => { pet.hear(e); return next(e) })
  on('classic.Interrupt', ($, e, next) => { pet.hear(e); return next(e) })
  on('classic.SessionEnd', async ($, e, next) => {
    pet.hear(e)
    if (e.reason !== 'clear') {   // over: he leaves the other sessions too
      isOver = true
      await untell($)
    }

    return next(e)
  })

  /** How full the context window is, and what was newly spent on this turn (not what the cache served again). */
  on('turn.complete', async ($, e, next) => {
    const done = await next(e)
    const { context } = await $.session.usage()
    const usage = e.agentId ? undefined : e.usage
    const spent = usage ? usage.input_tokens + usage.cache_creation_input_tokens + usage.output_tokens : 0
    pet.measure({ context: context.tokens, window: context.window, spent })

    return done
  })

  /* ---- the band above the message box ---- */

  on('ui.render', { component: 'AbovePrompt' }, async ($, e, next) => {
    const now = await read($, view), mine = await read($, shown)
    if (now.mode === 'off' || e.props.hasSurvey) return next(e)
    if (e.surface === 'terminal') {
      const { Text } = $.ui.resolve(e)

      return mine ? <Text dimColor>{mine.look.name}: {mine.scene.label}</Text> : next(e)
    }

    const table = $.ui.resolve(e) as Table
    if (now.mode === 'invite') return drawInvite($, table, now)
    if (now.mode === 'design') return drawDesigner($, table, now)
    if (!mine) return next(e)

    return drawMates($, table, mine, await read($, others), now.isOpen, now.isOpen ? await whenToAsk($) : 'ask')
  })
}
