/** Wires the page together: builder, player, renderer and controls. With builder.js, dashboard.js and popout.js, the only files that touch the DOM. */
import { DEFAULT_APPEARANCE, loadAppearance, saveAppearance } from "./appearance.js";
import { createBuilder } from "./builder.js";
import { Crew } from "./crew.js";
import { STILL, createDashboard, still } from "./dashboard.js";
import { Demo } from "./demo.js";
import { SWARM_HIVE } from "./direct.js";
import { ASK_BUTTONS, ASK_FAILED, LIVE, POP_OUT, PREVIEWS, answerHint, askNote, askSpoken, askTitle, caption, dashboardLabel, describeEvent, formatClock, needsYouNote, tileCaption } from "./labels.js";
import { LivePlayer } from "./liveplayer.js";
import { parseTranscript } from "./parser.js";
import { Player, SPEEDS, speedFor } from "./player.js";
import { popOut } from "./popout.js";
import { createRenderer } from "./render.js";
import { sampleSession } from "./sample.js";
import { Stage, previewTime } from "./stage.js";
import { COLORS } from "./wardrobe.js";

const LOG_LINES = 5;
const MAX_FILE_BYTES = 256 * 1024 * 1024;   // larger than this cannot be held as one string in every browser
const POSE_LOOP_MS = 12000;                 // a previewed pose starts over this often
const ANNOUNCE_EVERY_MS = 4000;             // the most often a screen reader is told what the pet is doing
const $ = id => document.getElementById(id);
const setText = (node, text) => { if (node.textContent !== text) node.textContent = text; };

const canvas = $("screen");
const renderer = createRenderer(canvas.getContext("2d"));
/**
 * What can be on the big screen: a player, and the stage between it and the picture, which lets each animation
 * finish before the next begins (reset it for a jump in time). There is one for replays, one for every live
 * session (see "live mode" below), and `nobody`, for live mode when no session is running.
 */
const replay = { player: new Player(), stage: new Stage() }, nobody = { player: new LivePlayer(), stage: new Stage() };
let { player, stage } = replay;
/**
 * People who ask their system for less motion get a still picture until they press Play. A live session has no Play
 * and no pause, so there the picture stays still, and changes only when what the pet is doing does.
 */
const calm = window.matchMedia("(prefers-reduced-motion: reduce)");
const stillLive = () => following && !posing && calm.matches;
const staged = (on, view) => (stillLive() ? still(view) : on.show(view, clock));
const drawnAt = () => (stillLive() ? STILL.clock : clock);

/** Put the keyboard on something that is not a control. It is not a stop for Tab, and a stray key press there does nothing. */
function land(node) {
  node.tabIndex = -1;
  // Taken away again once the keyboard has moved on; not when it is the whole window that lost it, which also says "blur".
  const tidy = () => { if (document.activeElement === node) return; node.removeAttribute("tabindex"); node.removeEventListener("blur", tidy); };
  node.addEventListener("blur", tidy);
  node.focus({ preventScroll: true });
}

/**
 * Make a change that may take away the control the keyboard is on. If it does, the keyboard moves to what is on
 * screen now, not back to the top of the page; and not onto a button, which the next key press would set off.
 */
function keepFocus(change) {
  const on = document.activeElement;
  change();
  if (!on || on === document.body || (on.isConnected && on.getClientRects().length)) return;
  land($(asking ? "askTitle" : boardShown ? "mates" : "habitat"));
}

function say(text, isError = false) {
  setText($("msg"), text);
  $("msg").classList.toggle("error", isError);
}

/* ---- the pet's look, and the builder that edits it ---- */
const storage = (() => { try { return window.localStorage; } catch { return null; } })();
const saved = loadAppearance(storage);
let mine = saved || { ...DEFAULT_APPEARANCE };   // the pet you built
let look = mine;                                 // the one on screen, which can be another session's
let firstTime = !saved, building = false, resumeAfterBuild = false, lookBeforeBuild = look;

function applyLook(next) {
  look = next;
  setText($("petName"), look.name);
  document.documentElement.style.setProperty("--pet", COLORS[look.color]);   // the page takes on the pet's colour
  canvas.setAttribute("aria-label", look.name + ", a pixel pet");
  document.title = look.name + " · Shellmate";
}

function openBuilder() {
  building = true;
  lookBeforeBuild = look;
  resumeAfterBuild = player.playing;
  player.playing = false;
  document.documentElement.classList.add("building");
  builder.open(look, { firstTime });
}

