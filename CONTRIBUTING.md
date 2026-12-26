# Contributing

## Set up

You need Node.js 22 or later.

```sh
npm install
npm test            # unit tests
npm run test:smoke  # runs the extension in a real VS Code, which it downloads
npm run package     # builds an installable .vsix
```

To try your change, open the folder in VS Code, run `npm run build` and press F5.

## Add a move

Add an entry to `moves/moves.json`. The tests check its shape and list every problem.

| Field | Meaning |
|---|---|
| `id` | A unique name in lowercase with dashes |
| `places` | `office`, `home` or both. Office moves must be discreet and need no floor |
| `areas` | Every body area the move loads. People with an injury there will not see it |
| `seconds` | How long it takes, from 10 to 600 |
| `intensity` | 1 light, 2 medium, 3 hard |
| `steps` | One or two short instructions |
| `poses` | The two poses the character moves between, from `moves/poses.json` |
| `tempo` | Seconds from one pose to the other |

A pose gives each joint a position on a 100 by 100 stage, measured from the top left.

## How the code is organized

| Path | Job |
|---|---|
| `src/core` | Picks moves, sets limits, learns and computes stats. It never imports VS Code |
| `src/coach.ts` | Decides when to prompt. It reaches VS Code only through interfaces, so tests need no editor |
| `src/signals.ts` | Reports tasks, terminal commands, typing, debugging, commits and Claude Code |
| `src/notify` | Desktop notifications for each system |
| `src/claude` | The Claude Code connection |
| `src/panel.ts`, `media` | The side panel and the character |
| `src/extension.ts` | Connects the parts |

Keep pull requests to one change, and add a test for new behavior. DevReps sends no data anywhere, and changes must keep it that way.
