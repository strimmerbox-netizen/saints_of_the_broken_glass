// The Side Chapel mirror experiment: npm run refraction -- [seeds]
// Plays the same seeds with mirrors on and off, and with glass bending the beam or not, for each
// fighting style. Prints the measures and the five answers of the Phase 2 spec's decision rule.
// The same seeds always give the same output, however the work is split between threads.
import { Worker, isMainThread, parentPort, workerData } from 'node:worker_threads';
import { availableParallelism } from 'node:os';
import { Fight, STEP } from '../src/sim/fight.js';
import { FIGHT_STYLES, botInput } from '../src/sim/bot.js';
import { traceBeam } from '../src/beam.js';
import { makeRng } from '../src/rng.js';

const STYLES = Object.keys(FIGHT_STYLES);
const VERSIONS = [ { mirrors: false, straight: false }, { mirrors: true, straight: false }, { mirrors: false, straight: true }, { mirrors: true, straight: true } ];
const KINDS = [ 'normal', 'crowd' ];
const LIMIT = 200;
const CROWD = [ 'hollow', 'hollow', 'hollow', 'hollow', 'hollow', 'hollow', 'censer', 'censer', 'effigy', 'wraith' ];
const FIELDS = [ 'time', 'dealt', 'hits', 'reflected', 'mirrored', 'bent', 'both', 'length', 'done', 'taken', 'noShot', 'samples', 'lineUp', 'mirrorShots' ];

const depthOf = (seed) => 3 + seed % 5;

export function makeFight (kind, seed, version)
{
    const depth = kind === 'crowd' ? 5 : depthOf(seed);
    const f = new Fight({
        arena: 'painted', depth, kind: 'fight', clock: depth * 75, seed: 9000 + seed * 7919, ...version,
        build: { panes: [], roundels: {}, tempers: [], tool: seed % 2 ? 'shardcast' : 'embers', lens: 'clear', counters: {} },
        carry: { integrity: 1e6, maxIntegrity: 1e6, ardor: 30 }
    });
    if (kind === 'crowd')
    {
        // Everyone is there from the start, in the same places in all four versions.
        f.schedule = [];
        const rng = makeRng(seed * 7919 + 1);
        const clear = new Fight({ ...f.opts, mirrors: true });
        for (const type of CROWD)
        {
            let x; let y;
            do { x = rng.range(60, f.W - 60); y = rng.range(60, f.H - 60); }
            while (clear.blocked(x, y, 30) || Math.hypot(x - f.player.x, y - f.player.y) < 200);
            f.spawn(type, x, y);
        }
    }
    return f;
}

function play (kind, seed, version, style)
{
    const f = makeFight(kind, seed, version);
    const mem = {};
    let next = 0; let noShot = 0; let samples = 0; let lineUp = 0;
    while (!f.over && f.time < LIMIT)
    {
        const input = botInput(f, mem, style);
        const x = f.player.x; const y = f.player.y;
        f.step(STEP, input);
        if (mem.planner && mem.planner.moving) { lineUp += Math.hypot(f.player.x - x, f.player.y - y); }
        if (f.time < next) { continue; }
        next = f.time + 0.25;
        const world = f.beamWorld();
        if (!world.enemies.length) { continue; }
        samples++;
        const p = f.player;
        if (!world.enemies.some(e => traceBeam(world, p.x, p.y, Math.atan2(e.y - p.y, e.x - p.x), f.beamRules).hits.some(h => h.id === e.id))) { noShot++; }
    }
    const c = f.tally;
    return [ c.time, c.dealt, c.hits, c.reflected, c.mirrored, c.bent, c.both, f.time, f.over ? 1 : 0, f.stats.damageTaken, noShot, samples, lineUp, mem.planner ? mem.planner.mirrorShots : 0 ];
}

if (!isMainThread && workerData.refraction)
{
    parentPort.on('message', (seed) =>
    {
        const out = [];
        for (const kind of KINDS) { for (const style of STYLES) { for (const v of VERSIONS) { out.push(play(kind, seed, v, style)); } } }
        parentPort.postMessage({ seed, out });
    });
}

async function playAll (N)
{
    const rows = new Array(N);
    let next = 0;
    await Promise.all(Array.from({ length: Math.min(N, availableParallelism()) }, () => new Promise((done, fail) =>
    {
        const w = new Worker(new URL(import.meta.url), { workerData: { refraction: true } });
        const give = () => { if (next < N) { w.postMessage(next++); } else { w.terminate(); done(); } };
        w.on('message', (m) => { rows[m.seed] = m.out; give(); });
        w.on('error', fail);
        give();
    })));
    return rows;
}

