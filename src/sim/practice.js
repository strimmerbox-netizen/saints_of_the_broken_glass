// One fight on its own, for playtests (playtest.html, or ?start= and a name from PRACTICE).
// It is always the same fight, so two versions of the beam meet the same enemies, and it is never
// saved: a practice run leaves the player's own run and records alone (see the writes in run.js).
import { newRun, takePane, takeRoundel } from './run.js';

// Set-up waves for comparing lenses in the Side Chapel, where Carre starts at 640, 510.
const at = (t, type, ...spots) => spots.map(([ x, y ]) => ({ t, type, n: 1, x, y, exact: true }));
const LINED = [
    ...at(1, 'hollow', [ 980, 505 ], [ 1045, 512 ], [ 1110, 500 ], [ 1175, 508 ]),
    ...at(11, 'hollow', [ 380, 330 ], [ 325, 318 ], [ 270, 326 ], [ 215, 314 ]),
    ...at(21, 'hollow', [ 900, 640 ], [ 965, 652 ], [ 1030, 640 ], [ 1095, 655 ], [ 1160, 645 ])
];
const SCATTERED = [
    ...at(1, 'hollow', [ 1130, 450 ], [ 240, 320 ], [ 1000, 670 ], [ 690, 280 ]),
    ...at(11, 'hollow', [ 1180, 620 ], [ 350, 400 ], [ 880, 325 ]),
    ...at(11, 'shardling', [ 1100, 375 ], [ 300, 200 ], [ 860, 670 ], [ 1200, 520 ]),
    ...at(21, 'hollow', [ 1150, 385 ], [ 200, 330 ], [ 900, 690 ], [ 700, 270 ], [ 1200, 560 ])
];
const GUARDED = [
    ...at(1, 'hollow', [ 960, 480 ], [ 970, 550 ]), ...at(1, 'effigy', [ 1090, 515 ]),
    ...at(13, 'hollow', [ 360, 320 ], [ 330, 380 ]), ...at(13, 'effigy', [ 240, 330 ]),
    ...at(26, 'hollow', [ 950, 620 ], [ 960, 680 ], [ 1000, 470 ]), ...at(26, 'effigy', [ 1080, 650 ], [ 1130, 480 ])
];

// Three fight ideas for the run, each on its own first. A loose group lands scattered around its spot.
const group = (t, type, n, ...spots) => spots.map(([ x, y ]) => ({ t, type, n, x, y }));
// Broken panes: Shardlings from every side of the Nave, where Carre starts at 1372, 960. A few of the
// Lapsed walk in with them, so there is glass big enough to bend through.
const PANES = [
    ...group(1, 'shardling', 4, [ 900, 1000 ], [ 1850, 980 ], [ 1240, 610 ]),
    ...at(6, 'hollow', [ 1000, 680 ], [ 1700, 620 ]),
    ...group(9, 'shardling', 5, [ 880, 690 ], [ 1980, 700 ], [ 1620, 1000 ]),
    ...group(16, 'shardling', 4, [ 700, 1000 ], [ 1240, 610 ], [ 1700, 640 ], [ 2000, 1000 ]),
    ...at(20, 'hollow', [ 900, 1000 ], [ 1240, 610 ], [ 1950, 960 ]),
    ...group(24, 'shardling', 5, [ 880, 690 ], [ 1620, 1000 ], [ 1980, 700 ]),
    ...group(32, 'shardling', 5, [ 700, 1000 ], [ 1240, 610 ], [ 1700, 640 ], [ 2000, 1000 ]),
    ...at(34, 'hollow', [ 1000, 680 ], [ 1700, 620 ])
];
// The tombs: Tomb Effigies in the Side Chapel, two at a time, with the Lapsed around them.
const TOMBS = [
    ...at(1, 'effigy', [ 1100, 400 ], [ 1130, 560 ]), ...at(2, 'hollow', [ 960, 450 ], [ 990, 520 ], [ 970, 600 ]),
    ...at(15, 'effigy', [ 220, 320 ], [ 360, 200 ]), ...at(16, 'hollow', [ 330, 300 ], [ 380, 380 ], [ 700, 270 ]),
    ...at(31, 'effigy', [ 1150, 500 ], [ 240, 350 ]), ...at(33, 'hollow', [ 1000, 670 ], [ 960, 400 ], [ 380, 330 ], [ 420, 400 ])
];
// Evensong: a Choir Wraith sings from the far side of its crowd in the Chapter House, where Carre
// starts at 960, 914. The last verse has two singers, so one shot can't end both songs.
const EVENSONG = [
    ...at(1, 'wraith', [ 1130, 540 ]), ...at(1, 'hollow', [ 1040, 640 ], [ 1110, 660 ], [ 1180, 640 ], [ 1080, 580 ], [ 1160, 590 ]),
    ...at(17, 'wraith', [ 420, 700 ]), ...at(17, 'hollow', [ 500, 640 ], [ 510, 740 ], [ 560, 690 ], [ 570, 790 ], [ 470, 790 ]), ...at(19, 'effigy', [ 620, 720 ]),
    ...at(35, 'wraith', [ 760, 550 ], [ 1500, 720 ]), ...at(35, 'hollow', [ 700, 620 ], [ 770, 640 ], [ 830, 600 ], [ 1400, 680 ], [ 1390, 760 ], [ 1450, 820 ])
];

