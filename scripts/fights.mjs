// Single-fight bot report: npm run fights -- [fights per room] [rooms] [bot seconds limit] [fight or elite]
// Plays the nearest bot through seeded fights in the painted rooms and prints pacing and damage.
// The seeds never change, so running it on two versions of the code compares like with like.
import { Fight, STEP } from '../src/sim/fight.js';
import { botInput } from '../src/sim/bot.js';

const N = Number(process.argv[2] || 100);
const rooms = (process.argv[3] || 'painted,paintedNave').split(',');
const LIMIT = Number(process.argv[4] || 200);
const kind = process.argv[5] || 'fight';

// Is an enemy's picture on the screen? The screen shows 1164 x 655 units of a painted room.
// Written out here, so that the report also checks the sim's own rule.
const mid = (v, half, size) => Math.max(half, Math.min(size - half, v));
const onScreen = (f, e) => Math.abs(e.x - mid(f.player.x, 582, f.W)) <= 582
    && Math.abs(e.y - (e.type === 'leadspout' ? 72 : 0) - mid(f.player.y - 30, 327.5, f.H)) <= 327.5;
const STARTS = [ 'windup', 'dust' ];

console.log(`${N} fights per room, stopped after ${LIMIT} s\n`);
console.log('room         unfinished  last enemy s (median, p90)  damage taken  spouts off floor  attacks  from off screen');
for (const arena of rooms)
{
    const waits = [];
    let unfinished = 0; let taken = 0; let attacks = 0; let unseen = 0; let off = 0; let spouts = 0;
    for (let s = 0; s < N; s++)
    {
        const f = new Fight({
            arena, depth: 3 + s % 6, kind, clock: (3 + s % 6) * 75, seed: 9000 + (s * 3 + 1) * 7919,
            build: { panes: [], roundels: {}, tempers: [], tool: s % 2 ? 'shardcast' : 'embers', lens: 'clear', counters: {} },
            carry: { integrity: 100000, maxIntegrity: 100000, ardor: 30 }
        });
        const mem = {};
        const was = new Map(); const orbs = new Map();
        while (!f.over && f.time < LIMIT)
        {
            f.step(STEP, botInput(f, mem));
            for (const e of f.enemies)
            {
                if (e.type === 'leadspout' && !was.has(e.id)) { spouts++; if (f.blocked(e.x, e.y, 0)) { off++; } }
                // An attack starts with a wind-up, or for the Acolyte with an orb (its timer jumps back up).
                const orb = e.type === 'acolyte' && e.orbT > (orbs.get(e.id) ?? 9);
                if (orb || (STARTS.includes(e.state) && was.get(e.id) !== e.state)) { attacks++; if (!onScreen(f, e)) { unseen++; } }
                was.set(e.id, e.state); orbs.set(e.id, e.orbT);
            }
        }
        if (!f.over) { unfinished++; }
        // How long the fight went on after the last wave was due.
        waits.push(f.time - Math.max(...f.schedule.map(w => w.t)));
        taken += f.stats.damageTaken;
    }
    waits.sort((a, b) => a - b);
    const at = (q) => waits[Math.floor((N - 1) * q)].toFixed(0);
    console.log(`${arena.padEnd(12)} ${`${unfinished} of ${N}`.padStart(10)}  ${`${at(0.5)}, ${at(0.9)}`.padStart(26)}  ${(taken / N).toFixed(1).padStart(12)}  ${`${off} of ${spouts}`.padStart(16)}  ${String(attacks).padStart(7)}  ${`${unseen} (${(100 * unseen / (attacks || 1)).toFixed(0)}%)`.padStart(15)}`);
}