/** Back to the session, which carries on as it was. `focus` is the control the keyboard lands on. */
function closeBuilder(focus) {
  building = false;
  builder.close();
  document.documentElement.classList.remove("building");
  window.scrollTo(0, 0);
  player.playing = resumeAfterBuild;
  focus.focus({ preventScroll: true });
  arrange();   // sessions may have come and gone meanwhile
}

const builder = createBuilder($("builder"), {
  onChange: applyLook,
  onDone(next) {
    applyLook(next);
    let kept = true;
    if (open && !crew.isMine(open.place)) { open.look = next; crew.dress(open.place, next); }
    else {
      mine = next;
      kept = saveAppearance(storage, next);
      for (const guy of guys.values()) if (crew.isMine(guy.place)) guy.look = mine;
    }
    const wasFirst = firstTime;
    firstTime = false;
    closeBuilder(wasFirst ? $("play") : $("edit"));
    if (wasFirst) startSample(!calm.matches);
    if (!kept) say("This browser would not save your pet, so the builder will open again next time.", true);
  },
  onCancel: cancelBuilder,
});

/** Cancel and Escape: put the look back as it was. Not offered on the first visit, when there is no pet to go back to. */
function cancelBuilder() {
  if (!building || firstTime) return;
  applyLook(lookBeforeBuild);
  closeBuilder($("edit"));
}

/* ---- what the screen shows ---- */
let posing = false, poseStarted = 0, resumeAfterPose = false;

/** Preview one pose ("state:tool:variant"), or pass "" to follow the session again. Playback waits meanwhile. */
function showPose(value, resume = true) {
  $("preview").value = value;
  const next = $("preview").value !== "";
  if (next && !posing) { resumeAfterPose = player.playing; player.playing = false; }
  if (!next && posing && resume && resumeAfterPose) player.playing = true;
  posing = next;
  poseStarted = clock;
  // The closed menu only shows the short option name ("Calm"), so the tag on the screen carries the full one.
  setText($("poseTag"), posing ? "Preview · " + PREVIEWS.find(p => p[0] === $("preview").value)[1].toLowerCase() : "");
  $("poseTag").hidden = !posing;
}

function currentView() {
  let view = player.snapshot();
  if (building || posing) stage.reset();
  if (building) {
    return { ...view, state: "idle", tool: "", target: "", babies: 0, hatch: Infinity, stuffed: false, wear: "", act: { variant: "still", since: 0 },   // just standing there, so the look is what you see
      stats: { fullness: 0, mood: 1, energy: 1 }, label: "Your pet", detail: "Updates as you choose", fullDetail: "" };
  }
  if (posing) {
    // A previewed pose runs on its own clock, so time-based touches (pages turning, tests ticking) still show.
    const [state, tool, variant] = $("preview").value.split(":");
    Object.assign(view, { state, tool, target: "", babies: state === "swarming" ? (variant === "hive" ? SWARM_HIVE : 1) : tool === "Agent" ? 1 : 0, hatch: Infinity,
      stuffed: false, wear: "", facts: {}, act: { variant, since: 0 } });
    view.act.since = previewTime(view, clock - poseStarted, POSE_LOOP_MS);
  } else view = staged(stage, view);
  const text = caption(view);
  return { ...view, ...text, fullDetail: text.full || "" };   // fullDetail: the caption before it was cut to fit, for a tooltip
}

const setBar = (id, v) => {
  const pct = Math.round(v * 100) + "%";
  if ($("v" + id).textContent !== pct) { $("m" + id).style.width = pct; $("v" + id).textContent = pct; }
};

let shownLog = null;
function renderLog() {
  const key = player.events.length + ":" + player.idx;
  if (key === shownLog) return;
  shownLog = key;
  const lines = player.recent(LOG_LINES, e => describeEvent(e) !== null).map(e => {
    const at = document.createElement("span"), li = document.createElement("li");
    at.className = "t";
    at.textContent = formatClock(e.t);
    li.append(at, describeEvent(e));
    li.title = describeEvent(e, { full: true });   // hovering shows the whole line, with the full path
    return li;
  });
  if (!lines.length) {
    const li = document.createElement("li");
    li.className = "empty";
    li.textContent = "Nothing yet. What the agent does shows up here, newest first.";
    lines.push(li);
  }
  $("log").replaceChildren(...lines);
}

/** A slowed-down copy of the caption for screen readers: the caption itself can change many times a second. */
let announced = "", announcedAt = -Infinity;
function announce(text, now) {
  if (text === announced || now - announcedAt < ANNOUNCE_EVERY_MS) return;
  announced = text;
  tell(text);
}

