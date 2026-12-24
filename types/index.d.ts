/** What the plugin keeps. Claude Code holds these values while a session runs, so they survive a reload of the plugin's code. */

/** What one mate is doing at one moment. Made by PanelPet.scene() in src/panel.js. */
export type Scene = Pose & { fullness: number; detail: string; glance: boolean }

/** The part of it that other sessions are told: no file, no command. `glance`, in a Scene, is him looking over to a mate who needs you. */
export type Pose = {
  state: string
  tool: string
  variant: string
  settled: boolean
  hatching: boolean
  babies: number
  mood: number
  energy: number
  /** His context is nearly full. */
  stuffed: boolean
  /** What the day or the moment puts on his head: a costume in src/wardrobe.js, or "". */
  wear: string
  /** Which showing of the picture this is, and how far into it he was when it came up, in ms. */
  take: number
  from: number
  label: string
  /** What he wants from you, in a few words that are always the same: never what he asked. "" while he wants nothing. */
  wants: string
  /** Why nothing goes on: it is done, all of it, or you stopped it, or it goes on by itself later. "" while something does, and before your first prompt. */
  rest: '' | 'done' | 'stopped' | 'later'
  needsYou: boolean
}

export type Look = { name: string; guy: string; color: string; eyes: string; hat: string }

/** A mate you designed. `homes` stand for the projects he comes to by himself. */
export type Mate = { id: string; homes: string[]; look: Look }

/** This session's mate, what he is doing, and what the chat is called: nothing until there is one, and while the chat rests. */
export type Shown = { scene: Scene; look: Look; chat: string } | null

/** Another session's mate, as that session last described him. `mate` is "" for a chat that has none. `title` is what the chat is called, `link` the app's id for it; either can be "". `used` is when you last wrote there or brought him in, `quiet` when it was last busy, 0 while it is, `waits` since when it has needed you, 0 while it does not. `isOut`: you closed Shellmate there, so only the dashboard has it. */
export type Card = { id: string; mate: string; look: Look; project: string; title: string; link: string; since: number; used: number; quiet: number; waits: number; isOut: boolean; at: number; scene: Pose }

/** The other sessions' mates that matter most, and how many more there are, `needing` of whom need you. `rest` are the first of those, while you want to see who they are. `busy` are the ids of the mates at work in any of them. */
export type Crowd = { cards: Card[]; rest: Card[]; more: number; needing: number; busy: string[] }

/** What a chat is to you at the moment. */
export type Group = 'needs' | 'working' | 'done' | 'ready'

/** A chat on the dashboard. `minutes`: for how long it has been so, -1 where that is not said. `isHere`: it is this one. */
export type Listed = Card & { group: Group; minutes: number; isHere: boolean }

/** The dashboard, while it is open: every chat, and how many more there are. `why` there are none: Shellmate is off, or you have no mate yet. */
export type Board = { chats: Listed[]; more: number; why: '' | 'off' | 'new' } | null

/** What is above the message box. */
export type View =
  | { mode: 'off' }
  /** Would you like him in this chat? `who` is null while you have no mates: then you are offered the designer. */
  | { mode: 'invite'; who: Mate | null }
  /** Who shall it be instead? `isAll`: every mate, and not just the latest few. */
  | { mode: 'swap'; mates: Mate[]; isAll: boolean }
  /** The designer. `id` is the mate being changed, or "" for a new one; `part` is the row of choices that is open. */
  | { mode: 'design'; id: string; look: Look; part: string }
  /** `isOpen`: his menu. */
  | { mode: 'mate'; isOpen: boolean }

/** Whether you wanted a mate in this session: "" until you have said, "closed", or the id of the one you chose. An older version kept a "no" that left the other mates there: you are asked again. */
export type Choice = string

declare module 'claude-code' {
  interface PluginState {
    shellmate: {
      shown: Shaped<Shown>
      gone: Shaped<Mate | null>
      others: Shaped<Crowd>
      unfolded: Shaped<boolean>
      board: Shaped<Board>
      view: Shaped<View>
      choice: Shaped<Choice>
      chosenIn: Shaped<string>
    }
  }
}
