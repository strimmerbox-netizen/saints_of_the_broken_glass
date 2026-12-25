// Aiming and drawing the beam at chest height. Pure functions, so they are unit tested.
//
// The fight happens on the floor: every enemy is a circle at its feet, and the beam is traced
// there. The picture is drawn at an angle, so bodies stand up from their circles and the beam
// leaves Carre's chest. These functions carry a cursor from the picture down to the floor, and
// the traced beam from the floor back up to the picture.

import { rayCircle } from './geom.js';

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

// Aim help for thumbs and sticks: turns the aim toward the enemy nearest the aim line, if one is
// within maxOff radians of it. It closes most of the gap to the center of stone and bronze. A glass
// enemy keeps the side you aim at, because the side is what picks the bend: an aim that already
// strikes it is left alone, and a near miss is brought just inside that edge. steady = false pulls
// to the center of glass too.
const HELP_RANGE = 750;
const HELP_PULL = 0.8;
export const SIDE = 0.7;    // where a near miss lands, as a share of the enemy's radius
export function aimHelp (enemies, from, aim, maxOff, steady = true)
{
    let best = null;
    let bo = maxOff;
    for (const e of enemies)
    {
        if (e.dead || e.spawnT > 0) { continue; }
        const d = Math.hypot(e.x - from.x, e.y - from.y);
        if (d > HELP_RANGE) { continue; }
        let off = Math.atan2(e.y - from.y, e.x - from.x) - aim;
        while (off > Math.PI) { off -= Math.PI * 2; }
        while (off < -Math.PI) { off += Math.PI * 2; }
        const score = Math.abs(off) + d / 6000;
        if (score < bo) { bo = score; best = { off, d, e }; }
    }
    if (!best) { return aim; }
    const { off, d, e } = best;
    if (!steady || e.mat !== 'glass') { return aim + off * HELP_PULL; }
    const side = Math.asin(Math.min(1, SIDE * e.r / d));
    return Math.abs(off) <= side ? aim : aim + off - Math.sign(off) * side;
}

// Finer aim across glass, for thumbs and sticks. While the aim is on one of these enemies the thumb
// has to turn FINE times as far for the same change, so a small one is as easy to place the beam on
// as a big one. The turn is made up on either side. Aiming at the middle, or well clear, changes
// nothing, both sides are treated alike, and turning the thumb always turns the aim the same way.
export const FINE = 2.5;
const BLEND = 4;         // the aim is back to the thumb's own at this many times the glass's half width
export function fineAim (glass, from, aim)
{
    const turn = (a) => Math.atan2(Math.sin(a), Math.cos(a));
    const all = glass.filter(e => !e.dead).map(e =>
    {
        const d = Math.hypot(e.x - from.x, e.y - from.y);
        return { at: Math.atan2(e.y - from.y, e.x - from.x), half: Math.asin(Math.min(0.95, e.r / d)) };
    });
    let best = null;
    for (const g of all) { const off = turn(aim - g.at); if (!best || Math.abs(off) / g.half < Math.abs(best.off) / best.half) { best = { ...g, off }; } }
    if (!best) { return aim; }
    // Two close together share the space between them, by how big each looks from here.
    let reach = Math.min(BLEND * best.half, 1);
    for (const g of all) { if (g.at === best.at) { continue; } const gap = Math.abs(turn(g.at - best.at)); reach = Math.min(reach, gap * best.half / (best.half + g.half)); }
    const fine = Math.min(FINE, 1 + (reach / best.half - 1) / 2);
    const off = Math.abs(best.off);
    if (off >= reach || fine <= 1) { return aim; }
    const edge = best.half * fine;
    const out = off <= edge ? off / fine : best.half + (off - edge) * (reach - best.half) / (reach - edge);
    return best.at + Math.sign(best.off) * out;
}

// Aim help that leaves the bend to the player: an aim that already strikes something is never
// moved, and a near miss is only brought just inside the edge it was nearest to.
export function nearMissHelp (enemies, from, aim, maxOff)
{
    const dx = Math.cos(aim);
    const dy = Math.sin(aim);
    const live = enemies.filter(e => !e.dead && !(e.spawnT > 0));
    if (live.some(e => rayCircle(from.x, from.y, dx, dy, e.x, e.y, e.r) < HELP_RANGE)) { return aim; }
    return aimHelp(live, from, aim, maxOff, true);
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

// All of the finer aim (?fine=off removes it, except in the Carillon tests): the thumb's direction in, the
// aim out. Shardlings are too small and quick to choose a side of, so they take no room from the
// others, and glass that stands wholly behind something else gets none either.
const SMALL = 10;
export function thumbAim (enemies, from, aim, maxOff)
{
    const live = enemies.filter(e => !e.dead && !(e.spawnT > 0) && e.r >= SMALL).map(e =>
    {
        const d = Math.hypot(e.x - from.x, e.y - from.y);
        return { e, d, at: Math.atan2(e.y - from.y, e.x - from.x), half: Math.asin(Math.min(1, e.r / d)) };
    }).filter(q => q.d < HELP_RANGE);
    const hidden = (q) => live.some(o => o.d < q.d && Math.abs(Math.atan2(Math.sin(o.at - q.at), Math.cos(o.at - q.at))) + q.half <= o.half);
    const glass = live.filter(q => q.e.mat === 'glass' && !hidden(q)).map(q => q.e);
    return nearMissHelp(enemies, from, fineAim(glass, from, aim), maxOff);
}
