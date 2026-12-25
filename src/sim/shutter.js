// The Shutter lens, a test (?lens=shutter). Hold to fill the lens, let go to fire everything in one shot.
// The shot follows the same path as the beam: it bends through glass, reflects and stops at stone.
import { traceBeam } from '../beam.js';
import { LENSES, LIGHT, STATUS } from './data.js';
import { facingHit } from './fight.js';

const S = LENSES.shutter;

// All the light leaves at once, so the shot is thicker the fuller the lens was. How far it reaches to each side of its path.
export const shotWidth = (fill, dim) => dim ? 0 : S.wide * fill * fill;

// Adds everything within `wide` of the path to a trace's hits, unless stone or a raised shield covers it.
// Only what the middle of the shot strikes bends it, so the path stays the one the aim line shows.
export function widen (f, tr, wide)
{
    if (wide <= 0) { return tr; }
    const world = f.beamWorld();
    const solid = { walls: world.walls, pillars: world.pillars, litter: [], enemies: [] };
    const struck = new Set(tr.hits.map(h => h.id));
    const at = (list, q) => list.some(b => b.x === q.x && b.y === q.y);
    let bends = 0, reflects = 0, mirrors = 0;
    for (let i = 0; i < tr.points.length - 1; i++)
    {
        const a = tr.points[i], b = tr.points[i + 1];
        if (i && at(tr.bendPts, a)) { bends++; }
        const turned = i ? tr.reflectPts.find(q => q.x === a.x && q.y === a.y) : null;
        if (turned) { reflects++; if (turned.by.mirror) { mirrors++; } }
        const len = Math.hypot(b.x - a.x, b.y - a.y);
        if (len < 1e-6) { continue; }
        const dx = (b.x - a.x) / len, dy = (b.y - a.y) / len;
        for (const e of world.enemies)
        {
            if (struck.has(e.id)) { continue; }
            const along = (e.x - a.x) * dx + (e.y - a.y) * dy;
            if (!i && along < 0) { continue; }                 // nothing behind him
            const t = Math.max(0, Math.min(len, along));
            const x = a.x + dx * t, y = a.y + dy * t;
            const d = Math.hypot(e.x - x, e.y - y);
            if (d > e.r + wide) { continue; }
            if (e.type === 'effigy' && !e.weeper && e.staggerT <= 0 && facingHit(e, dx, dy)) { continue; }
            if (d > e.r && traceBeam(solid, x, y, Math.atan2(e.y - y, e.x - x), { ...LIGHT.beam, maxLen: d - e.r, maxGlassBends: 0, maxTotal: 0 }).stoppedBy) { continue; }
            struck.add(e.id);
            tr.hits.push({ id: e.id, x: e.x, y: e.y, dx, dy, bendsBefore: bends, reflectsBefore: reflects, mirrorsBefore: mirrors, side: true });
        }
    }
    return tr;
}

// Stands in for the beam's step. While he fills, and while the shot shows, f.beamFiring is true;
// f.beamTraces holds the shot only while it shows.
export function updateShutter (f, dt)
{
    const p = f.player;
    if (f.shot)
    {
        f.shot.t -= dt;
        if (f.shot.t <= 0) { f.shot = null; f.beamTraces = []; f.beamTrace = null; f.beamDim = false; f.beamBrim = false; }
    }
    p.shutT = Math.max(0, p.shutT - dt);
    if (p.dashT > 0) { f.beamFiring = p.filling || !!f.shot; }      // a dash keeps what is in the lens
    else if (f.inp.beam && p.shutT <= 0) { fill(f, p, dt); }
    else if (p.filling) { release(f, p); }
    else { f.beamFiring = !!f.shot; f.gather(dt); }
    if (f.has('bronzePeal') && f.pealTrace) { f.updatePeals(dt, f.pealTrace); if (!f.peals.length) { f.pealTrace = null; } }
    f.fx('hum', { level: p.filling ? (p.fillDim ? 0.15 : 0.15 + 0.45 * p.fill) : 0 });
}

