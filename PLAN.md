# Shellmate: plan

What Shellmate is for, what exists today, and what comes next. The README
describes how the app behaves; this file is about direction. Where the two
disagree about today's behaviour, the code and the README are right and this
file needs fixing.

## 1. Goals

- Make a session fun to watch, and readable at a glance: is it working, stuck,
  failing or done?
- Every animation maps to a real fact: something that happened in the session,
  or now and then the date or the hour. Never chance, and never something to keep
  up: no hunger, no streaks, no levels.
- No state looks the same every time. Each has several versions, and which one
  plays is decided by session facts (the tool, the file or command, how long
  it has lasted, how many failures in a row), never by chance.
- Obvious at a glance, and calm. Each state has one recognisable symbol, drawn
  cleanly and held or used by the pet: a lightbulb for thinking, an open book for
  reading, a speech bubble for talking, a wave and a question mark when it needs
  you. One clear motion per pose; the pet stays in one place. Obvious beats busy.
- Its own look, not a copy of an existing toy or character: a plain habitat
  card, bold simple silhouettes, and a creature "type" that sets its colours.
- Runs entirely on the local machine. No AI calls, no accounts, no paid
  services. All pet behaviour is rule-based.
- Private by construction. A transcript opened in the page never leaves the
  browser tab, and live mode talks only to its own server on this machine.

- As little set-up as possible: install a plugin, say yes, and he is there.

Not goals for now: a desktop or menu-bar app of its own, sound.

## 2. Where things stand

| Version | What it does | Input | State |
|---|---|---|---|
| v1 Replay | Plays back a finished session with a timeline and speed control | A transcript file opened in the page | **Built** |
| v2 Live | The pet reacts while a session is running, and can pass your answers back | Claude Code hooks posting to the local server | **Built**, and tried only in part against a real session (2.2) |
| Plugin | You design a mate and he stands above the message box, beside the mates of your other sessions; no server | Claude Code's plugin hooks | **Built** for the desktop app (2.4) |
| v3 Extras | Baby pets for helper agents, evolution, an end-of-session report card | Same as v2 | Later |

### 2.1 What exists (v1)

- Replay of a transcript, or of the built-in sample session: play, pause,
  1x to 50x, a timeline to scrub, a log of recent events.
- A parser for Claude Code transcripts, isolated in one file, best effort.
- The pet engine: eleven states with a fixed priority, loop detection, test-run
  detection, and three stats (fullness, mood, energy).
- A director that picks a version of each state from session facts.
- Build-your-pet: a name, a mate, a colour, eyes and a hat, saved in the browser.
- A Preview menu that shows any single pose.
- A stage (`src/stage.js`) between the session and the drawing, which lets
  every animation finish before the next one begins, and shows a step that was
  over in a blink before the pet goes back to thinking. It never puts him more
  than two times `HURRY_MS` behind.
- One page with the pet in the middle: his card holds the controls, "Change
  session" the three sources, and "Stats and events" folds the rest away.
- A renderer that draws everything from data on a canvas, and a script that
  draws the same poses to a PNG with no browser.
- A local server that binds to this machine only and serves only the app.
- Tests for the engine, the parser, the renderer and both scripts; lint; CI.

### 2.2 Live mode (v2)

A pet follows each session as it happens, and can pass a click back as the
answer to a permission prompt or a multiple-choice question. What was built:

- `src/live.js`: hook posts to the event format of section 4. The pet, the
  director and the renderer are the ones the replay uses.
- `scripts/live.js`, inside `npm start`'s server: receives the posts, checks
  them (5.5), streams events to the page, and holds an answerable post open
  while the page decides.
- `scripts/usage.js`: token counts, read from the transcript as it grows
  (hooks do not carry them).
- `scripts/hooks.js`: `npm run live:install`, `live:uninstall`, `live:status`.
- `src/liveplayer.js`: the real-time clock, with the timing rules of 5.5.
- `src/crew.js` and `src/dashboard.js`: a pet for each session, and the
  dashboard that shows them all when there is more than one.
