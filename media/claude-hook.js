// Never records the prompt, and prints nothing: Claude Code adds hook output to the conversation.
const { mkdirSync, readFileSync, renameSync, writeFileSync } = require("node:fs");
const { join } = require("node:path");

const state = process.argv[2];
const input = JSON.parse(readFileSync(0, "utf8"));
if ((state === "start" || state === "stop") && /^[\w-]+$/.test(input.session_id)) {
  const folder = join(__dirname, "claude");
  mkdirSync(folder, { recursive: true });
  const file = join(folder, `${input.session_id}.json`);
  const temporary = `${file}.${process.pid}.tmp`;
  writeFileSync(temporary, JSON.stringify({ state, cwd: input.cwd, at: Date.now() }));
  renameSync(temporary, file);
}
