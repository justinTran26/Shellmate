import assert from "node:assert/strict";
import { test } from "node:test";
import {
  ASK_TOOLS, LOOP_REPEATS, LOOP_WINDOW, LoopDetector, TALK_MAX_MS, TALK_MIN_MS, TEST_COMMAND_PATTERNS,
  blameFor, commandFacts, commandKind, commandSteps, fileKind, isTestCommand, isTestRun, shipKind, talkMs, testsFailed, toolFamily, wasShipped, askedInBox, cardKind, lastQuestion, wasBoxShown, QUESTION_MAX, staysOn } from "../src/rules.js";

test("isTestCommand recognises common test runners", () => {
  for (const cmd of ["npm test", "npm run test -- --watch", "pnpm test", "yarn test", "bun test", "npx vitest run",
    "jest src/", "pytest -q", "go test ./...", "cargo test", "mvn -q test", "./gradlew test", "cd app && npm test",
    "node --test", "node --test test/parser.test.js", "node --experimental-vm-modules --test", "npm t", "npm run test:unit", "yarn jest --ci",
    "uv run pytest -x", "poetry run pytest", "python -m pytest tests/", "python3 -m unittest discover", "CI=1 npm test", "FORCE_COLOR=0 NODE_ENV=test npx jest",
    "./node_modules/.bin/vitest run", "npm test 2>&1 | tail -20", "npm run build && npm test", "time make test", "make -j4 check", "bundle exec rspec",
    "deno test", "dotnet test", "cargo nextest run", "npx playwright test", "if npm test; then echo ok; fi", "(cd api && go test ./...)", "timeout 120 pytest",
    "npm run lint\nnpm test", "result=$(npm test)"]) {
    assert.equal(isTestCommand(cmd), true, cmd);
  }
});

test("a test runner that is only mentioned is not a test run", () => {
  for (const cmd of [
    "grep -rn \"npm test\" docs/", "echo 'run pytest to check'", "git commit -m \"make jest happy\"", "cat jest.config.js", "npm install --save-dev jest",
    "pip install pytest", "rg vitest package.json", "ls node_modules/.bin | grep jest", "# npm test\nls",
    "cat > package.json <<'EOF'\n{ \"scripts\": { \"test\": \"node --test\" } }\nEOF",
    "cat <<EOF > NOTES.md\nRun the checks:\nnpm test\npytest -q\nEOF\nls",
    "python3 - <<'PY'\nimport subprocess\nprint('go test ./...')\nPY",
    "cat > notes.txt <<EOF\nnpm test\n",
    "node script.js", "npm run testing-library-setup", "npm run typecheck", "pytest-watch-config --init", "cargo check",
  ]) assert.equal(isTestCommand(cmd), false, cmd);
});

test("commandSteps lists what a command actually runs", () => {
  assert.deepEqual(commandSteps("cd app && FOO=1 npx jest --ci | tail -5; echo \"done: npm test\""), ["cd app", "jest --ci", "tail -5", "echo ''"]);
  assert.deepEqual(commandSteps("cat > a.txt <<'EOF'\nnpm test\nEOF\ngit status"), ["cat > a.txt", "git status"]);
  assert.deepEqual(commandSteps("ls \\\n  -la # list\nsudo ./bin/tool run"), ["ls -la", "tool run"]);
  assert.deepEqual(commandSteps("echo it\\'s fine && pwd"), ["echo it's fine", "pwd"]);
  for (const nothing of ["", undefined, null, "   ", "# just a comment"]) assert.deepEqual(commandSteps(nothing), []);
});

test("the test patterns are tried from the first word of a step", () => {
  for (const re of TEST_COMMAND_PATTERNS) assert.ok(re.source.startsWith("^"), re.source);
  assert.equal(isTestRun("Bash", "npm test"), true);
  assert.equal(isTestRun("Read", "npm test"), false, "only a shell command runs the tests");
  assert.equal(isTestRun("KillShell", "npm test"), false);
});

test("the event's own verdict on a command beats a guess from its first 200 characters", () => {
  assert.equal(isTestRun("Bash", "cat > notes.md <<'EOF' ...", "test"), true);
  assert.equal(isTestRun("Bash", "npm test", "run"), false);
  assert.equal(isTestRun("Read", "a.js", "test"), false);
});

