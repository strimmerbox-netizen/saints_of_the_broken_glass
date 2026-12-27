// Simple bots for balance testing (doc: "Prototype plan and balance testing").
// A fight bot turns the fight state into input; a strategy makes the run choices.
import { LIGHT, PANES, ROUNDELS } from './data.js';
import * as R from './run.js';
import { Fight } from './fight.js';
import { traceBeam } from '../beam.js';
import { planShot, shaky } from './planner.js';

// How a bot fights, chosen separately from how it picks upgrades (STRATEGIES).
// low, full: it goes to a shaft of light below `low` Ardor and leaves at `full`. space: how close,
// past an enemy's own radius, it lets one come. plan: it looks for the best shot (planner.js)
// instead of aiming at the nearest enemy. delay: how many seconds late it acts on a plan. error: how many
// degrees off its aim is, on average.
export const FIGHT_STYLES = {
    nearest: { low: 18, full: 85, space: 90 },
    geometric: { low: 18, full: 85, space: 90, plan: true },
    imperfect: { low: 18, full: 85, space: 90, plan: true, delay: 0.25, error: 4 },
    aggressive: { low: 4, full: 60, space: 40, plan: true }
};

// Fight bot: charge in shafts, kite the crowd, beam the best target, dash through danger.
export function botInput (f, mem, style = 'nearest')
{
    const S = FIGHT_STYLES[style];
    const p = f.player;
    const live = f.enemies.filter(e => !e.dead && e.spawnT <= 0);
    let mx = 0;
    let my = 0;
    let target = null;
    let bd = Infinity;
    for (const e of live)
    {
        const d = Math.hypot(e.x - p.x, e.y - p.y) - (e.boss ? 200 : 0) + (e.type === 'wraith' || e.elite ? -120 : 0);
        if (d < bd) { bd = d; target = e; }
    }

    // Light: refill in a shaft when low, unless a crowd is sitting in it.
    let shaft = null;
    let sdist = Infinity;
    for (const sh of f.shafts)
    {
        if (sh.dousedT > 0 || (sh.lens && p.integrity < 60)) { continue; }
        const d = Math.hypot(sh.x + sh.w / 2 - p.x, sh.y + sh.h / 2 - p.y) + (sh.lens ? 150 : 0);
        if (d < sdist) { sdist = d; shaft = sh; }
    }
    const needLight = p.ardor < S.low || (mem.charging && p.ardor < S.full);
    mem.charging = needLight;
    if (needLight && shaft)
    {
        const sx = shaft.x + shaft.w / 2 - p.x;
        const sy = shaft.y + shaft.h / 2 - p.y;
        const sd = Math.hypot(sx, sy);
        if (sd > 12) { mx += sx / sd; my += sy / sd; }
    }

    // Kite: push away from close enemies, harder from the dangerous ones.
    let danger = false;
    for (const e of live)
    {
        const dx = p.x - e.x;
        const dy = p.y - e.y;
        const d = Math.hypot(dx, dy) || 1;
        const reach = e.boss ? 0 : e.r + S.space;
        if (d < reach) { const k = (reach - d) / reach * (e.state === 'windup' ? 2.5 : 1.2); mx += dx / d * k; my += dy / d * k; }
        if ((e.state === 'windup' && d < 90) || (e.state === 'charge' && d < 140)) { danger = true; }
    }
    for (const z of f.zones)
    {
        if (z.kind === 'thorns') { continue; }
        const dx = p.x - z.x;
        const dy = p.y - z.y;
        const d = Math.hypot(dx, dy) || 1;
        if (d < z.r + 40) { mx += dx / d * 1.5; my += dy / d * 1.5; }
    }
    for (const h of f.hostile)
    {
        const hx = h.kind === 'glob' ? h.tx : h.x;
        const hy = h.kind === 'glob' ? h.ty : h.y;
        const d = Math.hypot(p.x - hx, p.y - hy);
        const lim = h.kind === 'glob' ? h.r + 30 : 60;
        if (d < lim) { mx += (p.x - hx) / (d || 1) * 2; my += (p.y - hy) / (d || 1) * 2; if (h.kind === 'orb' && d < 40) { danger = true; } if (h.kind === 'glob' && h.t > h.total - 0.2) { danger = true; } }
    }
    for (const w of f.waves)
    {
        const d = Math.hypot(p.x - w.x, p.y - w.y);
        const gap = d - w.r;
        if (gap > 0 && gap < 50 + w.speed * 0.08) { danger = true; mem.through = { x: w.x, y: w.y, t: f.time }; }
    }
    for (const e of live)
    {
        if (!e.ropes) { continue; }
        for (const a of e.ropes)
        {
            const ex = Math.cos(a);
            const ey = Math.sin(a);
            const along = (p.x - e.x) * ex + (p.y - e.y) * ey;
            const off = (p.x - e.x) * ey - (p.y - e.y) * ex;
            if (along > 0 && along < 640 && Math.abs(off) < 26) { danger = true; mem.cross = { x: -ey * Math.sign(off || 1), y: ex * Math.sign(off || 1), t: f.time }; }
            if (along > 0 && along < 640 && Math.abs(off) < 70) { const k = (70 - Math.abs(off)) / 70 * 3 * Math.sign(off || 1); mx += ey * k; my -= ex * k; }
        }
    }
    // Drift back toward the middle so the bot doesn't pin itself in a corner.
    if (!mem.unseen || mem.unseen < 1.5) { mx += (f.W / 2 - p.x) / 900; my += (f.H / 2 + 20 - p.y) / 700; }
    // Aim at the nearest enemy the beam can actually reach; walk toward one if none.
    let aim = p.aim;
    let beam = false;
    const sorted = live.slice().sort((a, b) => Math.hypot(a.x - p.x, a.y - p.y) - Math.hypot(b.x - p.x, b.y - p.y));
    if (target && (target.elite || target.type === 'wraith' || target.boss)) { sorted.unshift(target); }
    const world = f.beamWorld();
    let seen = null;
    const shot = S.plan && !f.lighthouse ? planShot(f, mem, S) : null;
    if (shot) { seen = shot.first; aim = shot.aim; }
    else for (const e of sorted.slice(0, 6))
    {
        const a = Math.atan2(e.y - p.y, e.x - p.x);
        const tr = traceBeam(world, p.x, p.y, a, f.beamRules);
        if (tr.hits.some(h => h.id === e.id)) { seen = e; aim = a; break; }
    }
    mem.unseen = seen ? 0 : (mem.unseen || 0) + 1 / 60;
    if (shot)
    {
        beam = !needLight;
        if (!needLight && shot.go) { mx += shot.go.x; my += shot.go.y; }
    }
    else if (seen)
    {
        const d = Math.hypot(seen.x - p.x, seen.y - p.y) || 1;
        beam = !needLight && d < 700;
        // The Lighthouse only reaches a little way: close in, and swing when something is inside that.
        if (f.lighthouse) { beam = !needLight && d < 215; if (d > 150 && !needLight) { mx += (seen.x - p.x) / d * 1.5; my += (seen.y - p.y) / d * 1.5; } }
        // In a big room the nearest enemy can be out of range: close in.
        if (d >= 700 && !needLight) { mx += (seen.x - p.x) / d; my += (seen.y - p.y) / d; }
    }
    else if (sorted.length && !needLight)
    {
        const e = sorted[0];
        const d = Math.hypot(e.x - p.x, e.y - p.y) || 1;
        aim = Math.atan2(e.y - p.y, e.x - p.x);
        if (e.type === 'effigy' && d < 260)
        {
            // Flank the shield: circle around it.
            const side = (mem.side = mem.side || 1);
            mx += -(e.y - p.y) / d * side; my += (e.x - p.x) / d * side;
        }
        else if (mem.unseen > 3)
        {
            // Walls in the way for a while: go to a spot the beam can reach it from.
            if (!mem.spot || mem.spot.id !== e.id || f.time > mem.spot.t)
            {
                let best = null;
                for (let i = 0; i < 40; i++)
                {
                    const x = 60 + ((i * 7919 + Math.floor(f.time * 13)) % 997) / 997 * (f.W - 120);
                    const y = 60 + ((i * 104729 + Math.floor(f.time * 7)) % 991) / 991 * (f.H - 120);
                    if (f.blocked(x, y, 20)) { continue; }
                    const tr = traceBeam(world, x, y, Math.atan2(e.y - y, e.x - x), f.beamRules);
                    if (!tr.hits.some(h => h.id === e.id)) { continue; }
                    const c = Math.hypot(x - p.x, y - p.y);
                    if (!best || c < best.c) { best = { x, y, c }; }
                }
                mem.spot = { id: e.id, t: f.time + 2, x: best ? best.x : e.x, y: best ? best.y : e.y };
            }
            const sx = mem.spot.x - p.x; const sy = mem.spot.y - p.y; const sd = Math.hypot(sx, sy) || 1;
            mx += sx / sd * 2; my += sy / sd * 2;
        }
        else if (d > 160) { const k = mem.unseen > 1.5 ? 2 : 0.8; mx += (e.x - p.x) / d * k; my += (e.y - p.y) / d * k; }
    }
    // Stuck: it has wanted to move for a while and hardly has (wedged between a pillar and a heap,
    // say). Walk sideways for a moment, the other way each time, then try again.
    if (!mem.track || f.time - mem.track.t > 1.5)
    {
        const moved = mem.track ? Math.hypot(p.x - mem.track.x, p.y - mem.track.y) : Infinity;
        if (moved < 25 && mem.track.want > 0.6)
        {
            mem.unstickSide = -(mem.unstickSide || -1);
            const a = Math.atan2(my, mx) + 1.9 * mem.unstickSide;
            mem.unstick = { x: Math.cos(a), y: Math.sin(a), t: f.time + 1 };
        }
        mem.track = { x: p.x, y: p.y, t: f.time, want: 0, n: 0 };
    }
    mem.track.n++;
    mem.track.want += (Math.min(1, Math.hypot(mx, my)) - mem.track.want) / mem.track.n;
    if (mem.unstick && f.time < mem.unstick.t) { mx = mem.unstick.x; my = mem.unstick.y; }
    [ mx, my ] = f.steer(p, mx, my);
    const ml = Math.hypot(mx, my);
    if (ml > 1) { mx /= ml; my /= ml; }
    const close = live.filter(e => Math.hypot(e.x - p.x, e.y - p.y) < 110).length;
    const flare = p.flareCd <= 0 && (close >= 5 || (danger && p.ardor > 30));
    let dash = danger && p.dashCd <= 0;
    if (dash && mem.through && mem.through.t === f.time)
    {
        // Dash through the ring, toward its center.
        const dx = mem.through.x - p.x;
        const dy = mem.through.y - p.y;
        const d = Math.hypot(dx, dy) || 1;
        mx = dx / d; my = dy / d;
    }
    else if (dash && mem.cross && mem.cross.t === f.time) { mx = mem.cross.x; my = mem.cross.y; }
    // The tool is pressed: shards when something is in reach, a fire where the crowd is.
    let tool = false;
    if (p.toolT <= 0 && sorted.length)
    {
        const d0 = Math.hypot(sorted[0].x - p.x, sorted[0].y - p.y);
        tool = f.build.tool === 'embers' ? (close >= 2 || (needLight && d0 < 300)) : d0 < 450;
    }
    // With an empty gauge the beam is dim but still worth holding while walking to the light.
    if (needLight && seen && Math.hypot(seen.x - p.x, seen.y - p.y) < 400 && !f.inShaft(p.x, p.y)) { beam = true; }
    // The Shutter: hold until it is full (or the light runs out) and something is lined up, then let go.
    if (f.shutter && p.filling) { const ready = p.fill >= 1 || (p.ardor <= 0 && !p.fillDim); beam = !ready || (!seen && p.beamHeld < 2); }
    if (S.error) { aim = shaky(f, mem, aim, S); }
    if (f.planted)
    {
        // His beam runs through the Standing Lens, so he walks to the far side of it from the nearest enemy, and takes it back when nothing gets lit.
        const q = f.planted;
        const lit = (f.beamTrace ? f.beamTrace.hits.length : 0) > 0;
        mem.lensLost = lit ? 0 : (mem.lensLost || 0) + 1 / 60;
        const e = sorted[0];
        if (e && !danger)
        {
            const d = Math.hypot(q.x - e.x, q.y - e.y) || 1;
            const gx = q.x + (q.x - e.x) / d * 220 - p.x, gy = q.y + (q.y - e.y) / d * 220 - p.y;
            const g = Math.max(20, Math.hypot(gx, gy));
            [ mx, my ] = f.steer(p, gx / g, gy / g);
        }
        return { mx, my, aim, beam: mem.lensLost < 0.7 && !needLight, dash, flare, tool };
    }
    mem.lensLost = 0;
    return { mx, my, aim, beam, dash, flare, tool };
}

