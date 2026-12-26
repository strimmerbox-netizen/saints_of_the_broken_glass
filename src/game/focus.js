// Test version (?beam=lens, or ?lens= with a lens's name): the lens floats in front of Carré on the side he
// aims at. Light runs from his chest pane into it, and the beam leaves from there. Only the
// drawing changes: the beam is still traced from his middle, and the lens hangs on that same
// line, so what is hit stays the same.

const Q = new URLSearchParams(typeof location === 'undefined' ? '' : location.search);
export const FLOAT_LENS = Q.get('beam') === 'lens' || Q.has('lens');

const REACH = 48;           // how far from his middle it floats
const OVER_HEAD = 42;       // and how much farther when he aims straight up the room, to clear his head
export const NEAR = 150;    // this much of the beam is drawn with the lens, so his body can't cover it

// Where the lens floats and where its stretch of the beam ends, measured along the first piece
// of the beam. Something right in front of him pulls both in, so the lens is never past it.
export function lensSpan (firstLen, aim)
{
    const up = Math.max(0, -Math.sin(aim));
    return { at: Math.min(REACH + OVER_HEAD * up * up, firstLen * 0.6), near: Math.min(NEAR, firstLen) };
}

// Above or below him in the drawing order: between him and the wall when he aims up the room,
// between him and us otherwise. ownDepth has to be this frame's: running up or down the room
// changes it by more than this in a single frame.
export function lensDepth (ownDepth, aim) { return ownDepth + (Math.sin(aim) < -0.1 ? -0.0003 : 0.0003); }

export function along (a, b, d)
{
    const len = Math.hypot(b.x - a.x, b.y - a.y) || 1;
    return { x: a.x + (b.x - a.x) * d / len, y: a.y + (b.y - a.y) * d / len };
}

// The lens stands upright and faces the way he aims. Aimed sideways it narrows to a little over
// half its width, never to a bare edge, and its sides stay upright while its top and bottom slant.
// Phaser can't slant a picture, but turning it, stretching it and turning it again comes to the same.
export function turned (aim)
{
    const ux = Math.hypot(Math.sin(aim), 0.55 * Math.cos(aim));
    const uy = -0.6 * Math.sin(aim) * Math.cos(aim);
    const E = (ux + 1) / 2, F = (ux - 1) / 2, G = uy / 2;
    const Q = Math.hypot(E, G), S = Math.hypot(F, G);
    const a = Math.atan2(G, F), b = Math.atan2(G, E);
    return { before: (b - a) / 2, sx: Q + S, sy: Q - S, after: (b + a) / 2 };
}

// A circle of radius r on the face of the lens, as it looks from here.
export function ringRound (c, aim, r)
{
    const ux = Math.hypot(Math.sin(aim), 0.55 * Math.cos(aim)), uy = -0.6 * Math.sin(aim) * Math.cos(aim);
    return Array.from({ length: 28 }, (_, i) => { const a = i * Math.PI / 14, x = r * Math.cos(a), y = r * Math.sin(a); return { x: c.x + ux * x, y: c.y + uy * x + y }; });
}

// How far the Shutter's leaves stand open, from 0 to 1, for how much of the shot is left: they snap open, then close.
export function leavesOpen (left) { return left <= 0 ? 0 : Math.min(1, left * 1.6); }
