// One fight on its own, for playtests (playtest.html, or ?start=chapel, nave, chapter, ringers or boss).
// It is always the same fight, so two versions of the beam meet the same enemies, and it is never
// saved: a practice run leaves the player's own run and records alone (see the writes in run.js).
import { newRun, takePane, takeRoundel } from './run.js';

export const PRACTICE = {
    chapel: { arena: 'painted', type: 'fight', depth: 3, clock: 225, seed: 9 },
    nave: { arena: 'paintedNave', type: 'fight', depth: 3, clock: 225, seed: 9 },
    chapter: { arena: 'chapterHouse', type: 'fight', depth: 3, clock: 225, seed: 9 },
    // Phase 1 of the Carillon alone, with no upgrades, at the boss's usual depth and clock.
    ringers: { arena: 'bellGrey', type: 'boss', depth: 9, clock: 480, seed: 9 },
    // About what the bots carry when they reach the boss, with one beam Pane so the bends matter.
    boss: { arena: 'tower', type: 'boss', depth: 9, clock: 480, seed: 9,
        panes: [ 'heraldsGilt', 'proclamation', 'greatBell', 'gildedPride' ], roundels: [ 'pilgrim', 'candle', 'mason' ] }
};

export function practiceRun (where)
{
    const P = PRACTICE[where];
    const run = newRun(P.seed, 'shardcast');
    run.practice = true;
    run.clock = P.clock;
    run.row = P.depth - 1;
    run.col = 0;
    run.map = Array.from({ length: P.depth }, () => [ { type: P.type, arena: P.arena, reward: 'aurel', links: [ 0 ] } ]);
    for (const id of P.panes || []) { takePane(run, id); }
    for (const id of P.roundels || []) { takeRoundel(run, id); }
    return run;
}
