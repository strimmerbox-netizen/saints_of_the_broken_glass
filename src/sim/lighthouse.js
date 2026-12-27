// The Lighthouse lens, a test (?lens=lighthouse). While he holds, a short beam swings across a wide arc in front
// of him, then back the other way, again and again. Each swing touches an enemy once. Glass throws it farther.
import { traceBeam } from '../beam.js';
import { LENSES, LIGHT, STATUS } from './data.js';

const S = LENSES.lighthouse;
const HALF = S.arcDeg * Math.PI / 360;
const STEP = 3 * Math.PI / 180;         // a swing is traced at least this finely, so nothing slips between two traces

export const sweepRules = (rules, dim) => dim
    ? { ...rules, maxLen: S.reach * S.dimReach, maxGlassBends: 0, maxTotal: 0, stopAtFirst: true }
    : { ...rules, maxLen: S.reach, bendLen: S.perBend, lenCap: S.most };

// Stands in for the beam's step. f.beamFiring stays true between swings while he holds; f.beamTraces is only filled during one.
export function updateLighthouse (f, dt)
{
    const p = f.player, held = f.inp.beam;
    for (const q of f.sweepTrail) { q.t -= dt; }
    f.sweepTrail = f.sweepTrail.filter(q => q.t > 0);
    f.sweepWait = Math.max(0, f.sweepWait - dt);
    // A swing that has begun is finished, also through a dash or when he lets go.
    if (!f.sweep && held && f.sweepWait <= 0 && p.dashT <= 0) { begin(f, p); }
    if (f.sweep) { swing(f, p, dt); }
    else { f.beamTraces = []; f.beamTrace = null; f.beamDim = false; f.beamBrim = false; }

    const firing = held || !!f.sweep;
    if (firing) { p.beamHeld += dt; }
    else
    {
        if (f.beamFiring && f.has('tollingPulse') && p.beamHeld >= 1 && f.sweepEnd) { f.toll(f.sweepEnd.x, f.sweepEnd.y, 100, 1); }
        p.beamHeld = 0;
        f.gather(dt);
    }
    f.beamFiring = firing;
    // Between swings the lens waits at the end of its arc. It comes back in front of him when he lets go.
    if (!f.sweep) { const to = held ? f.sweepSide * HALF : 0; f.sweepTurn += (to - f.sweepTurn) * (1 - Math.exp(-dt * 14)); }
    if (f.pealTrace) { f.updatePeals(dt, f.pealTrace); if (!f.peals.length) { f.pealTrace = null; } }
    f.fx('hum', { level: firing ? (f.sweep ? 0.35 : 0.15) : 0 });
}

function begin (f, p)
{
    const dim = p.ardor <= 0;
    f.sweep = { t: 0, a: p.aim, from: f.sweepSide, dim, brim: p.ardor >= LIGHT.maxArdor - 0.5, best: new Map(), glass: 0, bent: false, kills: 0, gilt: false, vain: false, peal: f.sweepLog.length % 2 === 0 };
    f.sweepSide = -f.sweepSide;
    if (!dim) { p.ardor = Math.max(0, p.ardor - S.cost); }
    f.fx('sweep', { dim });
}

function swing (f, p, dt)
{
    const L = f.sweep;
    const k0 = L.t / S.time;
    L.t += dt;
    const k1 = Math.min(1, L.t / S.time);
    const n = Math.max(1, Math.ceil((k1 - k0) * 2 * HALF / STEP));
    const world = f.beamWorld(), rules = sweepRules(f.beamRules, L.dim);
    for (let i = 1; i <= n; i++)
    {
        const k = k0 + (k1 - k0) * i / n;
        f.sweepTurn = L.from * HALF * (1 - 2 * k);
        const tr = traceBeam(world, p.x, p.y, L.a + f.sweepTurn, rules);
        const traces = [ tr ];
        if (f.has('heraldsGilt') && !L.dim && !L.gilt && tr.bendPts.length) { L.gilt = true; f.gildRays(traces); }
        for (const t of traces) { for (const h of t.hits) { strike(f, L, h, t.ray); } }
        if (f.has('mirrorOfVanity') && !L.vain && tr.reflectPts.length) { L.vain = true; for (const q of tr.reflectPts) { f.vanity(q); } }
        if (f.has('bronzePeal') && L.peal && !L.dim && k >= 0.5) { L.peal = false; f.peals = [ { d: 0, hit: new Set() } ]; f.pealTrace = tr; }
        f.beamTraces = traces; f.beamTrace = tr;
        f.sweepTrail.push({ pts: tr.points, n: f.sweepLog.length, t: S.glow, dim: L.dim });
    }
    f.beamDim = L.dim; f.beamBrim = L.brim;
    f.sweepEnd = f.beamTrace.points[f.beamTrace.points.length - 1];
    if (!L.dim) { f.tally.time += dt; }
    if (k1 >= 1)
    {
        f.sweepLog.push({ hits: L.best.size, bent: L.bent, dim: L.dim, kills: L.kills });
        f.sweep = null;
        f.sweepWait = S.every - S.time;
    }
}

// Once per swing for each enemy, at the best it got: struck straight and then again by bent light, it takes only the difference.
function strike (f, L, h, ray)
{
    const e = f.enemies.find(q => q.id === h.id);
    if (!e || e.dead) { return; }
    let dmg = S.damage * (L.dim ? LIGHT.dim.dpsMul : 1) * (L.brim ? LIGHT.brim.dpsMul : 1) * (ray ? LIGHT.gildRay.dpsMul : 1) * f.bendMul(h);
    if (f.has('prismPride') && h.bendsBefore >= 2) { dmg *= 2; }
    const had = L.best.get(e.id);
    if (had !== undefined && dmg <= had) { return; }
    L.best.set(e.id, dmg);
    if (h.bendsBefore) { L.bent = true; }
    if (f.has('heraldsGilt') && e.mat === 'glass') { f.glare(e, STATUS.glare.time); }
    const dealt = f.damage(e, dmg - (had || 0), 'beam', h.dx, h.dy, had === undefined ? S.knock : 0);
    if (!L.dim) { f.count(h, dealt, 0); }
    if (e.dead) { L.kills++; }
    // A swing counts as half a second of beam for the Lantern: two hits.
    if (had === undefined) { f.beamHit(e); f.beamHit(e); }
}

// How the swings in a fight went, for the playtest.
export function sweepSummary (log)
{
    const n = log.length;
    if (!n) { return null; }
    const part = (test) => Math.round(100 * log.filter(test).length / n);
    return { sweeps: n, enemies: Math.round(10 * log.reduce((a, s) => a + s.hits, 0) / n) / 10, missed_pct: part(s => !s.hits), bent_pct: part(s => s.bent), dim_pct: part(s => s.dim), kills: log.reduce((a, s) => a + s.kills, 0) };
}
