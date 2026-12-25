import { describe, it, expect } from 'vitest';
import { Fight } from '../src/sim/fight.js';
import { LIGHT, PLAYER } from '../src/sim/data.js';
import { botInput } from '../src/sim/bot.js';
import { traceBeam } from '../src/beam.js';
import { spoutWall } from '../src/game/spoutWall.js';
import { nearestOnPolygon } from '../src/geom.js';

const ROOMS = [ 'painted', 'paintedNave', 'chapterHouse' ];
const make = (arena, seed) => new Fight({
    arena, depth: 5, kind: 'fight', clock: 0, seed,
    build: { panes: [], roundels: {}, tempers: [], tool: 'shardcast', lens: 'clear', counters: {} }, carry: { integrity: 100, maxIntegrity: 100, ardor: 30 }
});

// Everywhere Carre can walk to from where he starts, on a 24 unit grid.
function reachable (f)
{
    const G = 24;
    const start = [ Math.round(f.player.x / G), Math.round(f.player.y / G) ];
    const seen = new Set([ start.join() ]);
    const queue = [ start ];
    const out = [];
    while (queue.length)
    {
        const [ i, j ] = queue.shift();
        out.push({ x: i * G, y: j * G });
        for (const [ a, b ] of [ [ 1, 0 ], [ -1, 0 ], [ 0, 1 ], [ 0, -1 ] ])
        {
            const q = [ i + a, j + b ];
            if (seen.has(q.join()) || f.blocked(q[0] * G, q[1] * G, PLAYER.radius)) { continue; }
            seen.add(q.join());
            queue.push(q);
        }
    }
    return out;
}

function canBeHit (f, spots, s)
{
    f.enemies.length = 0;
    const e = f.spawn('leadspout', s.x, s.y);
    e.spawnT = 0;
    const world = f.beamWorld();
    const near = spots.map(p => ({ ...p, d: Math.hypot(p.x - s.x, p.y - s.y) })).filter(p => p.d > 60).sort((a, b) => a.d - b.d);
    return near.some(p => traceBeam(world, p.x, p.y, Math.atan2(s.y - p.y, s.x - p.x), LIGHT.beam).hits.some(h => h.id === e.id));
}

describe.each(ROOMS)('where enemies appear: %s', (arena) =>
{
    it('hangs every Leadspout on a wall the beam can reach, over 1,000 seeds', () =>
    {
        const walk = reachable(make(arena, 1));
        for (let seed = 1; seed <= 1000; seed++)
        {
            const f = make(arena, seed);
            Object.assign(f.player, walk[seed * 37 % walk.length]);
            const s = f.wallSpot();
            const at = `seed ${seed} at ${Math.round(s.x)}, ${Math.round(s.y)}`;
            expect(f.blocked(s.x, s.y, 0), `${at} is off the floor`).toBe(false);
            // Painted spouts hang above their spot, so it sits out from the wall by their hang height.
            if (f.arena.spouts) { expect(f.spoutSpots.some(q => q.x === s.x && q.y === s.y), `${at} is not under a painted spout`).toBe(true); }
            else { expect(nearestOnPolygon(s.x, s.y, f.floor).d, `${at} is not at a wall`).toBeLessThan(30); }
            expect(f.arena.noSpout.some(b => s.x > b.x0 && s.x < b.x1 && s.y > b.y0 && s.y < b.y1), `${at} is in a closed area`).toBe(false);
            expect(canBeHit(f, walk, s), `${at} can't be hit`).toBe(true);
        }
    }, 60000);

    it('still finds a good spot when the random tries run out', () =>
    {
        const f = make(arena, 7);
        if (f.arena.spouts) { return; }      // painted spouts: see 'Leadspouts in painted spouts'
        expect(f.spoutSpots.length).toBeGreaterThan(5);
        f.spoutSpotOn = () => null;
        const s = f.wallSpot();
        expect(f.spoutSpots.some(q => q.x === s.x && q.y === s.y)).toBe(true);
        expect(Math.hypot(s.x - f.player.x, s.y - f.player.y)).toBeGreaterThan(200);
        // Near every spot there is: the farthest one.
        f.spoutSpots = [ { x: f.player.x + 50, y: f.player.y }, { x: f.player.x + 90, y: f.player.y } ];
        expect(f.wallSpot()).toEqual(f.spoutSpots[1]);
    });

    it('leaves a Leadspout out when the room has nowhere for one', () =>
    {
        const f = make(arena, 7);
        f.spoutSpotOn = () => null;
        f.spoutSpots = [];
        f.schedule = [ { t: 0, type: 'leadspout', n: 2 } ];
        f.waveIdx = 0;
        for (let i = 0; i < 180; i++) { f.updateSpawns(1 / 60); }
        expect(f.enemies.length + f.pending.length).toBe(0);
    });

    it('starts other groups on open floor', () =>
    {
        for (let seed = 1; seed <= 1000; seed++)
        {
            const f = make(arena, seed);
            const s = f.spawnSpot();
            expect(f.blocked(s.x, s.y, 0), `seed ${seed}`).toBe(false);
        }
        const f = make(arena, 1);
        f.rng.int = () => 0;
        f.rng.range = () => 70;                     // every random try lands in the top left corner
        const s = f.spawnSpot();
        expect(f.blocked(s.x, s.y, 30)).toBe(false);
    });
});

