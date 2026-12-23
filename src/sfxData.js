// Every sound effect: its files, how loud it is and how often it may repeat. The files are made
// in code by scripts/render-sfx.mjs (npm run render-sfx), so nothing here has a license to track.
//   n      how many versions there are, so repeats don't sound like one copied sample
//   level  0 to 1, before the player's volume bars
//   gap    seconds that must pass before it can play again, so a swarm doesn't stack copies
//   rare   heard now and then; loaded when first needed instead of up front
export const SFX = {
    hitGlass: { n: 2, level: 0.2, gap: 0.09 },
    hitStone: { n: 2, level: 0.24, gap: 0.09 },
    beamOn: { n: 1, level: 0.24, gap: 0.12 },
    shatter: { n: 3, level: 0.36, gap: 0.045 },
    break: { n: 2, level: 0.62, gap: 0.06 },
    stone: { n: 2, level: 0.72, gap: 0.08 },
    lead: { n: 1, level: 0.55, gap: 0.08 },
    cloth: { n: 1, level: 0.5, gap: 0.1 },
    hurt: { n: 1, level: 0.8, gap: 0.1 },
    dash: { n: 1, level: 0.34, gap: 0.05 },
    step: { n: 2, level: 0.09, gap: 0.12 },
    flare: { n: 1, level: 0.75, gap: 0.1 },
    flareWeak: { n: 1, level: 0.4, gap: 0.1 },
    mote: { n: 2, level: 0.13, gap: 0.05 },
    shot: { n: 1, level: 0.16, gap: 0.06 },
    impact: { n: 1, level: 0.45, gap: 0.05 },
    toll: { n: 1, level: 0.45, gap: 0.08 },
    grasp: { n: 1, level: 0.22, gap: 0.15 },
    chime: { n: 1, level: 0.2, gap: 0.25 },
    spit: { n: 1, level: 0.32, gap: 0.1 },
    move: { n: 1, level: 0.12, gap: 0.03 },
    pick: { n: 1, level: 0.24, gap: 0.03 },
    clear: { n: 1, level: 0.45, gap: 0.5 },
    death: { n: 1, level: 0.95, gap: 1 },
    hiss: { n: 1, level: 0.22, gap: 0.2, rare: true },
    charge: { n: 1, level: 0.4, gap: 0.2, rare: true },
    warp: { n: 1, level: 0.35, gap: 0.2, rare: true },
    slam: { n: 1, level: 0.85, gap: 0.2, rare: true },
    bell: { n: 1, level: 0.6, gap: 0.3, rare: true },
    heal: { n: 1, level: 0.35, gap: 0.2, rare: true },
    bossfall: { n: 1, level: 1, gap: 1, rare: true },
    // The beam itself: one long loop whose volume follows the beam.
    hum: { n: 1, level: 0.2, gap: 0, loop: true }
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