- `src/popout.js`: the dashboard in a small window that stays on top, through
  the browser's Document Picture-in-Picture, or an ordinary window without it.
- `src/demo.js`: the same dashboard with made-up sessions, for a look without
  the setup. It sends the page the messages the server would, so what it
  shows is what live mode shows.
- In the page: "Watch live", and the buttons beside or under the pet.

What has been tried, and what has not:

- **Tried with Claude Code 2.1.354.** Its HTTP hooks reach the server and
  pass every check (secret, `Host`, no `Origin`, JSON), for
  `UserPromptSubmit`, `StopFailure` and `SessionEnd`, and the page showed
  them. With the server stopped, each hook fails with a refused connection,
  the session carries on, and Claude Code prints a "hook failed" line. So
  "exactly as before" is not quite true: nothing is blocked, but the failure
  is mentioned.
- **Tried with made-up posts**, shaped as the hooks reference describes, in a
  browser: tool calls, a permission prompt allowed, denied and left to time
  out, a question answered. The replies the server gave are the ones the
  reference asks for.
- **Not tried.** A real session's tool calls (`PreToolUse`, `PostToolUse`,
  `PostToolBatch`), and a real permission prompt or question answered from
  the page. The run above was not signed in, so it never reached a tool
  call. Until someone runs it: the payload shapes are the documented ones,
  not observed ones, and it is not known whether a terminal session shows its
  own prompt while the pet holds the request (the reference says so only for
  the desktop app and the editor extensions).

### 2.3 Later (v3), pick as wanted

Baby pets that stay for as long as a helper agent runs. Evolution stages by
session length. An end-of-session report card (tokens used, times dizzy,
tests passed).

### 2.4 The plugin

The direction: you connect a pet to a session, he pops up on screen while you
work, and you can see the others too. Six rules came out of trying the first
versions:

- **You design him.** Nobody is made up for you. The first thing the plugin
  offers is the designer.
- **The band, or a panel if you ask for it.** Everything is in the band above the
  message box. A panel beside the chat takes a lot of room, so it only ever opens when
  you ask for it. It shows every chat, can do all that the band can, and takes its place
  while it is open.
- **Nothing to manage.** With a thousand chats open you see the few that matter:
  those that need you, then those that ended with a question, then those an error
  stopped, then those at work, then those that finished last, and a count of the
  rest, which shows them when you click it. While Shellmate is on, your mate asks
  once in every new chat, a copy of another chat included, and while it is off he
  never does. (Cloud chats run elsewhere, without the plugins of your computer.) He
  goes when a chat has been quiet for 15 minutes, and is back when you use it. You
  can send another chat's mate home as soon as he is done, but never have to. A new
  idea that needs tidying up after is not worth it.
- **All or nothing.** The question, or your mate with the others beside him, or nothing
  at all where you closed it. The others step aside only while his menu is open, or the
  designer, and are back when it closes.
- **One mate, one chat.** He is in the chat you used him in last, and leaves the
  one before it, even in the middle of its work. A mate who is in no chat then
  takes over that work, so that it stays in sight. If there is none, the chat is
  shown as an egg, under its own name. A new chat offers a mate who is in no other
  chat first, so that one who is done stays there to show you. Only you use a chat:
  a scheduled task or word from a helper that wakes one up does not call him there.

- **He comes when you call, also in the middle of a reply.** Claude Code runs a
  slash command that is typed during a reply only once the reply is over, whatever
  the command says about itself (`immediate` counts in a terminal only), and no hook
  hears of it before that. An ordinary message does get in, as soon as the step
  Claude is on is done. So the word `shellmate` by itself calls him too: the plugin
  takes that message, Claude never sees it, and the work goes on. A plugin could
  also hear every key you press in the message box. That would be quicker, and is
  not worth it.

What the band keeps to, however wide the window is:

- **One thing, one button.** All of a chat lights up as one when you point at it.
  "Send home", on a mate who is done, stands beside it and lights up by itself. Nothing
  that lights up lies over anything else.
