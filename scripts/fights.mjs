// Single-fight bot report: npm run fights -- [fights per room] [rooms] [bot seconds limit]
// Plays the nearest bot through seeded fights in the painted rooms and prints pacing and damage.
// The seeds never change, so running it on two versions of the code compares like with like.
import { Fight, STEP } from '../src/sim/fight.js';
import { botInput } from '../src/sim/bot.js';

const N = Number(process.argv[2] || 100);
const rooms = (process.argv[3] || 'painted,paintedNave').split(',');
const LIMIT = Number(process.argv[4] || 200);

console.log(`${N} fights per room, stopped after ${LIMIT} s\n`);
console.log('room         unfinished  last enemy s (median, p90)  damage taken  spout windups  spouts off floor');
for (const arena of rooms)
{
    const waits = [];
    let unfinished = 0; let taken = 0; let spits = 0; let off = 0; let spouts = 0;
    for (let s = 0; s < N; s++)
    {
        const f = new Fight({
            arena, depth: 3 + s % 6, kind: 'fight', clock: (3 + s % 6) * 75, seed: 9000 + (s * 3 + 1) * 7919,
            build: { panes: [], roundels: {}, tempers: [], tool: s % 2 ? 'shardcast' : 'embers', lens: 'clear', counters: {} },
            carry: { integrity: 100000, maxIntegrity: 100000, ardor: 30 }
        });
        const mem = {};
        const was = new Map();
        while (!f.over && f.time < LIMIT)
        {
            f.step(STEP, botInput(f, mem));
            for (const e of f.enemies)
            {
                if (e.type !== 'leadspout') { continue; }
                if (!was.has(e.id)) { spouts++; if (f.blocked(e.x, e.y, 0)) { off++; } }
                if (e.state === 'windup' && was.get(e.id) !== 'windup') { spits++; }
                was.set(e.id, e.state);
            }
        }
        if (!f.over) { unfinished++; }
        // How long the fight went on after the last wave was due.
        waits.push(f.time - Math.max(...f.schedule.map(w => w.t)));
        taken += f.stats.damageTaken;
    }
    waits.sort((a, b) => a - b);
    const at = (q) => waits[Math.floor((N - 1) * q)].toFixed(0);
    console.log(`${arena.padEnd(12)} ${`${unfinished} of ${N}`.padStart(10)}  ${`${at(0.5)}, ${at(0.9)}`.padStart(26)}  ${(taken / N).toFixed(1).padStart(12)}  ${String(spits).padStart(13)}  ${`${off} of ${spouts}`.padStart(16)}`);
}
