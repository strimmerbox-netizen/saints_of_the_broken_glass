// Every sound effect: its files, how loud it is and how often it may repeat. The files are mixed
// from public domain recordings by scripts/render-sfx.mjs (npm run render-sfx).
//   n      how many versions there are, so repeats don't sound like one copied sample
//   loud   how loud it is in play, in decibels, before the player's volume bars. Bigger moments
//          are louder: his own death, the boss and Flare on top, then a hit on him. Kills come often,
//          so one alone sits level with the music, with small touches and his own feet below it.
//          The Act 1 music sits near -28 on the same scale. render-sfx measures each file as a
//          phone would play it and writes the volume that gives this loudness to sfxLevels.js,
//          so run it again after changing one of these.
//   gap    seconds that must pass before it can play again, so a swarm doesn't stack copies
//   duck   for this many seconds, quieter sounds step back to leave it room
//   hush   for this many seconds the music steps back, for an attack he has to hear coming
//   kill   an enemy breaking, and how much it counts toward a crowd of them (see Kills in sfx.js)
export const SFX = {
    hitGlass: { n: 3, loud: -34, gap: 0.3 },
    hitStone: { n: 2, loud: -34, gap: 0.3 },
    beamOn: { n: 1, loud: -33, gap: 0.12 },
    shatter: { n: 3, loud: -33, gap: 0.045, kill: 0.6 },
    break: { n: 2, loud: -28, gap: 0.06, kill: 1 },
    stone: { n: 2, loud: -28, gap: 0.08, kill: 1 },
    lead: { n: 1, loud: -29, gap: 0.08, kill: 1 },
    cloth: { n: 1, loud: -30, gap: 0.1, kill: 1 },
    hurt: { n: 1, loud: -19.5, gap: 0.1, duck: 0.35 },
    dash: { n: 1, loud: -33, gap: 0.05 },
    step: { n: 4, loud: -34, gap: 0.12 },
    flare: { n: 1, loud: -18, gap: 0.1, duck: 0.6 },
    flareWeak: { n: 1, loud: -23, gap: 0.1 },
    mote: { n: 2, loud: -37, gap: 0.12 },
    shot: { n: 1, loud: -33, gap: 0.06 },
    impact: { n: 1, loud: -26, gap: 0.05 },
    toll: { n: 1, loud: -22, gap: 0.08 },
    grasp: { n: 1, loud: -26, gap: 0.15 },
    chime: { n: 1, loud: -30, gap: 0.25 },
    spit: { n: 1, loud: -25, gap: 0.1 },
    move: { n: 1, loud: -36, gap: 0.03 },
    pick: { n: 1, loud: -30, gap: 0.03 },
    clear: { n: 1, loud: -22, gap: 0.5 },
    death: { n: 1, loud: -17, gap: 1, duck: 1.6 },
    hiss: { n: 1, loud: -25, gap: 0.2 },
    charge: { n: 1, loud: -22, gap: 0.2 },
    warp: { n: 1, loud: -23, gap: 0.2 },
    slam: { n: 1, loud: -19, gap: 0.2, duck: 0.6 },
    bell: { n: 1, loud: -19, gap: 0.3, hush: 1 },
    heal: { n: 1, loud: -25, gap: 0.2 },
    bossfall: { n: 1, loud: -18, gap: 1, duck: 1.6 },
    // The beam itself: one long loop whose volume follows the beam.
    hum: { n: 1, loud: -30, gap: 0, loop: true },
    // The Shutter lens letting go, about once a second, so well below Flare.
    shutter: { n: 1, loud: -23, gap: 0.1, duck: 0.2 },
    shards: { n: 1, loud: -30, gap: 0.06 },
    pickup: { n: 5, loud: -36, gap: 0.12 }
};

export const SFX_FILES = 'audio/sfx/';

// When the cracks and the final break come in the two long death sounds, in seconds. The
// drawing (game/shatter.js) and the sound are both made from these.
export const DEATH_BEATS = { cracks: [ 0, 0.2, 0.45 ], burst: 0.8 };
export const BOSS_BEATS = { cracks: [ 0, 0.35, 0.7 ], burst: 1.1 };

export function filesOf (name)
{
    const { n } = SFX[name];
    return n === 1 ? [ name ] : Array.from({ length: n }, (_, i) => `${name}${i + 1}`);
}