test("a test run's output says whether tests failed", () => {
  for (const output of [
    "Tests: 2 failed, 30 passed, 32 total", "  1 failing", "==== 3 failed, 10 passed in 0.42s ====", "# tests 9\n# pass 8\n# fail 1", "\u2139 pass 8\n\u2139 fail 1",
    "not ok 3 - adds numbers", "\u2716 adds numbers (1.2ms)", " FAIL  src/cart.test.js > total", "FAILED tests/test_cart.py::test_total - assert 1 == 2",
    "--- FAIL: TestTotal (0.00s)", "test result: FAILED. 1 passed; 1 failed", "AssertionError [ERR_ASSERTION]: 1 !== 2", "FAILED (failures=1)", "12 examples, 2 failures",
  ]) assert.equal(testsFailed(output), true, output);
  for (const output of [
    "Tests: 32 passed, 32 total", "# pass 9\n# fail 0", "\u2139 pass 9\n\u2139 fail 0", "ok 3 - adds numbers", "\u2714 adds numbers", "test result: ok. 2 passed; 0 failed",
    "12 examples, 0 failures", "==== 10 passed in 0.42s ====", "PASS src/cart.test.js", "ok  \texample.com/cart\t0.01s", "", undefined, "\u2714 reports a failed login",
  ]) assert.equal(testsFailed(output), false, String(output));
  assert.equal(testsFailed("1 failed\n" + "x".repeat(30000)), false, "only the end of a long output is read");
});

test("talking lasts 1.2 to 4 seconds, by how much was said", () => {
  assert.deepEqual([0, undefined, 10, 1e6].map(talkMs), [TALK_MIN_MS, TALK_MIN_MS, TALK_MIN_MS + 30, TALK_MAX_MS]);
});

test("isTestCommand ignores other commands", () => {
  for (const cmd of ["npm run lint", "npm install", "ls test", "echo testing", "git status", "", undefined]) {
    assert.equal(isTestCommand(cmd), false, String(cmd));
  }
});

test("the same call repeated is a loop", () => {
  const loops = new LoopDetector();
  const results = Array.from({ length: LOOP_REPEATS }, () => loops.record("Bash", "npm test"));
  assert.deepEqual(results, [false, false, true]);
});

test("a different call ends the loop", () => {
  const loops = new LoopDetector();
  for (let i = 0; i < LOOP_REPEATS; i++) loops.record("Bash", "npm test");
  assert.equal(loops.record("Grep", "foo"), false);
});

test("repeats that have left the window do not count", () => {
  const loops = new LoopDetector();
  loops.record("Bash", "ls"); loops.record("Bash", "ls");
  for (let i = 0; i < LOOP_WINDOW; i++) loops.record("Grep", "pattern-" + i);
  assert.equal(loops.record("Bash", "ls"), false);
});

test("reading the same file three times with nothing changed is a loop", () => {
  const loops = new LoopDetector();
  loops.record("Read", "a.js"); loops.record("Grep", "x"); loops.record("Read", "a.js");
  assert.equal(loops.record("Read", "a.js"), true);
});

test("reading different parts of one file is not a loop", () => {
  const loops = new LoopDetector();
  assert.deepEqual([1, 2, 3, 4].map(part => loops.record("Read", "big.js", "part-" + part)), [false, false, false, false]);
  assert.deepEqual([1, 2, 3].map(() => loops.record("Read", "big.js", "part-9")), [false, false, true]);
});

test("an edit is progress: what came before it no longer counts", () => {
  const loops = new LoopDetector();
  const round = () => [loops.record("Bash", "npm test"), loops.record("Edit", "a.js", "fix-" + loops.recent.length)];
  assert.deepEqual([round(), round(), round(), round()].flat().includes(true), false, "test, fix, test, fix is not a loop");
  for (const tool of ["Write", "NotebookEdit", "MultiEdit"]) {
    loops.reset();
    loops.record("Read", "a.js"); loops.record("Read", "a.js"); loops.record(tool, "a.js");
    assert.equal(loops.record("Read", "a.js"), false, tool);
  }
});

test("editing the same file over and over is work, but the very same edit three times is a loop", () => {
  const loops = new LoopDetector();
  assert.deepEqual([1, 2, 3, 4].map(n => loops.record("Edit", "a.js", "change-" + n)), [false, false, false, false]);
  assert.deepEqual([1, 2, 3].map(() => loops.record("Edit", "a.js", "same-change")), [false, false, true]);
});

