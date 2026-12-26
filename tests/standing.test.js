// The Standing Lens test: it plants itself when he fires and keeps firing while he walks away.
import { describe, it, expect } from 'vitest';
import { Fight } from '../src/sim/fight.js';
import { heldAim, plantSummary } from '../src/sim/standing.js';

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

    it('is aimed from where it stands, and he keeps his own aim', () =>
    {
        const { f, p } = stage();
        f.step(1 / 60, hold);
        f.step(1 / 60, { ...hold, aim: 0.3, lensAim: 1 });
        expect(f.planted.a).toBeCloseTo(1, 5);
        expect(p.aim).toBe(0.3);
        const b = f.beamTrace.points;
        expect(Math.atan2(b[1].y - b[0].y, b[1].x - b[0].x)).toBeCloseTo(1, 5);
    });

    it('turns at most 120 degrees to either side, and stops there', () =>
    {
        const deg = Math.PI / 180;
        expect(heldAim({ a0: 0 }, 100 * deg)).toBeCloseTo(100 * deg, 5);
        expect(heldAim({ a0: 0 }, 170 * deg)).toBeCloseTo(120 * deg, 5);
        expect(heldAim({ a0: 0 }, -170 * deg)).toBeCloseTo(-120 * deg, 5);
        // Across the seam where angles jump from 180 to -180.
        expect(Math.cos(heldAim({ a0: 170 * deg }, -170 * deg) - 190 * deg)).toBeCloseTo(1, 5);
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

    it('costs and deals the same as the Clear Lens, and planting is not a bend', () =>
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
