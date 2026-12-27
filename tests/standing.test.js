// The Standing Lens test: it plants itself when he fires and keeps firing while he walks away.
import { describe, it, expect } from 'vitest';
import { Fight } from '../src/sim/fight.js';
import { gathered, plantSummary } from '../src/sim/standing.js';

const idle = { mx: 0, my: 0, aim: 0, beam: false, dash: false, flare: false, tool: false };
const hold = { ...idle, beam: true };
const away = { ...hold, mx: -1 };

function stage (foes = [], ardor = 100, panes = [])
{
    const f = new Fight({ arena: 'nave', depth: 1, kind: 'fight', build: { panes, roundels: {}, tempers: [], tool: 'shardcast', lens: 'standing', counters: {} }, carry: { integrity: 1e6, maxIntegrity: 1e6, ardor }, clock: 0, seed: 3, bendBonus: 1, waves: [ { t: 99, type: 'hollow', n: 1 } ] });
    f.walls = []; f.pews = []; f.pillars = []; f.shafts = [];
    f.player.x = 900; f.player.y = 400; f.player.ardor = ardor;
    const out = foes.map(([ type, dx, dy ]) => { const e = f.spawn(type, f.player.x + dx, f.player.y + dy); e.spawnT = 0; e.hp = e.maxHp = 1000; return e; });
    return { f, p: f.player, out };
}
// Keeps him in one place, whatever he presses.
const still = (f, x, y, seconds, inp = hold) => { for (let i = 0; i < Math.round(seconds * 60); i++) { f.player.x = x; f.player.y = y; f.step(1 / 60, inp); } };
const run = (f, inp, seconds) => { for (let i = 0; i < Math.round(seconds * 60); i++) { f.step(1 / 60, inp); } };

