/**
 * Shellmate as a Claude Code plugin. You design a mate, and he stands right
 * above the message box and acts out what this session is doing, next to the
 * mates of the other sessions you have running. This file is only the wiring
 * between Claude Code and the engine in src/, which knows nothing of plugins.
 *
 * He is drawn in the band above the message box, never in a pane: a pane takes
 * a side of the window, and one mate is not worth that. The dashboard, with every
 * chat you have running, is one, and only comes up when you ask for it.
 *
 * It watches and never decides: every hook passes on what it was given,
 * unchanged. The one thing it keeps for itself is a message that is only his
 * name, "shellmate", which is for him. Nothing leaves this computer. What is kept on disk, in the
 * plugin's own store, is listed in SECURITY.md.
 */
import { atom, read, update } from 'claude-code'
import type { ElementTable, EngineInterface, Register, RenderChildren, RenderElement } from 'claude-code'

import { NAME_MAX, PARTS, cleanName, normalizeAppearance, randomAppearance, withGuy } from '../src/appearance.js'
import { Film } from '../src/film.js'
import { COMMAND_WORDS, DONE, PLUGIN } from '../src/labels.js'
import { isByItself, overIn, projectName } from '../src/live.js'
import { BEAT_MS, GROUPS, LOW, NAMED_MAX, NOBODY, ROOM, STALE_MS, asSaved, asTheyAre, boardOf, callersIn, cardOf, chatOf, choicesIn, crowd, draftFor, hasLeft, homeOf, isAsked, isDone, isStuck, lastUses, lineUp, linkTo, mayGo, moveIn, offers, readCard, readMates, restAfter, restyled, standIn, stillOut } from '../src/mates.js'
import { GOES_ON, GOODBYE_MS, PanelPet, goodbye } from '../src/panel.js'
import { chatTitle } from '../src/parser.js'
import { SCREEN } from '../src/render.js'
import { EGG_MS, animatedSvg, greetingSvg, restingSvg, stillSvg, swatchSvg } from '../src/svg.js'
import { COLORS } from '../src/wardrobe.js'
import type { Board, Card, Choice, Crowd, Group, Listed, Look, Mate, Pose, Scene, Shown, View } from '../types'

/** How often to look whether the picture should change. The picture moves by itself in between. */
const LOOK_MS = 250
/** How often to look at what the other sessions' mates are doing, and at most how often to tell them about ours. */
const CROWD_MS = 1000
/** No look around for this long: the computer was asleep. Everybody's card is old then, so for WAKING_MS nobody is taken to be gone. */
const SLEPT_MS = 20000, WAKING_MS = 2500
/** The end of a transcript, in bytes, that has the chat's name in it: Claude Code writes it there again whenever it gets far from the end. */
const TAIL = 65536
/** Screen pixels to one of his. */
const SCALE = { mine: 1.5, other: 1 }
/** How big he is while you design him: as big as leaves the choices beside him on one line, from this many cells on. */
const PREVIEW = [[90, 2], [60, 1.5], [0, 1]] as const
/** Narrower than this, in cells, the choices are under him and not beside him. */
const BESIDE_HIM = 60
/** Said to the drawing's element and not in the drawing, so that one drawing does for every size. */
const sized = (scale: number) => ({ width: SCREEN.W * scale, height: SCREEN.H * scale })
/** Prompts that are yours: typed here, in the desktop app or on your phone. Not another session's, or a plugin's. */
const YOURS = ['composer', 'sdk', 'bridge', 'unclassified']
/** The tools that can go on for long once you have said yes. A hook on a call that runs costs some tools a little (a web search can no longer move to the background), so only on these. */
const LONG_ONES = ['Bash', 'PowerShell'] as const

/** Kept in the store: "always" when your mate comes to new chats without asking, "never" when Shellmate is turned off, in every session at once; anything else is to ask. */
type When = 'ask' | 'always' | 'never'
const WHEN_KEY = 'when'
/** What that was before Shellmate was turned off, so that it is the same again once it is back on. */
const BEFORE_KEY = 'whenBefore'
const MATES_KEY = 'mates'
/** One card for each running session, under its id. */
const CARD = 'out:'
/** The same for one that has no mate. A key of its own, since a chat that still runs an older version would draw somebody who does not exist. */
const EGG_CARD = 'egg:'
/** Under a session's id: when you sent its mate home from another chat's row. */
const SENT = 'home:'
/** Under a session's id: when you went to it from the dashboard in another chat, so that you have the dashboard there too. */
const CALLED = 'panel:'
/** Under a mate's id: the chat he is in. Whichever you used him in last writes itself down here, so that he is never in two, however long the one before has been quiet. */
const PLACE = 'in:'
/** Going to a chat from the dashboard is for the moment you get there, and not for hours later. */
const CALLED_MS = 15000

/** The dashboard's id with Claude Code, and how wide it would like to be, in cells. */
const BOARD = 'shellmate-chats', BOARD_WIDTH = 46

// Change a tag when the shape of its value changes: a value an older version left is then ignored.
const shown = atom({ plugin: 'shellmate', key: 'shown' } as const, null as Shown, { shape: 'shown-7' })
const gone = atom({ plugin: 'shellmate', key: 'gone' } as const, null as Mate | null, { shape: 'gone-1' })   // yours, while he is in another chat: then this one asks whether he should come back
const others = atom({ plugin: 'shellmate', key: 'others' } as const, { cards: [], rest: [], more: 0, needing: 0, busy: [] } as Crowd, { shape: 'others-11' })
const unfolded = atom({ plugin: 'shellmate', key: 'unfolded' } as const, false as boolean, { shape: 'unfolded-1' })   // whether you want to see who the "+3 more" are
const board = atom({ plugin: 'shellmate', key: 'board' } as const, null as Board, { shape: 'board-2' })   // null while it is closed, and then the row is there
const view = atom({ plugin: 'shellmate', key: 'view' } as const, { mode: 'off' } as View, { shape: 'view-4' })
const choice = atom({ plugin: 'shellmate', key: 'choice' } as const, '' as Choice, { shape: 'choice-3' })
const chosenIn = atom({ plugin: 'shellmate', key: 'chosenIn' } as const, '' as string, { shape: 'chosenIn-1' })   // the app's id for the chat you said it in

// One session, one mate. All of this starts over when the plugin is reloaded.
const pet = new PanelPet()
let mate: Mate | null = null   // set once there is one in this session
let since = 0                  // when he came
let lastBusy = -Infinity       // when something last happened here
let waits = 0                  // since when it has needed you, or 0
let calledAt = 0               // when you last came here from the dashboard in another chat, until that is seen to
let isOpening = false          // the dashboard is about to come up
let hasBoard = false           // it is up, or was when last looked at
let sentAt = 0                 // when you last sent him home: the chat is out of the others' rows until something happens here
let hasMates = false           // you have designed one: before that, nobody hears of this chat
let used = 0                   // when you last wrote here, or brought him in
let isAway = false             // used in another chat since: he is there until this one is used again
let placedAs = ''              // what this chat goes by where it is written down that he is in it
let settling: Promise<unknown> = Promise.resolve()   // until that is written
let closes = 0                 // how often you have closed it here, for whoever is just on his way in to notice
let isOff = false              // turned off, here or in another session
let drawn = ''                 // what is on screen, to tell whether anything changed
let leaving = 0                // when he has finished waving goodbye; 0 when nobody is going
let told = { id: '', as: CARD, key: '', at: 0 }   // the card the other sessions see, and whether it is a mate's or an egg's
let greeted = false
let title = ''                 // what the app calls this chat
let lastRead = ''              // the transcript, and how long it was, when that was last looked up in it
let answered: Choice = ''      // your answer in this chat: /clear forgets the one that is kept with the conversation
let link = ''                  // the app's id for it, for the other sessions to open it by
let windowSize = 0             // of the model he was last measured against
let isOver = false             // the session has ended: nothing more to tell the others
let isHatching = false         // the designer is being finished: a second click on the button changes nothing
let lastRound = 0              // when it last looked around, to tell whether the computer has been asleep
let awake = -Infinity          // when it was found to have been
let typed = ''                 // the name as it is being typed: kept out of the state, so that typing does not redraw the field

/** Your answer, once you have closed it in this chat. */
const CLOSED = 'closed'

const setView = ($: EngineInterface, next: View) => update($, view, () => next)

/** Which chat this is: the app's id for it, or where the app gives none its session's. */
const thisChat = async ($: EngineInterface) => link || $.session.id()

/** Remember the answer with the conversation, so that coming back to it does not ask again. */
async function decide($: EngineInterface, answer: Choice) {
  answered = answer
  const here = await thisChat($)
  await update($, chosenIn, () => here, { lasts: 'transcript' })
  await update($, choice, () => answer, { lasts: 'transcript' })
}

/** What you said in this chat. One that began as a copy of another brings the answer you gave there: that was about the other one, so here you are asked. */
async function answerHere($: EngineInterface) {
  const where = await read($, chosenIn)
  if (where && where !== (await thisChat($))) await decide($, '')

  return read($, choice)
}

const project = async ($: EngineInterface) => projectName(await $.session.root()) || 'project'

/** What this chat is called: a new one has no name yet, and goes by its project. */
const chatName = async ($: EngineInterface) => title || project($)

/* ---- the store, which every session shares ---- */

const loadMates = async ($: EngineInterface): Promise<Mate[]> => readMates(await $.store.get(MATES_KEY))

/** Change the list of mates. Another session may be doing the same at the same moment, so look again if it has moved on. */
async function changeMates($: EngineInterface, change: (mates: Mate[]) => Mate[]) {
  for (let tries = 0; tries < 5; tries++) {
    const { value, version } = await $.store.get(MATES_KEY, { isVersioned: true })
    const { isSet } = await $.store.set(MATES_KEY, change(readMates(value)), { ifVersion: version })
    if (isSet) return
  }
  $.ui.log(PLUGIN.notSaved)
}

/** What can wait: when another session is holding the store just now, the next look around does it. */
const orNext = async (job: Promise<unknown>) => { try { await job } catch { /* as above */ } }

/** Clear something away that nobody keeps up any more. It may just have been written again, since every session wakes at once after a night's sleep: so look once more, and leave it if it has moved on. */
async function drop($: EngineInterface, key: string, isOld: (value: unknown) => boolean) {
  try {
    const { value, version } = await $.store.get(key, { isVersioned: true })
    if (isOld(value)) await $.store.delete(key, { ifVersion: version })
  } catch { /* another session is at it: it can wait */ }
}

const writtenAt = (card: unknown) => (card as { at?: unknown } | null | undefined)?.at

/** The cards of every session, this one's too, but for those you have sent home. Those left behind by a session that is long gone are cleared away. */
async function loadCards($: EngineInterface, now: number): Promise<Card[]> {
  const me = await $.session.id(), cards: Card[] = [], sent = new Map<string, number>(), isOld = (at: unknown) => !(now - Number(at) < STALE_MS)
  for (const key of await $.store.keys()) {
    const kind = [CARD, EGG_CARD, SENT, CALLED].find(one => key.startsWith(one))
    if (!kind) continue
    const id = key.slice(kind.length), value = await $.store.get(key)
    if (kind === CALLED) {
      if (isOld(value)) await drop($, key, isOld)
      else if (id === me) calledAt = Number(value)
      continue
    }
    if (kind === SENT) {
      const at = Number(value)
      if (isOld(at)) await drop($, key, isOld)
      else sent.set(id, at)
      if (id === told.id && at > sentAt) sentAt = at   // it was you, in another chat: refresh() takes him away
      continue
    }
    const card = readCard(id, value) as Card | null
    const isBefore = card && link && card.link === link && id !== me   // this very chat, under the id it had before it was cleared: not another one he is in
    if (card && !isOld(card.at)) { if (!isBefore) cards.push(card) }
    else if (isOld(writtenAt(value))) await drop($, key, latest => isOld(writtenAt(latest)))   // a newer version may write cards that this one cannot read: those stay
  }

  return stillOut(cards, sent) as Card[]
}

