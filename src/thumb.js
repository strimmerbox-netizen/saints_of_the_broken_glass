// The push to fire test (?push=on), for the aiming thumb on a phone. Pure functions, so they are unit tested.
// A short drag aims without firing. Pushing on past the ring fires, and coming back inside it stops.

export const DEAD = 16;         // closer than this to where the thumb came down, nothing is aimed
export const RING = 70;         // the ring: past it the beam fires
export const BACK = 0.8;        // once firing, it stops this far back inside the ring, so a thumb resting on the ring doesn't flicker
const EDGE = 14;                // a thumb can't get closer than this to the edge of the screen
const LEAST = 24;

// How far away the ring is in direction a from (ox, oy). Near the edge of a w by h screen it comes in, so it can always be passed.
export function ringAt (ox, oy, a, w, h)
{
    const dx = Math.cos(a), dy = Math.sin(a);
    const tx = dx > 1e-6 ? (w - ox) / dx : dx < -1e-6 ? -ox / dx : Infinity;
    const ty = dy > 1e-6 ? (h - oy) / dy : dy < -1e-6 ? -oy / dy : Infinity;
    return Math.max(LEAST, Math.min(RING, Math.min(tx, ty) - EDGE));
}

// t: { ox, oy, x, y }, where the thumb came down and where it is. was: was it firing a moment ago?
// Gives the angle it points at (null while it is too close to tell) and whether the beam fires.
export function pushAim (t, was, w, h)
{
    const dx = t.x - t.ox, dy = t.y - t.oy;
    const d = Math.hypot(dx, dy);
    if (d <= DEAD) { return { aim: null, fire: false }; }
    const aim = Math.atan2(dy, dx);
    return { aim, fire: d > ringAt(t.ox, t.oy, aim, w, h) * (was ? BACK : 1) };
}

// For a lens that fires when the thumb lifts: where it aimed `back` ms before now, from a log of { t, aim }, oldest first.
export function liftAim (log, now, back = 80)
{
    if (!log.length) { return null; }
    for (let i = log.length - 1; i >= 0; i--) { if (log[i].t <= now - back) { return log[i].aim; } }
    return log[0].aim;
}
