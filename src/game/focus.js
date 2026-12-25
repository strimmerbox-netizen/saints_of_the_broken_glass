// Test version (?beam=lens, and always with ?lens=shutter): the lens picked at the bench floats in front of Carré on the side he
// aims at. Light runs from his chest pane into it, and the beam leaves from there. Only the
// drawing changes: the beam is still traced from his middle, and the lens hangs on that same
// line, so what is hit stays the same.

const Q = new URLSearchParams(typeof location === 'undefined' ? '' : location.search);
export const FLOAT_LENS = Q.get('beam') === 'lens' || Q.get('lens') === 'shutter';

const REACH = 48;           // how far from his middle it floats
const OVER_HEAD = 42;       // and how much farther when he aims straight up the room, to clear his head
export const NEAR = 150;    // this much of the beam is drawn with the lens, so his body can't cover it

const GOLD = 0xe8b04a;
const LEAD = 0x1b1d22;
const GLASS = 0xeef4f6;
const BLUE = 0x8ccbe4;
const LEAVES = [ 0x59616b, 0x4b525c, 0x656d78, 0x525a64 ];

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
// half its width, never to a bare edge.
function onLens (c, aim, r)
{
    const ux = Math.hypot(Math.sin(aim), 0.55 * Math.cos(aim)) * r;
    const uy = -Math.sin(aim) * Math.cos(aim) * 0.6 * r;
    return (u, v) => ({ x: c.x + ux * u, y: c.y + uy * u - r * v });
}

const disc = (at, k = 1) => Array.from({ length: 24 }, (_, i) => at(Math.cos(i * Math.PI / 12) * k, Math.sin(i * Math.PI / 12) * k));

// The Shutter: seven lead leaves over the glass. Light shows in the seams as it fills, a ring marks it full,
// and the leaves snap open for the shot. fill and open run from 0 to 1.
export function drawShutter (g, c, aim, fill, open, color)
{
    const r = 26, n = 7, rim = 0.86;
    const at = onLens(c, aim, r);
    g.fillStyle(BLUE, 1).fillPoints(disc(at), true);
    g.fillStyle(open > 0 ? 0xfff6d8 : LEAD, 1).fillPoints(disc(at, rim), true);
    const hole = 0.06 + 0.5 * open;
    const P = Array.from({ length: n }, (_, i) => { const a = i * 2 * Math.PI / n + 0.5; return [ hole * Math.cos(a), hole * Math.sin(a) ]; });
    // Each leaf's edge runs from one corner of the opening through the next one to the rim.
    const E = P.map((a, i) =>
    {
        const b = P[(i + 1) % n];
        const l = Math.hypot(b[0] - a[0], b[1] - a[1]);
        const ux = (b[0] - a[0]) / l, uy = (b[1] - a[1]) / l;
        const q = b[0] * ux + b[1] * uy;
        const t = -q + Math.sqrt(q * q - (hole * hole - rim * rim));
        return [ b[0] + ux * t, b[1] + uy * t ];
    });
    for (let i = 0; i < n; i++)
    {
        const a = E[i], b = E[(i + 1) % n];
        const from = Math.atan2(a[1], a[0]);
        let to = Math.atan2(b[1], b[0]); if (to < from) { to += Math.PI * 2; }
        const pts = [ at(...P[(i + 1) % n]) ];
        for (let k = 0; k <= 6; k++) { const t = from + (to - from) * k / 6; pts.push(at(rim * Math.cos(t), rim * Math.sin(t))); }
        g.fillStyle(LEAVES[i % 4], 1).fillPoints(pts, true);
    }
    const lit = Math.max(fill, open);
    for (let i = 0; i < n; i++)
    {
        const a = at(...P[i]), b = at(...E[i]);
        g.lineStyle(1.5, LEAD, 1).lineBetween(a.x, a.y, b.x, b.y);
        if (lit > 0) { g.lineStyle(1 + 2.5 * lit, color, 0.25 + 0.75 * lit).lineBetween(a.x, a.y, b.x, b.y); }
    }
    if (lit > 0) { g.fillStyle(0xfff6d8, 0.4 + 0.6 * lit).fillPoints(disc(at, Math.max(hole, 0.16 * lit)), true); }
    g.lineStyle(5, LEAD, 1).strokePoints(disc(at), true);
    g.lineStyle(2.5, 0x868e99, 1).strokePoints(disc(at), true);
    if (fill >= 1) { g.lineStyle(3, 0xfff1c1, 0.95).strokePoints(disc(at, 1.22), true); }
}

// kind: clear, burning or prism. power: 0 at rest, 1 while the beam fires. heat: Burning Glass, 0 to 1.
export function drawLens (g, kind, c, aim, power, heat, color)
{
    const r = kind === 'burning' ? 17 : 20;
    const at = onLens(c, aim, r);
    const shape = kind === 'prism' ? [ at(0, 1.15), at(1, -0.75), at(-1, -0.75) ] : disc(at);
    g.fillStyle(GLASS, 0.28 + 0.3 * power).fillPoints(shape, true);
    if (power > 0) { g.fillStyle(color, 0.35 * power).fillPoints(shape, true); }
    if (kind === 'burning')
    {
        // A thick glass: a second ring inside, and a core that whitens as it heats.
        g.lineStyle(2, GOLD, 0.8).strokePoints(disc(at, 0.62), true);
        g.fillStyle(0xfff4d0, 0.35 + 0.65 * heat).fillPoints(disc(at, 0.25 + 0.25 * heat), true);
    }
    if (kind === 'prism')
    {
        // Three faces, meeting in the middle, for its three beams.
        const m = at(0, -0.1);
        for (const q of shape) { g.lineStyle(1.5, LEAD, 0.8).lineBetween(m.x, m.y, q.x, q.y); }
    }
    g.lineStyle(kind === 'burning' ? 9 : 7, LEAD, 1).strokePoints(shape, true);
    g.lineStyle(kind === 'burning' ? 4 : 2.5, GOLD, 1).strokePoints(shape, true);
    const a = at(-0.5, 0.45); const b = at(-0.1, 0.65);
    if (kind !== 'prism') { g.lineStyle(2, 0xffffff, 0.85).lineBetween(a.x, a.y, b.x, b.y); }
}