/** The mates in the other sessions, by id: `taken` are all of them, `busy` those at work. */
const loadTaken = async ($: EngineInterface): Promise<{ busy: string[]; taken: string[] }> => {
  const now = await $.clock.now(), me = await $.session.id(), cards = await loadCards($, now)

  return { busy: (crowd(cards, me, now) as Crowd).busy, taken: [...lastUses(cards.filter(card => card.id !== me), now).keys()] as string[] }
}

/** He is in this chat from now on, and in no other. */
function settle($: EngineInterface, id: string) {
  settling = (async () => {
    const here = await thisChat($)
    placedAs = here
    await $.store.set(PLACE + id, here)
  })().catch(() => {})   // the store was held by another session: his card says it too

  return settling
}

/** He has left it, and is free to go anywhere. */
async function release($: EngineInterface, id: string) {
  await settling
  try {
    const { value, version } = await $.store.get(PLACE + id, { isVersioned: true })
    if (value && value === placedAs) await $.store.delete(PLACE + id, { ifVersion: version })
  } catch { /* as above */ }
}

/** Who is in this chat at the moment: nobody while he is in another one. */
const whoIsHere = () => (isAway ? null : mate)

/** What there is to say about this chat: what goes on here, and whose mate it is if there is one. */
async function cardHere($: EngineInterface, scene: Scene, now: number) {
  const where = await project($), who = lastBusy < sentAt ? null : whoIsHere()   // nor has it anybody while he is sent home from another chat

  return cardOf({ mate: who?.id ?? '', look: who?.look ?? NOBODY, project: where, title, link, since, used, quiet: isQuiet(scene) ? lastBusy : 0, waits, isOut: !who && answered === CLOSED, scene }, now) as Omit<Card, 'id'>
}

/** Tell the other sessions what goes on here, and whose mate it is if there is one, when that has changed, and now and then that this chat is still there. */
async function tell($: EngineInterface, scene: Scene) {
  const who = whoIsHere(), as = who ? CARD : EGG_CARD
  if (isOver || (!who && !hasMates)) return
  const now = await $.clock.now(), id = await $.session.id()
  if (told.id && (told.id !== id || told.as !== as)) await untell($)   // a cleared conversation goes on under another id
  const card = await cardHere($, scene, now)
  const key = JSON.stringify({ ...card, at: 0 })
  if (told.id && now - told.at < (key === told.key ? BEAT_MS : CROWD_MS)) return
  if (whoIsHere() !== who || isOver || isOff) return   // sent home, turned off or gone, or the session ended, while this was being worked out
  const isFirst = !told.id
  told = { id, as, key, at: now }
  try { await $.store.set(as + id, card) } catch (error) { told.key = ''; told.at = 0; throw error }   // another session was holding the store: nobody has heard it, so say it again
  if (isFirst && told.id === id && told.as === as) await $.store.delete((who ? EGG_CARD : CARD) + id)   // the plugin was reloaded, and does not know what it had told them before
}

async function untell($: EngineInterface) {
  const { id, as } = told
  told = { id: '', as: CARD, key: '', at: 0 }
  if (!id) return
  await $.store.delete(as + id)
  if (sentAt) await $.store.delete(SENT + id)   // he has gone, so it need not be said any more
}

/**
 * See whether you have renamed this chat, for the other sessions to call it by. No event says so, but it is in the
 * chat's own transcript at once, also while nothing is going on here. Only the name is taken from it.
 */
async function readTitle($: EngineInterface) {
  if (!told.id) return   // no card for it to be on
  const { transcriptPath } = await $.session.info()
  if (!transcriptPath) return
  const { size } = await $.fs.stat(transcriptPath), now = transcriptPath + ':' + size
  if (now === lastRead) return
  const offset = Math.max(0, size - TAIL)
  title = chatTitle(await $.fs.read(transcriptPath, { offset, length: size - offset })) || title
  lastRead = now
}

/** The mates you are being asked about, as they look now: one may have been changed in another chat since the question came up. */
const refreshAsked = (now: View, saved: Mate[]): View => {
  if (now.mode !== 'swap' && (now.mode !== 'invite' || !now.who)) return now
  const before = now.mode === 'swap' ? now.mates : [now.who!], after = asTheyAre(before, saved) as Mate[]
  if (after === before) return now

  return now.mode === 'swap' ? { ...now, mates: after } : { ...now, who: after[0]! }
}

/** See what the other sessions' mates are doing, and whether anything was changed there that goes for all of them. */
async function lookAround($: EngineInterface) {
  const when = await $.store.get(WHEN_KEY), up = await read($, view), wasOff = isOff
  isOff = when === 'never'
  if (wasOff && !isOff && !mate && greeted && up.mode === 'off') {
    // Turned on again in another chat, and this one was opened while it was off: the mate it had is back, and if you have not closed it here you are asked, or have him at once where he may always come.
    const before = await read($, choice), all = await loadMates($), who = all.find(one => one.id === before)
    if (who) return bring($, who, false, false)
    const free = when === 'always' ? offers(all, homeOf(await project($)), await loadTaken($))[0] as Mate | undefined : undefined
    if (before !== CLOSED) return free ? bring($, free, true, false) : invite($)
  }
  // Turned off, here or in another chat: nothing is asked any more.
  if (isOff && (up.mode === 'invite' || up.mode === 'swap')) await (mate ? showMates($) : setView($, { mode: 'off' }))
  if (!mate && !greeted) return   // nobody is looking at this session
  // What is on screen is read last: reading the store takes a moment, and you may have answered in it.
  const was = mate, mates = await loadMates($), home = homeOf(await project($)), asked = await read($, view)
  hasMates = mates.length > 0
  if (asked.mode === 'invite' && (asked.who || mates.length)) {
    // Your first may have been designed in another chat since you were asked: no need for a second.
    const who = mates.find(one => one.id === asked.who?.id) ?? asked.who ?? (offers(mates, home)[0] as Mate)
    if (when === 'always') return bring($, who, !who.homes.includes(home), false)   // "always" was said in another chat: that goes for this one
    if (!asked.who) await update($, view, (latest): View => (latest.mode === 'invite' && !latest.who ? { mode: 'invite', who } : latest))
  }
  if (refreshAsked(asked, mates) !== asked) await update($, view, latest => refreshAsked(latest, mates))
  const id = mate?.id, saved = mates.find(one => one.id === id), me = await $.session.id(), now = await $.clock.now(), cards = isOff || (!mate && !hasMates) ? [] : asSaved(await loadCards($, now), mates) as Card[]
  if (saved && mate === was) mate = saved   // he may have been given another look: there, that is, and not here while the list was being read
  if (calledAt) await answerCall($, me, now)
  const uses = lastUses(cards, now)
  if (mate) {
    await settling
    const who = mate.id, before = used, place = await $.store.get(PLACE + who), here = await thisChat($)
    if (place && place === placedAs && placedAs !== here) await settle($, who)   // a cleared conversation goes on under another id
    // refresh() takes him off the screen, or puts him back. You may have written here in the meantime: then he is here.
    else if (mate?.id === who && used === before) isAway = hasLeft({ id: me, mate: who, used }, uses) || (typeof place === 'string' && place !== here)
  }
  await seeBoard($, cards)
  // The work here goes on without him: somebody who is free takes over, so that you still see it. Not while you are choosing or designing, nor while Shellmate is off: then nobody says where he is.
  const taker = !isOff && isAway && !isQuiet(pet.scene() as Scene) && asked.mode === 'mate' ? standIn(mates.filter(one => one.id !== mate?.id), home, uses) as Mate | undefined : undefined   // not himself, who may be in a chat that says nothing
  if (taker) return bring($, taker, false, false)
  const next = crowd(cards, me, now, await read($, unfolded) ? NAMED_MAX : 0) as Crowd
  pet.callers = callersIn(next)
  const still = (list: Card[]) => list.map(card => ({ ...card, at: 0 })), strip = (all: Crowd) => JSON.stringify({ ...all, cards: still(all.cards), rest: still(all.rest) })
  if (strip(next) !== strip(await read($, others))) await update($, others, () => next)
}

/* ---- the dashboard ---- */

/** Keep it up to date while it is open, and nothing of it once it is closed. */
async function seeBoard($: EngineInterface, cards: Card[]) {
  const isUp = isOpening || (await $.ui.panes()).some(pane => pane.id === BOARD)
  if (!isUp && !hasBoard && !(await read($, board))) return
  hasBoard = isUp
  const before = await read($, board), me = await $.session.id(), now = await $.clock.now()
  // This chat is always on it, also when it has been quiet for so long that the others no longer hear of it: he is here, and you can change him.
  const all = isUp && !isOff && (mate || hasMates) ? [...cards.filter(card => card.id !== me), { ...(await cardHere($, pet.scene() as Scene, now)), id: me }] : []
  const next: Board = isUp ? { ...(boardOf(all, me, now) as { chats: Listed[]; more: number }), why: isOff ? 'off' : mate || hasMates ? '' : 'new' } : null
  // It may have been closed while this was put together: then it stays closed, or the row would wait for it for ever.
  if (JSON.stringify(next) !== JSON.stringify(before)) await update($, board, latest => (isUp && !hasBoard ? latest : next))
}

/** Bring it up to date at once, before what is open on it closes, so that you never see how it was before. */
async function fillBoard($: EngineInterface) {
  if (hasBoard) await seeBoard($, asSaved(await loadCards($, await $.clock.now()), await loadMates($)) as Card[])
}

/** Open it, or bring it to the front, and say whether there is a place for it. It is filled first, so that it does not come up empty. */
async function openBoard($: EngineInterface) {
  isOpening = true
  try {
    const mates = await loadMates($)
    hasMates = mates.length > 0
    await seeBoard($, isOff ? [] : asSaved(await loadCards($, await $.clock.now()), mates) as Card[])

    const { isPlaced } = await $.ui.open({ id: BOARD, title: PLUGIN.boardTitle, columns: BOARD_WIDTH })
    if (!isPlaced) {
      await $.ui.close({ id: BOARD })   // or Claude Code keeps it waiting for a place, and the row would wait too
      await boardIsGone($)
    }

    return isPlaced
  } finally { isOpening = false }
}

/** It is closed, so the row is there again, at once and not when it is next looked at. */
async function boardIsGone($: EngineInterface) {
  hasBoard = false
  if (await read($, board)) await update($, board, () => null)
}

/** It is the dashboard or the row, never both. All that the row has is on the dashboard too, so only what you type opens the row, and that closes the dashboard. */
async function closeBoard($: EngineInterface) {
  if (!hasBoard) return
  await $.ui.close({ id: BOARD })
  await boardIsGone($)
}

/** The same from a button, where nothing else says that there is no place for it. */
const showBoard = async ($: EngineInterface) => { if (!(await openBoard($))) $.ui.toast(PLUGIN.boardNowhere) }

/** You came here with a click on the dashboard in another chat: so it is here too, and has not gone just because you used it. */
async function answerCall($: EngineInterface, me: string, now: number) {
  const isNow = now - calledAt < CALLED_MS
  calledAt = 0
  await $.store.delete(CALLED + me)
  if (isNow) await openBoard($)
}

const isQuiet = (scene: Scene) => !pet.isBusy && (!scene.needsYou || isStuck(scene) || isAsked(scene))

