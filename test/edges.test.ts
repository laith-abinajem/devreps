import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { copyFileSync, mkdtempSync, readdirSync, readFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { test } from "node:test";
import { hasHooks, parseSettings, withHooks, withoutHooks } from "../src/claude/settings";
import { ClaudeEvent, isInside, watchClaude } from "../src/claude/watcher";
import { desktopTarget, notificationCommand } from "../src/notify/desktop";

const FOLDER = "/home/me/.devreps";
const own = { hooks: [{ type: "command", command: "echo mine" }] };

test("adds and removes only its own Claude Code hooks", () => {
  const before = { model: "opus", hooks: { Stop: [own], PreToolUse: [{ matcher: "Bash", ...own }] } };
  const connected = withHooks(before, FOLDER);
  assert.ok(hasHooks(connected, FOLDER) && !hasHooks(before, FOLDER));
  assert.equal(connected.hooks?.Stop?.length, 2);
  assert.deepEqual(withHooks(connected, FOLDER), connected, "connecting twice changes nothing");
  assert.deepEqual(withoutHooks(connected, FOLDER), before);
  assert.deepEqual(withoutHooks(withHooks({}, FOLDER), FOLDER), {});
  assert.throws(() => parseSettings("[]"));
  assert.throws(() => parseSettings("{oops"));
});

test("the hook records no prompt, prints nothing, and the watcher reports it", async () => {
  const folder = mkdtempSync(join(tmpdir(), "devreps-"));
  const script = join(folder, "claude-hook.js");
  copyFileSync(join(process.cwd(), "media/claude-hook.js"), script);
  const events: ClaudeEvent[] = [];
  const watcher = watchClaude(join(folder, "claude"), (event) => events.push(event), assert.fail);
  const run = (state: string, session: string) =>
    spawnSync(process.execPath, [script, state], {
      input: JSON.stringify({ session_id: session, cwd: "/work", prompt: "my secret" }), encoding: "utf8",
    });
  const result = run("start", "abc-1");
  assert.deepEqual([result.status, result.stdout, result.stderr], [0, "", ""]);
  run("start", "../escape");
  for (let i = 0; i < 40 && events.length === 0; i++) await new Promise((resolve) => setTimeout(resolve, 50));
  watcher.close();
  assert.equal(events.length, 1);
  assert.deepEqual({ ...events[0], at: 0 }, { session: "abc-1", state: "start", cwd: "/work", at: 0 });
  assert.deepEqual(readdirSync(join(folder, "claude")), ["abc-1.json"]);
  assert.ok(!readFileSync(join(folder, "claude", "abc-1.json"), "utf8").includes("secret"));
});

test("matches a session to its workspace", () => {
  assert.ok(isInside("/work", "/work") && isInside("/work", "/work/api") && isInside("/work", "/work/..x"));
  assert.ok(!isInside("/work", "/workshop") && !isInside("/work", "/"));
});

test("chooses the right desktop and never runs the text", () => {
  assert.equal(desktopTarget("linux", "wsl"), "windows");
  assert.equal(desktopTarget("linux", "ssh-remote"), undefined);
  assert.equal(desktopTarget("darwin", undefined), "mac");
  const nasty = "'); Remove-Item x #";
  const encoded = notificationCommand("windows", nasty, "b").args.at(-1) ?? "";
  assert.ok(!Buffer.from(encoded, "base64").toString("utf16le").includes("Remove-Item"));
  assert.deepEqual(notificationCommand("linux", "-x", nasty).args.slice(-3), ["--", "-x", nasty]);
});
