// Small geometry helpers for the beam and collisions. Plain math only.
export const EPS = 1e-6;

export function cross (ax, ay, bx, by)
{
    return ax * by - ay * bx;
}

// Distance along a normalized ray (o, d) to segment ab, or Infinity.
export function raySegment (ox, oy, dx, dy, ax, ay, bx, by)
{
    const sx = bx - ax;
    const sy = by - ay;
    const denom = cross(dx, dy, sx, sy);

    if (Math.abs(denom) < EPS) { return Infinity; }

    const qx = ax - ox;
    const qy = ay - oy;
    const t = cross(qx, qy, sx, sy) / denom;
    const u = cross(qx, qy, dx, dy) / denom;

    if (t > 1e-3 && u >= 0 && u <= 1) { return t; }

    return Infinity;
}

// Distance along a normalized ray to a circle, 0 if the origin is inside, or Infinity.
export function rayCircle (ox, oy, dx, dy, cx, cy, r)
{
    const fx = ox - cx;
    const fy = oy - cy;
    const b = fx * dx + fy * dy;
    const c = fx * fx + fy * fy - r * r;

    if (c <= 0) { return 0; }

    const disc = b * b - c;

    if (disc < 0) { return Infinity; }

    const t = -b - Math.sqrt(disc);

    return t > 1e-3 ? t : Infinity;
}

// Push a circle out of a segment. Returns true if it moved.
export function pushCircleFromSegment (obj, r, ax, ay, bx, by, thickness = 0)
{
    const sx = bx - ax;
    const sy = by - ay;
    const len2 = sx * sx + sy * sy;
    let u = len2 > 0 ? ((obj.x - ax) * sx + (obj.y - ay) * sy) / len2 : 0;
    u = Math.max(0, Math.min(1, u));
    const px = ax + sx * u;
    const py = ay + sy * u;
    let nx = obj.x - px;
    let ny = obj.y - py;
    const dist = Math.hypot(nx, ny);
    const minDist = r + thickness;

    if (dist >= minDist) { return false; }

    if (dist < EPS)
    {
        nx = -sy; ny = sx;
        const l = Math.hypot(nx, ny) || 1;
        nx /= l; ny /= l;
    }
    else
    {
        nx /= dist; ny /= dist;
    }

    obj.x = px + nx * minDist;
    obj.y = py + ny * minDist;

    return true;
}

export function pushCircleFromCircle (obj, r, cx, cy, cr)
{
    const dx = obj.x - cx;
    const dy = obj.y - cy;
    const dist = Math.hypot(dx, dy);
    const minDist = r + cr;

    if (dist >= minDist) { return false; }

    const nx = dist > EPS ? dx / dist : 1;
    const ny = dist > EPS ? dy / dist : 0;

    obj.x = cx + nx * minDist;
    obj.y = cy + ny * minDist;

    return true;
}

// Is the point inside the polygon (array of {x, y})? Even-odd rule.
export function pointInPolygon (x, y, poly)
{
    let inside = false;
    for (let i = 0, j = poly.length - 1; i < poly.length; j = i++)
    {
        const a = poly[i];
        const b = poly[j];
        if ((a.y > y) !== (b.y > y) && x < (b.x - a.x) * (y - a.y) / (b.y - a.y) + a.x) { inside = !inside; }
    }
    return inside;
}

// Distance from a point to the polygon's outline, with the nearest outline point.
export function nearestOnPolygon (x, y, poly)
{
    let best = Infinity;
    let qx = x;
    let qy = y;
    for (let i = 0, j = poly.length - 1; i < poly.length; j = i++)
    {
        const a = poly[j];
        const b = poly[i];
        const sx = b.x - a.x;
        const sy = b.y - a.y;
        const len2 = sx * sx + sy * sy;
        const u = len2 > 0 ? Math.max(0, Math.min(1, ((x - a.x) * sx + (y - a.y) * sy) / len2)) : 0;
        const px = a.x + sx * u;
        const py = a.y + sy * u;
        const d = Math.hypot(x - px, y - py);
        if (d < best) { best = d; qx = px; qy = py; }
    }
    return { d: best, x: qx, y: qy };
}

// Push a circle out of a polygon (a hole in the floor). Returns true if it moved.
export function pushCircleFromPolygon (obj, r, poly)
{
    const inside = pointInPolygon(obj.x, obj.y, poly);
    const q = nearestOnPolygon(obj.x, obj.y, poly);
    if (!inside && q.d >= r) { return false; }
    let nx = obj.x - q.x;
    let ny = obj.y - q.y;
    const l = Math.hypot(nx, ny);
    if (l < EPS) { return false; }
    const k = (inside ? -r : r) / l;
    obj.x = q.x + nx * k;
    obj.y = q.y + ny * k;
    return true;
}

// Keep a circle inside a polygon (a painted room's floor). Returns true if it moved.
// Works even if the circle crossed the outline in one step, so a dash can't tunnel out.
export function containCircleInPolygon (obj, r, poly)
{
    let moved = false;
    for (let it = 0; it < 3; it++)
    {
        const inside = pointInPolygon(obj.x, obj.y, poly);
        const q = nearestOnPolygon(obj.x, obj.y, poly);
        if (inside && q.d >= r) { break; }
        let nx = q.x - obj.x;
        let ny = q.y - obj.y;
        const l = Math.hypot(nx, ny) || 1;
        nx /= l; ny /= l;
        if (inside) { nx = -nx; ny = -ny; }   // inside but too close: push away from the edge
        obj.x = q.x + nx * r;
        obj.y = q.y + ny * r;
        moved = true;
    }
    return moved;
}

// Does a segment pass through the inside of an upright box { x0, y0, x1, y1 }?
export function segmentHitsBox (ax, ay, bx, by, b)
{
    let t0 = 0; let t1 = 1;
    for (const [ a, d, lo, hi ] of [ [ ax, bx - ax, b.x0, b.x1 ], [ ay, by - ay, b.y0, b.y1 ] ])
    {
        if (Math.abs(d) < EPS) { if (a <= lo || a >= hi) { return false; } continue; }
        const u = (lo - a) / d; const v = (hi - a) / d;
        t0 = Math.max(t0, Math.min(u, v)); t1 = Math.min(t1, Math.max(u, v));
    }
    return t1 - t0 > EPS;
}
