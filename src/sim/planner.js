// The planning bots' aim: look at shots in every direction, from where Carre stands and from spots
// one step away, and take the best. It sees where enemies are now, never where they will be.
import { traceBeam } from '../beam.js';
import { makeRng } from '../rng.js';

const EVERY = 0.25;      // seconds between plans
const ANGLES = 180;
const STEP = 60;         // how far a step to a better spot is
const SPOTS = 8;
const WORTH = 0.5;       // a step must hit at least this many more enemies

// Enemies a beam would hurt, with a little extra for the ones that matter most and a small
// loss for each enemy further along, so equal shots go to the one that hits something first.
function worth (f, tr, byId)
{
    let w = 0;
    for (let i = 0; i < tr.hits.length; i++)
    {
        const e = byId.get(tr.hits[i].id);
        w += (e.elite || e.boss || e.type === 'wraith' ? 1.3 : 1) * f.bendMul(tr.hits[i]) - i * 0.01;
    }
    return w;
}

function bestFrom (f, world, byId, x, y)
{
    const trs = [];
    for (let k = 0; k < ANGLES; k++) { const tr = traceBeam(world, x, y, k * 2 * Math.PI / ANGLES, f.beamRules); trs.push({ tr, w: worth(f, tr, byId) }); }
    let best = null;
    for (let k = 0; k < ANGLES; k++)
    {
        if (!trs[k].w) { continue; }
        // A shot that still works a little to either side lasts longer once everyone moves.
        const w = trs[k].w * 0.5 + (trs[(k + 1) % ANGLES].w + trs[(k + ANGLES - 1) % ANGLES].w) * 0.25;
        if (!best || w > best.w) { best = { x, y, a: k * 2 * Math.PI / ANGLES, w, tr: trs[k].tr }; }
    }
    return best;
}

function makePlan (f)
{
    const p = f.player;
    const world = f.beamWorld();
    if (!world.enemies.length) { return null; }
    const byId = new Map(world.enemies.map(e => [ e.id, e ]));
    const here = bestFrom(f, world, byId, p.x, p.y);
    let there = null;
    for (let k = 0; k < SPOTS; k++)
    {
        const x = p.x + Math.cos(k * 2 * Math.PI / SPOTS) * STEP;
        const y = p.y + Math.sin(k * 2 * Math.PI / SPOTS) * STEP;
        if (f.solidAt(x, y, p.r)) { continue; }
        const b = bestFrom(f, world, byId, x, y);
        if (b && (!there || b.w > there.w)) { there = b; }
    }
    const go = there && there.w >= (here ? here.w : 0) + WORTH ? { x: there.x, y: there.y } : null;
    const s = here || there;
    if (!s) { return null; }
    // Until the next plan it follows the first enemy, seen in the mirrors the shot bounces off first, if any.
    const first = byId.get(s.tr.hits[0].id);
    const via = s.tr.reflectPts.slice(0, s.tr.hits[0].reflectsBefore).map(q => q.by).reverse();
    const at = seenIn(first, via);
    const off = angleGap(s.a, Math.atan2(at.y - s.y, at.x - s.x));
    const mirror = s === here && s.tr.hits.some(h => h.mirrorsBefore);
    return { via, off, first, go, mirror };
}

// The shot to take this step: { aim, first, go }, or null when no shot hits anything.
export function planShot (f, mem, style)
{
    const p = f.player;
    if (!mem.planner) { mem.planner = { next: 0, queue: [], now: null, moving: false, mirrorShots: 0, lastMirror: -9 }; }
    const m = mem.planner;
    if (f.time >= m.next)
    {
        m.next = f.time + EVERY;
        m.queue.push({ at: f.time + (style.delay || 0), plan: makePlan(f) });
    }
    while (m.queue.length && f.time >= m.queue[0].at)
    {
        m.now = m.queue.shift().plan;
        if (m.now && m.now.mirror)
        {
            // A new mirror shot, unless it carries on from one less than a second ago.
            if (f.time - m.lastMirror > 1) { m.mirrorShots++; }
            m.lastMirror = f.time;
        }
    }
    const s = m.now;
    m.moving = false;
    if (!s || s.first.dead) { return null; }
    let go = null;
    if (s.go)
    {
        const d = Math.hypot(s.go.x - p.x, s.go.y - p.y);
        if (d > 6) { go = { x: (s.go.x - p.x) / d, y: (s.go.y - p.y) / d }; }
    }
    const at = seenIn(s.first, s.via);
    const aim = Math.atan2(at.y - p.y, at.x - p.x) + s.off;
    // Everyone has moved and the shot now hits nothing: go back to the nearest enemy until the next plan.
    if (!traceBeam(f.beamWorld(), p.x, p.y, aim, f.beamRules).hits.length) { return null; }
    m.moving = !!go;
    return { aim, first: s.first, go };
}

// Where a thing appears to be when seen in these mirrors, the last one first.
function seenIn (o, mirrors)
{
    let { x, y } = o;
    for (const m of mirrors)
    {
        const vx = m.bx - m.ax; const vy = m.by - m.ay;
        const t = ((x - m.ax) * vx + (y - m.ay) * vy) / (vx * vx + vy * vy);
        x = 2 * (m.ax + vx * t) - x; y = 2 * (m.ay + vy * t) - y;
    }
    return { x, y };
}

function angleGap (a, b)
{
    return Math.atan2(Math.sin(a - b), Math.cos(a - b));
}

// A person's hands: off by about `error` degrees, with a new error four times a second. It has its
// own random numbers, so the fight's are left alone.
export function shaky (f, mem, aim, style)
{
    const h = mem.hand ??= { next: 0, off: 0, rng: makeRng((f.opts.seed ^ 0x5bd1e995) >>> 0) };
    if (f.time >= h.next) { h.next = f.time + EVERY; h.off = gauss(h.rng) * style.error * Math.PI / 180; }
    return aim + h.off;
}

function gauss (rng)
{
    return Math.sqrt(-2 * Math.log(1 - rng.next())) * Math.cos(2 * Math.PI * rng.next());
}
