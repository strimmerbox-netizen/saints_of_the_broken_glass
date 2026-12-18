# Saints of Broken Glass: feel prototype

Grey-box feel prototype for the roguelite design (working title Saints of Broken Glass), built with Phaser 4.
It comes in two versions so they can be played side by side:

- **Light core** (`?mode=light`): gather light in window shafts, fire an aimed beam that bends through glass enemies and reflects off lead walls and shard litter, and Flare. A weak Shardcast fires on its own as a backup.
- **Plain auto-fire** (`?mode=auto`): the same arena, enemies, movement and dash, with a stronger automatic weapon and none of the light rules.

The check for this phase: the light version should be more fun to move and fight in, with no art at all.

## Controls

| | Keyboard and mouse | Gamepad | Phone (landscape) |
|---|---|---|---|
| Move | WASD or arrows | Left stick | Drag on the left half |
| Dash | Space or Shift | A | Dash button |
| Beam (light) | Hold left mouse | Right stick to aim, right trigger to fire | Drag on the right half to aim and fire |
| Flare (light) | Right mouse or E | B or left bumper | Flare button |
| Pause / restart | P / R | | Tap top right / tap after a fight |

Also: T switches version, K toggles screen shake, M mutes, F1 shows the debug overlay, C copies the end-of-fight results.

## Tuning

Every number lives in [`src/tuning.js`](src/tuning.js). Values from the design doc are marked `doc`, prototype starting points are marked `GUESS`.

## Development

```
npm install
npm run dev      # local server
npm test         # beam rule unit tests
npm run build    # production build in dist/
```

Pushing to `main` runs the tests and deploys to GitHub Pages through GitHub Actions.
