// Balance bots: node scripts/sim.mjs [runsPerCell]
// Plays simulated Act 1 runs for each tool and strategy and flags outliers (doc: "Prototype plan").
import { playRun } from '../src/sim/bot.js';
import { PANES, ROUNDELS, TEMPERS } from '../src/sim/data.js';

const N = Number(process.argv[2] || 20);
const tools = [ 'shardcast', 'embers' ];
const strategies = [ 'random', 'greedy', 'aurel', 'cendre', 'defensive', 'noUpgrade' ];
const all = [];
const t0 = Date.now();
console.log(`${N} runs per tool and strategy\n`);
console.log('tool        strategy   win%  avg depth  avg min  tool dmg%  top killers');
for (const tool of tools)
{
    for (const st of strategies)
    {
        const logs = [];
        for (let i = 0; i < N; i++) { const l = playRun(1000 + i * 7919, tool, st); l.tool = tool; l.st = st; logs.push(l); all.push(l); }
        const win = logs.filter(l => l.won).length / N;
        const depth = avg(logs.map(l => l.depth));
        const mins = avg(logs.map(l => l.time / 60));
        const share = avg(logs.map(l => l.toolShare));
        const killers = count(logs.filter(l => !l.won).map(l => l.lastHitBy)).slice(0, 2).map(([ k, v ]) => `${k} ${v}`).join(', ');
        console.log(`${tool.padEnd(11)} ${st.padEnd(10)} ${pct(win).padStart(4)}  ${depth.toFixed(1).padStart(9)}  ${mins.toFixed(1).padStart(7)}  ${pct(share).padStart(9)}  ${killers}`);
    }
}

// Per piece: how often it was held at the end, and the win rate with versus without it.
const upg = all.filter(l => l.st !== 'noUpgrade');
const base = upg.filter(l => l.won).length / upg.length;
console.log(`\nAll upgrading runs: win ${pct(base)}  (${upg.length} runs)`);
console.log('\npiece                     held%  win% with  win% without  flag');
const pieces = [ ...Object.keys(PANES).map(id => [ id, PANES[id].name ]), ...Object.keys(ROUNDELS).map(id => [ 'r:' + id, ROUNDELS[id].name ]),
    ...Object.values(TEMPERS).flat().map(t => [ 't:' + t.id, 'Temper: ' + t.name ]) ];
for (const [ id, name ] of pieces)
{
    const has = (l) => id.startsWith('r:') ? (l.roundels[id.slice(2)] || 0) > 0 : l.held.has(id);
    const w = upg.filter(has);
    const wo = upg.filter(l => !has(l));
    const ww = w.length ? w.filter(l => l.won).length / w.length : NaN;
    const wwo = wo.length ? wo.filter(l => l.won).length / wo.length : NaN;
    let flag = '';
    if (w.length < upg.length * 0.03) { flag = 'rarely held'; }
    else if (ww - wwo > 0.2) { flag = 'STRONG'; }
    else if (wwo - ww > 0.2) { flag = 'WEAK'; }
    console.log(`${name.padEnd(25)} ${pct(w.length / upg.length).padStart(5)}  ${pct(ww).padStart(9)}  ${pct(wwo).padStart(12)}  ${flag}`);
}
const toolHeavy = all.filter(l => l.toolShare > 0.35).length;
console.log(`\nRuns where the tool dealt over 35% of damage: ${toolHeavy} of ${all.length}`);
console.log(`Done in ${((Date.now() - t0) / 1000).toFixed(1)} s`);

function avg (a) { return a.reduce((x, y) => x + y, 0) / (a.length || 1); }
function pct (v) { return Number.isNaN(v) ? '  -' : Math.round(v * 100) + '%'; }
function count (a) { const m = {}; for (const x of a) { m[x] = (m[x] || 0) + 1; } return Object.entries(m).sort((x, y) => y[1] - x[1]); }
