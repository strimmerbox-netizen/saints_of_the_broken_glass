# Grisaille: prototypes

Prototypes for Grisaille, a stained-glass roguelite, built with Phaser 4.

- **Systems prototype** (`index.html`, the main page): Act 1, Matins. A branching map of 8 depths and the Carillon boss; two saints (Aurel and Cendre, 16 Panes plus their Tracery); two tools (Shardcast and Kiln Embers, with rest-node tempers); four stacking Roundels (Pilgrim's, Mason's, Candle, Lantern); Jewels, a shop, rest nodes, events, and a difficulty clock that rises with run time. Six enemies, two elites and five arenas with their hazards. Runs save at every map node.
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
  - `fight.js`: one arena fight. `deal.js`: what waits at each stop of the map, in which room, and which fights have an idea of their own. `run.js`: the map, rewards, shop, rest, events and saves.
  - `bot.js`: fight bots and run strategies for balance testing. `planner.js`: how the planning bots pick a shot.
- `src/game/`: Phaser scenes that draw the sim and read input.
- `src/feel/`: the feel prototype, unchanged.

## Balance bots

```
npm run sim -- 20
```

Plays 20 runs for each tool and strategy (random, greedy, Aurel only, Cendre only, defensive, no upgrades) and prints win rate, depth reached, run time, the tool's share of damage, what killed the bots, and the win rate with and without each Pane, Roundel and temper. Outliers are flagged.

```
npm run fights -- 100
```

Plays the nearest bot through 100 single fights in each painted room, on the same seeds every time, and prints how long the last enemies take, damage taken, Leadspout placement and how many attacks started off screen. Add `painted,paintedNave 200 elite` for elite fights. Run it before and after a change to compare.

## Mirror experiment

`?mirrors=on` puts four test mirrors in the Side Chapel, and `?mirrors=off` leaves them out. Either one also shows, after each Side Chapel fight, how much beam damage came after a mirror and after a bend. Without the option the Side Chapel has no mirrors.

```
npm run refraction -- 300
```

Plays the same seeds with mirrors on and off, and with glass bending the beam or not, for four ways of fighting (`FIGHT_STYLES` in `bot.js`, with the shot planning in `planner.js`). Prints the measures and the experiment's five answers. 300 seeds take about 15 minutes on four cores, and 20 take one.

## The Chapter House

`?start=chapter` plays one fight in the mirror room, and `?room=chapter` puts every fight of a run in it. Its seven mirrors are painted panels and always there (`?mirrors=off` takes them out to compare). The map leads to it too.

## Grisaille's talks

Before a run, Grisaille may say a few lines in the workshop (`src/game/workshop.js`). The lines and when each one plays are in `src/sim/talks.js`: at most one talk after each finished run, and each talk once per save. `?talk=all` shows all of them in a row without touching any save.

## Finer aim

A thumb's or stick's aim turns slower while it is on a glass enemy, so its edge is easier to hold, and aim help leaves an aim alone once it strikes something (`thumbAim` in `src/aim.js`). `?fine=off` takes that away, except in the Carillon tests. Mouse aim doesn't change.

## Floating lens

`?beam=lens` floats the chosen lens in front of Carré on the side he aims at, and the beam leaves from it instead of from his chest pane. Only the drawing changes, not what the beam hits. `?lens=clear`, `burning`, `prism`, `shutter` or `standing` floats that lens and uses it in practice fights and new runs.

The lenses are sprites in `public/art/lenses.webp`, cut from a Gemini painting, drawn by `src/game/lensArt.js`: a dark picture of each lens and a lit one that fades in with the light. The Standing Lens has its own sheet (`public/art/lens_standing.webp`), with its foot and stem as separate pictures, and so does the Lighthouse (`public/art/lens_lighthouse.webp`).

## Bent light

The beam deals double damage after glass has bent it, and is drawn wider from there on. `?bend=off` takes that away. `?bend=on` or `?bend=off` shows, after each fight, how much beam damage came after a bend.

```
npm run bending -- 200 0.5,1
```

Plays the same seeds with a straight beam, with bends, and with each bonus listed, in both painted rooms and against a fixed crowd, and prints the experiment's answers. `0.25x4` means 25% for each bend, up to four. A fourth number picks the first seed. 200 seeds with two bonuses take about 20 minutes on four cores, and 10 take one.

## Steadier aim

Glass bends the beam more the further from its center it is struck: not at all within 10% of the enemy's radius, and the full 25 degrees from half of it out. Aim help, on touch and gamepad, brings a near miss just inside the edge of a glass enemy on the side you aimed at. `?steady=off` goes back to the old rules: the full bend wherever the beam strikes, so it flips by 50 degrees at the center, and aim help that pulls toward the center.

## Push to fire test

`?push=on` changes the aiming thumb on a phone (`src/thumb.js`). A short drag aims and shows the aim line without firing, so light can be gathered while lining up a shot. Pushing on past the ring fires, and coming back inside it stops. Near the edge of the screen the ring comes in, so it can always be passed. Mouse and gamepad are unchanged. Add `&beam=lens` to see the floating lens turn with the thumb.

## Shutter lens test

