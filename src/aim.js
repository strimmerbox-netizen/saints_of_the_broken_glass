// Aiming and drawing the beam at chest height. Pure functions, so they are unit tested.
//
// The fight happens on the floor: every enemy is a circle at its feet, and the beam is traced
// there. The picture is drawn at an angle, so bodies stand up from their circles and the beam
// leaves Carre's chest. These functions carry a cursor from the picture down to the floor, and
// the traced beam from the floor back up to the picture.

export const EDGE = 6;      // a cursor this close outside a body still counts as on it
export const KEEP = 12;     // the current target is kept until the cursor is this far outside
export const FRONT = 6;     // of two bodies under the cursor, a new one must stand this much closer
const INNER = 0.8;          // aim inside the floor circle, clear of its rim

// How far the cursor is outside a body's box. 0 = on it.
function outside (b, x, y)
{
    return Math.hypot(Math.max(0, Math.abs(x - b.cx) - b.hw), Math.max(0, Math.abs(y - b.cy) - b.hh));
}

// Which enemy the cursor is on, or null. bodies: [{ id, x, y, r, cx, cy, hw, hh }], where x, y, r
// is the floor circle and cx, cy, hw, hh the drawn body's middle and half size.
// currentId is last frame's answer: it settles close calls only, so a target never sticks when
// the cursor is plainly on somebody else.
export function pickTarget (bodies, x, y, currentId = null)
{
    const current = bodies.find(b => b.id === currentId) || null;
    let front = null;
    for (const b of bodies)
    {
        if (outside(b, x, y) === 0 && (!front || b.y > front.y)) { front = b; }
    }
    if (front)
    {
        // Two overlapping enemies walking side by side would otherwise swap places every step.
        if (current && outside(current, x, y) === 0 && front.y - current.y < FRONT) { return current; }
        return front;
    }
    if (current && outside(current, x, y) <= KEEP) { return current; }
    let near = null;
    let nd = EDGE;
    for (const b of bodies) { const d = outside(b, x, y); if (d <= nd) { nd = d; near = b; } }
    return near;
}

// The floor point to aim at. On a body: the same relative place in its floor circle. Off every
// body: the floor point straight below the cursor, so the drawn beam passes through the cursor.
export function aimPoint (bodies, x, y, lift, currentId = null)
{
    const b = pickTarget(bodies, x, y, currentId);
    if (!b) { return { id: null, x, y: y + lift }; }
    const u = (x - b.cx) / (b.hw || 1);
    const v = (y - b.cy) / (b.hh || 1);
    const k = b.r * INNER / Math.max(1, Math.hypot(u, v));
    return { id: b.id, x: b.x + u * k, y: b.y + v * k };
}

// Floor points as drawn. Everything moves up by the same amount, so every angle stays true.
export function raise (points, lift) { return points.map(q => ({ ...q, y: q.y - lift })); }

// Which strip of floor a point lies in. cuts: the floor y of each thing that can cover the beam
// (pillars, rubble), sorted from the back of the room to the front. 0 = behind them all.
export function bandOf (y, cuts)
{
    let i = 0;
    while (i < cuts.length && y > cuts[i]) { i++; }
    return i;
}

// A line on the floor, cut where it passes level with one of those things, so that each piece can
// be drawn in front of or behind it.
export function splitByBand (a, b, cuts)
{
    const at = cuts.filter(c => (a.y - c) * (b.y - c) < 0).map(c => (c - a.y) / (b.y - a.y)).sort((p, q) => p - q);
    const ks = [ 0, ...at, 1 ];
    const point = (k) => k === 0 ? a : k === 1 ? b : { x: a.x + (b.x - a.x) * k, y: a.y + (b.y - a.y) * k };
    const out = [];
    for (let i = 0; i < ks.length - 1; i++) { out.push({ a: point(ks[i]), b: point(ks[i + 1]), band: bandOf(a.y + (b.y - a.y) * (ks[i] + ks[i + 1]) / 2, cuts) }); }
    return out;
}
