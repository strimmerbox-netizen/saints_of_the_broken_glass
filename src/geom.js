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