/** He goes: he waves goodbye first, and refresh() takes him away. The other chats' rows lose him at once. */
async function leave($: EngineInterface, look: Look, why: 'home' | 'away' | 'quiet') {
  drawn = ''
  if (why === 'quiet' && mate) void release($, mate.id)
  leaving = (await $.clock.now()) + GOODBYE_MS
  const chat = await chatName($)
  await update($, shown, () => ({ scene: goodbye(why) as Scene, look, chat }))
  await untell($)
}

/** The session is over: he leaves the other sessions too. */
async function end($: EngineInterface) {
  isOver = true
  await untell($)
  if (mate) await release($, mate.id)
}

/** He is gone from the screen, and with nobody else to come so is the row he stood in. */
async function clear($: EngineInterface) {
  drawn = ''
  leaving = 0
  await update($, shown, () => null)
  if (!mate) await update($, view, (now): View => (now.mode === 'mate' ? { mode: 'off' } : now))
}

/** Whether yours is in another chat (`who`) or not (null). */
async function seeGone($: EngineInterface, who: Mate | null) {
  if (JSON.stringify(await read($, gone)) !== JSON.stringify(who)) await update($, gone, () => who)
}

/**
 * Put what he is doing now on screen, if that is any different from what is there. He goes when you use him in another chat
 * or send him home from there, and is back when this one is used again. What goes on here without him the other chats still see.
 * When nobody has used the chat for long he sleeps on here, and only the other chats' rows lose him.
 */