export function playFight (fight, maxTime = 400, style = 'nearest')
{
    const mem = {};
    const dt = 1 / 60;
    while (!fight.over && fight.time < maxTime) { fight.step(dt, botInput(fight, mem, style)); }
    if (!fight.over) { fight.over = 'shattered'; fight.stats.lastHitBy = 'timeout'; }
}

// ---------------------------------------------------------------------- run strategies

const SCORE = {
    // greedy: value raw damage pieces
    greedy: (id) => ({ heraldsGilt: 3, prismPride: 4, bronzePeal: 3, sunburst: 2, greatBell: 3, gildedPride: 3, carillon: 2 }[id] || 1),
    random: () => 1
};

export const STRATEGIES = {
    random: { door: (opts, rng) => rng.pick(opts), pane: (o, rng) => rng.pick(o), roundel: (o, rng) => rng.pick(o) },
    greedy: { door: (opts, rng) => rng.pick(opts), pane: (o, rng) => best(o, SCORE.greedy, rng), roundel: (o, rng) => rng.pick(o) },
    aurel: { saint: 'aurel', pane: (o, rng) => rng.pick(o), roundel: (o, rng) => rng.pick(o) },
    cendre: { saint: 'cendre', pane: (o, rng) => rng.pick(o), roundel: (o, rng) => rng.pick(o) },
    defensive: { door: (opts, rng) => rng.pick(opts), pane: (o, rng) => best(o, (id) => ({ deafEar: 4, traceryHalo: 4, proclamation: 2, bellRope: 2 }[id] || 1), rng), roundel: (o) => o.includes('candle') ? 'candle' : o[0], heals: true },
    noUpgrade: { door: (opts, rng) => rng.pick(opts), skip: true }
};