- **Nobody is pushed about.** Every mate has a fixed place, which depends on how
  many there are and never on what they say. The count of the rest is always on the
  same line as they are.
- **One row.** Where the others do not all fit beside yours, those who matter most are
  there and the rest are counted.
- **What ends a job is in sight.** The app shows about 16 lines of the band and
  scrolls the rest, so Save is above the choices, not after them.

How it is built:

- `hooks/register.tsx`: draws the band (the question, the designer, the mates)
  and feeds the pet. Its hooks receive what live mode's hooks are posted, so
  `src/live.js` reads both.
- `src/mates.js`: the mates you designed, and the cards by which sessions tell
  each other who is out. All sessions share the plugin's store, so there is no
  server: each writes a card of its own and reads the others' once a second.
- `src/panel.js`: the live engine for one session, with a plain object out.
- `src/svg.js`: a plugin draws with pictures, not a canvas, and redrawing one
  many times a second is not an option. So each animation is one SVG that holds
  all its frames and plays them itself, within the 131,072 characters allowed.
  It is shown as a plain image, which the app swaps for the next without a gap.
- `src/film.js`: no switch is a cut. The next picture begins with exactly the
  frame that was on screen, which melts away in `MELT_MS`; what is the same in
  both never changes, and if he stands somewhere else he steps over. A picture
  cannot be sped up, so here an animation with more than `HURRY_MS` left is not
  finished first: he leaves it, at his own speed.

Next, in this order:

1. One set of pets: the page's builder and the plugin share looks.
2. A picture in the terminal, which draws cells of colour and not SVG.

## 3. Data sources

### 3.1 Transcript files (built)

Claude Code writes each session as a JSONL file (one JSON object per line)
under `~/.claude/projects/<project>/`. The line format is not formally
documented, so it can change between releases. That is why `src/parser.js` is
the only file that knows it, and why lines it does not recognise are skipped
instead of stopping the replay.

What the parser relies on today:

- `assistant` lines carry `message.content` blocks (`text`, `tool_use`) and
  `message.usage`. One API response is written as several lines that repeat
  the same usage, so usage is counted once per `message.id`.
- `user` lines carry either what the user typed or `tool_result` blocks, which
  pair with a `tool_use` by id and flag failure with `is_error`.
- `isSidechain` marks a helper agent's lines, `isApiErrorMessage` an API
  error, and a `system` line whose subtype mentions "compact" a compaction.
- `stop_reason: "end_turn"` ends a turn. The lines of one reply are grouped by
  `message.id`, so a turn ends once, after its last text.
- Compaction summaries, interruption markers, slash-command output and
  injected reminders are `user` lines that the user did not type, and are not
  prompts. A message typed mid-turn arrives as a `queued_command` attachment
  and is one.
- A permission decision made by the user (`permissionDecision.source`,
  `toolDenialKind`) shows that the call waited for them.

Still open: transcripts do not say how big the context window was (fullness
is inferred, see the known limits in docs/browser.md), and they record that a
permission prompt was answered but not when. All of this was read off one
setup (the Claude desktop app) and has not been compared with the terminal
CLI's files.

### 3.2 Hooks (built)