async function refresh($: EngineInterface) {
  const time = await $.clock.now()
  const elsewhere = isAway && !isOff ? mate : null
  if (leaving && (isOff || time >= leaving)) {   // turned off: he does not stay for goodbyes
    await seeGone($, elsewhere)   // first, so that the question takes his place and there is not nothing for a moment
    await clear($)
  }
  const scene = pet.scene() as Scene
  if (!isQuiet(scene)) lastBusy = time
  waits = scene.needsYou ? waits || time : 0
  const isSent = lastBusy < sentAt, isResting = isSent || time - lastBusy >= restAfter(scene)
  if (!mate || isOff || isAway || isSent) {
    if (mate && drawn && !isOff) return leave($, mate.look, isAway ? 'away' : 'quiet')
    if (!leaving) await seeGone($, elsewhere)
    if (drawn) await clear($)
    if (greeted && !isOff && !isResting) await tell($, scene)
    else await untell($)

    return
  }
  const chat = await chatName($)
  if (!mate) return
  leaving = 0
  const now = { scene, look: mate.look, chat }, key = JSON.stringify(now)
  if (key !== drawn) {
    drawn = key
    await update($, shown, () => now)
  }
  await seeGone($, null)
  if (isResting) await untell($)
  else await tell($, scene)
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

/** How full the context window is, and what was newly spent. Another model can have a window of another size, and then there is another amount of room in it. */
async function measure($: EngineInterface, spent = 0) {
  const { context } = await $.session.usage()
  pet.measure({ context: context.tokens, window: context.window, spent })
  if (context.window === windowSize) return
  windowSize = context.window
  void findRoom($)   // not waited for: it is counted, which takes a moment
}

/** How full it can get before Claude Code makes room by itself, which can be well before the window's end. The estimate is made on this computer. */
async function findRoom($: EngineInterface) {
  try {
    const { context } = await $.session.usage({ breakdown: 'summary' })
    pet.measure({ window: context.window, room: context.breakdown?.rawMaxTokens })
  } catch { /* not known: then the window's end it is */ }
}

/* ---- who is here ---- */

/**
 * A mate comes into this session, in place of whoever was here. `isNews`: he was not known in this project, or he looks
 * different now. `isYou`: it is you who brought him, so he leaves the chat he was in. If not (you only opened this chat,
 * or he takes over from another) and he is in another, he comes once you write here. `isBorn`: you have just designed him.
 */
async function bring($: EngineInterface, who: { id: string; look: Look }, isNews: boolean, isYou = true, isBorn = false) {
  const before = closes, isClosed = () => closes !== before   // you may close it while he is on his way: then he does not come
  const leaving = mate && mate.id !== who.id ? mate.id : '', isNew = mate?.id !== who.id, home = homeOf(await project($))
  if (isNews) await changeMates($, mates => moveIn(mates, who, home, leaving))
  // Back in a chat he was in before: he may be in another one by now, also where that has been quiet for long. New to this one he comes, but for the work he is at.
  const place = !isYou && answered === who.id ? await $.store.get(PLACE + who.id) : undefined
  const now = await $.clock.now(), isElsewhere = !isYou && (hasLeft({ id: await $.session.id(), mate: who.id, used: 0 }, lastUses(await loadCards($, now), now)) || (typeof place === 'string' && place !== (await thisChat($))))
  if (isClosed()) return
  if (leaving) void release($, leaving)
  if (!isElsewhere) await settle($, who.id)
  if (isClosed()) return void release($, who.id)
  mate = { id: who.id, look: who.look, homes: [home] }
  pet.id = who.id
  lastBusy = now
  used = isYou ? now : 0
  isAway = isElsewhere
  const isStandIn = isNew && Boolean(leaving) && !isYou   // he goes on with what the other one was doing, in his place in the row
  if (isNew && !isStandIn) since = lastBusy
  // A new one hatches, and one you have just designed takes his time over it. But not while the chat needs you: he would not know that it does.
  if (isNew && !isStandIn && !(pet.scene() as Scene).needsYou) {
    pet.lay(isBorn ? EGG_MS : 0)
    if (!isBorn) pet.hatch()
    await measure($)
  }
  if (isClosed()) return
  await decide($, who.id)
  await orNext(refresh($))   // he is here all the same
  await orNext(fillBoard($))
  if (isClosed()) return
  await showMates($)
  await orNext(lookAround($))
}

const showMates = ($: EngineInterface, isOpen = false) => setView($, { mode: 'mate', isOpen })

async function turn($: EngineInterface, when: When) {
  isOff = when === 'never'
  const before = isOff ? await $.store.get(WHEN_KEY) : undefined
  if (isOff && before !== 'never') await $.store.set(BEFORE_KEY, before === 'always' ? 'always' : 'ask')   // turned off twice: the first counts
  await $.store.set(WHEN_KEY, when)
  await refresh($)
  await lookAround($)
}

/** Turn Shellmate on again, the way it was. */
async function turnBackOn($: EngineInterface): Promise<When> {
  const now = await $.store.get(WHEN_KEY), was = now === 'never' ? await $.store.get(BEFORE_KEY) : now, when = was === 'always' ? 'always' : 'ask'
  await turn($, when)

  return when
}

/** The same from the dashboard. This chat finds out by looking around, as every other does, and so asks you too. */
async function turnOnHere($: EngineInterface) {
  if ((await $.store.get(WHEN_KEY)) === 'never') await $.store.set(WHEN_KEY, (await $.store.get(BEFORE_KEY)) === 'always' ? 'always' : 'ask')
  await lookAround($)
  await refresh($)
}

/**
 * You asked for him, so Shellmate is on, whatever it was. The button you pressed may have been there for hours, and he
 * may have been given another look in another chat since: he comes as he is now. `isDesigned`: this look is the new one.
 * `isBorn`: and so is he.
 */
async function summon($: EngineInterface, who: { id: string; look: Look }, isDesigned = false, isBorn = false) {
  if (isOff) await turnBackOn($)
  const saved = isDesigned ? undefined : (await loadMates($)).find(one => one.id === who.id)
  await bring($, saved ?? who, true, true, isBorn)
}

/** Send him home from this chat, or turn the offer down. */
async function sendHome($: EngineInterface) {
  const look = drawn ? mate?.look : undefined
  await forget($)
  if (look) {
    await leave($, look, 'home')
    await showMates($)

    return
  }
  await setView($, { mode: 'off' })
  await clear($)
  await untell($)
}

/** This chat has no mate any more, and does not ask for one: it is closed here until you call for him. */
async function forget($: EngineInterface) {
  const id = mate?.id
  closes += 1
  mate = null
  drawn = ''   // at once, or the next look would take him away before he has waved
  sentAt = await $.clock.now()
  await decide($, CLOSED)
  if (id) void release($, id)
}

/** The X: all of it goes at once, from this chat only. What you opened from his menu goes first, and he stays: a click there never costs you more than what you see it on. */
async function closeRow($: EngineInterface) {
  const now = await read($, view), name = drawn ? mate?.look.name : undefined
  if (mate && (now.mode === 'design' || now.mode === 'swap')) return showMates($)
  await forget($)
  await setView($, { mode: 'off' })
  await clear($)
  await untell($)
  if (name) $.ui.toast(PLUGIN.left(name))
}

/** Everybody else you have made: not the one who is here, nor the one you were just asked about. With nobody else to offer, a new one. */
const swap = async ($: EngineInterface) => {
  const now = await read($, view), known = mate?.id ?? (now.mode === 'invite' ? now.who?.id : undefined)
  const mates = (offers(await loadMates($), '') as Mate[]).filter(one => one.id !== known)

  if (!mates.length && !mate) return design($, null)
  await setView($, { mode: 'swap', mates, isAll: false })
  await lookAround($)   // who of them is at work
}

/** Open the designer: for the mate who is here, or for a new one. */
async function design($: EngineInterface, who: Mate | null) {
  typed = who ? who.look.name : ''
  await setView($, { mode: 'design', id: who?.id ?? '', look: who?.look ?? (draftFor(await loadMates($)) as Look), part: 'guy' })
}

const redraw = ($: EngineInterface, change: { look?: Look; part?: string }) =>
  update($, view, now => (now.mode === 'design' ? { ...now, ...change } : now))

/** Ask about the mate this project had last, or else the latest seen: one who is in no other chat, if there is one. */
const invite = async ($: EngineInterface) => {
  await setView($, { mode: 'invite', who: (offers(await loadMates($), homeOf(await project($)), await loadTaken($))[0] ?? null) as Mate | null })
  await lookAround($)   // whether he is at work
}

/** Back from the designer or the list, to what was there. Not to the question where you have said no to it, here or everywhere. */
const goBack = async ($: EngineInterface) => (mate ? showMates($) : isOff || (await read($, choice)) === CLOSED ? setView($, { mode: 'off' }) : invite($))

/** Done designing. A field left empty takes the name that was showing in it. */
async function finish($: EngineInterface) {
  if (isHatching) return
  isHatching = true
  try {
    const now = await read($, view)
    if (now.mode !== 'design') return
    const look = normalizeAppearance({ ...now.look, name: cleanName(typed) || now.look.name }) as Look
    // One who is in another chat stays there. Right after the plugin was reloaded nobody is here yet, and it may be the one who belongs here.
    if (now.id && now.id !== whoIsHere()?.id && (mate || now.id !== (await read($, choice)))) return await restyle($, now.id, look)
    const id = now.id || (await $.clock.now()).toString(36) + Math.random().toString(36).slice(2, 8)
    await summon($, { id, look }, true, !now.id)
  } finally { isHatching = false }
}

/** Another look for a mate who is in another chat. He stays there, and that chat gives it to him when it next looks around. */
async function restyle($: EngineInterface, id: string, look: Look) {
  await changeMates($, mates => restyled(mates, id, look))
  await orNext(fillBoard($))
  await goBack($)
  await orNext(lookAround($))
}

/** Send another chat's mate home, now that he is done there. That chat hears of it when it next looks around; until then this is what keeps him out of every row. */
async function sendOff($: EngineInterface, card: Card) {
  await $.store.set(SENT + card.id, await $.clock.now())
  await lookAround($)
}

/** Show who the "+3 more" are, or no longer. */
async function unfold($: EngineInterface, isAll: boolean) {
  await update($, unfolded, () => isAll)
  await lookAround($)
}

/** Show the chat another mate is in. The app opens it from a link of its own; what is opened is never anything else. `isFromBoard`: the dashboard comes along. */
async function goTo($: EngineInterface, card: Card, isFromBoard = false) {
  const address = linkTo(card.link), { platform } = await $.session.info()
  if (!address) return
  if (isFromBoard) await $.store.set(CALLED + card.id, await $.clock.now())
  if (await read($, unfolded)) await unfold($, false)
  try {
    const { exitCode } = platform === 'windows' ? await $.process.run(['explorer.exe', address])
      : platform === 'macos' ? await $.process.run(['open', address]) : await $.process.run(['xdg-open', address])
    if (exitCode && platform !== 'windows') $.ui.toast(PLUGIN.noWay)   // Explorer says 1 when all is well
  } catch { $.ui.toast(PLUGIN.noWay) }
}

/** What you asked for with /shellmate: the word after it, or "" for nothing more. */
async function obey($: EngineInterface, what: string): Promise<{ text: string }> {
  if (what === 'hide') {
    const name = mate?.look.name
    await sendHome($)

    return { text: name ? PLUGIN.left(name) : PLUGIN.nobody }
  }
  if (what === 'off' || what === 'never') {
    await turn($, 'never')
    if ((await read($, view)).mode === 'design') await goBack($)   // the designer is his too

    return { text: PLUGIN.off }
  }
  const isOn = what === 'on' || what === 'ask' || what === 'always'
  if (what && what !== 'design' && what !== 'dashboard' && !isOn) return { text: PLUGIN.unknown(what) }
  const wasOff = isOff
  if (what === 'ask' || what === 'always') await turn($, what)
  // "/shellmate" by itself asks for him, so it is on again, also where he cannot be shown.
  const when = what === 'on' || (!what && wasOff) ? await turnBackOn($) : what, said = when === 'always' ? PLUGIN.willCome : PLUGIN.on
  if (!(await $.session.surfaces()).some(surface => surface !== 'terminal')) return { text: isOn || (!what && wasOff) ? said : PLUGIN.desktopOnly }

  greeted = true
  if (what === 'dashboard') return { text: (await openBoard($)) ? PLUGIN.boardOpen : PLUGIN.boardNowhere }
  if (!isOn || !mate) await closeBoard($)   // what comes next is in the row
  if (!what && (await read($, view)).mode === 'design') return { text: PLUGIN.look }   // you are at it already: your work stays
  const mates = await loadMates($), before = await read($, choice), [who] = offers(mates, homeOf(await project($)), await loadTaken($)), had = mates.find(one => one.id === before)
  if (what === 'design' || (!mate && !who)) await design($, null)
  else if (mate) {
    if (isOff) await turnBackOn($)
    used = lastBusy = await $.clock.now()   // he may have been resting, or in another chat
    isAway = false
    await refresh($)
    await showMates($, !isOn)
  } else if (had) await summon($, had)   // this chat was opened while Shellmate was off
  else if (isOn && when === 'ask') {
    // To be asked is what you have chosen: he does not walk in. With "on" you are asked here too, whatever you said before.
    if (what === 'on' || before !== CLOSED) await invite($)
  } else if (who) await summon($, who)

  // With nobody to bring there is the designer, and nothing to promise yet.
  return { text: isOn && (mate || who) ? said : PLUGIN.look }
}

/** The same, whatever happens: a message for him never goes to Claude because the store was held by another session. */
const answer = async ($: EngineInterface, what: string) => {
  try { return await obey($, what) } catch { return { text: PLUGIN.tryAgain } }
}

/**
 * What a message asks of him, as `obey` takes it, or undefined where it is for Claude. A slash command typed while
 * Claude is at work waits until the reply is over, and no hook hears of it before that. An ordinary message goes in as
 * soon as the step Claude is on is done: so his name alone, without the slash, calls him in the middle of a reply. A
 * command with a capital in it ("/Shellmate") is no command to Claude Code, and would go to Claude.
 */
function askedOf(text: string): { what: string; isCommand: boolean } | undefined {
  const [, slash, on, rest = ''] = /^(\/?)shellmate(-on|-off|-dashboard)?(?:\s+(.*))?$/is.exec(text.trim()) ?? []
  if (slash === undefined || (!slash && (on || rest))) return undefined   // "shellmate is slow" is about him, not to him

  return { what: (on ? on.slice(1) : rest).trim().toLowerCase(), isCommand: Boolean(slash) }
}

/** The start of a session somebody is looking at. While Shellmate is on you are always asked, unless you have answered in this very chat before or have said that he can always come. */
async function greet($: EngineInterface) {
  // A terminal cannot show his picture yet, and with nothing attached there is nobody to ask.
  if (greeted || isOver || !(await $.session.surfaces()).some(surface => surface === 'desktop')) return
  greeted = true
  try { await meet($) } catch {
    // The store was held by another session, as it can be when you open several chats at once. You are asked all the same, a moment later.
    greeted = false
    $.clock.after(CROWD_MS, () => greet($))
  }
}

async function meet($: EngineInterface) {
  if ((await read($, view)).mode === 'design') return   // reloaded while you were at it: leave your work alone
  const before = answered = await answerHere($), mates = await loadMates($), home = homeOf(await project($))
  const when = await $.store.get(WHEN_KEY), elsewhere = await loadTaken($)
  isOff = when === 'never'
  const who = mates.find(one => one.id === before) ?? (when === 'always' ? offers(mates, home, elsewhere)[0] : undefined)
  if (before === CLOSED || isOff) {
    await setView($, { mode: 'off' })
    await lookAround($)   // it is still told to the other chats, for their dashboards
  }
  else if (who) await bring($, who, !who.homes.includes(home), !elsewhere.busy.includes(who.id))   // to open a chat does not take him from his work: to write in it does
  else await invite($)
}

/* ---- drawing ---- */

type Table = Pick<ElementTable<'desktop'>, 'Box' | 'Button' | 'Input' | 'Progress' | 'Svg' | 'Text'>

const EGG: Pose = { state: 'egg', tool: '', variant: '', settled: true, hatching: false, babies: 0, mood: 1, energy: 1, stuffed: false, wear: '', take: 0, from: 0, label: '', wants: '', rest: '', needsYou: false }
const STANDING: Pose = { ...EGG, state: 'idle', variant: 'still' }

// The same pictures are asked for again and again, and making one takes a moment.
const pictures = new Map<string, string>()
const PICTURES_MAX = 120
function remembered(key: string, make: () => string) {
  const svg = pictures.get(key) ?? make()
  pictures.delete(key)
  pictures.set(key, svg)
  if (pictures.size > PICTURES_MAX) pictures.delete(pictures.keys().next().value as string)

  return svg
}

/**
 * How many pictures that move are made for one drawing of the band. Making one takes a moment, on a computer that is very
 * busy more than a second, and Claude Code leaves out a band that is not done after ten. Whoever is left stands still in this
 * drawing, and there is another one right after it.
 */
const MADE_MAX = 3
let made = 0, isUnfinished = false

/** What each window has on screen. */
const films = new Map<string, Film>()
let film = new Film()   // of the window that is being drawn

/** Everything in this window is about to be drawn, in one go. */
async function roll($: EngineInterface, window: string) {
  const time = await $.clock.now()
  film = films.get(window) ?? new Film()
  films.set(window, film)
  film.roll(time)
}

/** The drawing itself, right after `roll`: whoever could not be made to move in this one is in the next. */
function inOneGo($: EngineInterface, surface: string, draw: () => RenderElement) {
  isWordsOnly = surface !== 'desktop'
  made = 0
  isUnfinished = false
  const tree = draw()
  if (isUnfinished) $.clock.after(LOOK_MS, () => $.ui.invalidate('ui.render'))

  return tree
}

/** What the app calls the band on its page for a new chat, where there is no chat yet. */
const NEW_CHAT = 'above-prompt-draft'
/** The most that page takes, in characters, with a little to spare: above 65536 it leaves out every picture. */
const NEW_CHAT_MAX = 65400
/** What the engine adds to each button before the app counts: its handle, 52 characters at most, and a few to spare. */
const PRESS = 58

/** How that page is drawn; `null` for any other. It leaves out a picture that is inside a button, so there the button lies over it. */
let page: {
  longest: number     // the most characters a picture that moves may have: a longer one stands still
  isPlain: boolean    // whether there is only room for him, without what he is doing
  room: number        // how many there are left for pictures: one that does not fit is not drawn, and the room for it stays empty
  lengths: number[]   // of each one that could move
  spent: number       // on all the pictures
} | null = null

/** Whether this window shows a button's words and nothing else that is in it, as VS Code and the phone do: there his picture stands beside the button. */
let isWordsOnly = false

/** How long it is by the time it gets there. */
const lengthOf = (what: unknown) => JSON.stringify(what).length
const wholeLength = (tree: RenderElement) => { const text = JSON.stringify(tree); return text.length + (text.split('"type":"Button"').length - 1) * PRESS }

/** Draw for the page for a new chat: as many of them move as there is room for, the short ones first, and the rest stand still. */
function drawToFit(draw: () => RenderElement) {
  const take = (longest: number, isPlain = false, room = Infinity) => {
    page = { longest, isPlain, room, lengths: [], spent: 0 }
    const tree = draw(), { lengths, spent } = page

    return { tree, lengths, spent, length: wholeLength(tree) }
  }
  try {
    const still = take(0)
    if (still.length > NEW_CHAT_MAX) {
      const plain = take(0, true)

      return plain.length > NEW_CHAT_MAX ? take(0, true, NEW_CHAT_MAX - (plain.length - plain.spent)).tree : plain.tree
    }
    let left = NEW_CHAT_MAX - still.length, longest = 0
    for (const length of still.lengths.sort((a, b) => a - b)) {
      left -= length
      if (left < 0) { longest = Math.min(longest, length - 1); break }   // two that are just as long: both or neither
      longest = length
    }

    return longest > 0 ? take(longest).tree : still.tree
  } finally {
    page = null
  }
}

/** How wide a cell of the app's is and how high a line, in pixels: a hair more than they are, so that the room held for a picture is never more than the picture. */
const CELL = { width: 9.4, height: 20.2 }
/** The same, a hair less than they are: for the room in a button that lies over a picture, which has to be as big as the picture or the app draws that smaller. */
const COVER = { width: 8.2, height: 19.8 }

/**
 * A picture in room of its own. Until the app has it ready it draws nothing at all: without this, whatever is beside or
 * under it would stand in its place and then jump aside.
 */
function drawHeld({ Box, Svg }: Table, picture: Picture) {
  if (page) {
    const length = lengthOf(picture.source)
    if (length > page.room) return <Box {...roomFor(picture)} />
    page.room -= length
    page.spent += length
  }

  return <Box {...roomFor(picture)}><Svg {...picture} /></Box>
}

type Picture = { source: string; alt: string; width?: number; height?: number }

function roomFor({ source, width, height }: Picture, cell = CELL) {
  const [wide, high] = width && height ? [width, height] : (/width="(\d+)" height="(\d+)"/.exec(source) ?? []).slice(1).map(Number) as [number, number]

  return { flexShrink: 0, minWidth: Math.floor(wide / cell.width * 100) / 100, minHeight: Math.floor(high / cell.height * 100) / 100 }
}

type Frame = Pick<ElementTable<'desktop'>['Box'] extends (props: infer P) => unknown ? P : never, 'flexDirection' | 'alignItems' | 'gap' | 'width' | 'padding' | 'paddingX' | 'paddingTop' | 'paddingBottom' | 'borderStyle' | 'borderColor'>

/**
 * A button with a picture and some words in it, laid out as `frame` says. On the page for a new chat the picture is under the button, in the
 * same place, and the button has room there and nothing else: it is clear, so he shows through it, and a click on him counts. `short` is what
 * the button says where it can say no more.
 */
function drawPictured(table: Table, button: { key: string; label: string; onPress: () => unknown }, frame: Frame, picture: Picture, words: RenderChildren, short = button.label) {
  const { Box, Button } = table
  if (isWordsOnly) {
    const { width: _, ...around } = frame

    return <Box {...around}>{drawHeld(table, picture)}<Button {...button} plain>{short}</Button></Box>
  }
  if (!page) return <Button {...button} plain><Box {...frame}>{drawHeld(table, picture)}{words}</Box></Button>
  const { borderStyle, borderColor, ...inside } = frame, { width: _, ...around } = inside

  return (
    <Box alignItems="stretch" {...(borderStyle && { borderStyle, borderColor, padding: 0 })}>
      <Box position="absolute" top={0} right={0} bottom={0} left={0} {...around}>{drawHeld(table, picture)}</Box>
      <Box alignItems="stretch">
        <Button {...button} plain><Box {...inside}><Box {...roomFor(picture, COVER)} />{words}</Box></Button>
        <Box position="absolute" top={0} left={0} />{/* with one of these in it, a Box is on top of those before it */}
      </Box>
    </Box>
  )
}

type Doing = Pose & { glance?: boolean }

/** What he is doing, and what he does instead while the pointer is on him. `place`: where on screen he is, for one picture there to melt into the next. `isStill`: he stands still in it. */
function moving(place: string, { state, tool, variant, settled, hatching, babies, mood, energy, stuffed, wear, glance, take, from }: Doing, { name, ...body }: Look, isStill = false) {
  const pose = { state, tool, variant, settled, hatching, babies, mood, energy, stuffed, wear, glance }, key = JSON.stringify([pose, body])

  const resting = () => remembered('rest' + key, () => restingSvg(pose, body, 1))
  if (isStill) return { doing: resting(), greeting: () => '' }
  const isNew = !pictures.has(key), isLate = isNew && made >= MADE_MAX
  if (isNew) made++
  isUnfinished ||= isLate
  const svg = isLate ? resting() : remembered(key, () => animatedSvg(pose, body, 1))
  const doing = film.show(place, svg, take, from)
  if (!page) return { doing, greeting: () => remembered('hello' + key, () => greetingSvg(pose, body, 1)) }
  const length = lengthOf(doing)
  page.lengths.push(length)

  return { doing: length > page.longest ? (page.isPlain && !hatching ? remembered('plain' + JSON.stringify(body), () => restingSvg(STANDING, body, 1)) : resting()) : doing, greeting: () => '' }   // no room for one there
}

/**
 * A mate who looks up and waves when you point at him. Always a plain image: with `isInteractive` the app draws a
 * picture in a frame of its own, and a frame is empty for a moment whenever another picture goes into it, so he would
 * flash each time he did something else. The app itself puts the second picture over the first, and nothing else moves.
 */
function drawPet(table: Table, key: string, scene: Doing, look: Look, scale: number, alt: string) {
  const { Box, Svg } = table, { doing, greeting } = moving(key, scene, look), hello = greeting()

  return (
    <Box key={`pet:${key}`} flexShrink={0}>
      {drawHeld(table, { source: doing, alt, ...sized(scale) })}
      {hello && <Box position="absolute" top={0} left={0} display="none" hover={{ display: 'flex' }}><Svg source={hello} {...sized(scale)} alt="" /></Box>}
    </Box>
  )
}

const still = ({ name, ...body }: Look, options: { face?: boolean; scale?: number } = {}) =>
  remembered(JSON.stringify(['still', body, options]), () => stillSvg(body, options))

/** The room the app leaves at either side of a button that is only words, in cells. The Box around one takes it back, so that it is in line with the other buttons, also where it is the first on a line. */
const INSET = 1.2
/**
 * The app's own buttons are 8 pixels apart on every side, everywhere. Between two lines of them it takes this (`UNDER`), since each is drawn
 * 8 pixels taller than the room it has, and before one that is only words this (`QUIET`), since what lights up of it begins before its words.
 */
const UNDER = 1.6, QUIET = 2.15

function drawInvite($: EngineInterface, table: Table) {
  const { Box, Button, Text } = table

  return (
    <Box alignItems="center" gap="md" flexWrap="wrap">
      <Box alignItems="center" gap="sm">
        {drawPet(table, 'egg', EGG, draftFor([]) as Look, SCALE.other, PLUGIN.egg)}
        <Box flexDirection="column">
          <Text weight="semibold">{PLUGIN.question}</Text>
          <Text size="caption" dimColor>{PLUGIN.pitch}</Text>
        </Box>
      </Box>
      <Box alignItems="center" columnGap={QUIET} rowGap={UNDER} flexWrap="wrap">
        <Button key="design" variant="primary" label={PLUGIN.designFirst} onPress={() => design($, null)} />
        <Box marginLeft={-INSET}>
          <Button key="never" dimColor plain label={PLUGIN.neverAsk} onPress={async () => { await turn($, 'never'); await setView($, { mode: 'off' }); $.ui.toast(PLUGIN.off) }} />
        </Box>
      </Box>
    </Box>
  )
}

/** May he come in? The egg is the one your other chats have for this one: say yes and he hatches from it. `isGone`: he was here, or was to come, and is in another chat. */
function drawAsk($: EngineInterface, table: Table, who: Mate, busy: string[], isGone = false) {
  const { Box, Button, Text } = table

  return (
    <Box alignItems="center" gap="md" flexWrap="wrap">
      <Box alignItems="center" gap="sm">
        {drawPet(table, 'egg', EGG, who.look, SCALE.other, PLUGIN.egg)}
        <Box flexDirection="column">
          <Text weight="semibold">{PLUGIN.ask(who.look.name)}</Text>
          <Text size="caption" dimColor>{isGone ? PLUGIN.elsewhere : PLUGIN.asking(busy.includes(who.id))}</Text>
        </Box>
      </Box>
      <Box alignItems="center" columnGap={QUIET} rowGap={UNDER} flexWrap="wrap">
        <Box columnGap="xs" rowGap={UNDER} flexWrap="wrap">
          <Button key="yes" variant="primary" label={PLUGIN.bring(who.look.name)} onPress={() => summon($, who)} />
          <Button key="other" label={PLUGIN.someone} onPress={() => swap($)} />
        </Box>
        {!isGone && (
          <Box marginLeft={-INSET}>
            <Button key="always" dimColor plain label={PLUGIN.always} onPress={async () => { await turn($, 'always'); await summon($, who); $.ui.toast(PLUGIN.willCome) }} />
          </Box>
        )}
      </Box>
    </Box>
  )
}

/** How wide each of them is, whatever his name: what a line has for him, without the room between two. */
const CHOICE = ROOM.choice - 1

/** Your other mates, as pictures to choose from. Whoever is here now stays in the row above it. One who is at work in another chat (`busy`) can come too, and leaves it. */
function drawSwap($: EngineInterface, table: Table, now: View & { mode: 'swap' }, busy: string[], columns: number) {
  const { Box, Button, Text } = table, { mates, isAll } = now, offered = isAll ? mates : mates.slice(0, choicesIn(mates.length, columns)), more = mates.length - offered.length

  return (
    <Box flexDirection="column" gap="sm">
      <Box alignItems="center" columnGap="xs" rowGap={UNDER} flexWrap="wrap">
        <Text weight="semibold">{PLUGIN.swapping}</Text>
        <Button key="design" label={PLUGIN.designNew} onPress={() => design($, null)} />
        <Button key="keep" label={mate ? PLUGIN.keep(mate.look.name) : PLUGIN.back} onPress={() => (mate && isAway ? summon($, mate) : goBack($))} />
      </Box>
      {offered.length > 0 && (
        <Box alignItems="stretch" gap="xs" flexWrap="wrap">
          {offered.map(one => {
            const isBusy = busy.includes(one.id), label = PLUGIN.bring(one.look.name)

            return (
              drawPictured(table, { key: `bring:${one.id}`, label: isBusy ? PLUGIN.busy(label) : label, onPress: () => summon($, one) },
                { flexDirection: 'column', alignItems: 'center', width: CHOICE, padding: 'xs', borderStyle: 'round', borderColor: 'promptBorder' }, { source: still(one.look), alt: '' }, [
                  <Text size="caption" wrap="truncate-end" maxLines={1}>{one.look.name}</Text>,
                  isBusy && <Text size="caption" dimColor>{PLUGIN.atWork}</Text>,
                ], one.look.name)
            )
          })}
          {more > 0 && (
            <Box alignItems="center">
              <Button key="more" plain dimColor label={PLUGIN.more(more)} onPress={() => setView($, { ...now, isAll: true })} />
            </Box>
          )}
        </Box>
      )}
    </Box>
  )
}

/** Your mate and what he can be given. What you do when you are done is above the choices: there it stays in sight however many there are, since the app lets no more than so much of the band be seen at once. */
function drawDesigner($: EngineInterface, table: Table, now: View & { mode: 'design' }, columns: number) {
  const { Box, Button, Input, Text } = table, { look, part, id } = now, [, scale] = PREVIEW.find(([least]) => columns >= least) ?? PREVIEW[0]
  const [, , options] = (PARTS.find(([key]: [string]) => key === part) ?? PARTS[0]) as [string, string, [string, string][]]
  /** What he would look like with this one on. */
  const picture = (option: string) => {
    if (part === 'color') return swatchSvg(COLORS[option as keyof typeof COLORS])
    if (part === 'guy') return still(withGuy(look, option) as Look)

    return still({ ...look, [part]: option }, { face: part === 'eyes', scale: part === 'eyes' ? 1.5 : 1 })
  }
  const choose = (option: string) => redraw($, { look: (part === 'guy' ? withGuy(look, option) : { ...look, [part]: option }) as Look })
  // Where it is narrow, only his name is beside him, and the choices have the whole width.
  const isNarrow = columns < BESIDE_HIM, preview = drawPet(table, 'preview', STANDING, look, scale, PLUGIN.preview)
  const naming = (
    <Box alignItems="center" columnGap="md" flexWrap="wrap" flexShrink={1} minWidth={0}>
      <Text weight="semibold">{id ? PLUGIN.editing(look.name) : PLUGIN.designing}</Text>
      <Input
        key="name"
        label={PLUGIN.name}
        placeholder={look.name}
        value={typed}
        onInput={value => { typed = value.slice(0, NAME_MAX) }}
        onSubmit={async value => { typed = value; await finish($) }}
      />
    </Box>
  )

  return (
    <Box alignItems="flex-start" gap="md">
      {!isNarrow && preview}
      <Box flexDirection="column" rowGap={UNDER} flexGrow={1} flexShrink={1} minWidth={0}>
        {isNarrow ? <Box alignItems="center" gap="sm">{preview}{naming}</Box> : naming}
        <Box justifyContent="space-between" columnGap="md" rowGap={UNDER} flexWrap="wrap">
          <Box columnGap="xs" rowGap={UNDER} flexWrap="wrap">
            {PARTS.map(([key, title]: [string, string]) => (
              <Button key={`part:${key}`} label={key === part ? PLUGIN.chosen(title) : title} variant={key === part ? 'primary' : 'secondary'} onPress={() => redraw($, { part: key })}>{title}</Button>
            ))}
          </Box>
          <Box columnGap="xs" rowGap={UNDER} flexWrap="wrap">
            <Button key="random" label={PLUGIN.surprise} onPress={() => redraw($, { look: randomAppearance(Math.random, look.name) as Look })} />
            <Button key="back" label={mate || id ? PLUGIN.cancel : PLUGIN.back} onPress={() => goBack($)} />
            <Button key="done" variant="primary" label={id ? PLUGIN.save : PLUGIN.hatch} onPress={() => finish($)} />
          </Box>
        </Box>
        <Box marginTop={-0.4} gap="xs" flexWrap="wrap">
          {options.map(([option, label]) => {
            const isChosen = look[part as keyof Look] === option

            return (
              drawPictured(table, { key: `${part}:${option}`, label: isChosen ? PLUGIN.chosen(label) : label, onPress: () => choose(option) },
                { flexDirection: 'column', alignItems: 'center', padding: 'xs', borderStyle: 'round', borderColor: isChosen ? 'claude' : 'promptBorder' }, { source: picture(option), alt: '' },
                <Text size="caption" dimColor={!isChosen}>{label}</Text>, label)
            )
          })}
        </Box>
      </Box>
    </Box>
  )
}

/** What he says about it: that he needs you, or what he is doing. One whom an error has stopped says that. */
const saying = (pose: Pose) => (pose.needsYou && !isStuck(pose) ? PLUGIN.needsYou : pose.label)
const mood = (pose: Pose) => (pose.needsYou ? 'warning' : 'text')

/**
 * What lights up under the pointer, in cells across and in units of 10 pixels down. The app lights up all of a button and leaves no room
 * around its words itself, so this is that room: about 6 pixels on every side of a card (`over` its picture, `under` its words, which have
 * some room of their own), and 4 around a few words. No two of them ever touch, and none lies over anything that is not in it. About 4
 * pixels are left between one and the next, across (`APART`) and down.
 */
const LIT = { across: 0.75, over: 0.6, under: 0.3, words: 0.1 }
/** Between two neighbours, in cells: the room around each of them, and 4 pixels. Where "Send home" is at somebody's side it takes more (`ASIDE`), or it could be the next one's. */
const APART = 2, ASIDE = 3

/** Something that is a button without a frame. The Box around it takes the room back, so that it is in line with whatever is above and below it. */
function drawPlain({ Box, Button }: Table, button: { key: string; label: string; onPress: () => unknown }, inside: RenderChildren, short: string, down = LIT.words) {
  if (isWordsOnly) return <Button {...button} plain>{short}</Button>

  return (
    <Box flexShrink={0} marginX={-LIT.across} marginY={-down}>
      <Button {...button} plain><Box paddingX={LIT.across} paddingY={down}>{inside}</Box></Button>
    </Box>
  )
}

/** For a chat without a mate: an egg that rocks while there is work going on, and lies still when it is done. */
const eggFor = (card: Card): Pose => ({ ...EGG, variant: 'whole', settled: card.quiet > 0 })

/** What there is to say about another chat: its name, its mate's, and what he is doing. `isOver`: it is done. `isFree`: he may go home, for that or for another reason. */
function about(card: Card) {
  const { scene, look } = card, name = card.mate ? look.name : '', isOver = isDone(card)

  return { name, where: chatOf(card), isOver, isFree: mayGo(card), doing: isOver && scene.state === 'idle' ? DONE : scene.rest === 'stopped' ? PLUGIN.stopped : saying(scene), pose: card.mate ? scene : eggFor(card), alt: name || PLUGIN.noMate }
}

/** How far to the right this chat's mate has his words: his picture and what is between the two, in cells. */
const BESIDE = 15.5

/** In lines: how tall his picture is in the row, and all of him with his words under it, whether he may go home or not. */
const TALL = { picture: 2.6, all: 4.7 }

/**
 * Another chat's mate: the chat, who is in it, and what he is doing. All of it is one button that takes you to that chat. `each` is all the room he has.
 * Every width is fixed, so nobody moves when somebody's words change. When it is tight his name is left to the picture's description.
 * Once nothing goes on there he may go home. "Send home" is a button of its own beside that one, or under it when it is tight, and the first
 * one makes way for it: what lights up for the one is never under the other. With no room for both words, his flag has to say that he is done.
 */
function drawOther($: EngineInterface, table: Table, card: Card, isCompact: boolean, each: number) {
  const { Box, Button, Text } = table, { scene, look } = card, { name, where, isOver, isFree, doing, pose, alt } = about(card), isOneButton = Boolean(card.link) && !isWordsOnly
  const width = each - (isCompact ? APART : ASIDE + 10.8), words = isFree && !isCompact ? width - ROOM.off : width
  const button = { key: 'go:' + card.id, label: PLUGIN.goTo(where, name, doing), onPress: () => goTo($, card) }, title = <Text size="caption" weight="semibold" wrap="truncate-end" maxLines={1}>{where}</Text>
  const status = (isCompact && isFree && width < ROOM.done) || (
    <Box columnGap={0.5} flexShrink={1} minWidth={0}>
      {!isCompact && name && <Text size="caption" dimColor wrap="truncate-end" maxLines={1}>{PLUGIN.who(name)}</Text>}
      <Box flexShrink={doing === DONE ? 0 : 1} minWidth={0}>
        <Text size="caption" color={isOver ? 'success' : mood(scene)} dimColor={!isOver && !scene.needsYou} wrap="truncate-end" maxLines={1}>{doing}</Text>
      </Box>
    </Box>
  )
  const said = (
    <Box flexDirection="column" width={words}>
      {card.link && isWordsOnly ? <Button {...button} plain>{title}</Button> : title}
      {!(isCompact && isFree) && status}
    </Box>
  )
  const frame = isCompact ? { flexDirection: 'column', alignItems: 'flex-start', gap: 0.3 } as const : { alignItems: 'center', gap: 'sm' } as const
  const lit = { paddingX: LIT.across, paddingTop: LIT.over, paddingBottom: isCompact ? LIT.under : LIT.over }
  const off = isFree && drawPlain(table, { key: 'off:' + card.id, label: PLUGIN.sendOff(name, where), onPress: () => sendOff($, card) }, <Text size="caption" color="suggestion">{PLUGIN.hide}</Text>, PLUGIN.hide)

  return (
    <Box key={card.id} flexShrink={0} {...(isCompact ? { flexDirection: 'column', alignItems: 'flex-start', height: TALL.all } as const : { alignItems: 'center', justifyContent: 'space-between', width: each - ASIDE } as const)}>
      {isOneButton ? (
        // In a button he does not wave: it lights up instead.
        <Box marginX={-lit.paddingX} marginTop={-lit.paddingTop} marginBottom={-lit.paddingBottom}>
          {drawPictured(table, button, { ...frame, ...lit }, { source: moving(card.id, pose, look).doing, alt, ...sized(SCALE.other) }, said)}
        </Box>
      ) : <Box {...frame}>{drawPet(table, card.id, pose, look, SCALE.other, alt)}{said}</Box>}
      {isCompact && isFree ? <Box marginTop={0.7} alignItems="center" columnGap={1.2} width={width}>{status === true ? null : status}{off}</Box> : off}
    </Box>
  )
}

/** Whether he is only waving goodbye: there is nothing more to do with him. */
const isGoing = (mine: Shown) => mine?.scene.variant === 'goodbye'

/**
 * This chat's mate, with the chat's name over his own, which has his menu in it. `words` is how wide what he says may be.
 * `corner`: what goes at the end of the first line, in a narrow chat, and `line` how wide that is: the X is beside it.
 * When the other chats would offer to send him home, so does his own, at the end of what he says; in his menu it is at any time.
 */
function drawMine($: EngineInterface, table: Table, mine: NonNullable<Shown>, isOpen: boolean, words: number, line: number, corner: RenderChildren) {
  const { Box, Text } = table, { scene, look, chat } = mine

  return (
    <Box alignItems="flex-start" gap="sm">
      {drawPet(table, 'mine', scene, look, SCALE.mine, PLUGIN.mine(look.name, scene.needsYou))}
      <Box flexDirection="column" alignItems="flex-start" width={words}>
        <Box justifyContent="space-between" columnGap={APART} width={line}>
          <Box flexShrink={1} minWidth={0}><Text size="caption" dimColor wrap="truncate-end" maxLines={1}>{chat}</Text></Box>
          {corner}
        </Box>
        <Box marginTop={0.4}>{isGoing(mine) ? <Text weight="semibold">{look.name}</Text> : drawPlain(table, { key: 'menu', label: PLUGIN.menu(look.name, isOpen), onPress: () => showMates($, !isOpen) }, (
          <Box alignItems="center" columnGap={0.5}>
            <Text weight="semibold">{look.name}</Text>
            <Text dimColor>{isOpen ? '▴' : '▾'}</Text>
          </Box>
        ), `${look.name} ${isOpen ? '▴' : '▾'}`, 0)}</Box>
        <Box marginTop={0.3} alignItems="center" columnGap={APART} width={words}>
          <Box flexShrink={1} minWidth={0}><Text color={mood(scene)} wrap="truncate-end" maxLines={1}>{scene.label}</Text></Box>
          {scene.rest && !scene.needsYou && !isOpen && (
            <Box flexShrink={0}>{drawPlain(table, { key: 'home', label: PLUGIN.sendOff(look.name, chat), onPress: () => sayGoodbye($, look) }, <Text size="caption" color="suggestion">{PLUGIN.hide}</Text>, PLUGIN.hide)}</Box>
          )}
        </Box>
        <Text size="caption" dimColor wrap="truncate-end" maxLines={1}>{scene.detail || ' '}</Text>
      </Box>
    </Box>
  )
}

/** Send your own home, and say how he comes back. */
const sayGoodbye = async ($: EngineInterface, look: Look) => { await sendHome($); $.ui.toast(PLUGIN.left(look.name)) }

/** What you can do with your mate, or nothing: a click on his name closes it too, but who would guess that. */
function drawMenu($: EngineInterface, { Box, Button, Progress }: Table, { scene, look }: NonNullable<Shown>, isOnBoard = false) {
  return (
    <Box alignItems="center" columnGap="xs" rowGap={UNDER} flexWrap="wrap">
      <Button key="edit" label={PLUGIN.edit} onPress={() => design($, mate)} />
      <Button key="swap" label={PLUGIN.swap} onPress={() => swap($)} />
      <Button key="hide" label={PLUGIN.hide} onPress={() => sayGoodbye($, look)} />
      {!page && !isOnBoard && <Button key="board" label={PLUGIN.boardTitle} onPress={async () => { await showMates($); await showBoard($) }} />}
      <Button key="cancel" label={PLUGIN.cancel} onPress={() => goBack($)} />
      <Box width={ROOM.words}><Progress label={PLUGIN.fullness} value={scene.fullness} /></Box>
    </Box>
  )
}

/** How many more there are, and how many of them need you: a button that shows who they are. Its room is fixed, but it is no wider than its words. In a tight row it is level with the pictures. In the corner it is one line: that somebody needs you, or else how many there are. */
function drawCount($: EngineInterface, table: Table, more: number, needing: number, isAll: boolean, isCompact: boolean, isInCorner: boolean) {
  const { Box, Text } = table, button = { key: 'more-chats', label: PLUGIN.moreChats(more, needing, isAll), onPress: () => unfold($, !isAll) }
  if (isInCorner) {
    const said = needing > 0 ? PLUGIN.needing(needing) : PLUGIN.more(more)

    return (
      <Box flexShrink={0}>
        {drawPlain(table, button, (
          <Box columnGap={0.5}>
            <Text size="caption" color={needing > 0 ? 'warning' : undefined} dimColor={needing === 0}>{said}</Text>
            <Text size="caption" dimColor>{isAll ? '▴' : '▾'}</Text>
          </Box>
        ), `${said} ${isAll ? '▴' : '▾'}`)}
      </Box>
    )
  }

  return (
    <Box alignItems="center" width={ROOM.more - 2} height={isCompact ? TALL.picture : undefined}>
      {drawPlain(table, button, (
        <Box flexDirection="column">
          <Box columnGap={0.5}>
            <Text size="caption" dimColor wrap="truncate-end" maxLines={1}>{PLUGIN.more(more)}</Text>
            <Text size="caption" dimColor>{isAll ? '▴' : '▾'}</Text>
          </Box>
          {needing > 0 && <Text size="caption" color="warning" wrap="truncate-end" maxLines={1}>{PLUGIN.needing(needing)}</Text>}
        </Box>
      ), `${PLUGIN.more(more)} ${isAll ? '▴' : '▾'}`)}
    </Box>
  )
}

/**
 * Yours on the left and the other chats' together on the right, their tops in line. `mine` is null while this chat
 * rests or has no mate: the others are still there. A narrow chat has room for two of them at most. Under them, whoever there was no room for if you asked, and then
 * what is open: the question, the designer, his menu, or your other mates to swap him for (`under`, for so many columns).
 * In the corner of all of it is the X, level with the first line. It has room of its own there, so that nobody is ever under it (`ROOM.close`).
 */
function drawMates($: EngineInterface, table: Table, mine: Shown, others: Crowd, { isOpen, isAll, columns, under }: { isOpen: boolean; isAll: boolean; columns: number; under: (columns: number) => RenderChildren }) {
  const { Box, Button, Text } = table
  const { isInCorner, isCompact, each, shown, hidden, more, needing, words } = lineUp(others, columns, !mine) as { isInCorner: boolean; isCompact: boolean; each: number; shown: Card[]; hidden: Card[]; more: number; needing: number; words: number }
  const left = more - hidden.length, count = more > 0 && drawCount($, table, more, needing, isAll, isCompact, isInCorner), open = under(mine || shown.length ? columns : columns - ROOM.close)
  // A narrow chat has no height for the others and a question: they are there once you have answered it.
  const hasRow = Boolean(mine) || (shown.length > 0 && !(open && columns < LOW))

  return (
    <Box flexDirection="column" rowGap={1.4}>
      {hasRow && (
        <Box alignItems="flex-start" justifyContent="space-between" columnGap={APART} paddingRight={ROOM.close}>
          {mine && drawMine($, table, mine, isOpen, words, Math.min(words, (columns || Infinity) - ROOM.close - BESIDE), isInCorner && count)}
          {shown.length > 0 && (
            <Box flexDirection="column" rowGap={0.9}>
              {!isCompact && <Text size="caption" dimColor>{PLUGIN.others}</Text>}
              <Box alignItems={isCompact ? 'flex-start' : 'center'} columnGap={isCompact ? APART : ASIDE}>
                {shown.map(card => drawOther($, table, card, isCompact, each))}
                {!isInCorner && count}
              </Box>
            </Box>
          )}
        </Box>
      )}
      {isAll && more > 0 && hidden.length > 0 && (
        <Box marginTop={0.4} alignItems="flex-start" columnGap={APART} rowGap={UNDER} flexWrap="wrap">
          {hidden.map(card => drawOther($, table, card, true, ROOM.compactMost))}
          {left > 0 && <Box alignSelf="center">{page ? <Text size="caption" dimColor>{PLUGIN.more(left)}</Text> : <Button key="board-more" plain dimColor label={PLUGIN.more(left)} onPress={() => showBoard($)} />}</Box>}
        </Box>
      )}
      {open && (hasRow ? open : <Box flexDirection="column" paddingRight={ROOM.close}>{open}</Box>)}
      {drawClose($, table)}
    </Box>
  )
}

/** The X, level with the first line of whatever it closes, and as far from the corner on both sides. */
function drawClose($: EngineInterface, { Box, Button, Text }: Table) {
  return (
    <Box position="absolute" top={-0.175} right={-0.95}>
      <Button key="close" plain label={PLUGIN.close} onPress={() => closeRow($)}>{isWordsOnly ? '✕' : <Box paddingX={0.79} paddingY={0.2}><Text dimColor>✕</Text></Box>}</Button>
    </Box>
  )
}

/** What you are asked in this chat, if you are: whether he should come, or come back, or whether you want one at all. */
function drawQuestion($: EngineInterface, table: Table, now: View, away: Mate | null, busy: string[]) {
  if (now.mode === 'invite') return now.who ? drawAsk($, table, now.who, busy) : drawInvite($, table)

  return now.mode === 'mate' && away && drawAsk($, table, away, busy, true)
}

/** The most chats on the dashboard whose pictures move: those that matter most. The rest stand still in what they are doing. */
const MOVING_MAX = 12

/** What "Bring one in" takes, and "Edit", as `ROOM.off` is for "Send home". */
const BRING = 11, EDIT = 4.9
/** A name of more letters than this makes room for what he is doing, and is cut short itself. */
const LONG_NAME = 10

/** What is open on the dashboard besides the chats: a question at the top, and your mate's menu under this chat. */
type Open = { question: RenderChildren; menu: RenderChildren }

/**
 * A chat on the dashboard, over its whole width: a button that takes you there, but for the one you are in. Beside it is what you can do
 * with its mate without going there: change him, and send him home once he may go. In this chat "Edit" opens the same menu as in the row.
 * Where this one has no mate you can bring one in.
 */
function drawListed($: EngineInterface, table: Table, card: Listed, columns: number, isStill: boolean, { question, menu }: Open) {
  const { Box, Button, Text } = table, { scene, look, isHere, minutes, group } = card, { name, where, isOver, isFree, doing, pose, alt } = about(card)
  // Under "Needs you" there is room to say what for.
  const said = group === 'needs' ? scene.wants || scene.label : doing, when = isHere ? PLUGIN.here : PLUGIN.lasted(minutes, isOver)
  const picture = { source: moving('all:' + card.id, pose, look, isStill).doing, alt, ...sized(SCALE.other) }
  const button = { key: 'go:' + card.id, label: PLUGIN.goTo(where, name, said), onPress: () => goTo($, card, true) }, canGo = !!card.link && !isHere
  const canEdit = !!card.mate, canBring = isHere && !canEdit && !question, canLeave = isFree && !(isHere && !canEdit)
  const beside = canBring ? BRING : canLeave ? ROOM.off : canEdit ? EDIT : 0
  const frame = { alignItems: 'center', gap: 'sm', width: columns - beside, paddingX: LIT.across, paddingTop: LIT.over, paddingBottom: LIT.over } as const
  const words = (
    <Box flexDirection="column" flexGrow={1} flexShrink={1} minWidth={0}>
      <Box justifyContent="space-between" columnGap="sm">
        <Box flexShrink={1} minWidth={0}>{canGo && isWordsOnly ? <Button {...button} plain>{where}</Button> : <Text size="caption" weight="semibold" wrap="truncate-end" maxLines={1}>{where}</Text>}</Box>
        {!(beside && columns < 40) && <Box flexShrink={0}><Text size="caption" dimColor>{when || ' '}</Text></Box>}
      </Box>
      <Box columnGap={0.5}>
        {name && <Box flexShrink={said === DONE || name.length > LONG_NAME ? 1 : 0} minWidth={0}><Text size="caption" dimColor wrap="truncate-end" maxLines={1}>{PLUGIN.who(name)}</Text></Box>}
        <Box flexShrink={said === DONE ? 0 : 1} minWidth={0}><Text size="caption" color={isOver ? 'success' : mood(scene)} dimColor={!isOver && !scene.needsYou} wrap="truncate-end" maxLines={1}>{said}</Text></Box>
      </Box>
    </Box>
  )
  const small = (key: string, label: string, text: string, onPress: () => unknown, isQuiet = false) => drawPlain(table, { key, label, onPress }, <Text size="caption" color={isQuiet ? undefined : 'suggestion'} dimColor={isQuiet}>{text}</Text>, text)

  return (
    <Box key={card.id} flexDirection="column">
      <Box alignItems="center" justifyContent="space-between" width={columns} paddingRight={beside ? LIT.across : 0}>
        {canGo && !isWordsOnly ? drawPictured(table, button, frame, picture, words)
          : <Box {...frame}>{drawHeld(table, picture)}{words}</Box>}
        {beside > 0 && (
          <Box flexDirection="column" alignItems="flex-end" rowGap={0.6}>
            {canBring && small('bring-here', PLUGIN.bringHere, PLUGIN.bringOne, () => (mate && !isAway ? summon($, mate) : invite($)))}
            {canEdit && small('edit:' + card.id, isHere ? PLUGIN.menu(name, Boolean(menu)) : PLUGIN.editing(name), PLUGIN.editOne, () => (isHere ? showMates($, !menu) : design($, { id: card.mate, homes: [], look })), true)}
            {canLeave && !(isHere && menu) && small('off:' + card.id, PLUGIN.sendOff(name, where), PLUGIN.hide, () => (isHere ? sayGoodbye($, look) : sendOff($, card)))}
          </Box>
        )}
      </Box>
      {isHere && menu && <Box paddingX={LIT.across} paddingTop={0.8} paddingBottom={1}>{menu}</Box>}
    </Box>
  )
}

const whyEmpty = (why: '' | 'off' | 'new') => (why === 'off' ? PLUGIN.boardOff : why === 'new' ? PLUGIN.boardNew : PLUGIN.boardEmpty)

/** Why the dashboard is empty, and the way out of it. */
function drawEmpty($: EngineInterface, { Box, Button, Text }: Table, why: '' | 'off' | 'new', isAsked: boolean) {
  return (
    <Box flexDirection="column" alignItems="flex-start" gap="sm">
      <Text dimColor>{whyEmpty(why)}</Text>
      {why === 'off' && <Button key="on" variant="primary" label={PLUGIN.turnOn} onPress={() => turnOnHere($)} />}
      {why === 'new' && !isAsked && <Button key="design" variant="primary" label={PLUGIN.designFirst} onPress={() => design($, null)} />}
    </Box>
  )
}

const inGroup = (chats: Listed[], group: Group) => chats.filter(card => card.group === group)

/** Every chat you have running, those that need you first. What this chat asks you is above them. */
function drawBoard($: EngineInterface, table: Table, { chats, more, why }: NonNullable<Board>, columns: number, open: Open) {
  const { Box, Text } = table

  return (
    <Box flexDirection="column" gap="md">
      <Box paddingX={LIT.across}><Text weight="semibold">{PLUGIN.board}</Text></Box>
      {open.question && <Box paddingX={LIT.across}><Box flexDirection="column" flexGrow={1} paddingRight={ROOM.close}>{open.question}{drawClose($, table)}</Box></Box>}
      {!chats.length && <Box paddingX={LIT.across}>{drawEmpty($, table, why, Boolean(open.question))}</Box>}
      {(GROUPS as readonly Group[]).filter(group => inGroup(chats, group).length > 0).map(group => (
        <Box key={'group:' + group} flexDirection="column" rowGap={0.4}>
          <Box paddingX={LIT.across} columnGap={0.5}>
            <Text size="caption" weight="semibold" dimColor>{PLUGIN.groups[group]}</Text>
            <Text size="caption" dimColor>{String(inGroup(chats, group).length)}</Text>
          </Box>
          {inGroup(chats, group).map(card => drawListed($, table, card, columns, chats.indexOf(card) >= MOVING_MAX, open))}
        </Box>
      ))}
      {more > 0 && <Box paddingX={LIT.across}><Text size="caption" dimColor>{PLUGIN.more(more)}</Text></Box>}
    </Box>
  )
}

/** The same, made small by you: whoever matters most, and how many there are of each. Nothing in it is a button, since a click may not reach it there. */
function drawGlance(table: Table, { chats, why }: NonNullable<Board>, columns: number) {
  const { Box, Text } = table, first = chats.slice(0, Math.max(1, Math.min(4, Math.floor(columns / ROOM.choice))))
  if (!chats.length) return <Text size="caption" dimColor>{whyEmpty(why)}</Text>

  return (
    <Box flexDirection="column" gap="xs">
      <Box gap="xs">{first.map(card => drawHeld(table, { source: moving('glance:' + card.id, about(card).pose, card.look).doing, alt: chatOf(card), ...sized(SCALE.other) }))}</Box>
      <Box columnGap={0.75} flexWrap="wrap">
        {(GROUPS as readonly Group[]).filter(group => inGroup(chats, group).length > 0).map(group => (
          <Text size="caption" color={group === 'needs' ? 'warning' : 'text'} dimColor={group !== 'needs'}>{PLUGIN.atAGlance(inGroup(chats, group).length, group)}</Text>
        ))}
      </Box>
    </Box>
  )
}

export const register: Register = on => {
  on('session.start', async ($, e, next) => {
    link = (await $.env.get('CLAUDE_CODE_HOST_SESSION_ID')) ?? ''   // first of all: the app may join before the rest is done
    await $.command.register({
      name: 'shellmate',
      description: PLUGIN.command,
      argumentHint: `[${COMMAND_WORDS.join(' | ')}]`,
      immediate: true,
    })
    // The switch has names of its own, so that it is in the list you get when you type a slash.
    await $.command.register({ name: 'shellmate-on', description: PLUGIN.commandOn, immediate: true })
    await $.command.register({ name: 'shellmate-off', description: PLUGIN.commandOff, immediate: true })
    await $.command.register({ name: 'shellmate-dashboard', description: PLUGIN.commandBoard, immediate: true })
    // What he is at can come to an end before the next look: then there is one more, right at that moment, or a loop would have started over by the time he is seen to.
    const look = alone(() => refresh($))
    $.clock.every(LOOK_MS, async () => {
      await look()
      if (pet.left < LOOK_MS) $.clock.after(Math.ceil(pet.left), look)
    })
    $.clock.every(CROWD_MS, alone(async () => {
      const now = await $.clock.now()
      if (lastRound && now - lastRound > SLEPT_MS) awake = now
      lastRound = now
      if (now - awake >= WAKING_MS) await lookAround($)
    }))
    $.clock.every(CROWD_MS, alone(() => readTitle($)))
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

  on('command.run', { command: 'shellmate' }, ($, e) => answer($, e.args.trim().toLowerCase()))
  on('command.run', { command: 'shellmate-on' }, $ => answer($, 'on'))
  on('command.run', { command: 'shellmate-off' }, $ => answer($, 'off'))
  on('command.run', { command: 'shellmate-dashboard' }, $ => answer($, 'dashboard'))

  // The one message that is his and not Claude's. Claude does not see it, and goes on with what it was doing.
  on('prompt.submit', async ($, e, next) => {
    const asked = e.command || e.isMeta || e.attachments?.length || !YOURS.includes(e.origin.kind) ? undefined : askedOf(e.text)
    // His name alone means him only where he can be shown.
    if (!asked || !(asked.isCommand || (await $.session.surfaces()).includes('desktop'))) return next(e)

    return { drop: PLUGIN.taken((await answer($, asked.what)).text) }
  })

  /* ---- what the session is doing: heard, and passed on as it was ---- */

  on('classic.PreToolUse', ($, e, next) => {
    // Everything else on `e` is what the tool is run with.
    const { tool, tool_use_id, agentId, consent, ...input } = e as Record<string, unknown>
    pet.hear({ hook_event_name: 'PreToolUse', tool_name: tool, tool_input: input, tool_use_id, agent_id: agentId })

    return next(e)
  })

  // Raised once a call may run: whoever had to be asked has said yes. With any other tool he hears so when it is done.
  on('tool.run', { tool: LONG_ONES }, ($, e, next) => { pet.allowed(e.tool_use_id); return next(e) })

  // Another hook can turn a prompt down, or tell Claude to go on when it wants to stop. So he hears of either once they have all been asked.
  const isBlocked = (done: { block?: string } | void) => Boolean(done && done.block)

  on('classic.UserPromptSubmit', async ($, e, next) => {
    title = e.session_title || title
    if (e.source === 'poll_event') return next(e)   // not a turn yet, and it may never be one
    const hear = async () => {
      const done = await next(e)
      if (!isBlocked(done) && !done?.preventContinuation) pet.hear(e)

      return done
    }
    if (isByItself(e)) return hear()   // there is work here, but it is not you: he stays in the chat you use
    used = lastBusy = await $.clock.now()
    isAway = false   // you write here, so here he is. First of all, or somebody else would take over as soon as the turn begins
    if (mate) void settle($, mate.id)
    if (await read($, unfolded)) await update($, unfolded, () => false)

    return hear()
  })
  on('classic.SessionStart', async ($, e, next) => {
    title = e.session_title || title
    if (e.source === 'clear' && answered) await decide($, answered)   // the same chat, so the same answer

    return next(e)
  })
  on('classic.PermissionRequest', ($, e, next) => { pet.hear(e); return next(e) })
  on('classic.PostToolUse', ($, e, next) => { pet.hear(e); return next(e) })
  on('classic.PostToolUseFailure', ($, e, next) => { pet.hear(e); return next(e) })
  // Also the moment to see how full it is getting: a long turn can fill the context long before it ends.
  on('classic.PostToolBatch', ($, e, next) => { pet.hear(e); void measure($).catch(() => {}); return next(e) })
  on('classic.Notification', ($, e, next) => { pet.hear(e); return next(e) })
  on('classic.PostCompact', ($, e, next) => { pet.hear(e); return next(e) })
  on('classic.Stop', async ($, e, next) => {
    const done = await next(e)
    if (!isBlocked(done) || done?.preventContinuation) pet.hear(e)

    return done
  })
  on('classic.SubagentStop', async ($, e, next) => {
    const done = await next(e)
    if (!isBlocked(done) || done?.preventContinuation) pet.hear(e)

    return done
  })
  // Something in the background is over, also when you stopped it yourself: nothing else says so then. Of all that is written into the
  // conversation he only gets to see Claude Code's own notices, and of those he reads which work it was and whether it has ended.
  on('session.append', { door: 'queue' }, ($, e, next) => {
    const task_id = e.origin?.kind === 'engine' ? overIn(e.message.content) : ''
    if (task_id) pet.hear({ hook_event_name: 'TaskOver', task_id })

    return next(e)
  })
  on('classic.StopFailure', ($, e, next) => { pet.hear(e); return next(e) })
  on('classic.Interrupt', ($, e, next) => { pet.hear(e); return next(e) })
  on('classic.SessionEnd', async ($, e, next) => {
    pet.hear(e)
    if (!GOES_ON.includes(e.reason)) await end($)

    return next(e)
  })
  // Raised by itself when the plugin is turned off.
  on('session.end', async ($, e, next) => {
    if (!GOES_ON.includes(e.reason)) await end($)

    return next(e)
  })

  /** How full the context window is, and what was newly spent on this turn (not what the cache served again). */
  on('turn.complete', async ($, e, next) => {
    const done = await next(e)
    const usage = e.agentId ? undefined : e.usage
    await measure($, usage ? usage.input_tokens + usage.cache_creation_input_tokens + usage.output_tokens : 0)

    return done
  })

  /* ---- the dashboard ---- */

  // You closed it, or something in the row did.
  on('ui.close', async ($, e, next) => {
    const done = await next(e)
    if (e.id === BOARD) await boardIsGone($)

    return done
  })

  on('ui.render', { component: 'Pane', requestId: BOARD }, async ($, e) => {
    const now = (await read($, board)) ?? { chats: [], more: 0, why: '' }
    if (e.surface === 'terminal') {
      const { Box, Text } = $.ui.resolve(e)

      return <Box flexDirection="column">{now.chats.map(card => <Text color={mood(card.scene)} dimColor={!card.scene.needsYou}>{PLUGIN.line(chatOf(card), about(card).doing)}</Text>)}</Box>
    }
    // The row is not there now, so whatever would be open in it is here: the designer and your other mates in place of the chats, the question above them, and his menu under this one.
    const table = $.ui.resolve(e) as Table, columns = e.props.bodyColumns, up = await read($, view), away = await read($, gone)
    const mine = up.mode === 'mate' && up.isOpen ? await read($, shown) : null, busy = up.mode === 'mate' && !away ? [] : (await read($, others)).busy
    await roll($, e.surface + e.requestId)

    return inOneGo($, e.surface, () => {
      if (e.props.placement === 'widget') return drawGlance(table, now, columns)
      const { Box } = table, inside = columns - 2 * LIT.across
      if (up.mode === 'design' && now.why !== 'off') return <Box flexDirection="column" paddingX={LIT.across}>{drawDesigner($, table, up, inside)}</Box>
      if (up.mode === 'swap') return (
        <Box flexDirection="column" paddingX={LIT.across}>
          <Box flexDirection="column" paddingRight={ROOM.close}>{drawSwap($, table, up, busy, inside - ROOM.close)}{drawClose($, table)}</Box>
        </Box>
      )

      return drawBoard($, table, now, columns, { question: now.why !== 'off' && drawQuestion($, table, up, away, busy), menu: mine && !isGoing(mine) && drawMenu($, table, mine, true) })
    })
  })

  /* ---- the band above the message box ---- */

  on('ui.render', { component: 'AbovePrompt' }, async ($, e, next) => {
    // It is the dashboard or this, never both. And it is all of this or nothing: the question, or your mate with the others, or you have closed it here. The others are never there by themselves.
    const now = await read($, view), mine = await read($, shown), away = await read($, gone)
    if (e.props.hasSurvey || (await read($, board)) || now.mode === 'off' || (now.mode === 'mate' && !mine && !away)) return next(e)
    if (e.surface === 'terminal') {
      const { Text } = $.ui.resolve(e)

      if (!mine) return next(e)
      const { scene, look } = mine

      return <Text color={mood(scene)} dimColor={!scene.needsYou}>{PLUGIN.line(look.name, saying(scene))}</Text>
    }

    // Yours stays in sight above whatever is open, but not while you are asked about him or are changing him: then he is in there.
    const table = $.ui.resolve(e) as Table, rest = await read($, others), isAll = await read($, unfolded)
    await roll($, e.surface + e.requestId)   // last of all that is waited for: from here on it is drawn in one go
    const isMineThere = now.mode === 'mate' || now.mode === 'swap', me = isMineThere ? mine : null, isOpen = now.mode === 'swap' || (now.mode === 'mate' && now.isOpen)
    const under = (columns: number) => now.mode === 'design' ? drawDesigner($, table, now, columns)
      : now.mode === 'swap' ? drawSwap($, table, now, rest.busy, columns)
        : me ? (isOpen && !isGoing(me) ? drawMenu($, table, me) : null) : drawQuestion($, table, now, away, rest.busy)

    // The others step aside for his menu and for what you open from it, and are back when it closes. While you are asked they stay: that can wait, and they may need you.
    const isAside = Boolean(mine) && (isOpen || now.mode === 'design'), beside = isAside ? { ...rest, cards: [], rest: [], more: 0, needing: 0 } : rest
    const draw = () => drawMates($, table, me, beside, { isOpen, isAll, columns: e.props.bodyColumns, under })

    return inOneGo($, e.surface, () => (e.requestId === NEW_CHAT ? drawToFit(draw) : draw()))
  })
}
