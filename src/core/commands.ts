export type ActivityKind = "test" | "build" | "install" | "check" | "task" | "agent";

const ENDLESS = /(^|[\s:-])(watch|dev|serve|server|start|preview)\b/i;
const KINDS: readonly [ActivityKind, RegExp][] = [
  ["test", /\b(tests?|pytest|jest|vitest|playwright|cypress|rspec|phpunit|e2e)\b/i],
  ["install", /\b(install|ci|add|restore|sync|pull|clone|update|upgrade)\b/i],
  ["build", /\b(build|compile|make|cmake|bazel|webpack|tsc|package|assemble|bundle)\b/i],
  ["check", /\b(lint|eslint|check|clippy|vet|typecheck|mypy|ruff)\b/i],
];
const RUNNERS =
  /^(npm|npx|pnpm|yarn|bun|deno|node|go|cargo|make|cmake|ninja|bazel|gradle|\.\/gradlew|mvn|\.\/mvnw|dotnet|docker|podman|pip3?|uv|poetry|python3?|pytest|ruff|mypy|bundle|rake|rspec|composer|php|swift|xcodebuild|flutter|dart|tsc|eslint|jest|vitest|playwright|cypress|webpack|terraform|git|brew)$/;

/** Classifies a terminal command that ends by itself, or undefined for anything else. */
export function classifyCommand(commandLine: string): ActivityKind | undefined {
  const words = commandLine.trim().split(/\s+/);
  while (words[0] !== undefined && (/^\w+=/.test(words[0]) || words[0] === "time")) words.shift();
  if (words[0] === undefined || !RUNNERS.test(words[0])) return undefined;
  const command = words.join(" ");
  return ENDLESS.test(command) ? undefined : KINDS.find(([, pattern]) => pattern.test(command))?.[0];
}

export const isEndless = (name: string): boolean => ENDLESS.test(name);

export const KIND_LABELS: Record<ActivityKind, string> = {
  test: "Tests",
  build: "Build",
  install: "Install",
  check: "Checks",
  task: "Task",
  agent: "Claude Code",
};