/** Say something to screen readers at once. The caption then waits its turn, so that it does not cut this short. */
function tell(text) {
  announcedAt = performance.now();
  $("live").textContent = text;
}

/**
 * `clock` is the time the picture is drawn at. It runs with real time, except that with
 * reduced motion it only runs while something the user started is on screen: a playing
 * session or a previewed pose. Otherwise the picture holds still. (Live sessions: see `calm`.)
 */
let scrubbing = false, last = performance.now(), clock = last;
function frame(now) {
  tick(now);
  requestAnimationFrame(frame);
}

function tick(now) {
  const elapsed = Math.max(0, now - last);
  last = now;
  if (demo) demo.step(Math.min(1000, elapsed));
  for (const guy of guys.values()) if (guy.player !== player || building) guy.player.step();   // the rest carry on, seen or not
  if (!building && !scrubbing) player.step(Math.min(100, elapsed));
  if (!calm.matches || (!building && (posing || player.playing))) clock += elapsed;
  if (following) drawCrew();
  if (boardShown) return;
  const view = currentView();
  renderer.draw(view.state, { tool: view.tool, act: view.act, babies: view.babies, hatch: view.hatch, stuffed: view.stuffed, wear: view.wear, ...view.stats }, drawnAt(), look);

  setText($("stateLabel"), view.label);
  if ($("stateDetail").textContent !== view.detail) { $("stateDetail").textContent = view.detail; $("stateDetail").title = view.fullDetail || view.detail; }
  setBar("Full", view.stats.fullness); setBar("Mood", view.stats.mood); setBar("Energy", view.stats.energy);
  setText($("cTokens"), view.counters.tokens.toLocaleString());
  setText($("cPass"), String(view.counters.passed));
  setText($("cFail"), String(view.counters.failed));
  setText($("cDizzy"), String(view.counters.dizzy));
  if (following) {
    setText($("liveTime"), formatClock(player.cur));
    if (asking) noteAsk();
  } else {
    setText($("play"), player.playing ? "Pause" : player.ended ? "Replay" : "Play");
    if (!scrubbing) $("timeline").value = String(Math.round(player.progress * 1000));
    const at = formatClock(player.cur), of = formatClock(player.duration);
    if ($("time").textContent !== at + " / " + of) {
      $("time").textContent = at + " / " + of;
      $("timeline").setAttribute("aria-valuetext", at + " of " + of);
    }
  }
  renderLog();
  // A request beside him has been read out in full already: "Waiting for you" would only say it again.
  if (!building && !(asking && view.state === "waiting") && (posing || player.playing || player.ended)) announce(view.detail ? view.label + ": " + view.detail : view.label, now);
}

/* ---- sessions ---- */
const setSpeed = s => { player.speed = s; $("speed").value = String(s); };

/** Put a timeline on screen, at a speed that suits its length. `play` false leaves it paused at the start. */
function loadSession(events, play) {
  if (following) cancelBuilder();   // a file that took a while to read, with a live session's pet being edited meanwhile
  showPose("", false);
  setLive(false);
  player.load(events);
  stage.reset();
  setSpeed(speedFor(player.duration));
  if (!play) player.playing = false;
  if (building) { resumeAfterBuild = player.playing; player.playing = false; }   // it starts when the builder closes
  document.documentElement.style.setProperty("--clock", String(formatClock(player.duration).length));   // reserve room so the clock does not shift as it counts
  announced = "";
}

const pausedNote = () => (player.playing || building ? "" : " It is paused because your system asks for reduced motion: press Play to start.");

function startSample(play) {
  loadSession(sampleSession(), play);
  say("Sample session: a short bug fix, " + formatClock(player.duration) + " long." + pausedNote());
}

/** A file name short enough for one line of the message, keeping both ends. */
const shortName = name => (name.length > 44 ? name.slice(0, 28) + "…" + name.slice(-14) : name);

