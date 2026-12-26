// The Standing Lens, a test (?lens=standing). When he starts firing, the lens plants itself on the floor
// just ahead of him and the beam comes from there. He can walk away while it keeps firing.
// A thread of light from his chest feeds it: a wall or pillar across the thread, or too much floor, brings it back.
import { cross, raySegment, rayCircle } from '../geom.js';
import { traceBeam } from '../beam.js';
import { LENSES, LIGHT } from './data.js';

const S = LENSES.standing;

const turn = (a) => Math.atan2(Math.sin(a), Math.cos(a));

// How far ahead of him a lens floats: farther when he aims up the room, so that it clears his head.
const REACH = 48;
const OVER_HEAD = 42;
export function reachAt (aim) { const up = Math.max(0, -Math.sin(aim)); return REACH + OVER_HEAD * up * up; }

// The nearest aim to this one that a planted lens can turn to.
export function heldAim (planted, aim)
{
    const lim = S.turnDeg * Math.PI / 180;
    return planted.a0 + Math.max(-lim, Math.min(lim, turn(aim - planted.a0)));
}

// Does stone, lead or a mirror stand between him and the lens? Enemies don't cut the thread.
export function threadCut (f, a, b)
{
    const d = Math.hypot(b.x - a.x, b.y - a.y);
    if (d < 1) { return false; }
    const dx = (b.x - a.x) / d, dy = (b.y - a.y) / d;
    return f.walls.some(w => Math.abs(cross(dx, dy, w.bx - w.ax, w.by - w.ay)) > 1e-9 && raySegment(a.x, a.y, dx, dy, w.ax, w.ay, w.bx, w.by) < d)
        || f.pillars.some(c => rayCircle(a.x, a.y, dx, dy, c.x, c.y, c.r) < d);
}

function plant (f, p, aim)
{
    const first = traceBeam(f.beamWorld(), p.x, p.y, aim, { ...LIGHT.beam, maxGlassBends: 0, maxTotal: 0 }).points;
    // Never past the first thing in front of him, and never inside a pew or a heap of rubble.
    let d = Math.min(reachAt(aim), 0.6 * Math.hypot(first[1].x - first[0].x, first[1].y - first[0].y));
    const at = (k) => ({ x: p.x + Math.cos(aim) * k, y: p.y + Math.sin(aim) * k });
    while (d > 1 && f.blocked(at(d).x, at(d).y, 8)) { d -= 6; }
    f.planted = { ...at(Math.max(0, d)), a0: aim, a: aim, t: 0, cutT: 0, far: 0 };
    f.plants.n++;
    f.fx('lens-plant', { x: f.planted.x, y: f.planted.y });
}

// why: 'let' go, thread 'cut', or too 'far'.
export function recall (f, why)
{
    if (!f.planted) { return; }
    f.plants[why]++;
    f.plants.time += f.planted.t;
    f.plants.walked += f.planted.far;
    f.planted = null;
    f.standT = S.back;
    f.fx('lens-back', { why });
}

// Plants, turns and calls back the lens. Says whether the beam is on this step.
export function updateStanding (f, dt)
{
    const p = f.player;
    const aim = f.inp.lensAim ?? p.aim;
    f.standT = Math.max(0, f.standT - dt);
    if (!f.inp.beam) { recall(f, 'let'); return false; }
    if (!f.planted)
    {
        if (f.standT > 0 || p.dashT > 0) { return false; }
        plant(f, p, aim);
    }
    const L = f.planted;
    const d = Math.hypot(L.x - p.x, L.y - p.y);
    L.t += dt;
    L.far = Math.max(L.far, d);
    // Running past a pillar cuts the thread for a moment. The light already in the lens lasts that long.
    L.cutT = threadCut(f, p, L) ? L.cutT + dt : 0;
    if (d > S.leash) { recall(f, 'far'); return false; }
    if (L.cutT > S.grace) { recall(f, 'cut'); return false; }
    L.a = heldAim(L, aim);
    return true;
}

// How the lens was used in a fight, for the playtest.
export function plantSummary (q)
{
    if (!q || !q.n) { return null; }
    const mean = (v) => Math.round(10 * v / q.n) / 10;
    return { plants: q.n, seconds: mean(q.time), walked: Math.round(q.walked / q.n), cut: q.cut, too_far: q.far };
}
