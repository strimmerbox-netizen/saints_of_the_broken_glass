// The Lighthouse test: a short beam that swings across an arc in front of him while he holds.
import { describe, it, expect } from 'vitest';
import { traceBeam } from '../src/beam.js';
import { Fight } from '../src/sim/fight.js';
import { sweepSummary } from '../src/sim/lighthouse.js';
import { LIGHT } from '../src/sim/data.js';

const idle = { mx: 0, my: 0, aim: 0, beam: false, dash: false, flare: false, tool: false };
const hold = { ...idle, beam: true };

function stage (foes = [], ardor = 80, panes = [])
{
    const f = new Fight({ arena: 'nave', depth: 1, kind: 'fight', build: { panes, roundels: {}, tempers: [], tool: 'shardcast', lens: 'lighthouse', counters: {} }, carry: { integrity: 1e6, maxIntegrity: 1e6, ardor }, clock: 0, seed: 3, bendBonus: 1, waves: [ { t: 99, type: 'hollow', n: 1 } ] });
    f.walls = []; f.pews = []; f.pillars = []; f.shafts = [];
    f.player.x = 900; f.player.y = 400; f.player.ardor = ardor;
    const out = foes.map(([ type, x, y ]) => { const e = f.spawn(type, 900 + x, 400 + y); e.spawnT = 0; e.hp = e.maxHp = 1000; return e; });
    return { f, p: f.player, out };
}
const run = (f, inp, seconds) => { for (let i = 0; i < Math.round(seconds * 60); i++) { f.step(1 / 60, inp); } };
const lost = (e) => 1000 - e.hp;

describe('the Lighthouse', () =>
{
    it('touches everything around the front of him once in a swing, and nothing behind him or far away', () =>
    {
        const { f, out } = stage([ [ 'hollow', 60, 85 ], [ 'hollow', 110, 0 ], [ 'hollow', 60, -85 ], [ 'hollow', -110, 0 ], [ 'hollow', 0, 420 ] ]);
        run(f, hold, 0.3);
        expect(f.sweepLog).toHaveLength(1);
        expect(f.sweepLog[0].hits).toBe(3);
        for (const e of out.slice(0, 3)) { expect(lost(e)).toBeGreaterThanOrEqual(24); expect(lost(e)).toBeLessThanOrEqual(48); }
        expect(lost(out[3]) + lost(out[4])).toBe(0);
    });

    it('swings twice a second, each way in turn, for the light the beam would use', () =>
    {
        const { f, p } = stage();
        const sides = [];
        for (let i = 0; i < 120; i++) { const had = !!f.sweep; f.step(1 / 60, hold); if (f.sweep && !had) { sides.push(Math.sign(f.sweep.from)); } }
        expect(sides).toEqual([ -1, 1, -1, 1 ]);
        expect(p.ardor).toBe(40);
    });

    it('finishes a swing he has begun, with the aim it began with', () =>
    {
        const { f } = stage([ [ 'hollow', 60, 85 ] ]);
        f.step(1 / 60, hold);
        run(f, { ...idle, aim: Math.PI, dash: true }, 0.3);
        expect(f.sweepLog[0].hits).toBe(1);
        expect(f.sweep).toBe(null);
        expect(f.beamFiring).toBe(false);
        run(f, idle, 0.6);
        expect(f.sweepLog).toHaveLength(1);
        expect(Math.abs(f.sweepTurn)).toBeLessThan(0.01);
    });

    it('is thrown farther by glass, up to a cap, and pays double once after a bend', () =>
    {
        const foe = (id, x, y) => ({ id, x, y, r: 16, mat: 'glass' });
        const rules = { ...LIGHT.beam, maxLen: 200, bendLen: 150, lenCap: 500 };
        const reach = (enemies) => { const q = traceBeam({ walls: [], litter: [], pillars: [], enemies }, 0, 0, 0, rules).points; let d = 0; for (let i = 1; i < q.length; i++) { d += Math.hypot(q[i].x - q[i - 1].x, q[i].y - q[i - 1].y); } return d; };
        expect(reach([])).toBeCloseTo(200, 5);
        expect(reach([ foe(1, 100, 12) ])).toBeCloseTo(350, 5);
        const { f, out } = stage([ [ 'hollow', 90, 0 ], [ 'hollow', 260, 0 ], [ 'hollow', 250, 60 ], [ 'hollow', 250, -60 ] ]);
        run(f, hold, 0.3);
        const far = out.slice(1).map(lost);
        expect(Math.max(...far)).toBe(48);
        for (const v of far) { expect([ 0, 24, 48 ]).toContain(v); }
    });

    it('stops at stone', () =>
    {
        const { f, out } = stage([ [ 'hollow', 150, 0 ] ]);
        f.pillars = [ { x: 970, y: 400, r: 30 } ];
        run(f, hold, 0.3);
        expect(lost(out[0])).toBe(0);
    });

    it('is weak, shorter and unbent without light, and costs nothing then', () =>
    {
        const { f, p, out } = stage([ [ 'hollow', 100, 0 ], [ 'hollow', 100, 150 ] ], 0);
        run(f, hold, 0.3);
        expect(lost(out[0])).toBeCloseTo(24 * 0.35, 5);
        expect(lost(out[1])).toBe(0);
        expect(p.ardor).toBe(0);
        expect(f.sweepLog[0]).toMatchObject({ dim: true, bent: false });
    });

    it('works with every beam upgrade', () =>
    {
        const { f } = stage([ [ 'hollow', 90, 0 ], [ 'hollow', 70, 70 ] ], 100, [ 'heraldsGilt', 'mirrorOfVanity', 'prismPride', 'bronzePeal', 'tollingPulse' ]);
        let gold = 0;
        for (let i = 0; i < 90; i++) { f.step(1 / 60, hold); gold += f.beamTraces.some(t => t.ray); }
        run(f, idle, 0.3);
        expect(gold).toBeGreaterThan(0);
        expect(gold).toBeLessThanOrEqual(3);
        expect(f.lastToll).toBeGreaterThan(0);
    });

    it('is put away when the fight ends, and says how it went', () =>
    {
        const { f } = stage([ [ 'hollow', 90, 0 ] ]);
        run(f, hold, 0.55);
        f.end('cleared');
        expect([ f.sweep, f.sweepTrail.length, f.beamFiring ]).toEqual([ null, 0, false ]);
        expect(sweepSummary(f.sweepLog)).toMatchObject({ sweeps: 1, enemies: 1, missed_pct: 0 });
        expect(sweepSummary([])).toBe(null);
    });
});
