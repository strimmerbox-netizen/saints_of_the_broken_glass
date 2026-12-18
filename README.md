# Saints of Broken Glass: prototypes

Grey-box prototypes for the roguelite design (working title Saints of Broken Glass), built with Phaser 4.

- **Systems prototype** (`index.html`, the main page): Act 1, the Fallen Nave. A branching map of 8 depths and the Carillon boss; two saints (Aurel and Cendre, 16 Panes plus their Tracery); two tools (Shardcast and Kiln Embers, with rest-node tempers); four stacking Roundels (Pilgrim's, Mason's, Candle, Lantern); Jewels, a shop, rest nodes, events, and a difficulty clock that rises with run time. Six enemies, two elites and five arenas with their hazards. Runs save at every map node.
- **Feel prototype** (`feel.html?mode=light` / `?mode=auto`): the earlier two-version feel test. The light core won.

## Controls (systems prototype)

| | Keyboard and mouse | Gamepad | Phone (landscape) |
|---|---|---|---|
| Move | WASD or arrows | Left stick | Drag on the left half |
| Dash | Space or Shift | A | Dash button (right thumb) |
| Beam | Hold left mouse | Right stick to aim, right trigger to fire | Drag on the right half to aim and fire |
| Flare | Right mouse, E or Q | B or left bumper | Flare button |
| Pause | P or Esc | Start | Pause button, top right |
| Menus | Mouse, or arrows and Enter | Stick or d-pad and A | Tap |

On phones the game goes full screen on the first tap, and aim assist nudges the beam toward an enemy close to where you aim (also on gamepad; it can be turned off in the pause menu).

## Code layout

- `src/sim/` has no Phaser in it, so the game and the balance bots run the same code.
  - `data.js`: every number and list (Panes, Roundels, tools, enemies, arenas, the clock).
  - `fight.js`: one arena fight. `run.js`: the map, rewards, shop, rest, events and saves.
  - `bot.js`: fight bots and run strategies for balance testing.
- `src/game/`: Phaser scenes that draw the sim and read input.
- `src/feel/`: the feel prototype, unchanged.

## Balance bots

```
npm run sim -- 20
```

Plays 20 runs for each tool and strategy (random, greedy, Aurel only, Cendre only, defensive, no upgrades) and prints win rate, depth reached, run time, the tool's share of damage, what killed the bots, and the win rate with and without each Pane, Roundel and temper. Outliers are flagged.

## Development

```
npm install
npm run dev      # local server
npm test         # unit tests
npm run build    # production build into dist/
```

Pushes to `main` run the tests, build, and deploy to GitHub Pages.
