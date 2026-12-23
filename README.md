# Shellmate

A pixel pet that replays a Claude Code session in your browser, or a crew of
them that follow every session you have running.

[Claude Code](https://code.claude.com/docs) is a coding agent that runs in the
terminal, and it saves every session as a transcript file. Shellmate reads one
and acts it out: the pet thinks, talks when the agent talks, reads, edits and
runs commands, gets dizzy when the agent goes in circles, and jumps for joy
when the tests pass. In [live mode](#live-mode) it does the same for a session
that is running, and waves at you when Claude Code is waiting for you.

![Six pets: a robot with a lit lightbulb, a dino in a bucket hat reading a book, a loaf cat jumping next to a green tick, a wisp waving with a question mark, a robot in headphones at a terminal, and a dino in a top hat reporting back](docs/lineup.png)

There are two ways to have one: as a [Claude Code plugin](#the-plugin), where
the pet stands above the message box, or in [the browser](#run-it), where you can
also replay old sessions and see every session at once.

You build the pet yourself, then watch. Every animation stands for something
that happened in the session and nothing is random. It all runs on your own
machine: no account, no AI calls, nothing sent off it.

## The plugin

The first time, a row above the message box asks **Want a Shellmate?** Press
**Design your Shellmate** and the designer opens right there: pick a guy, a
colour, eyes and a hat, give him a name, and press **Hatch**. From then on he
stands above the message box and acts out what Claude is doing as it happens,
with a line beside him in plain words, and turns to you when Claude needs your
OK. There is no side pane, no server to start and no link to open.

After that there is nothing to manage:

- **He asks before he joins.** Each new chat asks **Bring Pip into this chat?**
  (or whatever you named him), with the mate that project had last. One click
  and he is in. Go on working and the question goes away by itself. Press
  **Always** and he comes without asking.
- **You see the other chats that matter**, each with its name and what it is
  doing: those that need you first, then those at work, then those that finished
  last. There are never more than four, however many chats you have. Click a
  chat's name to go there.
- **Quiet chats tidy themselves away.** When nothing has happened in a chat for
  15 minutes its mate goes, there and beside the others. Use the chat again and
  he is back.

To install it in the Claude desktop app, click **+** next to the message box,
then **Plugins**, then **Add marketplace**. Enter `justinTran26/Shellmate`, and
add the plugin.

Or, if you have the `claude` command, from a copy of this repository, in a
terminal in the project folder:

```bash
claude plugin marketplace add ./
```

```bash
claude plugin install shellmate@shellmate
```

New sessions have it from then on. Click your mate's name to change his look,
swap him for another, or send him home. If you would rather type:

| Command | What it does |
|---|---|
| `/shellmate` | Bring your mate back into this chat, or open his menu |
| `/shellmate design` | Design a new one |
| `/shellmate hide` | Send him home from this chat |
| `/shellmate off` | Turn Shellmate off in every chat |
| `/shellmate ask` | Ask in each new chat (how it starts out); also turns it on again |
| `/shellmate always` | Let him come to every chat without asking |

What to know:

- It is for the Claude desktop app. A terminal cannot show his picture, and
  Shellmate does not offer itself there.
- A chat that waits for your OK does not go quiet: its mate stays until you
  have answered.
- A mate whose session was closed without a word is gone from the others within
  a minute.
- The plugin and the browser page do not share pets yet: the one you built on
  the page stays there.
- It only watches. You answer Claude in the chat as always; the plugin never
  allows, denies or changes anything.
- It sends nothing anywhere, not even to Shellmate's own server.
  [SECURITY.md](SECURITY.md) lists what it keeps on disk.
- With both the plugin and [live mode](#live-mode) installed, the two work side
  by side and know nothing of each other.

To update it, get the latest list first, then the plugin, and start a new
session:

```bash
claude plugin marketplace update shellmate
```

```bash
claude plugin update shellmate@shellmate
```

Or let Claude Code do it: type `/plugin`, open the **Marketplaces** tab, choose
Shellmate and turn on auto-update. Installed from a copy of this repository, it
is read from that folder, so pulling the latest is enough.

To remove it: `claude plugin uninstall shellmate@shellmate`.

## Run it

You need [Node.js](https://nodejs.org) 20 or newer and a copy of this
repository. There is nothing to install. In the project folder:

```bash
npm start
```

Then open the link it prints. It starts with http://127.0.0.1:4173 and ends in
a key that [live mode](#live-mode) needs; for replays the plain address works
too.

The page is made of JavaScript modules, which browsers will not load from a
file opened straight from disk, so it needs a local server. `npm start` runs a
small one that ships with the project.

If the port is taken the command says so. To use another one:

```bash
PORT=8080 npm start
```

(In Windows PowerShell: `$env:PORT=8080; npm start`.)

## Use it

1. **Build your pet.** The first visit opens the builder: a name, one of
   four guys (robot, dino, loaf cat or wisp), a colour, eyes and a hat. Your
   choices are saved in the browser, and **Edit pet** brings the builder
   back any time.
2. **Watch the sample.** A built-in session plays by itself, takes about two
   minutes and visits every state the pet has. (If your system asks for
   reduced motion, it waits for you to press Play.)
3. **Replay a real session.** Choose **Change session**, then **Open
   transcript**, or drag the file onto the page. Claude Code keeps transcripts as `.jsonl` files under
   `~/.claude/projects/`, one folder per project. That folder is hidden: in the
   Mac file picker, press Cmd+Shift+G and type the path. The menu has the same
   tip for Windows.
4. **See the dashboard.** Choose **Change session**, then **Demo dashboard**:
   five made-up sessions at once, each with a pet of its own. There is nothing
   to set up. The buttons work, and nothing they do leaves the page.
5. **Watch your own sessions as they run.** This needs a one-time setup:
   see [Live mode](#live-mode).

Controls: play and pause (or the space bar), a speed from 1x to 50x, and a
timeline you can drag. **Stats and events**, under the pet, unfolds the three
bars, the counters, a list of what just happened, and **Preview a pose**, which
pauses the session and shows any single pose. A long session opens at a faster speed, and files over 256 MB are
refused.

The pet finishes what he starts. If the session moves on in the middle of an
animation, he plays the rest of it first, faster if there is much left
(`HURRY_MS` in `src/stage.js`), so what you see can be a moment behind the
session. In a busy stretch, or at high speed, some steps show only in the list
of events. He keeps moving when a replay is paused or over, unless your system
asks for reduced motion.

### Replay time is not real time

A real session is mostly waiting, so the replay squeezes it. The rules are in
`finalize()` in `src/events.js`, and the constants named here live there too:

- A tool call (the agent reading a file, running a command and so on) stays on
  screen long enough to see what the pet did, however fast it really was
  (`TOOL_MIN`).
- Something the agent says in the middle of its work gets a moment before the
  next thing happens (`TALK_MIN`).
- A pause while the agent thinks is squeezed on a curve: short ones play as
  they were, long ones shrink, and none lasts longer than `GAP_MAX`.
- Time the session spent waiting for you, before your next prompt or your
  answer to a question, is compressed hard: a half-minute break lasts a few
  seconds, and no break lasts longer than `REST_MAX`, however long you were
  away.

A long session also opens at a faster speed, and the page tells you when it
does. Change it any time.

## Live mode

Every Claude Code session you have running gets a pet that follows it, and, if
you turn it on, takes your answer to a permission prompt or a multiple-choice
question.

It works through [hooks](https://code.claude.com/docs/en/hooks): requests
Claude Code makes at set points in a session. Live mode's hooks all go to
Shellmate's own server on this machine, which passes them on to the page.

### Set it up

```bash
npm run live:install
```

This prints the hooks it wants to add to your Claude Code settings
(`~/.claude/settings.json`), and adds them only if you answer yes. It also
makes a secret, kept in `~/.shellmate/secret` and readable only by you, that
each hook sends so the server knows the request is Claude Code's.

Then start Shellmate as usual, open the link it prints, and choose
**Change session**, then **Watch live**:

```bash
npm start
```

The link holds a key, new each time the server starts, that lets a page see
the session and answer for you. Treat it like a password. After a restart,
open the new link.

The pet hatches at the next prompt you send in Claude Code. Sessions that
were already open pick the hooks up without a restart in most cases; if the
pet stays an egg, start a new session.

- To install for one project only, name its settings file:
  `npm run live:install -- --settings path/to/project/.claude/settings.local.json`
- If you run Shellmate on another port, install with the same one:
  `npm run live:install -- --port 8080`
- `npm run live:status` says whether the hooks are in place.

### The dashboard

With one session running, its pet has the page to itself. With two or more you
get the dashboard: a small screen for each, with the pet, the project he works
in, and a line about what he is doing. One who is waiting for you has a ring
around him and says **Needs you**. Click a pet to open him, and **Dashboard**,
at the top, to go back; it also counts how many of the others need you.

A project is named after its folder, and keeps its pet, so you come to know who
works where. The first gets the pet you built, and the others are made up, as
different from each other as can be. Open one and press **Edit pet** to give
him another look or name.

**Pop out**, at the top, puts the pets in a small window of their own, to keep in
a corner while you work in something else. In Chrome and Edge it stays on top of
your other windows; elsewhere it is an ordinary one. Resize it and they
rearrange themselves. Clicking one opens him on the main page, which has to stay
open: closing or reloading it closes the small window too.

### Answering through the pet

Off by default. Tick **Let me answer permission prompts and questions here**
on the page, and when Claude Code asks for permission the pet waves. Open him
if he is on the dashboard: he shows which project it is, the whole request, every field of it, and three buttons: **Allow once**,
**Deny**, and **Answer in Claude Code**. A multiple-choice question shows its
options and **Send answer**.

It is built to fail safe:

- Nothing is ever approved without your click. The server's reply to Claude
  Code is empty, which means "no decision", unless you pressed a button.
- If you do not answer in time (60 seconds), close the page, or stop the
  server, the request is handed back and Claude Code asks you in its usual
  way.
- One click answers one request. The pet never sends "always allow".
- A pet shows only his own session's requests, and a click in the first
  moment after one appears is ignored: it was meant for something else.
- Some things can only be answered in Claude Code: a plan to approve, a
  request too long to show in full, such as a large edit (the pet offers Deny,
  not Allow), and a
  question you want to answer in your own words.

While a question is held for the pet, Claude Code is waiting on it, and for a
multiple-choice question that means it is not on screen there until you
answer here, press **Answer in Claude Code**, or the time runs out. To
change the time, start with `SHELLMATE_ANSWER_SECONDS=30 npm start` (up to
300; 0 turns answering off).

### What is sent where

Nothing leaves your machine. In detail:

- Claude Code posts each hook event to `http://127.0.0.1:4173`, the server
  `npm start` runs. These posts contain what the session is doing: your
  prompt, the commands and file paths, tool results. They go to that server
  and no further.
- The server keeps none of it on disk and passes on only what the pet
  needs: the name of the project's folder, which tool, a shortened file path
  or command for the caption and the log, whether it worked. Your prompts and the agent's words are not
  passed on at all, only the fact that there was one. The one exception is a
  question you are being asked, and only if you turned answering on: the page
  is shown the whole request (for an edit, that includes the text), or the
  question and its options.
- Hooks do not carry token counts, so the server reads them from the
  session's transcript file. It reads only the numbers, and only from files
  inside Claude Code's own folder.
- The server takes hook posts only from this machine, only with the secret,
  and never from a web page. The page's own requests are accepted only from
  the page itself, with the key from the link `npm start` printed. So another
  site open in your browser, or another program that does not have the key,
  cannot read what the pet is shown or press its buttons.
- One gap is left: while Shellmate is **not** running, another program on this
  machine could take its port and answer Claude Code's hooks in its place.
  Uninstall live mode when you are done with it. [SECURITY.md](SECURITY.md)
  says more.

### Remove it

```bash
npm run live:uninstall
```

This shows the entries it will remove (only its own: your other hooks and
settings are not touched), asks, removes them, and deletes the secret. If
you installed into a project's settings file, pass the same `--settings`.

If you stop the server and leave the hooks installed, Claude Code keeps
working: a hook that cannot connect is skipped. It does say so, with a
"hook failed" notice, so uninstall when you are done with live mode.

### Limits of live mode

- At most twelve sessions are followed at once. One more gets a pet when
  another has ended or been quiet for ten minutes.
- A pet leaves a minute after his session ends, or after two hours without a
  word from it (closing a terminal does not always say so). He is back when
  the session does something.
- The pet does not talk in the middle of a turn, only when the turn ends.
  Hooks deliver what the agent said once, at the end.
- When you answer a prompt in Claude Code, not on the page, the pet learns
  of it when the tool call finishes, so it may wave a little longer
  than it should.
- What a helper agent does is not shown, and its tokens are not counted.
- If your Claude Code settings restrict HTTP hooks (`allowedHttpHookUrls`),
  the address above has to be on that list; and if the Bash sandbox is on,
  `127.0.0.1` has to be in `sandbox.network.allowedDomains`.
- Tried so far with Claude Code 2.1.354: its hooks reach the server and are
  accepted, and a stopped server does not block a session. Not yet tried
  against a real session: tool calls, and a real prompt answered from the
  page. Those were tried with made-up hook posts shaped as the hooks
  reference describes. [PLAN.md](PLAN.md) section 2.2 has the details.

## Privacy

Transcripts contain your code and your prompts, so Shellmate is built to keep
them on your machine:

- A transcript you open is read inside the browser tab. It is not uploaded,
  stored or sent anywhere. The page saves two things in the browser's local
  storage: your pet's look, and whether you turned on answering in live mode.
- A content security policy in `index.html` (a rule the browser enforces)
  limits the page to its own origin: it may load its own scripts, styles and
  images, and talk to the server it came from, which is on this machine.
  Nothing from other sites, nothing to them, no form posts. The only
  requests the page's code makes are live mode's.
- The local server listens on `127.0.0.1` only, so other machines cannot reach
  it. It serves a fixed list of files (the page, its stylesheet, its icon and
  the modules in `src/`) and answers "not found" for everything else, so a
  transcript sitting in the project folder cannot be fetched through it.
- Live mode is off until you install it, and
  [what is sent where](#what-is-sent-where) says what it handles.
- `.gitignore` keeps `.jsonl` files out of the repository, apart from the
  hand-written fixture the tests use.

See [SECURITY.md](SECURITY.md) for how to report a problem with any of this.

## What the pet does

A few words first. A *turn* is one prompt from you and everything the agent
does in answer. A *tool* is anything the agent does besides talk: read a file,
edit one, run a command. *Tokens* are the units a model counts text in, and the
*context window* is how many of them it can keep in view at once.

| State | When |
|---|---|
| Egg | Before the session starts |
| Thinking | A turn is in progress and nothing else is happening |
| Talking | The agent said something to you |
| Working | A tool is running, with a pose per tool: reading, editing, writing, running a command, searching, looking something up on the web, calling a helper agent, updating its to-do list, using a connector (an MCP tool) |
| Waiting for you | A permission request, a question put to you, or a plan waiting for approval. Saying no is not counted as a failure. |
| Oops | A tool call failed |
| Dizzy | The very same call repeated (`LOOP_REPEATS` times within the last `LOOP_WINDOW` calls, in `src/rules.js`) and getting the same answer each time, with no edit in between. Fixing and re-running is not a loop; neither is reading different parts of one file. |
| Feeling sick | An API error ended the turn |
| Party | A test run passed (judged by what it printed as well as its exit status), or the session ended cleanly |
| Asleep | The turn ended, so the next move is yours |

When two apply at once, the order in `STATES` in `src/pet.js` decides which one
shows.

Three bars go with the pet. **Fullness** is the share of the context window
in use. **Mood** drops with each
failed call and recovers with each success, faster when tests pass (`MOOD_DROP`,
`MOOD_LIFT`, `MOOD_CHEER` in `src/pet.js`); when it is low the pet stops smiling. **Energy** drains as
the session spends tokens (new input and output, not re-read cache), and the
pet breathes more slowly as it runs out.
Counters show tokens used, test runs passed, failures and how often it got
dizzy.

### Versions of each state

No state looks the same every time. Which version plays is decided by facts
about the session, never by chance, in `src/direct.js` (the constants named
below are there).

| State | Versions | Chosen by |
|---|---|---|
| Thinking | pondering, calm, restless | Nothing done yet this turn; in the middle of one; a pause that really was long (`LONG_THINK_MS`) |
| Talking | aside, explain, report | A short remark mid-turn; a long one (`LONG_REPLY_TOKENS`); the last word of a turn, reporting back to you |
| Reading | code, docs, data | The file's extension |
| Running a command | run, test, git, install | The command |
| Searching | magnifier, folders | Looking inside files (Grep); looking for files (Glob) |
| Web | globe, download | A search; fetching a page |
| Waiting for you | notice, wave, impatient | How long you have kept it waiting (`WAVE_AFTER_MS`, `IMPATIENT_AFTER_MS`) |
| Oops | wince, crushed, raincloud | One failure; failing tests; several failures in a row (`RAINCLOUD_STREAK`) |
| Dizzy | woozy, spinning | The first loop; a repeat loop, or one that goes on (`SPINNING_AFTER_MS`) |
| Feeling sick | thermometer, fever | The first API error; any after that |
| Party | cheer, encore, victory | The first test pass; later passes; a clean end to the session |
| Asleep | nap, deep, night | Just dozed off; still asleep later (`DEEP_SLEEP_AFTER_MS`); the session is over |

Poses that last also move on as they run: a long read turns the page, and a
test run ticks off its checks.

## How it is put together

Plain JavaScript modules and an HTML canvas. No framework, no build step, and
no dependencies at run time.

```
index.html, styles.css   the page
src/
  events.js      the one event format every source is converted to, and replay timing
  parser.js      Claude Code transcript -> events (the only file that knows the raw format)
  rules.js       test-command patterns, tool families, loop detection
  pet.js         the state machine and the stats
  direct.js      picks which version of an animation plays, from session facts
  player.js      replay clock: play, pause, speed, scrub
  live.js        Claude Code hook posts -> events (the only file that knows a hook payload)
  liveplayer.js  live clock: real time, no pause, no scrub
  stage.js       lets each animation finish before the next one begins
  sample.js      the built-in sample session
  demo.js        the demo dashboard: made-up hook posts, in place of the live server
  labels.js      all user-facing wording
  appearance.js  the builder's options: validate, randomise, save
  guys.js        the four guys, drawn in any pose
  wardrobe.js    their colours, eyes and hats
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
  main.js        wires it all to the page
hooks/           the plugin: register.tsx connects Claude Code to the engine in src/, and
                 *.test.tsx, with testkit.ts, are its tests
types/           what the plugin keeps while a session runs
.claude-plugin/  the plugin's name and version, and the listing it is installed from
scripts/
  serve.js       the local server behind npm start, standard library only
  live.js        live mode's part of that server: takes hook posts, streams events, holds a question for an answer
  usage.js       reads token counts, and nothing else, from a running session's transcript
  hooks.js       npm run live:install, live:uninstall and live:status
  shots.js       draws poses to a PNG without a browser
docs/lineup.png  the picture above, made by scripts/shots.js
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
the renderer's frames into one picture that moves by itself. No server is
involved.

Only `main.js`, `builder.js`, `dashboard.js` and `popout.js` touch the page. Everything else is plain logic
that also runs in Node, which is what makes it testable, and the lint
configuration fails the build if a page global such as `document` is used
anywhere else.

## Develop

```bash
npm install
```

```bash
npm run check
```

`npm run check` is the linter (`npm run lint`) followed by the tests
(`npm test`). CI runs both on every pull request and every push to `main`, on
each supported Node.js version.

To look at poses without opening a browser, draw them to a PNG:

```bash
npm run shots -- --all
```

That writes `shots.png` with every pose in the Preview menu. Name poses to draw
only those (`npm run shots -- sad working:Bash`), add `--frames 6` to see a
pose over time, or `--look guy=dino,color=coral` to change the pet.
`npm run shots -- --help` lists everything. Careful: with nothing named it
redraws the README picture, `docs/lineup.png`.

[CONTRIBUTING.md](CONTRIBUTING.md) has the ground rules and step-by-step notes
for the usual changes: a new look option, a new version of an animation, a new
test runner or tool. [PLAN.md](PLAN.md) is the roadmap.

## Known limits

- The transcript format is not formally documented and may change between
  Claude Code releases. The parser is best effort: lines it does not recognise
  are skipped. It has been checked against a hand-written fixture and 37 real
  session files from one setup (the Claude desktop app); an 18 MB transcript parses in well under a second.
- Transcripts do not record the size of the context window. Fullness assumes
  the smallest size in `CONTEXT_LIMITS` (`src/parser.js`) that the session ever
  fitted in, so a large-window session that stayed small looks fuller than it
  was.
- A transcript records that you were asked for permission and what you
  answered, but not when you answered, so how long the pet waits is a guess.
- A test run is judged failed when its output says so even if the command
  exited cleanly (for example behind a pipe). That check is a set of patterns
  (`TEST_FAILURE_PATTERNS` in `src/rules.js`) and can be fooled.
- Live mode has limits of its own, and parts of it have not yet been tried
  against a real session: see [Limits of live mode](#limits-of-live-mode).

## License

MIT. See [LICENSE](LICENSE).