describe('the Nave pews', () =>
{
    const k = 2560 / 1493;        // painting pixels to game units
    const byPews = (e) => e.x < 370 * k && e.y > 410 * k;

    it('never hangs a Leadspout on the pews or on the open floor in front of them', () =>
    {
        const f = make('paintedNave', 1);
        expect(f.spoutSpots.filter(byPews)).toEqual([]);
        for (let i = 0; i < 5000; i++) { expect(byPews(f.wallSpot())).toBe(false); }
    });

    // These three seeds left the bot circling the rubble for good, with Leadspouts by the pews.
    it.each([ 3, 5, 11 ])('lets the bot finish a fight that used to stall (%i)', (s) =>
    {
        const f = new Fight({
            arena: 'paintedNave', depth: 3 + s % 6, kind: 'fight', clock: (3 + s % 6) * 75, seed: 9000 + (s * 3 + 1) * 7919,
            build: { panes: [], roundels: {}, tempers: [], tool: 'shardcast', lens: 'clear', counters: {} }, carry: { integrity: 100000, maxIntegrity: 100000, ardor: 30 }
        });
        const mem = {};
        while (!f.over && f.time < 200) { f.step(1 / 60, botInput(f, mem)); }
        expect(f.over).toBe('cleared');
    }, 30000);
});

describe('Leadspouts on painted walls', () =>
{
    // John's screenshots (2026-12-22): two or three hung side by side read as one lump of stone.
    it.each([ 'painted', 'paintedNave' ])('never hangs two side by side (%s)', (arena) =>
    {
        for (let s = 0; s < 8; s++)
        {
            const f = new Fight({
                arena, depth: 3 + s % 6, kind: 'fight', clock: (3 + s % 6) * 75, seed: 9000 + (s * 3 + 1) * 7919,
                build: { panes: [], roundels: {}, tempers: [], tool: 'shardcast', lens: 'clear', counters: {} }, carry: { integrity: 100000, maxIntegrity: 100000, ardor: 30 }
            });
            const mem = {};
            let worst = Infinity;
            while (!f.over && f.time < 200)
            {
                f.step(1 / 60, botInput(f, mem));
                const sp = f.enemies.filter(e => e.type === 'leadspout' && !e.dead);
                for (let i = 0; i < sp.length; i++) { for (let j = i + 1; j < sp.length; j++) { worst = Math.min(worst, Math.hypot(sp[i].x - sp[j].x, sp[i].y - sp[j].y)); } }
            }
            expect(worst).toBeGreaterThanOrEqual(150);
            expect(f.over).toBe('cleared');
        }
    }, 120000);

    // The back walls face the camera, so every spot on them shows the front view, plaque flat on the wall.
    it.each([ 'painted', 'paintedNave' ])('shows the front view on the back wall (%s)', (arena) =>
    {
        const f = make(arena, 1);
        for (const s of f.spoutSpots)
        {
            const w = spoutWall(f, s);
            if (s.y < f.H * 0.6) { expect(w.front).toBe(true); }
        }
    });
});

describe('Leadspouts in painted spouts', () =>
{
    // John (2026-12-22): sprite spouts never fit the painted walls and landed on windows and the
    // open door. In the Side Chapel they now wake only in the stone spouts painted into its walls.
    it('wake only in a painted spout, one Leadspout per spout, and none once all are awake', () =>
    {
        const f = make('painted', 3);
        expect(f.spoutSpots.length).toBe(f.arena.spouts.length);
        const used = new Set();
        for (let i = 0; i < f.arena.spouts.length; i++)
        {
            const s = f.wallSpot();
            expect(s.spout).toBeGreaterThanOrEqual(0);
            expect(used.has(s.spout)).toBe(false);
            used.add(s.spout);
            f.spawn('leadspout', s.x, s.y).spout = s.spout;
        }
        expect(f.wallSpot()).toBe(null);
    });

    it('stands each one under its spout, about as far down as it hangs, on open floor', () =>
    {
        const f = make('painted', 1);
        f.spoutSpots.forEach((s, i) =>
        {
            const m = f.arena.spouts[i].mouth;
            expect(s.x).toBe(m.x);
            expect(s.y - m.y).toBeGreaterThanOrEqual(45);
            expect(s.y - m.y).toBeLessThan(100);
            expect(f.blocked(s.x, s.y, 14)).toBe(false);
        });
    });
});