let opening = 0;
async function openFile(file, others = 0) {
  if (!file) return;
  const ticket = ++opening, name = shortName(file.name);
  const also = others > 0 ? " Only the first of the " + (others + 1) + " files was tried." : "";
  if (file.size > MAX_FILE_BYTES) {
    say(name + " is " + Math.round(file.size / 1048576).toLocaleString() + " MB, which is more than this page can load (the limit is 256 MB)." + also, true);
    return;
  }
  say("Reading " + name + "…");
  try {
    const text = await file.text();
    if (ticket !== opening) return;   // another file was opened while this one was being read
    const events = parseTranscript(text);
    if (events.length < 3) {
      say("No session found in " + name + ". Is it a Claude Code transcript (.jsonl)? The previous session is still loaded." + also, true);
      return;
    }
    loadSession(events, !calm.matches);
    const tools = events.filter(e => e.type === "tool_start").length;
    const pace = player.speed > 1 ? " Playing at " + player.speed + "x because it is a long one." : "";
    say(name + ": " + tools.toLocaleString() + " tool calls, " + formatClock(player.duration) + " at 1x." + pace + pausedNote() + also);
  } catch (err) {
    if (ticket === opening) say("Could not read " + name + (err && err.message ? ": " + err.message : ".") + also, true);
  }
}

/* ---- live mode: follow a session as it runs. The server's side is scripts/live.js. ---- */
const RETRY_MS = 3000;
const ANSWER_KEY = "shellmate.answer";
const ASK_SETTLE_MS = 600;     // a click this soon after a request appears was aimed at whatever was there before
const BOARD_EVERY_MS = 80;     // how often the small screens are drawn: as often as their pictures change
let following = false;         // live mode is on, for real or as a demo
let demo = null;               // the demo, while it is what is being followed
let source = null, retry = 0, installed = false, answerSeconds = 0;
let answerHere = (() => { try { return storage.getItem(ANSWER_KEY) === "1"; } catch { return false; } })();
/**
 * The key live mode's server asks for. It comes in the link npm start prints ("#key=..."), and is taken out of the
 * address bar at once. This tab remembers it, so a reload still works; other tabs and the server's files never have it.
 */
const KEY_ITEM = "shellmate.key", KEY_IN_LINK = /^#key=([0-9a-f]{32})$/;
let pageKey = (() => { try { return window.sessionStorage.getItem(KEY_ITEM) || ""; } catch { return ""; } })();
function takeKey() {
  const found = KEY_IN_LINK.exec(window.location.hash);
  if (!found) return false;
  pageKey = found[1];
  try { window.sessionStorage.setItem(KEY_ITEM, pageKey); } catch { /* a reload will need the link again */ }
  window.history.replaceState(null, "", window.location.pathname + window.location.search);
  return true;
}
const asks = new Map();   // questions Claude Code is holding for an answer from here, oldest first
let asking = null;        // the one on screen, always one of the session that is open
let askedAt = 0;          // since when
let askFailed = false;    // the last click on it did not reach the server

/**
 * The sessions running now, by the name the server gives each, oldest first: { id, project, place, look, player, stage }.
 * One is opened on the big screen (`open`), or all of them are on the dashboard (`boardShown`).
 */
const guys = new Map(), realCrew = new Crew(storage);
let crew = realCrew;           // the demo has one of its own, which nobody remembers
const ALL = "all";
let open = null, boardShown = false;
let picked = "";               // what was chosen by hand: a session, or ALL. Otherwise it is one session if there is only one
let live = false, crewDrawnAt = -Infinity;
/** Open one from the dashboard. If he is asking something, the keyboard goes to that. */
let byHand = false;
const openMate = id => {
  byHand = true;
  pick(id);
  byHand = false;
  if (!asking) { $("back").focus({ preventScroll: true }); return; }
  land($("askTitle"));
  $("askTitle").scrollIntoView({ block: "nearest" });   // in a low window the request is under the pet, out of sight
};
const board = createDashboard($("mates"), openMate);
let popped = null, popping = false;   // the same pets in a small window of their own, when that is open
const boards = () => (popped ? [board, popped.board] : [board]);
const dismiss = () => keepFocus(() => { for (const one of boards()) one.keep(guys); });   // take away the screens of those who have gone

/** The button says what a click on it does now. */
function labelPopOut(isOut) {
  const [text, hint] = isOut ? POP_OUT.back : POP_OUT.out;
  setText($("popOut"), text);
  $("popOut").title = hint;
}

async function togglePopOut() {
  if (popping) return;
  if (popped) { popped.close(); return; }
  popping = true;
  const opened = await popOut(demo ? demo.sessions.length : guys.size, {
    onOpen(id) { window.focus(); openMate(id); },
    // A browser stops drawing a page that is out of sight. The small window is not, so it keeps everything going.
    onFrame() { if (document.hidden) tick(performance.now()); },
    onClose() { popped = null; labelPopOut(false); },
  });
  popping = false;
  if (!opened) { say(LIVE.noWindow, true); return; }
  popped = opened;
  labelPopOut(true);
  if (!following) popped.close();   // live mode was left while the window was opening
}