describe('the Standing Lens', () =>
{
    it('stands where he started firing and fires from there while he walks away', () =>
    {
        const { f, p } = stage();
        f.step(1 / 60, hold);
        const at = { x: f.planted.x, y: f.planted.y };
        expect(at.x - p.x).toBeCloseTo(48, 5);
        run(f, away, 1);
        expect(p.x).toBeLessThan(at.x - 200);
        expect(f.planted).toMatchObject(at);
        expect(f.beamFiring).toBe(true);
        expect(f.beamTrace.points[0]).toEqual(at);
    });

    it('is aimed by where he stands, whatever he points at', () =>
    {
        const { f, p } = stage();
        f.step(1 / 60, hold);
        const q = f.planted;
        still(f, q.x - 100, q.y + 100, 1, { ...hold, aim: 2 });
        expect(q.a).toBeCloseTo(-Math.PI / 4, 2);
        expect(p.aim).toBe(2);
        const b = f.beamTrace.points;
        expect(Math.atan2(b[1].y - b[0].y, b[1].x - b[0].x)).toBeCloseTo(-Math.PI / 4, 2);
        // The long way round, across the seam where angles jump from 180 to -180.
        still(f, q.x + 100, q.y + 5, 1.5);
        expect(Math.cos(q.a - Math.atan2(-5, -100))).toBeCloseTo(1, 4);
    });

    it('swings instead of jumping, and holds its line when he walks over it', () =>
    {
        const { f } = stage();
        f.step(1 / 60, hold);
        const q = f.planted;
        still(f, q.x + 100, q.y, 0.1);
        expect(Math.abs(q.a)).toBeLessThan(21 * Math.PI / 180);
        const a = q.a;
        still(f, q.x + 3, q.y + 3, 0.5);
        expect(q.a).toBe(a);
    });

    it('is drawn toward an enemy close to the line, and not to one farther off it', () =>
    {
        const near = stage([ [ 'hollow', 448, 40 ] ]), far = stage([ [ 'hollow', 448, 120 ] ]);
        for (const s of [ near, far ]) { const { x, y } = s.p; for (let i = 0; i < 30; i++) { s.out[0].x = x + 448; s.out[0].cd = 9; still(s.f, x, y, 1 / 60); } }
        expect(near.f.planted.a).toBeGreaterThan(0.04);
        expect(far.f.planted.a).toBeCloseTo(0, 5);
    });

    it('is wider and stronger the farther back he stands', () =>
    {
        expect([ gathered(48), gathered(144), gathered(240), gathered(400) ]).toEqual([ 0, 0.5, 1, 1 ]);
        const burn = (back) =>
        {
            const { f, p, out } = stage([ [ 'hollow', 300, 0 ], [ 'hollow', 200, 35 ] ], 80);
            const { x, y } = p;
            f.step(1 / 60, hold);
            for (let i = 0; i < 60; i++) { out[0].x = x + 300; out[0].y = y; out[1].x = x + 200; out[1].y = y + 35; out[0].cd = out[1].cd = 9; f.planted.a = 0; still(f, x - back, y, 1 / 60); }
            return out.map(e => 1000 - e.hp);
        };
        const by = burn(0), back = burn(200);
        expect(by[1]).toBe(0);
        expect(back[1]).toBeGreaterThan(30);
        expect(back[0] / by[0]).toBeGreaterThan(1.6);
    });

    it('burns what stands between him and the lens at half strength, and goes on through', () =>
    {
        const { f, p, out } = stage([ [ 'hollow', -80, 0 ], [ 'hollow', 200, 0 ] ], 80);
        const { x, y } = p;
        f.step(1 / 60, hold);
        for (let i = 0; i < 60; i++) { out[0].x = x - 80; out[1].x = x + 200; out[0].y = out[1].y = y; out[0].cd = out[1].cd = 9; still(f, x - 200, y, 1 / 60); }
        const [ a, b ] = out.map(e => 1000 - e.hp);
        expect(a).toBeGreaterThan(15);
        expect(b).toBeGreaterThan(3 * a);
    });

    it('comes back when he lets go, and can be planted again a quarter second later', () =>
    {
        const { f, p } = stage();
        run(f, away, 0.5);
        f.step(1 / 60, idle);
        expect(f.planted).toBe(null);
        expect(f.beamFiring).toBe(false);
        run(f, hold, 0.2);
        expect(f.planted).toBe(null);
        run(f, hold, 0.1);
        expect(f.planted.x - p.x).toBeCloseTo(48, 5);
    });

    it('comes back when he walks more than 450 away, then plants again beside him if he still holds', () =>
    {
        const { f, p } = stage();
        let most = 0;
        for (let i = 0; i < 240 && !f.plants.far; i++) { f.step(1 / 60, away); if (f.planted) { most = Math.max(most, f.planted.x - p.x); } }
        expect(f.plants.far).toBe(1);
        expect(most).toBeGreaterThan(440);
        expect(most).toBeLessThanOrEqual(450);
        run(f, hold, 0.4);
        expect(f.planted.x - p.x).toBeLessThan(60);
    });

    it('goes out when stone stands between them, but not from a pillar he only runs past', () =>
    {
        const { f, p } = stage();
        f.step(1 / 60, hold);
        f.pillars = [ { x: (p.x + f.planted.x) / 2, y: p.y, r: 5 } ];
        run(f, hold, 0.3);
        expect(f.planted).not.toBe(null);
        f.pillars = [];
        run(f, hold, 0.3);
        expect(f.planted.cutT).toBe(0);
        f.pillars = [ { x: (p.x + f.planted.x) / 2, y: p.y, r: 5 } ];
        run(f, hold, 0.4);
        expect(f.plants.cut).toBe(1);
    });

    it('is not cut by an enemy on the thread', () =>
    {
        const { f } = stage([ [ 'effigy', -60, 0 ] ]);
        run(f, away, 0.6);
        expect(f.planted).not.toBe(null);
    });

    it('stays lit through a dash', () =>
    {
        const { f, p } = stage();
        f.step(1 / 60, hold);
        f.step(1 / 60, { ...away, dash: true });
        expect(p.dashT).toBeGreaterThan(0);
        for (let i = 0; i < 20; i++) { f.step(1 / 60, away); expect(f.beamFiring).toBe(true); }
    });

    it('costs and deals the same as the Clear Lens beside it, and planting is not a bend', () =>
    {
        const { f, p, out } = stage([ [ 'hollow', 300, 0 ] ]);
        for (let i = 0; i < 60; i++) { out[0].x = p.x + 300; out[0].y = p.y; out[0].cd = 9; f.step(1 / 60, hold); }
        expect(p.ardor).toBeCloseTo(80, 0);
        expect(f.tally.bent).toBe(0);
        expect(1000 - out[0].hp).toBeGreaterThan(45);
        expect(1000 - out[0].hp).toBeLessThan(80);    // a full gauge opens with the stronger blast
    });

    it('is never planted past what is in front of him, or inside something solid', () =>
    {
        const { f, p } = stage([ [ 'hollow', 40, 0 ] ]);
        f.step(1 / 60, hold);
        expect(f.planted.x).toBeLessThan(p.x + 40 - 10);
        const g = stage().f;
        g.pews = [ { x: g.player.x + 30, y: g.player.y - 50, w: 200, h: 100 } ];
        g.step(1 / 60, hold);
        expect(g.blocked(g.planted.x, g.planted.y, 8)).toBe(false);
    });

    it('is put away when the fight ends, and says how it was used', () =>
    {
        const { f } = stage();
        run(f, away, 1);
        f.end('cleared');
        expect(f.planted).toBe(null);
        const s = plantSummary(f.plants);
        expect(s).toMatchObject({ plants: 1, cut: 0, too_far: 0 });
        expect(s.walked).toBeGreaterThan(200);
        expect(plantSummary({ n: 0 })).toBe(null);
    });
});
