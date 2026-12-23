// The bent light experiment: npm run bending -- [seeds] [bonuses] [first seed]
// Plays the same seeds with a straight beam, with bends, and with extra damage after a bend, for each
// fighting style, and prints the four answers of the experiment's decision rule for each bonus.
// A bonus is written 0.5 (after any bend) or 0.25x4 (for each bend, up to 4).
import { Worker, isMainThread, parentPort, workerData } from 'node:worker_threads';
import { availableParallelism } from 'node:os';
import { STEP } from '../src/sim/fight.js';
import { FIGHT_STYLES, botInput } from '../src/sim/bot.js';
import { makeRng } from '../src/rng.js';
import { makeFight } from './refraction.mjs';

const STYLES = Object.keys(FIGHT_STYLES);
const ROOMS = [ 'chapel', 'nave', 'crowd' ];
const NAMES = { chapel: 'Side Chapel fights, depths 3 to 7', nave: 'Nave fights, depths 3 to 7', crowd: 'Fixed crowd of 10' };
const LIMIT = 200;
const FIELDS = [ 'time', 'dealt', 'hits', 'bent', 'length', 'done', 'taken' ];

function play (room, seed, version, style)
{
    const f = makeFight(room === 'crowd' ? 'crowd' : 'normal', seed, room === 'nave' ? { ...version, arena: 'paintedNave' } : version);
    const mem = {};
    while (!f.over && f.time < LIMIT) { f.step(STEP, botInput(f, mem, style)); }
    const c = f.tally;
    return [ c.time, c.dealt, c.hits, c.bent, f.time, f.over ? 1 : 0, f.stats.damageTaken ];
}

if (!isMainThread && workerData.bending)
{
    parentPort.on('message', (seed) =>
    {
        const out = [];
        for (const room of ROOMS) { for (const style of STYLES) { for (const v of workerData.bending) { out.push(play(room, seed, v, style)); } } }
        parentPort.postMessage({ seed, out });
    });
}

if (isMainThread && process.argv[1] && import.meta.url.endsWith(process.argv[1].split('/').pop()))
{
    const N = Number(process.argv[2] || 200);
    const bonuses = (process.argv[3] || '0.5').split(',').map(s => { const [ b, m ] = s.split('x').map(Number); return { name: s, bendBonus: b, bendMax: m || 1 }; });
    const first = Number(process.argv[4] || 0);
    const versions = [ { name: 'straight', straight: true }, { name: 'bends' }, ...bonuses ];
    const rows = new Array(N);
    let next = 0;
    await Promise.all(Array.from({ length: Math.min(N, availableParallelism()) }, () => new Promise((done, fail) =>
    {
        const w = new Worker(new URL(import.meta.url), { workerData: { bending: versions } });
        const give = () => { if (next < N) { w.postMessage(first + next++); } else { w.terminate(); done(); } };
        w.on('message', (m) => { rows[m.seed - first] = m.out; give(); });
        w.on('error', fail);
        give();
    })));

    const all = [ ...rows.keys() ];
    const at = (room, style, v) => (ROOMS.indexOf(room) * STYLES.length + STYLES.indexOf(style)) * versions.length + v;
    const sum = (set, run, field) => { const i = FIELDS.indexOf(field); let t = 0; for (const s of set) { t += rows[s][run][i]; } return t; };
    const per = (a, b) => (set, run) => sum(set, run, a) / (sum(set, run, b) || 1);
    const dps = per('dealt', 'time');
    // 95% range from drawing the seeds again 2,000 times.
    function range (fn)
    {
        const rng = makeRng(20261223);
        const out = [];
        for (let i = 0; i < 2000; i++) { out.push(fn(all.map(() => all[Math.floor(rng.next() * all.length)]))); }
        out.sort((a, b) => a - b);
        return { v: fn(all), lo: out[50], hi: out[1949] };
    }
    const pct = (x) => `${(100 * x).toFixed(1)}%`;
    const show = (r) => `${pct(r.v)} (${pct(r.lo)} to ${pct(r.hi)})`;
    const yes = (ok) => ok ? 'YES' : 'NO ';

    for (const room of ROOMS)
    {
        console.log(`\n${NAMES[room]}, ${N} seeds from ${first}`);
        console.log('style       beam        damage/s  hit at once  after a bend  clear s    done  taken');
        for (const style of STYLES) { for (let v = 0; v < versions.length; v++)
        {
            const r = at(room, style, v);
            console.log(`${style.padEnd(11)} ${versions[v].name.padEnd(9)} ${dps(all, r).toFixed(1).padStart(10)}  ${per('hits', 'time')(all, r).toFixed(2).padStart(11)}  ${pct(per('bent', 'dealt')(all, r)).padStart(12)}  ${(sum(all, r, 'length') / N).toFixed(1).padStart(7)}  ${pct(sum(all, r, 'done') / N).padStart(6)}  ${(sum(all, r, 'taken') / N).toFixed(1).padStart(5)}`);
        } }
        const gain = (style, v, from) => (set) => dps(set, at(room, style, v)) / dps(set, at(room, style, from)) - 1;
        const lead = (v) => (set) => dps(set, at(room, 'geometric', v)) / dps(set, at(room, 'nearest', v)) - 1;
        for (let v = 2; v < versions.length; v++)
        {
            const pays = range(gain('geometric', v, 0));
            const plan = range((set) => lead(v)(set) - lead(1)(set));
            const geo = range(gain('geometric', v, 1)); const im = range(gain('imperfect', v, 1)); const near = range(gain('nearest', v, 1));
            console.log(`bonus ${versions[v].name}`);
            console.log(`${yes(pays.v >= 0.1 && pays.lo > 0)} Bending pays: planned shots beat a straight beam by ${show(pays)}. Needs 10%.`);
            console.log(`${yes(plan.v >= 0.05 && plan.lo > 0)} It rewards planning: the lead over nearest grows by ${show(plan)}. Needs 5 points.`);
            console.log(`${yes(geo.v > 0 && im.v >= geo.v / 2)} People can reach it: imperfect aim gains ${show(im)}, planned shots ${show(geo)}. Needs half.`);
            console.log(`${yes(near.v <= 0.1)} Simple play changes little: nearest gains ${show(near)}. At most 10%.`);
        }
    }
}
