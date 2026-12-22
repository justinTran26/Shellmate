/** What the plugin keeps while a session runs. Claude Code holds these values, so they survive a reload of the plugin's code. */

/** What the panel shows at one moment. Made by PanelPet.scene() in src/panel.js. */
export type Scene = {
  state: string
  tool: string
  variant: string
  settled: boolean
  hatching: boolean
  babies: number
  mood: number
  energy: number
  fullness: number
  label: string
  detail: string
  needsYou: boolean
}

export type Look = { name: string; guy: string; color: string; eyes: string; hat: string }

/** What is drawn: nothing until there is a pet in this session. */
export type Shown = { scene: Scene; look: Look } | null

/** Whether you wanted a pet in this session: "" until you have been asked. */
export type Choice = '' | 'yes' | 'no'

declare module 'claude-code' {
  interface PluginState {
    shellmate: { shown: Shaped<Shown>; choice: Shaped<Choice> }
  }
}