function fill (f, p, dt)
{
    if (!p.filling)
    {
        p.filling = true; p.fill = 0; p.beamHeld = 0; p.fillFrom = f.stats.damageTaken;
        p.fillDim = p.ardor <= 0;
        p.fillBrim = p.ardor >= LIGHT.maxArdor - 0.5;
    }
    f.beamFiring = true;
    p.beamHeld += dt;
    if (p.fill >= 1) { return; }
    // Out of light part way: what is in the lens waits there, unless it is too little to be worth a shot.
    if (!p.fillDim && p.ardor <= 0)
    {
        if (p.fill >= S.least) { return; }
        p.fillDim = true;
    }
    if (!p.fillDim) { p.ardor = Math.max(0, p.ardor - LIGHT.beamDrain * dt); }
    p.fill = Math.min(1, p.fill + dt / S.fillTime);
    if (p.fill > 1 - 1e-6) { p.fill = 1; }
}

function release (f, p)
{
    const dim = p.fillDim;
    const k = p.fill;
    const full = k >= 1;
    const traces = f.beamShape(dim);
    const tr = widen(f, traces[0], shotWidth(k, dim));
    if (f.has('heraldsGilt') && !dim) { f.gildRays(traces); }
    f.beamTraces = traces; f.beamTrace = tr;
    f.beamDim = dim; f.beamBrim = p.fillBrim; f.beamFiring = true;
    f.shot = { t: S.show, total: S.show, power: k, wide: shotWidth(k, dim) };

    const byId = new Map(f.enemies.map(e => [ e.id, e ]));
    const hit = new Set();
    let kills = 0;
    for (const t of traces)
    {
        for (const h of t.hits)
        {
            const e = byId.get(h.id);
            if (!e || e.dead) { continue; }
            let dmg = S.damage * k * (dim ? LIGHT.dim.dpsMul : 1) * (p.fillBrim ? LIGHT.brim.dpsMul : 1) * (t.ray ? LIGHT.gildRay.dpsMul : 1);
            dmg *= f.bendMul(h);
            if (f.has('prismPride') && h.bendsBefore >= 2) { dmg *= 2; }
            if (f.has('heraldsGilt') && e.mat === 'glass') { f.glare(e, STATUS.glare.time); }
            const dealt = f.damage(e, dmg, 'beam', h.dx, h.dy, S.knock * k);
            if (!dim) { f.count(h, dealt, 0); }
            if (e.dead) { kills++; }
            // A full shot counts as a second of beam for the Lantern: four hits.
            if (!hit.has(e.id)) { for (let i = 0; i < Math.round(4 * k); i++) { f.beamHit(e); } }
            hit.add(e.id);
        }
    }
    if (f.has('mirrorOfVanity')) { for (const t of traces) { for (const q of t.reflectPts) { f.vanity(q); } } }
    if (f.has('bronzePeal') && full) { f.peals = [ { d: 0, hit: new Set() } ]; f.pealTrace = tr; }
    if (f.has('tollingPulse') && full) { const end = tr.points[tr.points.length - 1]; f.toll(end.x, end.y, 100, 1); }

    f.shotLog.push({ fill: k, held: p.beamHeld, dim, hits: hit.size, kills, bent: tr.bends > 0 && tr.hits.some(h => h.bendsBefore > 0), hurt: f.stats.damageTaken - p.fillFrom });
    f.fx('lens-shot', { x: p.x, y: p.y, k, dim, hits: hit.size });
    p.filling = false; p.fill = 0; p.beamHeld = 0; p.shutT = S.rest;
}

// What the shots in a fight looked like, for the playtest.
export function shotSummary (log)
{
    const n = log.length;
    if (!n) { return null; }
    const part = (test) => Math.round(100 * log.filter(test).length / n);
    const mean = (of) => Math.round(10 * log.reduce((a, s) => a + of(s), 0) / n) / 10;
    return {
        shots: n, full_pct: part(s => s.fill >= 1), missed_pct: part(s => !s.hits), bent_pct: part(s => s.bent), dim_pct: part(s => s.dim),
        held: mean(s => s.held), enemies: mean(s => s.hits), kills: log.reduce((a, s) => a + s.kills, 0), hurt: Math.round(log.reduce((a, s) => a + s.hurt, 0))
    };
}
