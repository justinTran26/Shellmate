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
import { BEAT_MS, REST_MS, ROOM, STALE_MS, cardOf, crowd, draftFor, homeOf, lineUp, linkTo, moveIn, offers, readCard, readMates } from '../src/mates.js'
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
/** Mates to swap with, offered by name before the rest are counted. The latest seen come first. */
const OFFERS = 3
/** Prompts sent past the question before it steps aside. Not an answer, so it is asked again another time. */
const PATIENCE = 2

/** Kept in the store: "always" when your mate comes to new chats without asking, "never" when Shellmate is turned off, in every session at once; anything else is to ask. */
type When = 'ask' | 'always' | 'never'
const WHEN_KEY = 'when'
const MATES_KEY = 'mates'
/** One card for each running session, under its id. */
const CARD = 'out:'

// Change a tag when the shape of its value changes: a value an older version left is then ignored.
const shown = atom({ plugin: 'shellmate', key: 'shown' } as const, null as Shown, { shape: 'shown-2' })
const others = atom({ plugin: 'shellmate', key: 'others' } as const, [] as Card[], { shape: 'others-3' })
const view = atom({ plugin: 'shellmate', key: 'view' } as const, { mode: 'off' } as View, { shape: 'view-4' })
const choice = atom({ plugin: 'shellmate', key: 'choice' } as const, '' as Choice, { shape: 'choice-3' })

// One session, one mate. All of this starts over when the plugin is reloaded.
const pet = new PanelPet()
let mate: Mate | null = null   // set once there is one in this session
let since = 0                  // when he came
let lastBusy = 0               // when something last happened here
let isOff = false              // turned off, here or in another session
let drawn = ''                 // what is on screen, to tell whether anything changed
let told = { id: '', key: '', at: 0 }   // the card the other sessions see
let greeted = false
let passed = 0                 // prompts sent while the question was up
let title = ''                 // what the app calls this chat
let link = ''                  // the app's id for it, for the other sessions to open it by
let isOver = false             // the session has ended: nothing more to tell the others
let typed = ''                 // the name as it is being typed: kept out of the state, so that typing does not redraw the field

const setView = ($: EngineInterface, next: View) => update($, view, () => next)

/** Remember the answer with the conversation, so that coming back to it does not ask again. */
const decide = ($: EngineInterface, answer: Choice) => update($, choice, () => answer, { lasts: 'transcript' })

const project = async ($: EngineInterface) => projectName(await $.session.root()) || 'project'

/* ---- the store, which every session shares ---- */

const loadMates = async ($: EngineInterface): Promise<Mate[]> => readMates(await $.store.get(MATES_KEY))

