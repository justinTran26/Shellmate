# Shellmate in the browser

The [plugin](../README.md) puts a pet above the message box in the Claude
desktop app. This is the other way to have one: a page on your own machine that
replays old sessions, shows every running session at once, and can take your
answer when Claude Code asks for permission.

- [Run it](#run-it)
- [Use it](#use-it)
- [Live mode](#live-mode): pets for the sessions you have running
- [Privacy](#privacy)
- [Known limits](#known-limits)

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
   eight mates (robot, dino, loaf cat, wisp, penguin, meerkat, sprout or game),
   a colour, eyes and a hat. Your choices are saved in the browser, and
   **Edit pet** brings the builder back any time.
2. **Watch the sample.** A built-in session plays by itself, takes about two
   minutes and visits every state the pet has. (If your system asks for
   reduced motion, it waits for you to press Play, and live and demo sessions
   show still pictures that change only when what a pet is doing does.)
3. **Replay a real session.** Choose **Change session**, then **Open transcript**,
   or drag the file onto the page. Claude Code keeps transcripts as `.jsonl` files
   under `~/.claude/projects/`, one folder per project. That folder is hidden: in
   the Mac file picker, press Cmd+Shift+G and type the path. The menu has the same
   tip for Windows.
4. **See the dashboard.** Choose **Change session**, then **Demo dashboard**:
   five made-up sessions at once, each with a pet of its own. There is nothing
   to set up. The buttons work, and nothing they do leaves the page.
5. **Watch your own sessions as they run.** This needs a one-time setup:
   see [Live mode](#live-mode).

Controls: play and pause (or the space bar), a speed from 1x to 50x, and a
timeline you can drag. **Stats and events**, under the pet, unfolds the three
bars, the counters, a list of what just happened, and **Preview a pose**, which
pauses the session and shows any single pose. A long session opens at a faster
speed, and files over 256 MB are refused.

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
  next thing happens, and a longer remark gets longer (`talkMs()` in
  `src/rules.js`).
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
(`~/.claude/settings.json`), and adds them only if you answer yes. Run it
again after updating Shellmate: a new version may listen to one more hook
(swarming needs `SubagentStop`), and the old ones are replaced, not doubled. It also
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
in, and what he is doing. One who is waiting for you has a ring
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

Off by default. Tick **Let me answer permission prompts and questions here** on
the page, and when Claude Code asks for permission the pet waves. Open him if he
is on the dashboard (with the keyboard, that takes you straight to the request):
he shows which project it is, the whole request, every field of it, and three
buttons: **Allow once**, **Deny**, and **Answer in Claude Code**. A
multiple-choice question shows its options and **Send answer**.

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
  or command for the caption and the log, whether it worked. Your prompts and the
  agent's words are not passed on, only the fact that there was one. The one
  exception is what you are being asked. When a reply ends with a question, the page
  gets that question, for the pet to say it. And if you turned answering on, the page
  is shown the whole request (for an edit, that includes the text), or the question
  and its options.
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
  Uninstall live mode when you are done with it. [SECURITY.md](../SECURITY.md)
  says more.

### Remove it

```bash
npm run live:uninstall
```

This says how many entries it will remove, and from which file (only its own: your
other hooks and settings are not touched), asks, removes them, and deletes the
secret. If you installed into a project's settings file, pass the same
`--settings`.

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
  of it when the tool call finishes, so he may wave a little longer
  than he should.
- What a helper agent does is not shown, and its tokens are not counted.
- If your Claude Code settings restrict HTTP hooks (`allowedHttpHookUrls`),
  the address above has to be on that list; and if the Bash sandbox is on,
  `127.0.0.1` has to be in `sandbox.network.allowedDomains`.
- Tried so far with Claude Code 2.1.354: its hooks reach the server and are
  accepted, and a stopped server does not block a session. Not yet tried
  against a real session: tool calls, and a real prompt answered from the
  page. Those were tried with made-up hook posts shaped as the hooks
  reference describes. [PLAN.md](../PLAN.md) section 2.2 has the details.

## Privacy

Transcripts contain your code and your prompts, so Shellmate is built to keep
them on your machine:

- A transcript you open is read inside the browser tab. It is not uploaded,
  stored or sent anywhere. The page saves three things in the browser's local
  storage: your pet's look, the pets of your projects (each under a code made
  from the project's name), and whether you turned on answering in live mode.
  Live mode's key is kept for the open tab only.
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

See [SECURITY.md](../SECURITY.md) for how to report a problem with any of this.

## Known limits

- The transcript format is not formally documented and may change between Claude
  Code releases. The parser is best effort: lines it does not recognise are
  skipped. It has been checked against a hand-written fixture and 37 real session
  files from one setup (the Claude desktop app); an 18 MB transcript parses in
  well under a second.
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