test("a repeated call is only a loop while its answer stays the same", () => {
  const loops = new LoopDetector();
  const round = answer => { const looping = loops.record("Bash", "cat log", "k"); loops.answer("Bash", "cat log", "k", answer); return looping; };
  assert.deepEqual(["10%", "50%", "90%", "100%"].map(round), [false, false, false, false], "polling something that moves");
  loops.reset();
  assert.deepEqual(["same", "same", "same", "same"].map(round), [false, false, true, true]);
  assert.equal(loops.answer("Bash", "cat log", "k", "same"), false, "nothing open to answer");
  loops.reset();
  loops.record("Bash", "cat log", "k"); loops.answer("Bash", "cat log", "k", "a");
  loops.record("Bash", "cat log", "k");
  assert.equal(loops.answer("Bash", "cat log", "k", "b"), true, "a changed answer is reported");
  assert.equal(loops.record("Bash", "cat log", "k"), false, "and the count starts again from it: this is only the second");
  loops.answer("Bash", "cat log", "k", "b");
  assert.equal(loops.record("Bash", "cat log", "k"), true, "the third call after two answers the same");
  loops.reset();
  assert.deepEqual([1, 2, 3].map(() => { const looping = loops.record("Read", "a.js"); loops.answer("Read", "a.js", undefined, undefined); return looping; }), [false, false, true],
    "a source that does not report answers is judged on the calls alone");
});

test("calls with nothing to tell them apart are never a loop", () => {
  const loops = new LoopDetector();
  assert.deepEqual([1, 2, 3, 4].map(() => loops.record("TodoWrite", "")), [false, false, false, false]);
  loops.record("Bash", "ls"); loops.record("Bash", "ls");
  for (let i = 0; i < LOOP_WINDOW; i++) loops.record("mcp__x__y", "");
  assert.equal(loops.record("Bash", "ls"), false, "but they do push older calls out of the window");
});

test("toolFamily groups tools that act alike", () => {
  assert.equal(toolFamily("Read"), "Read");
  assert.equal(toolFamily("NotebookEdit"), "Edit");
  assert.equal(toolFamily("Task"), "Agent");
  assert.equal(toolFamily("TodoWrite"), "Todo");
  assert.equal(toolFamily("ToolSearch"), "Grep");
  assert.equal(toolFamily("mcp__github__create_issue"), "Mcp");
  assert.equal(toolFamily("SomethingNew"), "SomethingNew");
  for (const [tool, family] of [["MultiEdit", "Edit"], ["NotebookRead", "Read"], ["LS", "Glob"], ["SendMessage", "Agent"], ["TaskOutput", "Bash"], ["TaskList", "Todo"], ["ReadMcpResourceTool", "Mcp"]]) {
    assert.equal(toolFamily(tool), family, tool);
  }
  for (const name of ["constructor", "toString", "__proto__"]) assert.equal(toolFamily(name), name, "names that are also object properties");
  assert.equal(toolFamily(undefined), "");
  assert.ok(ASK_TOOLS.includes("AskUserQuestion"));
});

test("an edit clears the count for other calls", () => {
  const loops = new LoopDetector();
  loops.record("Read", "a.js"); loops.record("Read", "a.js");
  loops.record("Edit", "a.js");
  assert.equal(loops.record("Read", "a.js"), false);
});

test("targets that look like object keys are handled", () => {
  const loops = new LoopDetector();
  assert.equal(loops.record("Read", "constructor"), false);
  assert.equal(loops.record("Read", "__proto__"), false);
});

test("commandKind sorts shell commands", () => {
  assert.equal(commandKind("pytest -q"), "test");
  assert.equal(commandKind("git push origin main"), "git");
  assert.equal(commandKind("cd app && git status"), "git");
  assert.equal(commandKind("gh pr view 12 --json state"), "git");
  for (const cmd of ["cat .gitignore", "ls .git/hooks", "echo \"git push later\"", "grep -rn git docs/"]) assert.equal(commandKind(cmd), "run", cmd);
  assert.equal(commandKind("git add -A && npm test"), "test", "running the tests is the headline");
  for (const cmd of ["uv sync", "poetry add httpx", "python -m pip install -r requirements.txt", "bundle install", "go mod tidy"]) assert.equal(commandKind(cmd), "install", cmd);
  for (const cmd of ["npm init -y", "echo npm install", "cat <<EOF\nnpm install\nEOF"]) assert.equal(commandKind(cmd), "run", cmd);
  for (const cmd of ["npm install", "npm ci", "pnpm add zod", "pip install requests", "brew install jq", "cargo build"]) assert.equal(commandKind(cmd), "install", cmd);
  for (const cmd of ["ls", "node server.js", "npm run lint", "", undefined, "legit --flag"]) assert.equal(commandKind(cmd), "run", String(cmd));
});

