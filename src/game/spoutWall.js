import { nearestOnPolygon } from '../geom.js';

// The wall a Leadspout hangs on: the nearest point of it, the way into the room from there, and
// which art fits. The front view is a plaque seen face on, so it only fits a wall that faces the
// camera (painted back walls slope up to about 37 degrees). Steeper walls get the side view.
export function spoutWall (f, e)
{
    let q;
    if (f.floor) { q = nearestOnPolygon(e.x, e.y, f.floor); }
    else
    {
        // Grey-box room: the nearest of its four walls.
        const c = [ { x: e.x, y: 0, d: e.y }, { x: f.W, y: e.y, d: f.W - e.x }, { x: e.x, y: f.H, d: f.H - e.y }, { x: 0, y: e.y, d: e.x } ];
        q = c.reduce((a, b) => b.d < a.d ? b : a);
    }
    const l = Math.hypot(e.x - q.x, e.y - q.y) || 1;
    const nx = (e.x - q.x) / l; const ny = (e.y - q.y) / l;
    return { x: q.x, y: q.y, nx, ny, front: ny >= 0.8 };
}
