# DevReps

Short training moves while your builds, tests and AI agents run.

DevReps suggests a move that fits the time you have to wait, shows it with an animated character, and stays quiet the rest of the time. It is in early development.

![The DevReps panel suggests calf raises, desk push-ups and squats while tests, Claude Code and a build run](media/demo.gif)

## What it does

- **Fits the wait.** It learns how long your tests, builds, installs and tasks take, and picks a move that fits.
- **Fits the place.** Office moves are discreet. Squats and push-ups appear only at home. Switch from the status bar.
- **Fits you.** It avoids injured and sore areas, goes easy on tired days, and adjusts the level to your answers.
- **Reminds you by itself.** It suggests looking away or a short move every 20 minutes, and after long typing or debugging, once you pause. Not a good moment? **In 10 minutes** brings it back.
- **Gives you time to get up.** A 3-2-1 countdown runs before each move.
- **Reaches you in other apps.** A desktop notification tells you when to move and when your work is ready.
- **Shows your progress.** An activity graph, a streak and a weekly summary.

The moves are general exercise, not medical advice.

## Claude Code

Run **DevReps: Connect Claude Code** from the Command Palette. It adds hooks to your Claude Code settings that report when Claude starts and stops working, and keeps a backup of the file. It needs Node.js. **DevReps: Disconnect Claude Code** removes the hooks.

DevReps cannot see other AI agents yet, unless they run builds or tests in the terminal.

## Settings

| Setting | Default | Meaning |
|---|---|---|
| `devreps.remindEveryMinutes` | 20 | Suggest a move after this many minutes without one; `0` turns it off |
| `devreps.dailyLimit` | 20 | The most prompts per day |
| `devreps.minGapMinutes` | 20 | The shortest time between two prompts |
| `devreps.quietHours` | none | Times without prompts, such as `12:00-13:00` |
| `devreps.desktopNotifications` | on | Notify you when you are in another app |
| `devreps.celebrate` | on | Suggest a move after passing tests and commits |

Two ignored prompts in a row pause DevReps for an hour.

## Privacy

Everything stays on your machine, and DevReps makes no network requests. It stores your answers, your settings and how long commands take. Commands are stored only as hashes, and prompts to Claude are never recorded.

## Good to know

- Terminal commands are noticed only where VS Code's shell integration works.
- Over SSH and in containers there are no desktop notifications, only messages inside VS Code.

## Contributing

New moves need no code. See [CONTRIBUTING](CONTRIBUTING.md).

## License

[MIT](LICENSE)