test("fileKind goes by extension", () => {
  assert.equal(fileKind("docs/README.md"), "docs");
  assert.equal(fileKind("notes.TXT"), "docs");
  assert.equal(fileKind("package.json"), "data");
  assert.equal(fileKind("config/app.yaml"), "data");
  for (const path of ["src/main.js", "Makefile", "", undefined, "a.b/c", "index.html", "styles.css", "query.sql"]) assert.equal(fileKind(path), "code", String(path));
  for (const path of ["shot.png", "photo.JPEG", "paper.pdf"]) assert.equal(fileKind(path), "docs", path + ": looked at, not read as code");
  for (const path of [".env", ".gitignore", "server.log", "app.conf", "rows.tsv"]) assert.equal(fileKind(path), "data", path);
});

test("shipKind knows what a command puts out of the door, and the biggest of them counts", () => {
  const kinds = {
    commit: ["git commit -m x", "git add . && git commit -am 'Fix the till'", "git -C app --no-pager commit --amend", "npm test && git commit -m x"],
    push: ["git push", "git push -u origin main", "git commit -am x && git push", "git -c core.pager=cat push"],
    pr: ["gh pr create --fill", "git push && gh pr create --title x --body y"],
    merge: ["gh pr merge 12 --squash", "glab mr merge 12"],
    join: ["git merge topic", "git switch main && git merge --no-ff topic"],
    release: ["gh release create v1.2", "npm publish", "pnpm publish --access public", "cargo publish"],
    "": ["git status", "git log --grep commit", "echo git push", "grep -rn 'git push' docs", "git push --dry-run", "git push -n", "git push origin --delete old", "git commit --dry-run",
      "gh pr merge 12 --auto", "gh pr view 12", "git commit-graph write", "git stash push -m x", "git push --help", undefined,
      "git merge --abort", "git merge origin/main", "git merge-base a b", "npm publish --dry-run", "gh release create v1 --draft", "gh release list"],
  };
  for (const [kind, commands] of Object.entries(kinds)) for (const command of commands) assert.equal(shipKind("Bash", command), kind, String(command));
  assert.deepEqual(["create_pull_request", "merge_pull_request", "push_files", "list_pull_requests"].map(name => shipKind("mcp__github__" + name)), ["pr", "merge", "push", ""]);
  assert.equal(shipKind("Read", "git push"), "");
});

test("wasShipped goes by what git and gh print about it, and not by what they say about something else", () => {
  const url = "https://example.test/pull/1\n", clean = "On branch main\nnothing to commit, working tree clean", went = "To example.test:shop.git\n   1a2b3c4..5d6e7f8  main -> main";
  for (const [ships, said] of [
    ["push", ""], ["push", undefined], ["commit", "[main 1a2b3c4] Fix error: the till\n 1 file changed"], ["push", went], ["pr", url],
    ["commit", "[main 1a2b3c4] Fix the till\n 1 file changed\n" + clean], ["push", clean], ["pr", "Everything up-to-date\n" + url], ["pr", url + clean],
    ["push", "Already up to date.\n" + went], ["push", " + 1a2b3c4...5d6e7f8 a -> a (forced update)\n" + clean], ["join", "Merge made by the 'ort' strategy."],
  ]) assert.equal(wasShipped(said, ships), true, `${ships}: ${said}`);
  for (const [ships, said] of [
    ["push", "Everything up-to-date"], ["commit", clean], ["commit", "nothing added to commit but untracked files present"], ["commit", "no changes added to commit"],
    ["push", "To example.test:shop.git\n ! [rejected]        main -> main (fetch first)\nerror: failed to push some refs"], ["push", "fatal: not a git repository"],
    ["push", "To x\n   1a2b3c4..5d6e7f8  a -> a\n ! [rejected]  b -> b (fetch first)"], ["join", "Already up to date."], ["join", "CONFLICT (content): Merge conflict in a.js\nAutomatic merge failed; fix conflicts"],
    ["commit", "husky - pre-commit script failed (code 1)"], ["commit", "trailing-whitespace....Failed\n- hook id: trailing-whitespace"],
    ["pr", "pull request create failed: GraphQL"], ["pr", 'a pull request for branch "x" into branch "main" already exists:\n' + url], ["merge", "X Pull request #5 is not mergeable: the base"], ["release", "npm error code E403"],
  ]) assert.equal(wasShipped(said, ships), false, `${ships}: ${said}`);
});