if (isMainThread && process.argv[1] && import.meta.url.endsWith(process.argv[1].split('/').pop()))
{
    const N = Number(process.argv[2] || 300);
    const rows = await playAll(N);
    const at = (kind, style, v) => (KINDS.indexOf(kind) * STYLES.length + STYLES.indexOf(style)) * VERSIONS.length + v;
    const F = Object.fromEntries(FIELDS.map((k, i) => [ k, i ]));
    const all = [ ...rows.keys() ];

    // A total over a set of seeds, and the ratio of two totals.
    const sum = (set, run, field) => { let t = 0; for (const s of set) { t += rows[s][run][F[field]]; } return t; };
    const per = (a, b) => (set, run) => sum(set, run, a) / (sum(set, run, b) || 1);
    const dps = per('dealt', 'time');

    // 95% range from drawing the seeds again 2,000 times. Every version is compared on the same seeds.
    function range (fn, set = all)
    {
        const rng = makeRng(20261222);
        const out = [];
        for (let i = 0; i < 2000; i++) { out.push(fn(set.map(() => set[Math.floor(rng.next() * set.length)]))); }
        out.sort((a, b) => a - b);
        return { v: fn(set), lo: out[50], hi: out[1949] };
    }
    const pct = (x) => `${(100 * x).toFixed(1)}%`;
    const show = (r) => `${pct(r.v)} (${pct(r.lo)} to ${pct(r.hi)})`;
    const NAMES = [ 'off, bends', 'on, bends', 'off, straight', 'on, straight' ];

    for (const kind of KINDS)
    {
        console.log(`\n${kind === 'normal' ? 'Normal fights, depths 3 to 7' : 'Fixed crowd of 10'}, ${N} seeds`);
        console.log('style       mirrors, beam   damage/s  hit at once  after: reflection  mirror  bend  both   clear s  done  taken  no shot  lined up  mirror shots  again');
        for (const style of STYLES)
        {
            for (let v = 0; v < 4; v++)
            {
                const r = at(kind, style, v);
                const share = (k) => pct(per(k, 'dealt')(all, r)).padStart(6);
                const used = all.filter(s => rows[s][r][F.mirrorShots] >= 1);
                const again = used.filter(s => rows[s][r][F.mirrorShots] >= 2).length;
                console.log(`${style.padEnd(11)} ${NAMES[v].padEnd(14)} ${dps(all, r).toFixed(1).padStart(9)}  ${per('hits', 'time')(all, r).toFixed(2).padStart(11)}  ${share('reflected').padStart(17)}  ${share('mirrored')}  ${share('bent')} ${share('both')}  ${(sum(all, r, 'length') / N).toFixed(1).padStart(7)}  ${pct(sum(all, r, 'done') / N).padStart(6)}  ${(sum(all, r, 'taken') / N).toFixed(1).padStart(5)}  ${pct(per('noShot', 'samples')(all, r)).padStart(6)}  ${(sum(all, r, 'lineUp') / N).toFixed(0).padStart(7)}  ${(sum(all, r, 'mirrorShots') / N).toFixed(1).padStart(7)}  ${used.length ? pct(again / used.length).padStart(6) : '     -'}`);
            }
        }
    }

    const lead = (kind, style, v) => (set) => dps(set, at(kind, style, v)) / dps(set, at(kind, 'nearest', v)) - 1;
    const growth = (kind, style) => (set) => lead(kind, style, 1)(set) - lead(kind, style, 0)(set);
    const bend = (kind, m) => (set) => dps(set, at(kind, 'geometric', m)) / dps(set, at(kind, 'geometric', m + 2)) - 1;
    const change = (kind, fn) => (set) => fn(set, at(kind, 'nearest', 1)) / fn(set, at(kind, 'nearest', 0)) - 1;
    const share = (kind, style) => per('mirrored', 'dealt')(all, at(kind, style, 1));
    const yes = (ok) => ok ? 'YES' : 'NO ';

    for (const kind of KINDS)
    {
        console.log(`\nThe five answers, ${kind === 'normal' ? 'normal fights' : 'fixed crowd'}`);
        const g = range(growth(kind, 'geometric'));
        const im = range(growth(kind, 'imperfect'));
        const kept = growth(kind, 'imperfect')(all) / g.v;
        const on = range(bend(kind, 1)); const off = range(bend(kind, 0));
        const more = range((set) => bend(kind, 1)(set) - bend(kind, 0)(set));
        const taken = range(change(kind, (set, r) => sum(set, r, 'taken')));
        const none = range(change(kind, per('noShot', 'samples')));
        const a = share(kind, 'geometric'); const b = share(kind, 'nearest');
        console.log(`${yes(g.v >= 0.1 && g.lo > 0)} Mirrors reward planning: the geometric bot's lead over nearest grows by ${show(g)}. Needs 10% and a range above 0.`);
        console.log(`${yes(g.v > 0 && kept >= 0.5)} People can reach the benefit: the imperfect bot's lead grows by ${show(im)}, ${g.v > 0 ? `${pct(kept)} of that gain. Needs half.` : 'but there is no gain to keep.'}`);
        console.log(`${yes(a >= 0.1 && b < a / 2)} Mirrors are used on purpose: ${pct(a)} of geometric's damage comes after a mirror, ${pct(b)} of nearest's. Needs 10%, and nearest under half of it.`);
        console.log(`${yes(on.v >= 0.1 && more.v > 0)} Mirrors make bending worth more: bends beat the straight beam by ${show(on)} with mirrors and ${show(off)} without; difference ${show(more)}. Needs 10%, and more than without.`);
        console.log(`${yes(taken.v <= 0.1 && none.v <= 0.1)} Mirrors do no harm: for nearest, damage taken changes by ${show(taken)} and time with no clear shot by ${show(none)}. Neither may rise over 10%.`);
    }

    console.log('\nNormal fights by depth: how much the geometric bot\'s lead grows with mirrors, and its share of damage after a mirror');
    for (let d = 3; d <= 7; d++)
    {
        const set = all.filter(s => depthOf(s) === d);
        if (set.length) { console.log(`depth ${d}  ${show(range(growth('normal', 'geometric'), set))}  ${pct(per('mirrored', 'dealt')(set, at('normal', 'geometric', 1)))}`); }
    }
    console.log('\nLead of each style over nearest, in damage per second of beam, mirrors off then on');
    for (const kind of KINDS) { for (const st of STYLES.slice(1)) { console.log(`${kind.padEnd(7)} ${st.padEnd(11)} ${show(range(lead(kind, st, 0)))}   ${show(range(lead(kind, st, 1)))}`); } }
}
