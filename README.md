<div align="center">

# Shellmate

**A pixel pet for every Claude Code chat.**

Design one, and he stands above your message box and acts out what Claude is doing.

[![CI](https://github.com/justinTran26/Shellmate/actions/workflows/ci.yml/badge.svg)](https://github.com/justinTran26/Shellmate/actions/workflows/ci.yml)
[![License: MIT](https://img.shields.io/badge/license-MIT-blue.svg)](LICENSE)
![Runtime dependencies: none](https://img.shields.io/badge/runtime_dependencies-none-brightgreen.svg)

[Install](#install) · [Use it](#use-it) · [Privacy](#privacy) · [Questions](#questions) · [How it works](docs/how-it-works.md)

<a href="docs/demo.mp4"><img src="docs/demo.gif" width="860" alt="A 42-second demo. A cat called Mochi is designed and hatches above the message box. He reads, edits and runs the tests along with Claude, and celebrates when they pass. The mates of two other chats stand beside him. One needs an answer, and a click on it opens that chat. At the end a panel shows all three chats at once."></a>

<sub>The plugin at work, in a drawn chat window with made-up chats. <a href="docs/demo.mp4">Watch it as a video.</a></sub>

</div>

## Why

Claude can work for minutes at a time, often in several chats at once. Shellmate
lets you see how it is going without reading along: who is thinking, who is
running the tests, who is done, and who is waiting for you.

- **Yours.** Pick a mate, a colour, eyes and a hat, and give him a name. Nobody is
  made up for you.
- **True to the session.** He reads when Claude reads, types when it edits, gets
  dizzy when it goes in circles, jumps for joy when the tests pass and launches a
  rocket when you push. Nothing is random, though he has a few surprises. Point at
  him and he looks up at you.
- **All your chats at a glance.** Beside him stand the other chats that matter:
  those that need you first, then those an error stopped, then those at work, then
  those that just finished. Never more than four, each with the name of his chat.
  In a narrow chat it stays one short row, with yours and one other at most.
  Click one to go there, or **+3 more** to see the rest. When one is done, **Send
  home** comes up beside him, and beside yours too.
- **Done means done.** While a command, a watch or a helper that Claude left in the
  background still runs, he keeps at it, for hours if need be. The one exception is
  what never ends by itself, such as `npm run dev`: then he says that the server is
  still on.
- **A dashboard, if you want it.** `/shellmate-dashboard` opens a panel beside the
  chat with every one of them: who needs you and for what, who is at work, who is
  done, and since when. You can do all you do in the row from there too, and change
  the mates in your other chats. It is part of the Claude app, not a web page. While
  it is open the row makes way for it: it is one or the other.
- **Nothing to manage.** Chats that have been quiet for 15 minutes leave the others'
  rows by themselves, and come back when you use them. Your mate stays in his own
  chat and sleeps.
- **Private.** No account, no AI calls, no network requests.

![The eight mates, each at something: a robot with a lit lightbulb, a dino in a bucket hat reading a book, a loaf cat with a green tick, a wisp with a question mark, a penguin in headphones at a terminal, a meerkat editing a page, a sprout ticking off a list, and a game console reporting back.](docs/lineup.png)

## Install

You need the Claude desktop app and the `claude` command
([Claude Code](https://code.claude.com/docs)). In a terminal:

```bash
claude plugin install shellmate --marketplace justinTran26/Shellmate
```

Then restart the desktop app and open a chat in the Code tab. Shellmate asks
whether you want one.

If your version of Claude Code does not know `--marketplace`, update it, or use
two steps:

```bash
claude plugin marketplace add justinTran26/Shellmate
```

```bash
claude plugin install shellmate@shellmate
```

<details>
<summary><b>Update or remove it</b></summary>

<br>

To update, get the latest list first, then the plugin, and restart the app:

```bash
claude plugin marketplace update shellmate
```

```bash
claude plugin update shellmate@shellmate
```

Or let Claude Code do it: type `/plugin` in a terminal session, open the
**Marketplaces** tab, choose Shellmate and turn on auto-update.

To remove it:

```bash
claude plugin uninstall shellmate@shellmate
```

```bash
claude plugin marketplace remove shellmate
```

Your mates are kept, in case you come back. To be rid of them too, delete the files whose
names begin with `shellmate_` in `~/.claude/plugins/store`.

</details>

## Use it

1. **Design him.** Press **Design your Shellmate**, make your choices, and press
   **Hatch**.
2. **Work as usual.** He acts out what Claude is doing, with a line beside him in
   plain words, and turns to you when Claude needs your OK or asks you something.
3. **Open another chat.** While Shellmate is on, every new chat asks **Bring Pip
   into this chat?**, or whatever you named him. One click and he hatches. Press
   **Always bring him** and he comes without asking.
4. **Rather not?** The **✕** in the corner closes all of it, in that chat only.
   `/shellmate` brings it back.

Click his name to change his look, swap him for another, or send him home, and
**Cancel** if you change your mind. The others step aside while you are at it. **All
chats** is there too: it opens the dashboard. Click a chat on it to go there, and the
dashboard comes along. **Edit** beside a chat changes its mate without leaving the
dashboard; beside the chat you are in, it opens the same choices as his name does. Close
the dashboard like any other panel, and the row is back. If you would rather type:

| Command | What it does |
|---|---|
| `/shellmate` | Bring your mate back into this chat, or open his menu |
| `/shellmate design` | Design a new one |
| `/shellmate hide` | Send him home and close Shellmate in this chat, as the ✕ does |
| `/shellmate ask` | Ask in each new chat (how it starts out) |
| `/shellmate always` | Let him come to every chat without asking |
| `/shellmate-dashboard` | See all your chats in a panel beside this one |
| `/shellmate-off` | Turn Shellmate off in every chat |
| `/shellmate-on` | Turn it on again in every chat, asking or not as before |

**While Claude is working, type `shellmate` without the slash.** Claude finishes
the step it is on, your mate pops up, and the work goes on. With the slash it
works too, but Claude Code keeps commands waiting until the whole reply is done.

## Privacy

The plugin only watches. It never allows, denies or changes anything, and it makes no
network requests: it has no way to, and a test keeps it that way. The one message it
keeps from Claude is a call for your mate: the word `shellmate` by itself, or one of
the commands above.

It keeps a small file in your Claude Code folder: the mates you designed, and, while a
chat is in use, a card so that your other chats can show it. The card has the chat's
title, its project folder's name and a few words such as "Running the tests". It never
holds your prompts, files, commands or their output. The dashboard is drawn from those
cards and your mates, inside the Claude app, and from nothing else. When Claude ends a
turn with a question, he shows it in that chat only, until you write again.
[SECURITY.md](SECURITY.md) has the full list, and says how to report a problem.

## Questions

**Does it work in the terminal?** Not yet. A terminal cannot show his picture, so
Shellmate does not offer itself there.

**And in VS Code, or on my phone?** It is made for the desktop app, and tested there.
In the others he does not come by himself; type `/shellmate` to try him.

**Why does a chat not know `/shellmate`?** Either it runs in the cloud (it says
**Cloud** next to the message box): that is another computer, and plugins you
installed on yours do not run there. Or it was open before you installed Shellmate:
type `/reload-plugins` there.

**Does he use up my tokens?** No. He listens to what the session is doing already
and asks the model nothing.

**Can one mate be in several chats?** No. Bring him into another chat, or write in one
that has him, and he leaves the one he was in, even in the middle of his work. If you
have a mate who is in no chat, he takes over there by himself. If not, that chat asks
whether he should come back, and is an egg in the row of the others for as long as there
is work in it. So design a few if you work in several chats at once.

**A chat has gone from the row. Is it lost?** No. You sent its mate home or closed
Shellmate there, nothing had happened there for 15 minutes, or other chats matter more
right now. It is back when you write there. **+3 more** at the end of the row counts
those there is no room for, and says how many of them need you: click it to see them.

**What does "Needs you" mean?** Claude wants your OK there, or ended its turn with a
question, such as whether to commit. Click it to go to that chat and answer.

**What does "Stopped" mean?** An error ended the turn there, such as a rate limit, and
nothing goes on until you write in that chat. It waits in the row for up to five hours.

**Can I have a different one in each project?** Yes. A project keeps the mate it
had last.

**Why is a chat not on the dashboard?** You sent its mate home, nothing has happened
there for 15 minutes, or it runs in the cloud. The chat you are in is always there. A
chat you closed Shellmate in is there as an egg once there is work in it. A chat that
was open before you updated Shellmate shows up as it did, but to see the dashboard in
it, type `/reload-plugins` there first.

**Can I watch old sessions?** Yes, in the browser: see below.

## In the browser

Shellmate also runs as a page on your own machine. It replays any past Claude
Code session, gives every running session a pet on one dashboard, and can take
your answer when Claude Code asks for permission. With
[Node.js](https://nodejs.org) 20 or newer, in a copy of this repository:

```bash
npm start
```

Then open the link it prints. [The browser guide](docs/browser.md) covers the
rest. The page and the plugin do not share pets yet.

## Contributing

Bug reports, ideas and new hats are welcome. [CONTRIBUTING.md](CONTRIBUTING.md)
has the ground rules and step-by-step notes, [how it works](docs/how-it-works.md)
explains the code, and [PLAN.md](PLAN.md) is the roadmap. To check a change:

```bash
npm install
```

```bash
npm run check
```

## License

[MIT](LICENSE). Shellmate is an independent project and is not made or endorsed by
Anthropic. Claude is a trademark of Anthropic.