export const PRACTICE = {
    chapel: { arena: 'painted', type: 'fight', depth: 3, clock: 225, seed: 9 },
    nave: { arena: 'paintedNave', type: 'fight', depth: 3, clock: 225, seed: 9 },
    chapter: { arena: 'chapterHouse', type: 'fight', depth: 3, clock: 225, seed: 9 },
    // The same three crowds for any lens: in a line, spread out, and glass in front of stone.
    lined: { arena: 'painted', type: 'fight', depth: 3, clock: 225, seed: 9, waves: LINED },
    scattered: { arena: 'painted', type: 'fight', depth: 3, clock: 225, seed: 9, waves: SCATTERED },
    guarded: { arena: 'painted', type: 'fight', depth: 3, clock: 225, seed: 9, waves: GUARDED },
    // The three fight ideas, at about the stop and clock where each would first turn up.
    panes: { arena: 'paintedNave', type: 'fight', depth: 2, clock: 60, seed: 9, waves: PANES },
    tombs: { arena: 'painted', type: 'fight', depth: 5, clock: 240, seed: 9, waves: TOMBS },
    evensong: { arena: 'chapterHouse', type: 'fight', depth: 6, clock: 300, seed: 9, waves: EVENSONG },
    // Phase 1 of the Carillon alone, with no upgrades, at the boss's usual depth and clock.
    ringers: { arena: 'bellGrey', type: 'boss', depth: 9, clock: 480, seed: 9 },
    // Phase 2 alone, the same way.
    ropes: { arena: 'bellRopes', type: 'boss', depth: 9, clock: 480, seed: 9 },
    // Phase 3 alone, the same way.
    crack: { arena: 'bellCrack', type: 'boss', depth: 9, clock: 480, seed: 9 },
    // About what the bots carry when they reach the boss, with one beam Pane so the bends matter.
    boss: { arena: 'tower', type: 'boss', depth: 9, clock: 480, seed: 9,
        panes: [ 'heraldsGilt', 'proclamation', 'greatBell', 'gildedPride' ], roundels: [ 'pilgrim', 'candle', 'mason' ] }
};

export function practiceRun (where, lens = 'clear')
{
    const P = PRACTICE[where];
    const run = newRun(P.seed, 'shardcast', lens);
    if (P.waves) { run.waves = P.waves; }
    run.practice = true;
    run.clock = P.clock;
    run.row = P.depth - 1;
    run.col = 0;
    run.map = Array.from({ length: P.depth }, () => [ { type: P.type, arena: P.arena, reward: 'aurel', links: [ 0 ] } ]);
    for (const id of P.panes || []) { takePane(run, id); }
    for (const id of P.roundels || []) { takeRoundel(run, id); }
    return run;
}
