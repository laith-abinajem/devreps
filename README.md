# DevReps

Short training moves while your builds, tests and AI agents run. A VS Code extension, in early development and not yet installable.

DevReps picks a move that fits how long you will wait, whether you are at the office or at home, and any injuries you list. The moves are general exercise, not medical advice.

## Development

Needs Node.js 20 or later.

```sh
npm install
npm test
```

- `src/core`: picks moves, sets limits and adjusts the level. It never imports VS Code.
- `moves/moves.json`: the moves. Add one here without writing code; the tests check its shape.

## License

[MIT](LICENSE)
