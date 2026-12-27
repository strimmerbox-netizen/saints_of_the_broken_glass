// Refraction: traces the beam through the arena. Pure function, so it is unit tested.
//
// Rules (Main design, "The light system"):
// - Glass enemies: the beam passes through and bends toward the side it strikes.
//   Hit left of center, it bends left. Up to maxGlassBends bends, no damage lost.
//   With opts.softBend the bend grows with the distance from the center instead of being all or nothing.
// - Lead walls and shard litter reflect it like a mirror.
// - Stone (walls, pillars) stops it.
// - Bends and reflections together are capped at maxTotal.
// - The beam has a maximum total length. With opts.bendLen each bend adds that much to it, up to opts.lenCap.
import { raySegment, rayCircle, cross } from './geom.js';

export function traceBeam (world, ox, oy, angle, opts)
{
    const maxLen = opts.maxLen;
    const maxGlassBends = opts.maxGlassBends;
    const maxTotal = opts.maxTotal;
    const bendRad = opts.bendDeg * Math.PI / 180;
    const minOffset = opts.deadCenter ?? 0.5;

    let dx = Math.cos(angle);
    let dy = Math.sin(angle);
    let x = ox;
    let y = oy;
    let remaining = maxLen;
    let reach = maxLen;       // grows with opts.bendLen
    let bends = 0;
    let reflections = 0;
    let mirrors = 0;          // reflections off a room's fixed mirrors, not litter or shields
    let lastMirror = null;
    const reflectPts = [];
    const bendPts = [];

    const points = [ { x, y } ];
    const hits = [];
    const passed = new Set();
    let stoppedBy = null;

    for (let iter = 0; iter < 32 && remaining > 0; iter++)
    {
        let best = remaining;
        let kind = null;
        let target = null;

        for (const w of world.walls)
        {
            if (w === lastMirror) { continue; }
            const t = raySegment(x, y, dx, dy, w.ax, w.ay, w.bx, w.by);
            if (t < best) { best = t; kind = w.mat === 'lead' ? 'mirror' : 'stone'; target = w; }
        }

        for (const l of world.litter)
        {
            if (l === lastMirror) { continue; }
            const t = raySegment(x, y, dx, dy, l.ax, l.ay, l.bx, l.by);
            if (t < best) { best = t; kind = 'mirror'; target = l; }
        }

        for (const c of world.pillars)
        {
            const t = rayCircle(x, y, dx, dy, c.x, c.y, c.r);
            if (t < best) { best = t; kind = 'stone'; target = c; }
        }

        for (const e of world.enemies)
        {
            if (passed.has(e.id)) { continue; }
            const t = rayCircle(x, y, dx, dy, e.x, e.y, e.r);
            if (t < best) { best = t; kind = e.mat === 'glass' ? 'glass' : 'stone'; target = e; }
        }

        if (kind === null)
        {
            x += dx * remaining;
            y += dy * remaining;
            points.push({ x, y });
            remaining = 0;
            break;
        }

        const hx = x + dx * best;
        const hy = y + dy * best;
        remaining -= best;

        if (kind === 'stone')
        {
            points.push({ x: hx, y: hy });
            if (target.id !== undefined) { hits.push({ id: target.id, x: hx, y: hy, dx, dy, bendsBefore: bends, reflectsBefore: reflections, mirrorsBefore: mirrors }); }
            stoppedBy = target;
            break;
        }

        if (kind === 'mirror')
        {
            points.push({ x: hx, y: hy });

            if (bends + reflections >= maxTotal)
            {
                stoppedBy = target;
                break;
            }

            let nx = -(target.by - target.ay);
            let ny = target.bx - target.ax;
            const nl = Math.hypot(nx, ny) || 1;
            nx /= nl; ny /= nl;
            const dot = dx * nx + dy * ny;
            dx -= 2 * dot * nx;
            dy -= 2 * dot * ny;
            reflections++;
            if (target.mirror) { mirrors++; }
            reflectPts.push({ x: hx, y: hy, by: target });
            lastMirror = target;
            x = hx; y = hy;
            continue;
        }

        // Glass: pass through, bending at the point closest to the enemy's center.
        passed.add(target.id);
        lastMirror = null;
        hits.push({ id: target.id, x: hx, y: hy, dx, dy, bendsBefore: bends, reflectsBefore: reflections, mirrorsBefore: mirrors });
        if (opts.stopAtFirst) { points.push({ x: hx, y: hy }); stoppedBy = target; break; }

        const along = Math.max(0, (target.x - hx) * dx + (target.y - hy) * dy);
        const step = Math.min(along, remaining);
        const px = hx + dx * step;
        const py = hy + dy * step;
        remaining -= step;
        points.push({ x: px, y: py });

        // Screen coordinates, y down: side > 0 means the center lies to the right
        // of the beam, so the beam struck left of center and turns left.
        const side = cross(dx, dy, target.x - x, target.y - y);
        const offset = Math.abs(side);
        const soft = opts.softBend;
        const share = soft ? Math.min(1, (offset / target.r - soft.from) / (soft.to - soft.from)) : 1;

        if (offset > minOffset && share > 0 && bends < maxGlassBends && bends + reflections < maxTotal)
        {
            const turn = (side > 0 ? -bendRad : bendRad) * share;
            const c = Math.cos(turn);
            const s = Math.sin(turn);
            const ndx = dx * c - dy * s;
            const ndy = dx * s + dy * c;
            bendPts.push({ x: px, y: py, a: Math.atan2(ndy, ndx) });
            dx = ndx; dy = ndy;
            bends++;
            if (opts.bendLen) { const more = Math.min(opts.bendLen, opts.lenCap - reach); reach += more; remaining += more; }
        }

        x = px; y = py;
    }

    return { points, hits, bends, reflections, mirrors, stoppedBy, reflectPts, bendPts };
}
