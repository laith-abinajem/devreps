import { mkdtempSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { runTests } from "@vscode/test-electron";

const root = process.cwd();
const temporary = (name: string) => mkdtempSync(join(tmpdir(), `devreps-${name}-`));

// A temporary home keeps the test away from the real Claude Code settings.
const home = temporary("home");
const data = temporary("data");
runTests({
  version: process.env.VSCODE_VERSION ?? "stable",
  extensionDevelopmentPath: root,
  extensionTestsPath: join(root, "out/test/smoke/suite.js"),
  extensionTestsEnv: { HOME: home, USERPROFILE: home, CLAUDE_CONFIG_DIR: join(home, ".claude"), DEVREPS_USER_DATA: data },
  launchArgs: [temporary("workspace"), "--disable-extensions", "--disable-workspace-trust", `--user-data-dir=${data}`],
}).catch((error: Error) => {
  console.error(error);
  process.exitCode = 1;
});