/** Change the list of mates. Another session may be doing the same at the same moment, so look again if it has moved on. */
async function changeMates($: EngineInterface, change: (mates: Mate[]) => Mate[]) {
  for (let tries = 0; tries < 5; tries++) {
    const { value, version } = await $.store.get(MATES_KEY, { isVersioned: true })
    const { isSet } = await $.store.set(MATES_KEY, change(readMates(value)), { ifVersion: version })
    if (isSet) return
  }
  $.ui.log('Shellmate could not save your mates')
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
  const card = cardOf({ mate: who.id, look: who.look, project: await project($), title, link, since, quiet: isQuiet(scene) ? lastBusy : 0, scene }, now)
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

/** See what the other sessions' mates are doing, and whether anything was changed there that goes for all of them. */
async function lookAround($: EngineInterface) {
  isOff = (await $.store.get(WHEN_KEY)) === 'never'
  if (isOff && (await read($, view)).mode === 'invite') await setView($, { mode: 'off' })
  if (!mate) return
  const { id } = mate, now = await $.clock.now(), saved = (await loadMates($)).find(one => one.id === id)
  if (saved && mate?.id === id) mate = saved   // he may have been given another look
  const next = (isOff ? [] : crowd(await loadCards($, now), await $.session.id(), now)) as Card[]
  const strip = (all: Card[]) => JSON.stringify(all.map(card => ({ ...card, at: 0 })))
  if (strip(next) !== strip(await read($, others))) await update($, others, () => next)
}

const isQuiet = (scene: Scene) => !pet.isBusy && !scene.needsYou

/** Put what he is doing now on screen, if that is any different from what is there. In a chat nobody uses he goes, and he is back when it is used again. */
async function refresh($: EngineInterface) {
  if (!mate) return
  const scene = pet.scene() as Scene, time = await $.clock.now()
  if (!isQuiet(scene)) lastBusy = time
  if (isOff || time - lastBusy >= REST_MS) {
    if (!drawn) return
    drawn = ''
    await update($, shown, () => null)
    await untell($)

    return
  }
  if (!mate) return
  const now = { scene, look: mate.look }, key = JSON.stringify(now)
  if (key !== drawn) {
    drawn = key
    await update($, shown, () => now)
  }
  await tell($, scene)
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

/** A mate comes into this session, in place of whoever was here. `isNews`: he was not known in this project, or he looks different now. */
async function bring($: EngineInterface, who: { id: string; look: Look }, isNews: boolean) {
  const leaving = mate && mate.id !== who.id ? mate.id : '', isNew = mate?.id !== who.id, home = homeOf(await project($))
  if (isNews) await changeMates($, mates => moveIn(mates, who, home, leaving))
  mate = { id: who.id, look: who.look, homes: [home] }
  lastBusy = await $.clock.now()
  if (isNew) {
    since = lastBusy
    pet.lay()
    pet.hatch()
    const { context } = await $.session.usage()
    pet.measure({ context: context.tokens, window: context.window })
  }
  await decide($, who.id)
  await refresh($)
  await showMates($)
  await lookAround($)
}

const showMates = ($: EngineInterface, isOpen = false) => setView($, { mode: 'mate', isOpen })

async function turn($: EngineInterface, when: When) {
  isOff = when === 'never'
  await $.store.set(WHEN_KEY, when)
  await refresh($)
  await lookAround($)
}

/** You asked for him, so Shellmate is on, whatever it was. */
async function summon($: EngineInterface, who: { id: string; look: Look }) {
  if (isOff) await turn($, 'ask')
  await bring($, who, true)
}

/** Send him home from this chat, or turn the offer down. */
async function sendHome($: EngineInterface) {
  mate = null
  drawn = ''
  await decide($, 'no')
  await setView($, { mode: 'off' })
  await update($, shown, () => null)
  await untell($)
}

/** Everybody else you have made. */
const swap = async ($: EngineInterface) =>
  setView($, { mode: 'swap', mates: (offers(await loadMates($), '') as Mate[]).filter(one => one.id !== mate?.id), isAll: false })

/** Open the designer: for the mate who is here, or for a new one. */
async function design($: EngineInterface, who: Mate | null) {
  typed = who ? who.look.name : ''
  await setView($, { mode: 'design', id: who?.id ?? '', look: who?.look ?? (draftFor(await loadMates($)) as Look), part: 'guy' })
}

const redraw = ($: EngineInterface, change: { look?: Look; part?: string }) =>
  update($, view, now => (now.mode === 'design' ? { ...now, ...change } : now))

/** Ask about the mate this project had last, or else the latest seen. */
const invite = async ($: EngineInterface) => setView($, { mode: 'invite', who: (offers(await loadMates($), homeOf(await project($)))[0] ?? null) as Mate | null })

const goBack = ($: EngineInterface) => (mate ? showMates($) : invite($))

/** Done designing. A field left empty takes the name that was showing in it. */
async function finish($: EngineInterface) {
  const now = await read($, view)
  if (now.mode !== 'design') return
  const look = normalizeAppearance({ ...now.look, name: typed.trim() || now.look.name }) as Look
  const id = now.id || (await $.clock.now()).toString(36) + Math.random().toString(36).slice(2, 8)
  await summon($, { id, look })
}

/** Show the chat another mate is in. The app opens it from a link of its own; what is opened is never anything else. */
async function goTo($: EngineInterface, card: Card) {
  const address = linkTo(card.link), { platform } = await $.session.info()
  if (!address) return
  try {
    const { exitCode } = platform === 'windows' ? await $.process.run(['explorer.exe', address])
      : platform === 'macos' ? await $.process.run(['open', address]) : await $.process.run(['xdg-open', address])
    if (exitCode && platform !== 'windows') $.ui.toast(PLUGIN.noWay)   // Explorer says 1 when all is well
  } catch { $.ui.toast(PLUGIN.noWay) }
}

/** The start of a session somebody is looking at. You are asked, unless you have answered in this chat before or have said that he can always come. */
async function greet($: EngineInterface) {
  // A terminal cannot show his picture yet, and with nothing attached there is nobody to ask.
  if (greeted || !(await $.session.surfaces()).some(surface => surface === 'desktop')) return
  greeted = true
  passed = 0
  if ((await read($, view)).mode === 'design') return   // reloaded while you were at it: leave your work alone
  const before = await read($, choice), mates = await loadMates($), home = homeOf(await project($))
  const when = await $.store.get(WHEN_KEY)
  isOff = when === 'never'
  const who = mates.find(one => one.id === before) ?? (when === 'always' ? offers(mates, home)[0] : undefined)
  if (before === 'no' || isOff) await setView($, { mode: 'off' })
  else if (who) await bring($, who, !who.homes.includes(home))
  else await invite($)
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

function drawInvite($: EngineInterface, { Box, Button, Svg, Text }: Table) {
  return (
    <Box alignItems="center" gap="md" flexWrap="wrap">
      <Svg source={moving(EGG, draftFor([]) as Look)} {...sized(SCALE.other)} alt={PLUGIN.egg} isInteractive />
      <Box flexDirection="column">
        <Text weight="semibold">{PLUGIN.question}</Text>
        <Text size="caption" dimColor>{PLUGIN.pitch}</Text>
      </Box>
      <Box alignItems="center" gap="sm" flexWrap="wrap">
        <Button key="design" variant="primary" label={PLUGIN.designFirst} onPress={() => design($, null)} />
        <Button key="no" label={PLUGIN.notNow} onPress={() => sendHome($)} />
        <Button key="never" dimColor plain label={PLUGIN.neverAsk} onPress={async () => { await turn($, 'never'); await setView($, { mode: 'off' }); $.ui.toast(PLUGIN.off) }} />
      </Box>
    </Box>
  )
}

/** May he come in? */
function drawAsk($: EngineInterface, { Box, Button, Svg, Text }: Table, who: Mate) {
  return (
    <Box alignItems="center" gap="md" flexWrap="wrap">
      <Svg source={moving(STANDING, who.look)} {...sized(SCALE.other)} alt={who.look.name} isInteractive />
      <Box flexDirection="column">
        <Text weight="semibold">{PLUGIN.ask(who.look.name)}</Text>
        <Text size="caption" dimColor>{PLUGIN.asking}</Text>
      </Box>
      <Box alignItems="center" gap="sm" flexWrap="wrap">
        <Button key="yes" variant="primary" label={PLUGIN.bring(who.look.name)} onPress={() => summon($, who)} />
        <Button key="other" label={PLUGIN.someone} onPress={() => swap($)} />
        <Button key="no" label={PLUGIN.notNow} onPress={() => sendHome($)} />
        <Button key="always" dimColor plain label={PLUGIN.always} onPress={async () => { await turn($, 'always'); await summon($, who); $.ui.toast(PLUGIN.willCome) }} />
      </Box>
    </Box>
  )
}

function drawSwap($: EngineInterface, { Box, Button, Svg, Text }: Table, now: View & { mode: 'swap' }) {
  const { mates, isAll } = now, offered = isAll ? mates : mates.slice(0, OFFERS), more = mates.length - offered.length

  return (
    <Box alignItems="center" gap="sm" flexWrap="wrap">
      <Text weight="semibold">{PLUGIN.swapping}</Text>
      {offered.map(one => (
        <Button key={`bring:${one.id}`} label={PLUGIN.bring(one.look.name)} onPress={() => summon($, one)}>
          <Box alignItems="center" gap="xs">
            <Svg source={still(one.look, { scale: 0.75 })} alt="" />
            <Text>{one.look.name}</Text>
          </Box>
        </Button>
      ))}
      {more > 0 && <Button key="more" plain dimColor label={PLUGIN.more(more)} onPress={() => setView($, { ...now, isAll: true })} />}
      <Button key="design" label={PLUGIN.designNew} onPress={() => design($, null)} />
      <Button key="keep" label={mate ? PLUGIN.keep(mate.look.name) : PLUGIN.back} onPress={() => goBack($)} />
    </Box>
  )
}

function drawDesigner($: EngineInterface, { Box, Button, Input, Svg, Text }: Table, now: View & { mode: 'design' }) {
  const { look, part, id } = now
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
          <Button key="back" label={PLUGIN.back} onPress={() => goBack($)} />
          <Button key="done" variant="primary" label={id ? PLUGIN.save : PLUGIN.hatch} onPress={() => finish($)} />
        </Box>
      </Box>
    </Box>
  )
}

const mood = (pose: Pose) => (pose.needsYou ? 'warning' : 'text')

/** Another chat's mate. His words are a button that takes you to that chat. Every width is fixed, so nobody moves when somebody's words change. */
function drawOther($: EngineInterface, { Box, Button, Svg, Text }: Table, card: Card, isCompact: boolean) {
  const { scene, look } = card, where = card.title || card.project, doing = scene.needsYou ? PLUGIN.needsYou : scene.label   // short enough never to be cut off
  const words = (
    <Box flexDirection="column" width={isCompact ? ROOM.compact - 3 : ROOM.roomy - 13}>
      <Text size="caption" weight="semibold" wrap="truncate-end">{where}</Text>
      <Text size="caption" color={mood(scene)} dimColor={!scene.needsYou} wrap="truncate-end">{doing}</Text>
    </Box>
  )

  return (
    <Box key={card.id} flexDirection={isCompact ? 'column' : 'row'} alignItems={isCompact ? 'flex-start' : 'center'} gap={isCompact ? 'xs' : 'sm'}>
      <Svg source={moving(scene, look)} {...sized(SCALE.other)} alt={`${look.name}, in ${where}. ${doing}`} isInteractive />
      {card.link ? <Button key={`go:${card.id}`} plain label={PLUGIN.goTo(where, doing)} onPress={() => goTo($, card)}>{words}</Button> : words}
    </Box>
  )
}

/** This chat's mate, with his menu in his name. */
function drawMine($: EngineInterface, { Box, Button, Svg, Text }: Table, { scene, look }: NonNullable<Shown>, isOpen: boolean) {
  return (
    <Box alignItems="center" gap="sm">
      <Svg source={moving(scene, look)} {...sized(SCALE.mine)} alt={`${look.name}. ${scene.label}`} isInteractive />
      <Box flexDirection="column" alignItems="flex-start" width={ROOM.mine - 18}>
        <Button key="menu" plain label={PLUGIN.menu(look.name)} onPress={() => showMates($, !isOpen)}>
          <Text weight="semibold">{look.name} {isOpen ? '▴' : '▾'}</Text>
        </Button>
        <Text color={mood(scene)} wrap="truncate-end">{scene.label}</Text>
        <Text size="caption" dimColor wrap="truncate-end">{scene.detail || ' '}</Text>
      </Box>
    </Box>
  )
}

/** `mine` is null while this chat rests: the others are still there. */
function drawMates($: EngineInterface, table: Table, mine: Shown, others: Card[], isOpen: boolean, columns: number) {
  const { Box, Button, Progress } = table, { isCompact, shown } = lineUp(others, columns, !mine) as { isCompact: boolean; shown: Card[] }

  return (
    <Box flexDirection="column" gap="sm">
      <Box alignItems="flex-end" gap="md" flexWrap="wrap">
        {mine && drawMine($, table, mine, isOpen)}
        {shown.map(card => drawOther($, table, card, isCompact))}
      </Box>
      {mine && isOpen && (
        <Box alignItems="center" gap="sm" flexWrap="wrap">
          <Button key="edit" label={PLUGIN.edit} onPress={() => design($, mate)} />
          <Button key="swap" label={PLUGIN.swap} onPress={() => swap($)} />
          <Button key="hide" label={PLUGIN.hide} onPress={async () => { await sendHome($); $.ui.toast(PLUGIN.left(mine.look.name)) }} />
          <Progress label={PLUGIN.fullness} value={mine.scene.fullness} />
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
      argumentHint: '[design | hide | ask | always | off]',
      immediate: true,
    })
    $.clock.every(LOOK_MS, alone(() => refresh($)))
    $.clock.every(CROWD_MS, alone(() => lookAround($)))
    const started = await next(e)
    link = (await $.env.get('CLAUDE_CODE_HOST_SESSION_ID')) ?? ''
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
      const name = mate?.look.name ?? 'Your Shellmate'
      await sendHome($)

      return { text: PLUGIN.left(name) }
    }
    if (what === 'off' || what === 'never') {
      await turn($, 'never')

      return { text: PLUGIN.off }
    }
    const isOn = what === 'on' || what === 'ask' || what === 'always'
    if (what && what !== 'design' && !isOn) return { text: PLUGIN.unknown(what) }
    const said = what === 'always' ? PLUGIN.willCome : PLUGIN.on
    if (isOn) await turn($, what === 'always' ? 'always' : 'ask')
    if (!(await $.session.surfaces()).some(surface => surface !== 'terminal')) return { text: isOn ? said : PLUGIN.desktopOnly }

    greeted = true
    const [who] = offers(await loadMates($), homeOf(await project($)))
    if (what === 'design' || (!mate && !who)) await design($, null)
    else if (mate) {
      if (isOff) await turn($, 'ask')
      lastBusy = await $.clock.now()   // he may have been resting
      await refresh($)
      await showMates($, !isOn)
    } else if (who) await summon($, who)
    if (isOn) return { text: said }

    return { text: PLUGIN.look }
  })

  /* ---- what the session is doing: heard, and passed on as it was ---- */

  on('tool.call', ($, e, next) => {
    // Everything else on `e` is what the tool is run with.
    const { tool, tool_use_id, agentId, consent, requestMeta, ...input } = e as Record<string, unknown>
    pet.hear({ hook_event_name: 'PreToolUse', tool_name: tool, tool_input: input, tool_use_id, agent_id: agentId })

    return next(e)
  })

  on('classic.UserPromptSubmit', async ($, e, next) => {
    pet.hear(e)
    title = e.session_title || title
    // You have seen the question and gone on working. It does not stay in the way.
    const now = await read($, view)
    if (now.mode === 'invite' && ++passed >= PATIENCE) await setView($, { mode: 'off' })

    return next(e)
  })
  on('classic.SessionStart', ($, e, next) => { title = e.session_title || title; return next(e) })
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
    if (now.mode === 'invite') return now.who ? drawAsk($, table, now.who) : drawInvite($, table)
    if (now.mode === 'swap') return drawSwap($, table, now)
    if (now.mode === 'design') return drawDesigner($, table, now)
    const rest = await read($, others)

    return mine || rest.length ? drawMates($, table, mine, rest, now.isOpen, e.props.bodyColumns) : next(e)
  })
}