/** Put a session on the page, or start one afresh that was already there. */
function meet({ s: id, project, window: size }) {
  let guy = guys.get(id);
  if (!guy) {
    guy = { id, project, ...crew.join(project, [...guys.values()], mine), player: new LivePlayer(), stage: new Stage() };
    guys.set(id, guy);
  }
  guy.known = true;
  guy.player.reset();
  guy.stage.reset();
  guy.player.setWindow(size);
  if (guy === open) shownLog = null;
}

function pick(what) {
  picked = what;
  arrange();
}

/** Decide what live mode shows, and show it: one session, the dashboard, or a pet waiting for the first session. */
function arrange() { if (!building) keepFocus(rearrange); }

function rearrange() {
  if (picked !== ALL && !guys.has(picked)) picked = "";
  // Another session starting is no reason to take away a request someone may be about to click on.
  const stay = !picked && asking && guys.get(open.id) === open;
  const next = !following || picked === ALL ? null : stay ? open : guys.get(picked) || (guys.size === 1 ? guys.values().next().value : null);
  const all = following && !next && guys.size > 0, on = next || (following ? nobody : replay);
  $("back").hidden = !next || (guys.size < 2 && picked !== next.id);
  setText($("back"), dashboardLabel(0));
  const changed = on.player !== player || all !== boardShown;
  boardShown = all;
  if (following && live) liveNote();
  if (!changed) return;
  if (posing) showPose("", false);
  if (all && !popped) for (const guy of guys.values()) if (guy !== open) guy.stage.reset();   // they were out of sight
  ({ player, stage } = on);
  open = next;
  document.documentElement.classList.toggle("dashboard", all);
  applyLook(open ? open.look : mine);
  if (all) document.title = "Dashboard · Shellmate";
  setText($("project"), open ? open.project : "");
  $("project").title = open ? open.project : "";   // for when it is cut to fit
  shownLog = null;
  announced = "";
  showAsk();
}

/** Whether a session is waiting for you: it asked here, or it asks in Claude Code. */
const needsYou = (guy, view) => view.state === "waiting" || [...asks.values()].some(ask => ask.s === guy.id);

/** The small screens, or, with one session opened, how many of the others are waiting. */
function drawCrew() {
  if (last - crewDrawnAt < BOARD_EVERY_MS) return;
  crewDrawnAt = last;
  // The small screens are nobody's to pause, so with reduced motion they are still whatever is on the big one.
  const isStill = following && calm.matches, at = isStill ? STILL.clock : clock, called = [];
  let waiting = 0;
  for (const guy of guys.values()) {
    const now = guy.player.snapshot(), calling = needsYou(guy, now);
    if (calling && guy !== open) waiting++;
    if (calling && !guy.calling && guy !== open && ![...asks.values()].some(ask => ask.s === guy.id)) called.push(needsYouNote(guy.look.name));   // a request to answer here has said so itself
    guy.calling = calling;
    if (!boardShown && !popped) continue;
    const view = isStill ? still(now) : guy.stage.show(now, clock), shown = { look: guy.look, project: guy.project, view, text: tileCaption(view), needsYou: calling };
    if (boardShown) board.draw(guy.id, shown, at);
    if (popped) popped.board.draw(guy.id, shown, at);
  }
  if (called.length) tell(called.join(" "));   // all in one: several may start waiting at once, and each would cut the last one short
  if (!boardShown) setText($("back"), dashboardLabel(waiting));
}

const parse = message => { try { return JSON.parse(message.data); } catch { return null; } };

function closeStream() {
  clearTimeout(retry);
  if (source) source.close();
  source = null;
}

/** Switch between the replay and the live session. Leaving live mode hangs up, which hands any open question back to Claude Code. */
function setLive(on) {
  if (following === on) return;
  following = on;
  live = false;
  picked = "";
  document.documentElement.classList.toggle("live", on);
  document.documentElement.style.setProperty("--clock", "7");
  if (!on) { closeStream(); demo = null; asks.clear(); guys.clear(); dismiss(); if (popped) popped.close(); }
  arrange();
  stage.reset();
}

const liveNote = () => (demo ? say(LIVE.demo) : say(!installed ? LIVE.notInstalled : guys.size ? LIVE.following(guys.size, boardShown) : LIVE.quiet, !installed));