test("blameFor says what a command failed at, which need not be the thing it is known for", () => {
  const went = "   1a2b3c4..5d6e7f8  x -> x\n";
  for (const [call, said, what] of [
    [{ kind: "git", ships: "push" }, "fatal: no", "push"], [{ kind: "git", ships: "push" }, went + "checks pending", ""], [{ kind: "git", ships: "commit" }, "[main 1a2b3c4] x\nlint: 3 problems", ""],
    [{ kind: "test", ships: "push" }, "# fail 2", "tests"], [{ kind: "test", ships: "push" }, "# pass 5\n# fail 0\n ! [rejected] x -> x", "push"], [{ kind: "test", ships: "push" }, went + "boom", ""],
    [{ kind: "test", ships: "" }, "boom", "tests"], [{ kind: "run", ships: "" }, "boom", ""], [{ ships: "pr" }, "boom", "pr"],
  ]) assert.equal(blameFor(call, said), what, JSON.stringify(call) + said);
});

test("a message written into the command is not part of it, whatever quotes there are in it", () => {
  const doc = (body, after = "", head = "git commit -m") => `${head} "$(cat <<'EOF'\n${body}\nEOF\n)"${after}`;
  for (const [command, ships] of [
    [doc('Do not count "cd app; git push --force; echo ok" twice'), "commit"], [doc('Reword "Don\'t ask again"', " && git push"), "push"], [doc('Support a 5" screen', " && git push"), "push"],
    [doc('Teach "deploy --dry-run now" to print'), "commit"], [doc('run "npm ci; npm test -- --watch" first', "", "gh pr create --title x --body"), "pr"], [doc("", " && git push"), "push"],
    ['git commit -m "$(cat <<EOF\nnever closed', "commit"], ['git commit -m "a $(git log -1) b" && git push', "push"], ["git commit -F - <<'E'\nx\nE\ngit push", "push"],
  ]) assert.equal(commandFacts({ command }).ships, ships, command);
  assert.equal(commandFacts({ command: doc('run "npm ci; npm test -- --watch" first') }).kind, "git", "and no test run either");
});

test("a rehearsal ships nothing, and a flag that only looks like one does not make it a rehearsal", () => {
  for (const command of ["gh release create v1 --draft", "gh pr create -h", "git push -nq", "git push -fn", "git push -d origin x", "cargo publish -n", "npm publish --dry-run"]) assert.equal(commandFacts({ command }).ships, "", command);
  for (const [command, ships] of [['gh release create v1 -n "notes"', "release"], ["git push -fu origin x", "push"], ["git push --no-verify", "push"], ["git push origin fix-n", "push"], ["npm publish", "release"], ["gh pr merge 5 --squash -d", "merge"]])
    assert.equal(commandFacts({ command }).ships, ships, command);
});

test("a command that runs in the background has neither passed nor shipped when it comes back", () => {
  assert.deepEqual(commandFacts({ command: "npm test" }), { kind: "test", ships: "" });
  assert.deepEqual(commandFacts({ command: "npm test", run_in_background: true }), { kind: "run", ships: "" });
  assert.deepEqual(commandFacts({ command: "git push" }), { kind: "git", ships: "push" });
  assert.deepEqual(commandFacts({ command: "git push", run_in_background: true }), { kind: "git", ships: "" });
});

test("lastQuestion hears what a reply ends with asking, and nothing else", () => {
  const heard = {
    "Done.\n\nShall I commit this?": "Shall I commit this?", "It works. Want me to push it?": "Want me to push it?", "**Ready to merge?**": "Ready to merge?",
    "- Which of the two?": "Which of the two?", "See [the plan](https://example.test/a?b). OK to go on?": "OK to go on?",
    "Why did it fail? The till was open.": "", "Shall I?\n\nThis can wait.": "", "Is there anything else?": "", "What would you like to do next?": "", "How can I help?": "", "": "",
  };
  for (const [text, question] of Object.entries(heard)) assert.equal(lastQuestion(text), question, text);
  assert.equal(lastQuestion(undefined), "");
  assert.ok(lastQuestion("Should I " + "really ".repeat(90) + "go?").length <= QUESTION_MAX);
});

