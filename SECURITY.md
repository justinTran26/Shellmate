# Security

## What Shellmate promises

Transcripts hold private code and prompts. Shellmate is meant to keep them on
your machine:

- A transcript you open is read inside the browser tab and is never uploaded,
  stored or sent anywhere. A content security policy in `index.html` stops the
  page from making requests to anything but the server it came from.
- The local server (`scripts/serve.js`) listens on `127.0.0.1` only and
  serves a fixed list of the app's own files, to `GET` and `HEAD`. It must
  never serve anything else from the project folder.
- Live mode (`scripts/live.js`) adds three things to that server, and no
  more: it takes hook posts from Claude Code, streams events to the page,
  and takes the page's answer to a question. A hook post is accepted only
  from this machine, with the install's secret, and never from a browser.
  The stream and the answer are accepted only from the page itself, with a key
  that is new each time the server starts and is given out only in the link
  `npm start` prints. No other site, no other machine, and no other program
  that lacks the key may feed the pet, read what it is shown, or answer for
  you.
- "Allow once" is offered only when the page shows the whole request: every
  field, with invisible characters spelled out. Anything longer can only be
  denied, or answered in Claude Code.
- With several sessions running, a request is shown only with the session it
  came from, by name, and never takes the place of another under your pointer
  without a moment in which clicks do nothing.
- Nothing is allowed, and no question is answered, without a click in the
  page for that one request. When there is no click, Claude Code is told
  nothing and asks in its usual way.
- What a session says and does is not written to disk and does not leave the
  machine. From a live session's transcript the server reads token counts
  and nothing else.
- What looks like a password, a key or a token in a command, a link or a
  question is left out of what he says he is doing, on the page and in the
  plugin (`masked` in `src/labels.js`). It goes by what such things usually look
  like, so it can miss one: it is there for whoever looks over your shoulder.
- `npm run live:install` changes a settings file only after showing the
  change and being told yes, and `npm run live:uninstall` removes only what
  it added.
- The plugin (`hooks/register.tsx`) watches the session it runs in and changes
  nothing that Claude reads or does in it: it cannot allow, deny or answer for
  you. There is one exception, and only for a message of your own: the word
  "shellmate" by itself, or a `/shellmate` command with a capital letter in it, is
  taken as a call for your mate and does not reach Claude. Every other message is
  handed on as it is. With the conversation it keeps your answer in that chat:
  that you closed it, or an id it made up for the mate you brought in, and the
  app's id for the chat (or the session's, where the app gives none), so that a
  copy of the chat asks you anew. In its own store, a file in your Claude Code
  folder, it keeps when to ask you (and what that was before you turned Shellmate
  off) and the mates you designed, each with codes made from the names of the
  projects he comes to. While a session is in use, it also keeps a card there so
  that your other sessions can show its mate: his look, his mood and his energy,
  whether he is stuffed or has a costume on, how many helpers are out, the name of
  the project's folder, the chat's title as the app shows it, the app's id for the
  chat, when he came, when you last used it, when it was last busy and since when
  it has needed you, whether you closed Shellmate there, and what he is doing in a
  few words, such as "Running the tests", with the name of the tool. Never a
  prompt, a file, a command or its output, though a title may be made from what
  you asked. Of a question that Claude asks you, or of its asking for your OK, the
  card says only that, in words that are always the same, such as "Asked you a
  question" or "Wants your OK to run a command": the question itself is read from
  the end of the reply, or from the desktop app's box, shown in its own chat, and
  forgotten when you write again. The card is removed when the session ends or has
  been quiet for 15 minutes, or five hours if an error stopped it or it ended with
  a question; one left by a session that was cut off is removed by another
  session, once it is an hour old. A session without a mate keeps such a card too,
  with no mate on it, but not before you have designed your first. When you send
  another chat's mate home, the time you did so is kept under that session's id
  until that session has seen it, or for an hour at most. So is the time you went
  to another chat from the dashboard, for the dashboard to open there too. Under
  each mate's id is the app's id for the chat he is in, until he leaves it or it
  ends.
- The dashboard is a panel in the Claude app, drawn from those same cards and the
  mates you designed, and nothing more. It is not a web page: it has no address,
  no server and no port, and no browser is involved.
- The plugin has no way to reach the network. Claude Code gives a plugin only what
  it asks for by name, and `test/private.test.js` holds the whole list of what this
  one asks for. A request to a website, to a model or to a connector is not on it,
  and the test fails if one is ever added. `plugin.json` says the same: it names
  no host.
- To know whether something Claude left in the background has ended, the plugin
  looks at the notices that Claude Code itself puts in the conversation. Of such a
  notice it takes which task it is about and whether that is over, and nothing of
  what the task printed. Your messages and Claude's replies do not come by there.
- To notice that you have renamed the chat, the plugin looks once a second
  whether the session's own transcript has grown, and if so reads the last 64 KB
  of it. It takes the chat's name from there and nothing else.
- The plugin runs one program, and only when you click another chat's mate: the
  system's own command for opening a link (`open`, `explorer.exe` or
  `xdg-open`), with a link to that chat in the Claude app. The link is built
  from the app's id for the chat, and an id of any other shape is ignored.
- Text from a transcript is shown as text. It must never be able to run as
  code in the page.
- The app has no dependencies at run time.

Anything that breaks one of these is a security bug, and worth reporting even
if it looks small.

## What it cannot protect against

- **Another program on Shellmate's port.** Claude Code sends its hooks to a
  port on this machine and cannot check who is listening. If live mode is
  installed and Shellmate is not running, any program on the machine,
  including one run by another user of it, could listen there instead. It
  would be sent the hook posts, secret included, and could answer permission
  prompts. Run `npm run live:uninstall` when you are not using live mode.
- **A program running as you, with access to your files.** It can read the
  secret, or change Claude Code's settings itself.
- **Anyone who sees the link.** The key is printed in the terminal. If an agent
  starts the server for you, that agent has the key.

## Reporting a problem

Please do not put the details in a public issue.

- If the repository's **Security** tab offers **Report a vulnerability**, use
  that. It opens a private report that only the maintainers can see.
- If it does not, open an issue that says only that you have a security report
  and ask how to send it privately.

Never include a real transcript, or lines from one, in a report. A few
hand-written lines that show the problem are enough.

Fixes are made on the `main` branch; there are no older versions to maintain.
