// One draw order for everything standing on the floor: lower on screen draws in front.
// Carre, enemies, tools and the painted cut-outs (pillars, heaps, pews) all take their depth
// from the floor y of their footprint, so an enemy behind a pillar is hidden by it as well,
// not only Carre.
export const FLOOR_LO = 2.6;
export const FLOOR_HI = 3.3;
// About half of Carre's drawn width: within this of a cut-out, his picture overlaps it.
const HALF_W = 30;

// A cut-out that runs on a slant (the Nave's pews) has one depth, but whether someone is in
// front of it depends on where along it they stand. Its `edge` is the front line where it meets
// the floor: standing below that line puts you in front of it, above puts you behind, wherever
// your y falls against its single sortY. (3 units clears the cut-out's own small depth offset.)
export function depthAt (y, h, x, layers)
{
    let key = y;
    if (layers && x !== undefined)
    {
        for (const l of layers)
        {
            const e = l.edge;
            if (!e || x < e[0].x - HALF_W || x > e[e.length - 1].x + HALF_W) { continue; }
            const ey = edgeY(e, x);
            if (y >= ey && key < l.sortY) { key = l.sortY + 3; }
            else if (y < ey && key >= l.sortY) { key = l.sortY - 3; }
        }
    }
    return FLOOR_LO + (FLOOR_HI - FLOOR_LO) * Math.max(0, Math.min(1, key / h));
}

// A standing mirror's place in that order: its foot is its front line.
export function mirrorLayers (mirrors)
{
    return mirrors.filter(m => !m.wall).map(m => ({ sortY: (m.ay + m.by) / 2, edge: [ { x: m.ax, y: m.ay }, { x: m.bx, y: m.by } ].sort((a, b) => a.x - b.x) }));
}

function edgeY (e, x)
{
    if (x <= e[0].x) { return e[0].y; }
    for (let i = 1; i < e.length; i++)
    {
        if (x <= e[i].x) { const u = (x - e[i - 1].x) / (e[i].x - e[i - 1].x); return e[i - 1].y + (e[i].y - e[i - 1].y) * u; }
    }
    return e[e.length - 1].y;
}
