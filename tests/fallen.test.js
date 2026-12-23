// The Fallen Effigy walks around pillars and rubble instead of getting stuck behind them.
import { describe, it, expect } from 'vitest';
import { Fight, STEP } from '../src/sim/fight.js';
import { ENEMIES } from '../src/sim/data.js';

const IDLE = { mx: 0, my: 0, aim: 0, beam: false, dash: false, flare: false, tool: false };

// Follows the Effigy's own directions from a to b in 8 unit steps, which is far quicker than
// playing the fight. Returns how far from b it ends.
function walk (f, e, a, b, steps)
{
    e.x = a.x; e.y = a.y; e.wayT = 0;
    let left = Math.hypot(e.x - b.x, e.y - b.y);
    for (let n = 0; n < steps && left > 20; n++)
    {
        f.time += 0.27;
        const [ vx, vy ] = f.wayTo(e, b.x, b.y, 8);
        e.x += vx; e.y += vy; f.collide(e, e.r);
        left = Math.hypot(e.x - b.x, e.y - b.y);
    }
    return left;
}

// A fight with nothing in it but a standing Carre and one Fallen Effigy.
function duel (arena, from, to)
{
    const f = new Fight({
        arena, depth: 7, kind: 'elite', clock: 0, seed: 5,
        build: { panes: [], roundels: {}, tempers: [], tool: 'shardcast', lens: 'clear', counters: {} },
        carry: { integrity: 1e9, maxIntegrity: 1e9, ardor: 0 }
    });
    f.schedule = [ { t: 1e9, type: 'hollow', n: 1 } ]; f.waveIdx = 0; f.enemies = [];
    f.player.x = to.x; f.player.y = to.y;
    const e = f.spawn('fallen', from.x, from.y);
    e.spawnT = 0; e.sumT = 1e9; e.cd = 1e9;
    return { f, e };
}

// Open spots spread over the room, far enough from the edges for a circle of radius r.
function spots (arena, r, gap)
{
    const { f } = duel(arena, { x: 0, y: 0 }, { x: 0, y: 0 });
    const out = [];
    for (let y = gap / 2; y < f.H; y += gap) { for (let x = gap / 2; x < f.W; x += gap) { if (!f.blocked(x, y, r)) { out.push({ x, y }); } } }
    return out;
}

const R = ENEMIES.fallen.radius;

describe('the Fallen Effigy', () => {
    it('gets past the third pillar and the rubble in the Nave', () => {
        // Both are places where it used to walk back and forth for a minute or more.
        for (const [ from, to ] of [ [ { x: 1970, y: 750 }, { x: 1500, y: 640 } ], [ { x: 1508, y: 588 }, { x: 1180, y: 560 } ] ])
        {
            const { f, e } = duel('paintedNave', from, to);
            while (f.time < 60 && Math.hypot(e.x - to.x, e.y - to.y) > 60) { f.step(STEP, IDLE); }
            expect(f.time).toBeLessThan(60);
        }
    });

    for (const arena of [ 'painted', 'paintedNave', 'chapterHouse' ])
    {
        it(`${arena}: finds a way between any two open spots`, () => {
            const from = spots(arena, R + 1, 150);
            const to = spots(arena, R + 1, 260);
            expect(from.length * to.length).toBeGreaterThan(30);
            const { f, e } = duel(arena, from[0], to[0]);
            for (const a of from) { for (const b of to) { expect(walk(f, e, a, b, 600), `${a.x},${a.y} to ${b.x},${b.y}`).toBeLessThanOrEqual(20); } }
        });
    }

    it('gets as near as it can when Carre stands where it cannot fit', () => {
        const { f, e } = duel('paintedNave', { x: 2300, y: 800 }, { x: 1500, y: 640 });
        const small = spots('paintedNave', 12, 60).filter(s => f.blocked(s.x, s.y, R));
        const open = spots('paintedNave', R, 20);
        expect(small.length).toBeGreaterThan(20);
        for (const b of small)
        {
            const nearest = Math.min(...open.map(s => Math.hypot(s.x - b.x, s.y - b.y)));
            // Within one spot of the planning grid, which is 20 units.
            expect(walk(f, e, { x: 2300, y: 800 }, b, 500), `${b.x},${b.y}`).toBeLessThan(nearest + 30);
        }
    });
});