test("lastQuestion reads what was meant: marks, lists, lead-ins and other scripts", () => {
  const same = ["Should I rename user_id to userId in my_file.py?", "Which do you prefer: the blue one or the red one?", "Do you want the small things too, e.g. the typos?", "Should I push (and tag it?)", "Should I push?!",
    "要我提交这些更改吗？", "これをコミットしますか？", "هل أدفع التغييرات؟", "Want me to help with the release notes too?", "Did that fix it, or should I keep looking?", "Shall I use “Pip” or “Rex”?", 'Shall I call it "Pip"?'];
  for (const text of same) assert.equal(lastQuestion(text), text);
  for (const [text, question] of [
    ["Want me to delete the *.log files and `__init__.py`?", "Want me to delete the *.log files and __init__.py?"], ["(Should I push too?)", "Should I push too?"], ["做完了。要我提交这些更改吗？", "要我提交这些更改吗？"],
    ["Should I push it? 🚀", "Should I push it?"], ["Shall I proceed? (y/n)", "Shall I proceed?"], ["Shall I proceed? [Y/n]", "Shall I proceed?"], ["Should I push it? Just let me know which you prefer!", "Should I push it?"],
    ["Version 2.0 is out. Should I upgrade to v2.1?", "Should I upgrade to v2.1?"], ["See [the docs](https://a.b/c?d=e). Should I [merge](x) it?", "Should I merge it?"], ['"Should I push?"', "Should I push?"],
    ["Which one do you want?\n\n1. Keep it\n2. Drop it", "Which one do you want?"], ["Which one do you want?\n\n- **A**: keep it\n  as it is\n- **B**: drop it", "Which one do you want?"],
  ]) assert.equal(lastQuestion(text), question, text);
  for (const text of ["What changed?\n\n- One\n- Two", "**What changed?**\n\n1. One\n2. Two", "> Hi Sam, are you free on Tuesday?", 'The button now says "Delete all?"', "What do you want help with?", "What can I help you with today?", "```\nwhy?\n```", "Is `foo.bar?` right."])
    assert.equal(lastQuestion(text), "", text);
  assert.ok(lastQuestion("Should I " + "🚀".repeat(150) + "?").isWellFormed(), "not cut in the middle of an emoji");
});

test("the app's box and cards are read with care: whatever is not there is not made up", () => {
  assert.deepEqual([askedInBox({ ask: " Commit  this? " }), askedInBox({ recap: "Done." }), askedInBox({ ask: 7 }), askedInBox(null)], ["Commit this?", "", "", ""]);
  assert.deepEqual([wasBoxShown("Shown."), wasBoxShown(""), wasBoxShown("Not shown: that button would do nothing.")], [true, true, false]);
  assert.deepEqual([cardKind("mcp__computer-use__request_access", undefined), cardKind("mcp__ccd_session__start_session", null), cardKind("Read", {})], ["app", "", ""]);
});

test("a server or a watcher is told from work that ends", () => {
  for (const command of ["npm run dev", "cd app && PORT=3000 npm start", "pnpm dev", "yarn run serve", "vite", "npx vite preview", "next dev -p 4000", "nodemon app.js", "python3 -m http.server 8000", "python manage.py runserver",
    "tail -f app.log", "tail -n 20 -F app.log", "npm test -- --watch", "tsc -w", "docker compose up", "docker compose -f dev.yml up web", "flask run", "uvicorn app:app --reload", "node server.js", "npm run dev 2>&1 | tee dev.log", "npm run dev > dev.log 2>&1", "npm run dev &> dev.log", "npm run dev || true", "npm run build && npm start"])
    assert.equal(staysOn(command), true, command);
  for (const command of ["npm test", "npm run build", "vite build", "next build", "docker compose up -d", "docker compose build", "tail -n 20 app.log", "tsc -p .", "sleep 40", "npm run dev & npm test", "echo \"npm run dev\"", "git push", "cargo build", "npm run start-migration", "", undefined])
    assert.equal(staysOn(command), false, command);
});