/** What to do with each message from the server, or from the demo, which sends the same ones. */
const heard = {
  // Every connection starts with every session so far, and the server says when that was all ("ready").
  // Until then the page is left as it was, so that a short break in the connection changes nothing on it.
  hello(info) {
    live = false;
    asks.clear(); showAsk();
    for (const guy of guys.values()) guy.known = false;
    installed = Boolean(info.installed);
  },
  ready() {
    live = true;
    for (const guy of [...guys.values()]) if (!guy.known) guys.delete(guy.id);
    dismiss();
    arrange();
    liveNote();
  },
  session(session) { meet(session); if (live) arrange(); },
  gone({ s }) { guys.delete(s); dismiss(); if (live) arrange(); },
  info(info) { if (guys.has(info.s)) guys.get(info.s).player.setWindow(info.window); },
  e(event) { if (guys.has(event.s)) guys.get(event.s).player.push(event); },
  ask(ask) {
    asks.set(ask.id, ask);
    showAsk();
    const guy = guys.get(ask.s);
    if (guy && guy !== open) tell(needsYouNote(guy.look.name, askTitle(ask, guy.project)));
  },
  ask_done(done) { asks.delete(done.id); showAsk(); if (live) arrange(); },
};

/** Check in with the server, then listen to its stream. Tried again every few seconds for as long as live mode is on. */
async function connectLive() {
  closeStream();
  const again = text => { say(text, true); retry = setTimeout(connectLive, RETRY_MS); };
  let hello = null, refused = false;
  try {
    const res = await fetch("live/hello", { cache: "no-store", headers: { "X-Shellmate-Key": pageKey } });
    refused = res.status === 401;
    if (res.ok) hello = await res.json();
  } catch { /* no server: said below */ }
  if (!following || demo || source) return;   // live mode was left, or another attempt got there first
  if (refused) { say(LIVE.needsLink, true); return; }   // trying again would not help: it takes a new link (see hashchange)
  if (!hello) { again(LIVE.noServer); return; }
  const stream = new EventSource("live/events?key=" + encodeURIComponent(pageKey) + (answerHere ? "&answer=1" : ""));
  source = stream;
  for (const [name, handle] of Object.entries(heard)) stream.addEventListener(name, message => {
    const data = parse(message);
    if (data && source === stream) handle(data);
  });
  stream.onerror = () => { if (source === stream) { closeStream(); live = false; asks.clear(); showAsk(); again(LIVE.lost); } };
  answerSeconds = Number(hello.answerSeconds) || 0;
  $("answerHere").disabled = !answerSeconds;
  $("answerHere").checked = answerHere && answerSeconds > 0;
  setText($("answerHint"), answerHint(answerSeconds));
}

/** Start following from nothing: the sessions that are running, or the demo's. */
function follow(isDemo) {
  showPose("", false);
  setLive(false);
  crew = isDemo ? new Crew(null) : realCrew;
  document.documentElement.classList.toggle("demo", isDemo);
  setText($("liveLabel"), isDemo ? "Demo" : "Live");
  setLive(true);
}

function startLive() {
  follow(false);
  say(LIVE.connecting);
  connectLive();
}

function startDemo() {
  follow(true);
  demo = new Demo((name, data) => heard[name](data));
  liveNote();
}

/** Send the user's click back. The server passes it to Claude Code as the answer to that one question. */
async function answer(ask, body) {
  if (performance.now() - askedAt < ASK_SETTLE_MS) return;
  if (demo) { demo.answer(ask.id, body); return; }
  const buttons = Array.from($("askActions").querySelectorAll("button"));
  if ($("askActions").contains(document.activeElement)) land($("askTitle"));   // a disabled button would drop the keyboard
  for (const b of buttons) b.disabled = true;
  if (askFailed) { askFailed = false; noteAsk(); }   // trying again: the last try's failure is no longer the news
  let sent = false;
  try {
    const res = await fetch("live/answer", { method: "POST", headers: { "Content-Type": "application/json", "X-Shellmate-Key": pageKey }, body: JSON.stringify({ id: ask.id, ...body }) });
    sent = res.ok || res.status === 404;   // 404: it was answered or handed back in the meantime
  } catch { /* said below */ }
  if (sent) { asks.delete(ask.id); showAsk(); return; }
  if (asking === ask) {
    askFailed = true;
    noteAsk();
    tell(ASK_FAILED);
    for (const b of buttons) b.disabled = false;
  }
}

const noteAsk = () => setText($("askNote"), askNote(asking, Math.ceil((asking.until - Date.now()) / 1000), askFailed));

function button(label, onClick, primary = false) {
  const b = document.createElement("button");
  b.type = "button";
  b.textContent = label;
  if (primary) b.className = "primary";
  b.addEventListener("click", onClick);
  return b;
}

