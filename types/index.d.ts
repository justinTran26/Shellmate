/** What the plugin keeps. Claude Code holds these values while a session runs, so they survive a reload of the plugin's code. */

/** What one mate is doing at one moment. Made by PanelPet.scene() in src/panel.js. */
export type Scene = Pose & { fullness: number; detail: string }

/** The part of it that other sessions are told: no file, no command. */
export type Pose = {
  state: string
  tool: string
  variant: string
  settled: boolean
  hatching: boolean
  babies: number
  mood: number
  energy: number
  label: string
  needsYou: boolean
}

export type Look = { name: string; guy: string; color: string; eyes: string; hat: string }

/** A mate you designed. `home` stands for the project he was last in. */
export type Mate = { id: string; home: string; look: Look }

/** This session's mate, and what he is doing: nothing until there is one. */
export type Shown = { scene: Scene; look: Look } | null

/** Another session's mate, as that session last described him. */
export type Card = { id: string; mate: string; look: Look; project: string; since: number; at: number; scene: Pose }

/** What is above the message box. */
export type View =
  | { mode: 'off' }
  /** Who shall it be? `isSwap`: there is somebody already, and you asked for another. */
  | { mode: 'invite'; mates: Mate[]; isSwap: boolean }
  /** The designer. `id` is the mate being changed, or "" for a new one; `part` is the row of choices that is open. */
  | { mode: 'design'; id: string; look: Look; part: string; hasMate: boolean }
  | { mode: 'mate'; isOpen: boolean }

/** Whether you wanted a mate in this session: "" until you have said, "no", or the id of the one you chose. */
export type Choice = string

declare module 'claude-code' {
  interface PluginState {
    shellmate: {
      shown: Shaped<Shown>
      others: Shaped<{ shown: Card[]; more: number }>
      view: Shaped<View>
      choice: Shaped<Choice>
    }
  }
}
