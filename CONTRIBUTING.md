# Contributing to Shellmate

Thanks for wanting to help. This page is everything you need to make a change
and have it accepted.

## Set up

You need [Node.js](https://nodejs.org) 20 or newer.

```bash
npm install
```

```bash
npm run check
```

`npm run check` runs the linter and the tests, the same two things CI runs.
If it passes on your machine, it should pass there.

To see your change, run `npm start` and open the link it prints, or draw poses
to a PNG without opening a browser:

```bash
npm run shots -- --all
```

That writes `shots.png` with every pose in the Preview menu. Name poses to draw
only those (`npm run shots -- sad working:Bash`), add `--frames 6` to see a
pose over time, or `--look guy=dino,color=coral` to change the pet.
`npm run shots -- --help` lists everything. Careful: with nothing named it
redraws the README picture, `docs/lineup.png`. The dino is also on the plugin's
icon: when his looks change, `npm run shots -- --icon` draws it again.

### The plugin

The plugin (`hooks/`, `types/`, `.claude-plugin/`) runs inside Claude Code, so
its checks need Claude Code installed and are not part of `npm run check` or CI:

```bash
claude plugin validate .
```

```bash
claude plugin test .
```

If you use the plugin from this folder yourself, every chat you open loads it as
it is at that moment, and one that is half changed does not load at all: that chat
then has no mate and no `/shellmate`. So make a bigger change in a copy of the
folder, and bring it over in one go. Chats that are open keep the version they
began with until you type `/reload-plugins` there.

The tests are the `hooks/*.test.tsx` files, one for each subject, since files
run side by side. Run them with nothing else going on: most have five seconds, and
on a busy computer that is not enough. What they share, a stand-in for Claude Code, is in
`hooks/testkit.ts`.

`validate` also suggests a `version` in `plugin.json`. Leave it out: without one,
each commit counts as a new version, and with one, people get no update until
somebody remembers to change it.

`validate` warns that it finds no type declarations for the files in `src/`.
That is expected: they are plain JavaScript. Keep `hooks/register.tsx` to wiring:
anything that can be worked out without Claude Code belongs in `src/`, where
`npm test` covers it.

## Ground rules

- **Never commit or attach a real transcript.** Transcripts hold private code
  and prompts. `.gitignore` blocks `.jsonl` files outside `fixtures/`; do not
  work around it, and do not paste transcript lines into issues or pull
  requests. If a session shows a bug, cut it down to a few hand-written lines
  with made-up content and add those to a test.
- **Nothing leaves the machine.** The page talks to the server it came from
  (live mode) and to nothing else. Do not loosen the content security policy
  in `index.html`, and keep `scripts/serve.js` listening on `127.0.0.1` and
  serving only its fixed list of files.
- **Live mode fails safe.** The server answers a hook with a decision only
  when the page was clicked for that one request. Every other path (no page,
  no click in time, an error, a stopped server) answers with nothing, so
  that Claude Code asks in its usual way. Never add a path that allows by
  default, and keep the checks on who may post, listen and answer
  (`scripts/live.js`) covered by tests.
- **The plugin only watches.** Every hook in `hooks/register.tsx` hands on what
  it was given, unchanged, and makes no network requests. Do not hook `tool.call`,
  nor `tool.run` for every tool: Claude Code turns some things off for a tool that
  such a hook can hear, even one that only passes the call on. The one thing it
  does not hand on is a message that is a call for him (`askedOf`): keep that to
  his name and nothing else, or it will swallow something meant for Claude.
- **Nothing leaves the computer.** Everything the plugin asks Claude Code for is
  listed in `test/private.test.js`. Nothing that reaches a website, a model or a
  connector ever goes on that list. What one chat tells the others is in `cardOf`
  (`src/mates.js`): words of our own, never what was asked, typed or run.
- **No dependencies at run time, and no build step.** The app is plain
  JavaScript modules that the browser loads as they are. Development tools
  (the linter) are the only packages, and there is no lock file: Claude Code would
  download all that is in it for everybody who installs the plugin.
- **Only `src/main.js`, `src/builder.js`, `src/dashboard.js` and
  `src/popout.js` touch the page.** Everything else is plain logic that also runs in Node, so it can be tested without a
  browser. The linter fails if `document`, `window` or any other page global
  appears elsewhere.
- **A picture in the plugin is a plain image.** Never set `isInteractive` on an
  `Svg`: the app then draws it in a frame of its own, which is empty for a moment
  whenever the picture in it changes, so the pet flashes each time he does
  something else. What should happen under the pointer goes in a `Box` with
  `hover`, as in `drawPet` in `hooks/register.tsx`.
- **What lights up has room of its own.** The app lights up the whole of a button
  under the pointer. That may never lie over, or touch, another button or anybody
  else's words: use `drawPlain`, keep to the sizes at `LIT`, `APART`, `UNDER` and
  `ROOM`, and never put one button on top of another.
- **One picture melts into the next.** A picture that moves goes through
  `moving` in `hooks/register.tsx`, which asks the film (`src/film.js`) what to
  show. Never put `animatedSvg` on screen directly: it would be a hard cut, and
  one letter that differs for no reason starts him over.
- **A button with a picture goes through `drawPictured`.** Not every place shows a
  picture that is inside a button: the app's page for a new chat, VS Code and the
  phone do not. `hooks/surfaces.test.tsx` draws every screen by the rules of those
  places. If you add a screen, add it there.
- **Nothing random in the pet.** Every animation stands for something that
  happened in the session, and the same moment of the same session always
  looks the same. Which version plays is decided in `src/direct.js` from
  facts, never by chance.
- **Words go in `src/labels.js`.** All wording the user sees lives there, in
  plain language.
- **A change comes with a test.** Tests sit in `test/`, named after the module
  they cover, and run with Node's built-in test runner.

## Common changes

### Add a look option

1. Add the id and label to `PARTS` in `src/appearance.js`. Keep a mate's label
   to 8 letters: a longer one makes his card wider than the others.
2. Draw it under the same id: a colour, eyes or a hat in `src/wardrobe.js`, a
   whole new guy in `src/guys.js` (the comment above `GUYS` lists what one
   needs).

The builder and the renderer pick it up from those tables. The tests check
that every option is drawn, changes the picture on every guy, and stays inside
the screen in every pose.

### Add a version of an animation

1. Add its name to `VARIANTS` (or `TOOL_VARIANTS`) in `src/direct.js`, and the
   rule that picks it in `direct()`.
2. Add a scene of the same name in `src/scenes.js`: a pose, and one prop that
   says what is going on, with his hand on it. His arms are short (`ARM` in
   `src/guys.js`), so the prop comes to him. Props are in `src/props.js`. The
   house rules are at the top of `src/scenes.js`.
3. Add how long it takes to `LENGTHS` in `src/stage.js`, so that it is always
   played to its end. If you change a scene's timing, change it there too. One
   that goes round has to end exactly where it began.
4. Optionally give it a caption in `VARIANT_DETAILS` in `src/labels.js`.

It appears in the **Preview** menu by itself. The tests check that every
version looks different from the others and that the director only ever picks
a listed one. `npm run shots -- --frames 6 state::version` shows it over time.

### Add a test runner or a tool

Test commands are matched by `TEST_COMMAND_PATTERNS` in `src/rules.js`. Tool
poses are the `working` scenes in `src/scenes.js`. A tool that should share an
existing pose (as `NotebookEdit` shares the editing one) only needs a line in
`TOOL_FAMILIES` in `src/rules.js`.

### Keep up with the transcript format

`src/parser.js` is the only file that knows what a Claude Code transcript
looks like. If a new release changes the format, fix it there and add the new
shape, hand-written, to `fixtures/` or to `test/parser.test.js`. Lines the
parser does not recognise must be skipped, never fatal.

## Pull requests

- Keep one change to one pull request, and say what you saw when you tried it.
- If the pet's look changed, attach a picture from `npm run shots`.
- If behaviour described in `README.md` or `docs/` changed, change it there in the
  same pull request.

Security problems are reported differently: see [SECURITY.md](SECURITY.md).

By contributing you agree that your work is released under the project's
[MIT license](LICENSE).
