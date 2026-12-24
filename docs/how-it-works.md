# How Shellmate works

Every animation stands for something that happened in the session, or for
another plain fact such as the date, and nothing is random. This page says what
each pose means, what decides which version of it you see, and how the code is
laid out.

- [What each pose means](#what-each-pose-means)
- [Versions of each state](#versions-of-each-state)
- [Small moments](#small-moments)
- [Easter eggs](#easter-eggs)
- [How it is put together](#how-it-is-put-together)

## What each pose means

A few words first. A *turn* is one prompt from you and everything the agent
does in answer. A *tool* is anything the agent does besides talk: read a file,
edit one, run a command. *Tokens* are the units a model counts text in, and the
*context window* is how many of them it can keep in view at once.

| State | When |
|---|---|
| Egg | Before the session starts. In the plugin's row also a chat that has no mate: that egg does not crack. The same egg is beside the question in that chat, and hatches when you say yes |
| Thinking | A turn is in progress and nothing else is happening |
| Talking | The agent said something to you |
| Swarming | Live only: the turn ended, and helper agents it sent into the background are still at work. He is not done until they are. |
| Working | Live also when the turn is over and a command or a watch still runs in the background: he is not done until it is. A server or a watcher (`staysOn` in `src/rules.js`) does not count, for nobody waits for one to end. Otherwise: a tool is running, with a pose per tool: reading, editing, writing, running a command, searching, looking something up on the web, calling a helper agent, updating its to-do list, using a connector (an MCP tool) |
| Waiting for you | A permission request, a question put to you, a plan waiting for approval, or a card of the desktop app's own (`cardKind` in `src/rules.js`). Also a turn that ended with a question: in the app's box, or in the last line of the reply. Saying no is not counted as a failure. |
| Oops | A tool call failed |
| Dizzy | The very same call repeated (`LOOP_REPEATS` times within the last `LOOP_WINDOW` calls, in `src/rules.js`) and getting the same answer each time, with no edit in between. Fixing and re-running is not a loop; neither is reading different parts of one file. |
| Feeling sick | An API error ended the turn. The plugin says what stopped it, such as "Stopped: rate limit", and counts it as needing you |
| Party | A test run passed, or something was committed, pushed, opened as a pull request, merged or published (judged by what it printed as well as its exit status), or the session ended cleanly |
| Asleep | The turn ended, so the next move is yours: "Done", or "Stopped" if you stopped it. Live also when Claude has planned to go on by itself later: "On a break" |

When two apply at once, the order in `STATES` in `src/pet.js` decides which one
shows.

Three bars go with the pet. **Fullness** is the share of the context window
in use. From three quarters (`STUFFED_FROM` in `src/rules.js`) he has a
full belly, whatever he is doing; in the plugin that is three quarters of what fits
before Claude Code makes room by itself, which can be well before the window is
full. **Mood** drops with each
failed call and recovers with each success, faster when tests pass (`MOOD_DROP`,
`MOOD_LIFT`, `MOOD_CHEER` in `src/pet.js`); when it is low the pet stops smiling. **Energy** drains as
the session spends tokens (new input and output, not re-read cache), and the
pet breathes more slowly as it runs out.
Counters show tokens used, test runs passed, failures and how often he got
dizzy.

### Versions of each state

No state looks the same every time. Which version plays is decided by facts
about the session, never by chance, in `src/direct.js` (the constants named
below are there).

| State | Versions | Chosen by |
|---|---|---|
| Thinking | pondering, calm, puzzling, restless, patient | Nothing done yet this turn; in the middle of one; and then how long the pause really is (`PUZZLE_MS`, `LONG_THINK_MS`, `SETTLE_IN_MS`). What he puzzles over, and what is on his mug, is different for each guy |
| Your turn | done, stopped | Live only, for a while after a turn with nothing left running: he finished it; you stopped it, which never turns into done |
| Swarming | buzz, hive | One or two helpers still at work; three or more (`SWARM_HIVE`) |
| Talking | aside, explain, report | A short remark mid-turn; a long one (`LONG_REPLY_TOKENS`); the last word of a turn, reporting back to you |
| Reading | code, docs, data | The file's extension |
| Running a command | run, test, git, install, commit, push, pr, merge, friday | The command, and what it is about to ship (`shipKind` in `src/rules.js`), which a connector can do too: he packs a box, readies a rocket, writes up a pull request, or fits two puzzle pieces together. For the last one, see [Easter eggs](#easter-eggs) |
| Searching | magnifier, folders | Looking inside files (Grep); looking for files (Glob) |
| Web | globe, download | A search; fetching a page |
| Waiting for you | notice, wave, impatient, question | How long you have kept him waiting (`WAVE_AFTER_MS`, `IMPATIENT_AFTER_MS`); or a question at the end of a turn, which can wait: he holds up a sign and does not insist |
| Oops | wince, crushed, raincloud | One failure; failing tests; several failures in a row (`RAINCLOUD_STREAK`) |
| Dizzy | woozy, spinning | The first loop; a repeat loop, or one that goes on (`SPINNING_AFTER_MS`) |
| Feeling sick | thermometer, fever | The first API error; any after that |
| Party | cheer, encore, committed, opened, shipped, victory | The first test pass; later passes; a commit, or a branch merged into another; a pull request opened: a paper plane; a push, a pull request merged, or a release (`shipKind` in `src/rules.js`); a clean end to the session |
| Asleep | nap, deep, night | Just dozed off; still asleep later (`DEEP_SLEEP_AFTER_MS`); the session is over |

Poses that last also move on as they run: a long read turns the page, and a
test run ticks off its checks. Whatever he works with, he is the one who does it:
his hand is on the pencil, the keys, the plug or the page he pulls out of the
globe, and goes with it. His arms are short and never stretch (`ARM` in
`src/guys.js`): what he uses comes close to him, and a brick for the far end of
the wall he throws. His hat and his colour stay the same in all of it, so
that you always know him.

### Small moments

| Moment | What he does |
|---|---|
| You say no to a request | He nods: OK |
| The context was compacted | He lets out a sigh, and is his old size again |
| A mate in another chat needs you, and yours has nothing to do | He looks over to them, and says who it is. It wakes him |
| He leaves: you sent him home, or you use him in another chat | He waves with his suitcase first. The other chats lose him at once. When you press the ✕ or turn Shellmate off he goes without a word. In a chat that has been quiet for long he sleeps on, and only the other chats lose him |
| You point at him (the plugin) | He looks up from his work and waves, with the hand that is free, or only looks up if he has both full. A mate in another chat does not: he is a button that takes you there, and lights up |

### Easter eggs

These follow from facts too: the same ones always give the same picture. No
streaks, no levels and nothing to look after.

| What | When |
|---|---|
| A cake | On his birthday, the day of the year you designed him, he waits for you with it in a new chat |
| A crown | From every tenth passing test run in a session (`CROWN_EVERY`) until you write again, if he has no hat of his own |
| A nightcap | When he falls asleep between ten at night and six in the morning, if he has no hat of his own |
| A festive hat | In December, if he has no hat of his own |
| A drop of sweat | While pushing on a Friday afternoon |
| A brick wall | While something is being installed, if he has the hard hat |
| A rabbit | When the tests pass, if he has the top hat, and one more the next time |

What the date and the hour mean is in `src/calendar.js`, in your own time zone.
A replay leaves them out, since they would be today's and not the session's. The
Preview menu on the page shows most of these at any time.

## How it is put together

Plain JavaScript modules and an HTML canvas. No framework, no build step, and
no dependencies at run time.

```
index.html, styles.css   the page
src/
  events.js      the one event format every source is converted to, and replay timing
  parser.js      Claude Code transcript -> events (the only file that knows the raw format)
  rules.js       test-command patterns, what counts as shipping, tool families, loop detection
  pet.js         the state machine and the stats
  calendar.js    what the date and the hour say: Friday afternoon, night, December, a birthday
  direct.js      picks which version of an animation plays, and what he wears, from facts
  player.js      replay clock: play, pause, speed, scrub
  live.js        Claude Code hook posts -> events (the only file that knows a hook payload)
  liveplayer.js  live clock: real time, no pause, no scrub
  stage.js       lets each animation finish before the next one begins
  sample.js      the built-in sample session
  demo.js        the demo dashboard: made-up hook posts, in place of the live server
  labels.js      all user-facing wording
  appearance.js  the builder's options: validate, randomise, save
  guys.js        the guys, drawn in any pose
  wardrobe.js    their colours, eyes and hats, and the costumes that are not in the builder
  scenes.js      what he does in each state: a pose and one prop
  props.js       the props: bulb, book, terminal and so on
  pen.js         the drawing kit all of that is made with
  render.js      puts the picture together on a canvas context
  builder.js     the build-your-pet form
  crew.js        which pet goes with which project, in live mode
  dashboard.js   the small screens, one for every live session
  popout.js      the same in a small window that stays on top
  mates.js       the plugin's mates: the ones you designed, and who is out in which session
  panel.js       the plugin's pet: one live session, boiled down to what to draw
  svg.js         an animation as one picture that plays by itself, for the plugin
  film.js        which of those pictures is on screen, so that each melts into the next
  main.js        wires it all to the page
hooks/           the plugin: register.tsx connects Claude Code to the engine in src/, and
                 *.test.tsx, with testkit.ts, are its tests
types/           what the plugin keeps while a session runs
concepts/        drafts of the guys, from when they were chosen: nothing uses them
.claude-plugin/  the plugin's name, its icon, made by scripts/shots.js, and the listing it is installed from
scripts/
  serve.js       the local server behind npm start, standard library only
  live.js        live mode's part of that server: takes hook posts, streams events, holds a question for an answer
  usage.js       reads token counts, and nothing else, from a running session's transcript
  hooks.js       npm run live:install, live:uninstall and live:status
  shots.js       draws poses to a PNG without a browser
docs/            these guides, the demo, and lineup.png, made by scripts/shots.js
fixtures/        a hand-written transcript used by the tests
test/            the tests
```

The data flows one way: transcript → `parser` → events → `player` feeds `pet`
→ a snapshot of the current moment, with the director's pick → `stage` → `render`.
Live mode has a different front end and the same back: hook posts →
`src/live.js` (in the server) → events, streamed to the page → `liveplayer`
feeds the same `pet`, one of each for every session. The only thing that flows the other way is your click
on an answer.

The plugin has a front end of its own too: hooks inside Claude Code →
`src/panel.js` → the same mapper, player and stage → `src/svg.js`, which turns
the renderer's frames into one picture that moves by itself → `src/film.js`,
which begins each picture with what was on screen before it and lets that melt
away. No server is involved.

A picture is every frame of an animation, and is made the first time he does that
thing. Claude Code runs a plugin's code slowly and leaves the band out if it takes
ten seconds, so little is worked out twice: a `Pen` keeps what it has drawn before,
`svg.js` works out each frame that differs only once, and one drawing of the band
makes at most three new pictures. Whoever is left stands still until the next one, a
quarter of a second later.

The app's page for a new chat, before there is a chat, is a case of its own. The app
sends the band there as text and leaves out every picture that is inside a button, and
all of them if the text is longer than 65,536 characters. So there a picture lies under
its button, which is clear, and `drawToFit` in `hooks/register.tsx` lets as many of
them move as there is room for. VS Code and the phone show only a button's words: there
the picture stands beside it.

What is above the message box is all or nothing. It is the question (`invite`), your
mate with the others beside him (`mate`), or nothing, because you closed it there
(`closed`, kept with the conversation). The others are never there by themselves, and in
a narrow chat they wait until the question is answered. They step aside, too, while his
menu is open, or what you opened from it. Under a mate's id the store says
which chat he is in (`in:`), and the chat you used him in last writes it: that is how
one that has been quiet for hours still knows that he has gone elsewhere, and asks
whether he should come back. The row and the dashboard are never both open: the row is
left out while `board` has a value, and `/shellmate`, which asks for the row, closes the
panel. So the panel has all that the row has: whatever `view` says is open is drawn there,
by the same functions. The designer and the list of your other mates take the place of the
chats, a question stands above them, and his menu under the chat you are in. Close the
panel in the middle of it, and it goes on in the row.

The plugin's dashboard is a panel of the app (a `Pane`), opened by
`/shellmate-dashboard` or from his menu, and never by itself. It shows the cards
every session writes for the others anyway: `boardOf` in `src/mates.js` sorts them,
and `seeBoard` in `hooks/register.tsx` keeps the result in the session's state, once a
second while the panel is open. Times are in whole minutes there, and nothing in it
says when a card was written, so that it is only drawn again when you would see a
difference. The chat you are in is always on it, however long it has been quiet. A look
you give a mate who is in another chat (`restyle`) only changes the list of mates in the
store: he stays there, and that chat sees it when it next looks around, within a second
or so. A panel belongs to one chat. When you go to another from it, a key of the
store says so (`panel:` and that session's id), and that chat opens its own, if it sees
the key within a few seconds. The first twelve chats move and the rest stand still.
The browser's dashboard (`dashboard.js`) is a different thing.

Only `main.js`, `builder.js`, `dashboard.js` and `popout.js` touch the page. Everything else is plain logic
that also runs in Node, which is what makes it testable, and the lint
configuration fails the build if a page global such as `document` is used
anywhere else.