/** Put the opened session's oldest question beside its pet, or take the panel away. Everything from the session is set as text, never as markup. */
function showAsk() {
  const next = (open && [...asks.values()].find(ask => ask.s === open.id)) || null;
  if (next !== asking) keepFocus(() => putAsk(next));
}

function putAsk(next) {
  asking = next;
  askFailed = false;
  askedAt = performance.now();
  $("ask").hidden = !asking;
  $("askBody").replaceChildren();
  $("askActions").replaceChildren();
  if (!asking) return;
  const ask = asking, body = [], actions = [];
  setText($("askTitle"), askTitle(ask, open.project));
  if (ask.kind === "permission") {
    // Every field the call would run with, not only the telling one: a command's options and an email's recipient matter too.
    for (const field of ask.fields) {
      const name = document.createElement("h3"), pre = document.createElement("pre");
      name.textContent = field.name;
      pre.textContent = field.value;
      body.push(name, pre);
    }
    if (ask.complete) actions.push(button(ASK_BUTTONS.allow, () => answer(ask, { action: "allow" }), true));
    actions.push(button(ASK_BUTTONS.deny, () => answer(ask, { action: "deny" })));
  } else {
    // One group per question: pick one (or, where the question allows it, several), then send them all together.
    const groups = ask.questions.map((q, qi) => {
      const set = document.createElement("fieldset"), legend = document.createElement("legend");
      legend.textContent = q.question;
      set.append(legend);
      q.options.forEach((option, oi) => {
        const label = document.createElement("label"), input = document.createElement("input"), text = document.createElement("span");
        label.className = "choice";
        input.type = q.multiSelect ? "checkbox" : "radio";
        input.name = "ask" + qi;
        input.value = String(oi);
        text.textContent = option.label;
        if (option.description) {
          const small = document.createElement("small");
          small.textContent = option.description;
          text.append(small);
        }
        label.append(input, text);
        set.append(label);
      });
      return set;
    });
    const picks = () => groups.map((set, qi) => {
      const chosen = Array.from(set.querySelectorAll("input:checked")).map(input => Number(input.value));
      return ask.questions[qi].multiSelect ? chosen : chosen.length ? chosen[0] : null;
    });
    const complete = () => picks().every(pick => (Array.isArray(pick) ? pick.length > 0 : pick !== null));
    const send = button(ASK_BUTTONS.send, () => answer(ask, { action: "answer", picks: picks() }), true);
    send.disabled = true;
    for (const set of groups) set.addEventListener("change", () => { send.disabled = !complete(); });
    body.push(...groups);
    actions.push(send);
  }
  actions.push(button(ASK_BUTTONS.pass, () => answer(ask, { action: "pass" })));
  $("askBody").replaceChildren(...body);
  $("askActions").replaceChildren(...actions);
  noteAsk();
  if (!byHand) tell(askSpoken(askTitle(ask, open.project)));   // opened by hand, the keyboard goes to the title, which is read out then
}

/* ---- controls ---- */
for (const s of SPEEDS) $("speed").append(new Option(s + "x", String(s)));

// The Preview menu, grouped: one group per state, and one for all the tool poses.
// A PREVIEWS entry is ["state:tool:variant", "Group: variant"].
{
  const groups = new Map();
  const sentence = text => text.charAt(0).toUpperCase() + text.slice(1);
  for (const [value, name] of PREVIEWS) {
    const working = value.startsWith("working:"), cut = name.indexOf(": ");
    const group = working ? "Working, by tool" : name.slice(0, cut);
    if (!groups.has(group)) { groups.set(group, document.createElement("optgroup")); groups.get(group).label = group; }
    groups.get(group).append(new Option(working ? name : sentence(name.slice(cut + 2)), value));
  }
  $("preview").append(...groups.values());
}

/** Play, pause or replay. Pressing Play while a pose is previewed goes back to the session. */
function togglePlay() {
  if (posing) showPose("", false);
  if (player.ended) stage.reset();   // back to the start, which is a jump
  player.toggle();   // live, this does nothing: a running session cannot be paused
}

/** Move along the timeline; `to` is 0..1. A previewed pose gives way to the session. */
function scrubTo(to) {
  if (posing) showPose("");
  player.seek(Math.max(0, Math.min(1, to)) * player.duration);
  stage.reset();
}