function best (opts, score, rng)
{
    let top = -1;
    let pick = opts[0];
    for (const o of opts) { const s = score(o) + rng.next() * 0.5; if (s > top) { top = s; pick = o; } }
    return pick;
}

const TYPE_PREF = { fight: 3, elite: 1, shop: 2, rest: 2, event: 1, boss: 9 };

export function playRun (seed, tool, strategyName, lens = 'clear', style = 'nearest')
{
    const S = STRATEGIES[strategyName];
    const run = R.newRun(seed, tool, lens);
    const rng = R.rngFor(run, 'bot', strategyName);
    const log = { held: new Set(), roundels: {}, toolShare: 0, depth: 0 };
    while (!run.result)
    {
        const opts = R.reachable(run);
        const nodes = opts.map(i => ({ i, nd: run.map[run.row + 1][i] }));
        let pick;
        if (S.saint)
        {
            const want = nodes.find(n => n.nd.reward === S.saint);
            pick = want || nodes.find(n => n.nd.type === 'fight') || nodes[0];
        }
        else
        {
            const lowHp = run.integrity < run.maxIntegrity * 0.45;
            nodes.sort((a, b) => score(b.nd, lowHp) - score(a.nd, lowHp) + rng.next() - 0.5);
            pick = nodes[0];
        }
        const nd = R.enter(run, pick.i);
        log.depth = run.row + 1;
        if (nd.type === 'fight' || nd.type === 'elite' || nd.type === 'boss')
        {
            const fight = new Fight({ bendBonus: LIGHT.bendBonus, ...R.fightOptions(run) });
            playFight(fight, 400, style);
            const reward = R.finishFight(run, fight);
            if (reward && !S.skip)
            {
                if (reward.type === 'pane') { R.takePane(run, S.pane(reward.options, rng)); }
                else { R.takeRoundel(run, S.roundel(reward.options, rng)); }
            }
        }
        else if (nd.type === 'shop')
        {
            for (const item of R.shopStock(run))
            {
                if (S.skip && item.kind === 'roundel') { continue; }
                if (item.kind === 'repair' && run.integrity > run.maxIntegrity - 20) { continue; }
                R.buy(run, item);
            }
        }
        else if (nd.type === 'rest')
        {
            const o = R.restOptions(run);
            const temper = o.find(x => x.kind === 'temper');
            R.rest(run, (run.integrity < run.maxIntegrity * 0.6 || S.skip || !temper) ? o[0] : temper);
        }
        else if (nd.type === 'event')
        {
            const ev = R.eventFor(run);
            const i = run.integrity < 40 ? (ev.id === 'votive' ? 0 : 1) : rng.int(0, ev.options.length - 1);
            if (!(ev.id === 'reliquary' && run.integrity < 30 && i === 0)) { R.resolveEvent(run, ev, i); }
        }
    }
    for (const id of run.panes) { log.held.add(id); }
    for (const id of run.tempers) { log.held.add('t:' + id); }
    log.roundels = { ...run.roundels };
    const total = Object.values(run.stats.damageBy).reduce((a, b) => a + b, 0) || 1;
    log.toolShare = (run.stats.damageBy.tool || 0) / total;
    log.won = run.result === 'won';
    log.time = run.clock;
    log.lastHitBy = run.lastHitBy;
    log.stats = run.stats;
    return log;

    function score (nd, lowHp)
    {
        let s = TYPE_PREF[nd.type] || 1;
        if (lowHp && (nd.type === 'rest' || nd.type === 'shop')) { s += 3; }
        if (lowHp && nd.type === 'elite') { s -= 3; }
        if (S.heals && nd.type === 'rest') { s += 1; }
        if (nd.type === 'fight' && nd.reward === 'roundel' && !S.skip) { s += 0.3; }
        return s;
    }
}

export { PANES, ROUNDELS };