Checked against the hooks reference (https://code.claude.com/docs/en/hooks)
in December 2026. "Checked" means read in the reference; 2.2 says which of it
has also been seen from a running Claude Code. `src/live.js` is the only file
that knows these names.

Claude Code hooks are commands or HTTP calls that Claude Code makes at set
points in a session, configured under `hooks` in a settings file. A hook of
`"type": "http"` posts the event as JSON (`Content-Type: application/json`)
to its `url`, with the `headers` it was given and a `timeout` in seconds.
Every event carries `session_id`, `transcript_path`, `cwd` and
`hook_event_name`, and `agent_id` when it comes from inside a helper agent.
Tool events add `tool_name`, `tool_input` and, except `PermissionRequest`,
`tool_use_id`.

How an HTTP hook fails matters more than how it works: a reply that is not
2xx, a refused connection, a timeout, or a body that is not JSON is an error
that does not block anything. The action goes ahead and Claude Code notes
that the hook failed. (A hook can ask for the opposite with
`onFailure: "block"`; Shellmate's never do.) A 2xx reply with an empty body
means "no decision". The default timeout is 600 seconds.

Events the pet listens to (`HOOK_EVENTS`):

| Hook event | What it carries | Pet reaction |
|---|---|---|
| `UserPromptSubmit` | `prompt` | Perk up, start thinking |
| `PreToolUse` | the tool call | Take the pose for that tool. For a tool that asks the user: waiting |
| `PermissionRequest` | the tool call, without its id | Waiting for you |
| `PostToolUse` | `tool_response`, `duration_ms` | Finish the action; check for test success |
| `PostToolUseFailure` | `error`, `is_interrupt` | Oops, unless it was interrupted |
| `PostToolBatch` | `tool_calls` | A call that is still open never ran: you said no to it |
| `Notification` | `notification_type` | Waiting, for `permission_prompt` and the two elicitation kinds, if nothing showed it sooner |
| `PostCompact` | `trigger` | Fullness drops |
| `Stop` | `last_assistant_message`, `background_tasks` | Report back (by its length), then rest; or hold up the question it ended with (`lastQuestion` in `src/rules.js`); or swarm, if helpers are still at work |
| `SubagentStop` | `agent_id`, `background_tasks` | One helper fewer; done when the last has stopped |
| `StopFailure` | `error` | Feeling sick |
| `Interrupt` | | The turn ends where it is |
| `SessionEnd` | `reason` | Night |

What the reference settled, against the earlier draft of this section:

- **`SessionStart` cannot be an HTTP hook** (command hooks only). The session
  starts, for the pet, at the first thing it is seen to do.
- **Nothing reports a refused call.** `PostToolUseFailure` does not fire for
  a call the user said no to, and `PermissionDenied` is only for the auto
  mode classifier. A refusal is worked out at `PostToolBatch`, from the call
  that never ended.
- **`model` and `context_window` do exist**, on tool events and `Stop`, from
  Claude Code 2.1.345. `context_window.context_window_size` sets the size
  fullness is measured against; without it the size is assumed (see the
  known limits in docs/browser.md).
- **Token counts are not in any hook.** They are read from the `usage`
  numbers in the transcript at `transcript_path`, by the server, a moment
  after an event. Nothing but those numbers is read.
- **What the agent says** reaches a hook once per turn, as
  `Stop.last_assistant_message`. (`MessageDisplay` streams it as it is
  written, but it runs before the text is shown and can hold it up, so it is
  not used.) Live, the pet reports back at the end of a turn and does not
  talk mid-turn.
- **Helpers in the background.** `Stop` says what is still running
  (`background_tasks`), so a turn that ends with helper agents still at
  work is not shown as done: the pet swarms, with as many helpers as there
  are, until `SubagentStop` has been heard for the last of them. A shell left
  running is not a helper. Helpers that are silent for ten minutes
  (`HELPERS_QUIET_MS`) are taken to have finished, in case a stop is never
  heard. `SubagentStart` is not used: a helper called in
  the turn shows as the `Agent` tool's pose, as in a replay, and what a
  helper does inside is not shown. A transcript does not record what was
  still running, so a replay never swarms (the sample does, by hand).

### 3.3 Answering through the pet (built)

Two documented ways for a hook to answer for the user, both used:

- **Permission prompts.** A `PermissionRequest` hook may reply with
  `hookSpecificOutput.decision.behavior` of `allow` or `deny`. The server
  holds the request open, the pet waves, with "Allow once" and
  "Deny", and the click becomes the reply. `updatedPermissions` ("always
  allow") is never sent: one click answers one request.
- **Questions.** A `PreToolUse` hook on `AskUserQuestion` may reply with
  `permissionDecision: "allow"` and an `updatedInput` that carries the
  original `questions` plus `answers` (question text to the chosen label,
  several labels joined with commas). The options clicked under the pet are
  sent back that way.

Limits that shaped it:

- **Fail safe.** The reply to a hook is empty (no decision) unless a click
  in the page says otherwise: when no page has asked to answer, when the
  wait runs out (60 seconds unless changed), when the page closes, when the
  server stops. Claude Code then asks as it always does. There is no code
  path that allows without a click.
- **A held question holds Claude Code.** While a `PreToolUse` hook is out,
  the question is not on screen in Claude Code. That is why answering is
  off until the page's checkbox turns it on, why the wait is short, and why
  there is an "Answer in Claude Code" button. Whether a permission prompt is
  held back the same way in a terminal session is not known (2.2).
- **Not everything is answerable.** A plan (`ExitPlanMode`) is never held: it is too
  long to approve from under a pet. A request (all of its fields, not only the
  command) longer than the page can show in full gets "Deny" and "Answer in Claude
  Code", not "Allow". Free text cannot be given: a question's "Other" has to be
  typed in Claude Code.
- **The pet cannot start a conversation.** No hook can put a prompt into a
  session.

## 4. Normalized event format

Every source is converted into one small format, and the pet only ever sees
that. The definition, with every field, is the comment at the top of
`src/events.js`; `EVENT_TYPES` there is the list of types:

`session_start`, `prompt`, `tool_start`, `tool_end`, `assistant_text`,
`subagent_start`, `subagent_end`, `waiting`, `compact`, `turn_end`, `error`,
`session_end`.

`finalize()` in the same file turns a loose list of events into a playable
timeline: it sorts them, adds the session bookends and squeezes the gaps.
Live mode feeds events one at a time and skips the squeezing; its events
carry `at`, the time they happened, and the page's clock is the real one.

## 5. The pet

### 5.1 States

`STATES` in `src/pet.js` lists them in priority order: when two apply at once,
the earlier one shows. Timed states fall back to whatever is underneath when
they run out. The durations are constants in the same file.

| Priority | State | Trigger | Lasts |
|---|---|---|---|
| 0 | Egg | The session has not started | Until the first event |
| 1 | Waiting for you | A permission request, or a tool that asks the user (`ASK_TOOLS` in `src/rules.js`) | Until answered |
| 2 | Party | A test command succeeded, or the session ended cleanly | `PARTY_MS` |
| 3 | Feeling sick | An API error ended the turn | Until the next prompt |
| 4 | Dizzy | A loop (5.3) | Until a different call, or the turn ends |
| 5 | Oops | A tool call failed | `SAD_MS` |
| 6 | Working | A tool is running; the pose depends on the tool (5.2) | While it runs |
| 7 | Talking | The agent said something to the user | `TALK_MIN_MS` to `TALK_MAX_MS`, by length |
| 8 | Waiting for you | The turn ended with a question: in the desktop app's box, or in the last line of the reply | Until the next prompt |
| 9 | Swarming | Live only: the turn ended with helpers still at work in the background (`Stop.background_tasks`) | Until the last of them stops (`SubagentStop`), or the next turn |
| 10 | Thinking | A turn is in progress and nothing else is happening | |
| 11 | Asleep | The turn ended (the next move is the user's), or the session is over | Until the next prompt |

### 5.2 Poses and versions

One pose per tool family, and several versions of most states. The lists are
`VARIANTS` and `TOOL_VARIANTS` in `src/direct.js`, the rules that choose
between them are in `direct()` there, and docs/how-it-works.md has the table. The
drawings are in `src/scenes.js`; `npm run shots -- --all` puts every one of
them on a single sheet.

### 5.3 Rules, and why they are what they are

- **Loop (dizzy).** The very same call (same tool, same input) repeated
  `LOOP_REPEATS` times within the last `LOOP_WINDOW` tool calls with the same
  answer each time, and no edit in between. (Same call, different answers is
  polling, not a loop.) An edit is progress and wipes the count, so test, fix, test is
  not a loop, and neither is reading different parts of one file. The first
  version of this rule (same tool and target, edits included) fired on about
  one tool call in fifteen across real sessions; this one fires rarely.
- **Tool families.** Tools that act alike share a pose and wording
  (`toolFamily` in `src/rules.js`): `NotebookEdit` edits, `Task` is a helper,
  `TodoWrite` is the to-do list, anything named `mcp__…` is a connector.
- **Test command.** A Bash call whose command matches
  `TEST_COMMAND_PATTERNS` in `src/rules.js`. The command is judged a step at a
  time (`commandSteps`), so a test runner named inside a quoted string or a
  here-document does not count. Success is a party, failure the "crushed"
  version of oops; a run whose output reports failures (`testsFailed`) is a
  failure even if the command exited cleanly.
- **Replay time.** Gaps between events are squeezed (`finalize()` in
  `src/events.js`): a tool call shows for long enough to be seen, thinking
  pauses are capped, and time spent waiting for the user is compressed on a
  logarithmic curve up to a ceiling.
- **Talking, not eating.** When the agent says something to the user the pet
  talks, for longer when more was said, and the last word of a turn is a
  report back. Tokens are not an animation: they show as the counter, the
  energy bar and the fullness bar. The first
  version had the pet eat a pellet per 1,000 tokens; in real sessions that
  meant coins flying almost constantly, and it was too hectic to read.

### 5.4 Stats

| Stat | Meaning |
|---|---|
| Fullness | Share of the context window in use. Shown as a bar. |
| Mood | Falls by `MOOD_DROP` per failed call, rises by `MOOD_LIFT` per success and `MOOD_CHEER` per passing test run |
| Energy | Drains as tokens are spent, towards the session's total or `MIN_BUDGET`, whichever is larger |

Counters: tokens used, test runs passed, failures, times dizzy.

Energy is measured against the whole session's token total, which a replay
knows in advance and a live session does not. Live mode has its own
yardstick (5.5).

### 5.5 What live mode changes

- **Time.** Replay rules assume squeezed time. Live, the thresholds in
  `src/direct.js` have real-time values (`LIVE_TIMING`: a minute of waiting before
  the pet gets impatient, not a few seconds), and after a turn the pet holds up a
  flag for `LIVE_DOZE_MS` ("Your turn") before it falls asleep. A tool call that
  took a few milliseconds still shows for `LIVE_TOOL_MIN`, and the pet is never more
  than `LIVE_LAG_MAX` behind.
- **Energy** drains towards a fixed budget of `LIVE_BUDGET_WINDOWS` context
  windows, since the session's total is not known until it ends.
- **Waiting** is real: a `PermissionRequest` produces the `waiting` event at
  the moment it happens, and `waiting` with `done` ends it when the answer
  comes before the call does.
- **Several sessions.** The server follows up to `MAX_SESSIONS`, each from the
  first thing it is seen to do, and marks every message with a short name made
  from the session's id. One is let go `OVER_MS` after it ends, or after
  `QUIET_MS` of silence. The page has a player, a stage and a pet for each. A
  request can be answered only in the full view of its own session, so that a
  click cannot land on another's.
- **The page's network rule.** `index.html` allows requests to the page's own
  origin and nowhere else (`connect-src 'self'`).
- **The server is a security boundary.** It listens on `127.0.0.1` only. A hook post
  must come from this machine, to the server's own `Host`, with the secret made at
  install time, and with no `Origin` header (so no web page can send one). The
  page's requests must be same-origin and carry a key, new at each start, that is
  only in the link `npm start` prints: an `Origin` header alone proves nothing about
  a program that is not a browser. What is streamed is the normalized event, never
  the hook payload; the one exception is a pending question, where the whole request
  or the options are shown so that the click is an informed one. An answer must name
  the one request it is for, and can be used once. Nothing is written to disk but
  the secret.
- **Failing safe.** With the server stopped, a hook fails and Claude Code
  carries on; it says that the hook failed (2.2).

## 6. Tech choices

- **Plain JavaScript modules, an HTML canvas, no build step.** No framework
  is needed for one screen. Browsers do not load modules from a file opened
  straight from disk, so `npm start` runs a small local server.
- **Pixel art drawn in code** from small grids and geometry, so there are no
  image assets to manage and poses are easy to change.
- **No dependencies at run time.** The linter is the only package.
- **Tests with Node's built-in runner.** Everything except `main.js`, `builder.js`,
  `dashboard.js` and `popout.js` is plain logic that needs no browser, including the
  renderer, which draws to a stand-in canvas. Lint fails if page globals are used
  outside those four files.
- **No network beyond this machine.** A content security policy on the page
  limits requests to the page's own origin, so an opened transcript has
  nowhere to go, and the server has no code that takes one.
- **Live mode: Node, standard library only**, in the same server. Hook posts
  come in over HTTP and go out to the page over Server-Sent Events, a
  one-way stream from server to browser; the page's answer is one more
  same-origin POST.

## 7. Folder layout

"How it is put together" in docs/how-it-works.md lists what is there.

## 8. Milestones

Each one ends with something you can see or run.

| | Milestone | State |
|---|---|---|
| M0 | Look at real transcripts before writing a parser; hand-write a fixture | Done. The findings are in 3.1 and in `src/parser.js`; no separate notes file was written. |
| M1 | Pet engine with no graphics: `events.js`, `rules.js`, `pet.js`, with tests | Done |
| M2 | Parser: transcript to events, never fatal on unknown lines | Done |
| M3 | The pet on screen: `guys.js`, `scenes.js`, `render.js`, every state distinct, any pose reachable from the Preview menu | Done |
| M4 | Replay: `player.js`, `main.js`, sample session, open a transcript, speed, timeline, stats | Done. This is v1. |
| M4b | Build-your-pet, and the director (versions of every state) | Done. Not in the first plan for v1; the look picker was a v3 extra that shipped early. |
| M5 | Live mode (v2): watch a running session, and answer through the pet | Built. What has and has not been tried against a real session is in 2.2. |
| M5b | The plugin: design a mate, and see every session's above the message box | Built for the desktop app. Next steps are in 2.4. |
| M6 | Extras (v3): see 2.3 | Later |

## 9. Risks

| Risk | What is done about it |
|---|---|
| The transcript format changes | The parser is isolated; unknown lines are skipped; fixture tests catch breaks |
| Transcripts contain private code and prompts | An opened transcript stays in the tab; the server serves only the app and reads only token counts from a live transcript; `.gitignore` blocks real transcripts; only the hand-written fixture is tracked |
| Long sessions are slow to replay | Parsed once up front; speeds up to 50x; scrubbing recomputes state from the events |
| The pet becomes noise | Timed states are short; one state on screen at a time, by priority; one motion per pose |
| The hook facts in 3.2 and 3.3 go out of date | `src/live.js` is the only file that knows them; a payload it does not recognise gives no events, never an error |
| Live payloads differ from the documented ones | Not yet ruled out: see "Not tried" in 2.2 |
| Hooks slow the session down | A post that is only watched is answered at once (tokens are read afterwards); its hook times out after 5 seconds if the server hangs |
| A held question stalls the session | Answering is off until asked for, the wait is short and bounded, and the reply when it runs out is "no decision" |
| A local server that can approve tool calls is abused | The checks in 5.5; an approval takes a click in the page, for one request shown in full, and "always allow" is never sent |
| Another program takes the port while Shellmate is stopped, and answers the hooks | Not solved: an HTTP hook cannot check who it is talking to. SECURITY.md says to uninstall live mode when it is not in use |

## 10. Open questions

- Does a terminal session show its own permission prompt while the pet holds
  the request, or only after (2.2)? The answer decides whether 60 seconds is
  the right default wait.
- Should the pet talk mid-turn in live mode? It would mean a `MessageDisplay`
  hook, which sits in the path of every message shown (3.2).
- Should a failed test run be sad, or something funnier (fainting, hiding)?