`?lens=shutter` swaps the lens for the Shutter (`src/sim/shutter.js`) in new runs and practice fights. Hold to fill it for up to a second, then let go and all the light leaves in one shot along the beam's usual path: 60 damage when full, double after a bend. A full shot is wide: it also hits what stands within 34 units of its path, and a half full one only a quarter of that. Less light in the lens means a weaker shot. Filling costs 20 Ardor a second and stops when the lens is full, and there is a quarter second before it can fill again. A dash keeps what is in it. The aim line shows the whole path with a ring around everything the shot would hit. On a phone the shot uses the aim from just before the thumb lifts. A practice fight ends with the shot numbers.

## Standing Lens test

`?lens=standing` swaps the lens for the Standing Lens (`src/sim/standing.js`) in new runs and practice fights. When he starts firing, the lens plants itself on the floor in front of him, and his beam runs through it and out the other side. Where he stands aims it: stepping sideways swings the beam, and an enemy within 9 degrees of the line draws it. Beside the lens the beam is the Clear Lens's. By 240 away it reaches 26 to each side and does 1.8 times the damage, at the same cost. The light between him and the lens burns enemies at half strength and isn't stopped by them. The lens comes back when he lets go, walks more than 450 away, or keeps a wall or pillar in between for longer than a third of a second, and can be planted again a quarter second later. A practice fight ends with how often it was planted and how far he walked.

## Lighthouse test

`?lens=lighthouse` swaps the lens for the Lighthouse (`src/sim/lighthouse.js`) in new runs and practice fights. While he holds, a short beam swings across 120 degrees in front of him, then back, twice a second. It reaches 200, and each bend through glass adds 150, up to 500. A swing touches each enemy once for 24 (48 after a bend), pushes it back a little and costs 10 Ardor, so light runs out as fast as with the beam. The aim is fixed when a swing starts, and a swing is finished even if he dashes or lets go. With no light it reaches 140, deals 35% and doesn't bend. A practice fight ends with how many enemies each swing touched.

Three set-up fights compare lenses: `?start=lined`, `scattered` and `guarded` (glass in front of stone).
Two fights on the map have an idea of their own (`FIGHT_IDEAS` in `data.js`): Broken panes (Shardlings from every side) and Evensong (a Choir Wraith behind its crowd). The map names them, and `?start=panes` and `?start=evensong` play each with fixed waves. Two more ideas are only test fights so far: `?start=gutters` (Leadspouts on the walls) and `?start=procession` (Censer Bearers in a line).

## Tester page

`playtest.html` has a switch for bent light, steadier aim, finer aim, push to fire and mirrors, and a choice of floating lens, and starts one fight in the Side Chapel, the Nave, the Chapter House or against the Carillon (`?start=chapel`, `nave`, `chapter`, `ringers`, `ropes`, `crack` or `boss`), or one of the three set-up fights above. Each is the same fight every time (`src/sim/practice.js`) and is never saved.

## Play data from testers

`invite.html` makes a link for each tester (`index.html?tester=amber-wren-42`). Only someone who opened such a link is recorded, and only after the game has shown them a notice. They can turn it off in Options. Visitors, the bots, scripted browsers and the device that opened `invite.html` are never recorded.

The records go to PostHog (EU). `src/track/config.js` holds its public project key, which can add events but not read them. Building with `VITE_TRACK_KEY=` (empty) records nothing. `track.js` keeps the queue and sends it, and `summaries.js` decides what each record says:

| Event | When | Says |
|---|---|---|
| `session_started` | the game opens | browser, screen, options, version |
| `run_started`, `run_dropped`, `run_ended` | a run begins, is replaced by a new one, or ends | what was carried, how far, what killed it |
| `path_picked`, `choice_made` | the map, rewards, shop, rest, events | what was on offer and what was taken |
| `fight_ended` | won, died, quit or gave up | time, damage by source, share of beam damage after a bend or mirror, input used, frame rate |
| `fight_left` | the page is hidden mid-fight | the same, so far |
| `error` | something broke | the message |

Every event carries the tester code, a session id, the version and the tester page's switches. `npm run track-check` plays the start of a run in a headless browser and checks what would be sent, without sending it.

## Sound effects

`npm run render-sfx` mixes every effect out of public domain (CC0) recordings (`scripts/render-sfx.mjs`, needs ffmpeg, and the internet the first time) and writes `public/audio/sfx/`. `CREDITS.md` there lists the recordings. `src/sfxData.js` lists them with their loudness and how often each may repeat. They play through plain audio elements, because Web Audio crackles on some Android phones; iPhones and iPads get Web Audio, where the plain player's volume can't be changed. `?fx=web` and `?fx=player` force one or the other.

## Aim check

```
npm run build && npm run aim-check
```

Opens the built game in a headless browser and points the mouse at each enemy from 8 sides. It checks that the game picks that enemy, that the beam hits it, and that the beam is drawn along its real path. Add a list to test only some, such as `-- hollow,carillon`. Set `CHROMIUM` to a browser's path if none is found.

## Save check

```
npm run build && npm run save-check
```

Opens the built game in a headless browser and closes the page at bad moments: mid-fight, in the frame after death, on the reward screen, after a reroll and on an event's result. It checks what comes back.

## Seeded replay

`tests/replay.test.js` plays 20 recorded fights, the same fights with the bot, and six whole bot runs. Each must end in exactly the stored state, including the random generator's position. After a change that is meant to alter fights, run `npm run replay:record` and say in the pull request what changed and why.

## Development

```
npm install
npm run dev      # local server
npm test         # unit tests
npm run build    # production build into dist/
```

Pushes to `main` run the tests, build, and deploy to GitHub Pages.