$("play").addEventListener("click", togglePlay);
$("speed").addEventListener("change", e => { player.speed = Number(e.target.value); });
$("preview").addEventListener("change", e => showPose(e.target.value));
$("edit").addEventListener("click", openBuilder);
$("popOut").addEventListener("click", togglePopOut);
window.addEventListener("pagehide", () => { if (popped) popped.close(); });
$("back").addEventListener("click", () => { const from = open; pick(ALL); crewDrawnAt = -Infinity; drawCrew(); if (from) board.focus(from.id); });
/** Choosing a session closes the menu it was chosen from. (A browser without popovers shows the menu in the page instead.) */
const closeMenu = () => { if ($("sessionMenu").hidePopover) $("sessionMenu").hidePopover(); };
/** Tabbing on past its end closes it too: it would lie on top of the control the keyboard is on. */
document.addEventListener("focusin", e => { if (!$("sessionMenu").contains(e.target) && e.target !== $("sessionButton")) closeMenu(); });
$("sample").addEventListener("click", () => { closeMenu(); startSample(true); });
$("watch").addEventListener("click", () => { closeMenu(); startLive(); });
$("demo").addEventListener("click", () => { closeMenu(); startDemo(); });
$("answerHere").addEventListener("change", e => {
  answerHere = e.target.checked;
  try { storage.setItem(ANSWER_KEY, answerHere ? "1" : "0"); } catch { /* it is asked again next time */ }
  if (following) connectLive();   // the server is told on connecting whether this page answers
});

const timeline = $("timeline");
timeline.addEventListener("input", () => { scrubbing = true; scrubTo(timeline.value / 1000); });
for (const name of ["change", "pointerup", "pointercancel", "blur"]) timeline.addEventListener(name, () => { scrubbing = false; });
// The arrow keys alone would move a thousandth at a time: make them a hundredth, and Page Up / Down a tenth.
timeline.addEventListener("keydown", e => {
  const move = { ArrowLeft: -0.01, ArrowDown: -0.01, ArrowRight: 0.01, ArrowUp: 0.01, PageDown: -0.1, PageUp: 0.1 }[e.key];
  if (!move || e.ctrlKey || e.metaKey || e.altKey) return;
  e.preventDefault();
  scrubTo(player.progress + move);
});

document.addEventListener("keydown", e => {
  if (e.defaultPrevented || e.isComposing || e.ctrlKey || e.metaKey || e.altKey) return;
  if (e.key === "Escape") { cancelBuilder(); return; }
  // Space plays and pauses, unless a control that uses Space itself has focus. (The timeline does not.)
  const on = e.target instanceof Element ? e.target : document.body;
  if (e.code !== "Space" || building || on.closest("button, select, textarea, a, label, summary, [contenteditable], input:not([type=range])")) return;
  e.preventDefault();   // or the page would scroll
  if (!e.repeat) togglePlay();
});

$("file").addEventListener("change", e => {
  const files = e.target.files;
  if (files.length) closeMenu();
  openFile(files[0], files.length - 1);
  e.target.value = "";   // so the same file can be reopened
});

// A transcript can be dropped anywhere on the page. Handling the whole window also stops the browser
// from replacing the page with the file when a drop lands outside the dashed box.
// Drags that carry no file (selected text, a link) are left to the browser.
const carriesFiles = e => Boolean(e.dataTransfer) && Array.from(e.dataTransfer.types || []).includes("Files");
let dragDepth = 0;
const endDrag = () => { dragDepth = 0; document.body.classList.remove("dragging"); };
window.addEventListener("dragenter", e => {
  if (!carriesFiles(e)) return;
  e.preventDefault();
  dragDepth++;
  if (!building) document.body.classList.add("dragging");
});
window.addEventListener("dragover", e => {
  if (!carriesFiles(e)) return;
  e.preventDefault();
  e.dataTransfer.dropEffect = building ? "none" : "copy";
});
window.addEventListener("dragleave", e => {
  if (carriesFiles(e) && --dragDepth <= 0) endDrag();
});
window.addEventListener("drop", e => {
  if (!carriesFiles(e)) return;
  e.preventDefault();
  endDrag();
  const files = e.dataTransfer.files;
  if (!building) openFile(files[0], files.length - 1);
});
window.addEventListener("blur", endDrag);

// A new link pasted into this same tab changes only the part after "#", which does not reload the page.
window.addEventListener("hashchange", () => { if (takeKey() && following && !demo) connectLive(); });

/* ---- start ---- */
takeKey();
$("boot").remove();
applyLook(look);
if (firstTime) openBuilder();
else startSample(!calm.matches);
requestAnimationFrame(frame);
