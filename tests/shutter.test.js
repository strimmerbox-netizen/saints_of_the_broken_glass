// The Shutter lens test: hold to fill, let go to fire one shot.
import { describe, it, expect } from 'vitest';
import { Fight } from '../src/sim/fight.js';
import { fightOptions } from '../src/sim/run.js';
import { PRACTICE, practiceRun } from '../src/sim/practice.js';
import { shotSummary } from '../src/sim/shutter.js';
import { liftAim } from '../src/thumb.js';

const idle = { mx: 0, my: 0, aim: 0, beam: false, dash: false, flare: false, tool: false };
const hold = { ...idle, beam: true };

// An empty floor with whatever stands on it at these offsets from Carre.
function stage (ardor, foes = [], panes = [])
{
    const f = new Fight({ arena: 'nave', depth: 1, kind: 'fight', build: { panes, roundels: {}, tempers: [], tool: 'shardcast', lens: 'shutter', counters: {} }, carry: { integrity: 100, maxIntegrity: 100, ardor }, clock: 0, seed: 3, bendBonus: 1, waves: [ { t: 99, type: 'hollow', n: 1 } ] });
    f.walls = []; f.pews = []; f.pillars = []; f.shafts = [];
    f.player.ardor = ardor;
    const out = foes.map(([ type, dx, dy ]) => { const e = f.spawn(type, f.player.x + dx, f.player.y + dy); e.spawnT = 0; e.hp = e.maxHp = 1000; return e; });
    return { f, p: f.player, out };
}
const run = (f, inp, seconds) => { for (let i = 0; i < Math.round(seconds * 60); i++) { f.step(1 / 60, inp); } };
// Stuck in place, so a second of filling doesn't change the picture.
const still = (f, inp, seconds, es) => { const at = es.map(e => [ e.x, e.y ]); for (let i = 0; i < Math.round(seconds * 60); i++) { es.forEach((e, j) => { [ e.x, e.y ] = at[j]; e.cd = 9; }); f.step(1 / 60, inp); } es.forEach((e, j) => { [ e.x, e.y ] = at[j]; }); };

describe('the Shutter', () =>
{
    it('does nothing to anyone until he lets go, then hits everything in line', () =>
    {
        const { f, p, out } = stage(80, [ [ 'hollow', 200, 0 ], [ 'hollow', 300, 0 ] ]);
        still(f, hold, 1.1, out);
        expect(out.map(e => e.hp)).toEqual([ 1000, 1000 ]);
        expect(p.fill).toBe(1);
        f.step(1 / 60, idle);
        expect(out.map(e => Math.round(1000 - e.hp))).toEqual([ 60, 60 ]);
        expect(f.shotLog).toHaveLength(1);
    });

    it('costs a second of beam light when full, and nothing more while he holds it', () =>
    {
        const { f, p } = stage(80);
        run(f, hold, 3);
        expect(p.ardor).toBeCloseTo(60, 0);
    });

    it('hits twice as hard after a bend', () =>
    {
        const { f, p, out } = stage(80, [ [ 'hollow', 200, 8 ] ]);
        const far = f.spawn('hollow', 0, 0);
        // Struck left of its center, the first one turns the light 25 degrees left.
        const a = -25 * Math.PI / 180;
        far.x = p.x + 200 + 150 * Math.cos(a); far.y = p.y + 150 * Math.sin(a); far.spawnT = 0; far.hp = far.maxHp = 1000;
        still(f, hold, 1.1, [ ...out, far ]);
        f.step(1 / 60, idle);
        expect(1000 - out[0].hp).toBeCloseTo(60, 5);
        expect(1000 - far.hp).toBeCloseTo(120, 5);
        expect(f.shotLog[0].bent).toBe(true);
    });

    it('reaches to the sides only when full, and not behind him', () =>
    {
        const foes = [ [ 'hollow', 200, 42 ], [ 'hollow', 300, -44 ], [ 'hollow', 250, 90 ], [ 'hollow', -40, 10 ] ];
        const { f, out } = stage(80, foes);
        still(f, hold, 1.1, out);
        f.step(1 / 60, idle);
        expect(out.map(e => Math.round(1000 - e.hp))).toEqual([ 60, 60, 0, 0 ]);
        const half = stage(80, foes);
        still(half.f, hold, 0.5, half.out);
        half.f.step(1 / 60, idle);
        expect(half.out.map(e => Math.round(1000 - e.hp))).toEqual([ 0, 0, 0, 0 ]);
    });

    it('does not reach round a pillar or through a raised shield', () =>
    {
        const { f, p, out } = stage(80, [ [ 'hollow', 200, 45 ], [ 'effigy', 300, -45 ] ]);
        f.pillars = [ { x: p.x + 200, y: p.y + 20, r: 8 } ];
        out[1].facing = Math.PI;
        still(f, hold, 1.1, out);
        out[1].facing = Math.PI;
        f.step(1 / 60, idle);
        expect(out.map(e => e.hp)).toEqual([ 1000, 1000 ]);
    });

    it('fires a weaker shot when let go early', () =>
    {
        const { f, out } = stage(80, [ [ 'hollow', 200, 0 ] ]);
        still(f, hold, 0.5, out);
        f.step(1 / 60, idle);
        expect(1000 - out[0].hp).toBeCloseTo(30, 0);
    });

    it('fires dim with no light: weaker, and only the first enemy', () =>
    {
        const { f, out } = stage(0, [ [ 'hollow', 200, 0 ], [ 'hollow', 300, 0 ] ]);
        still(f, hold, 1.1, out);
        f.step(1 / 60, idle);
        expect(1000 - out[0].hp).toBeCloseTo(21, 5);
        expect(out[1].hp).toBe(1000);
    });

    it('waits where it is when the light runs out part way', () =>
    {
        const { f, p } = stage(10);
        run(f, hold, 2);
        expect(p.fill).toBeCloseTo(0.5, 1);
        expect(p.fillDim).toBe(false);
    });

    it('rests before it fills again', () =>
    {
        const { f, p } = stage(80);
        run(f, hold, 0.5);
        f.step(1 / 60, idle);
        run(f, hold, 0.2);
        expect(p.filling).toBe(false);
        run(f, hold, 0.2);
        expect(p.filling).toBe(true);
    });

    it('keeps what is in the lens through a dash', () =>
    {
        const { f, p } = stage(80);
        run(f, hold, 0.5);
        const was = p.fill;
        f.step(1 / 60, { ...idle, mx: 1, dash: true });
        expect(p.dashT).toBeGreaterThan(0);
        expect(p.filling).toBe(true);
        expect(p.fill).toBeCloseTo(was, 1);
        run(f, idle, 0.3);
        expect(f.shotLog).toHaveLength(1);
    });

    it('drops the shot when the fight ends', () =>
    {
        const { f } = stage(80);
        run(f, hold, 0.5);
        f.end('cleared');
        expect(f.player.filling).toBe(false);
        expect(f.beamTraces).toEqual([]);
    });

    it('works with every beam Pane', () =>
    {
        for (const pane of [ 'heraldsGilt', 'bronzePeal', 'tollingPulse', 'prismPride', 'mirrorOfVanity' ])
        {
            const { f, out } = stage(80, [ [ 'hollow', 200, 8 ], [ 'hollow', 320, -40 ] ], [ pane ]);
            still(f, hold, 1.1, out);
            run(f, idle, 2.5);      // long enough for a peal to roll to the end
            expect(f.shotLog).toHaveLength(1);
            expect(f.peals).toHaveLength(0);
        }
    });

    it('sums up its shots', () =>
    {
        expect(shotSummary([])).toBeNull();
        const s = shotSummary([ { fill: 1, held: 1.2, hits: 3, kills: 2, bent: true, dim: false, hurt: 0 }, { fill: 0.5, held: 0.6, hits: 0, kills: 0, bent: false, dim: false, hurt: 12 } ]);
        expect(s).toMatchObject({ shots: 2, full_pct: 50, missed_pct: 50, bent_pct: 50, held: 0.9, enemies: 1.5, kills: 2, hurt: 12 });
    });
});

describe('the set-up fights', () =>
{
    it('put every enemy on open floor, away from him', () =>
    {
        for (const id of [ 'lined', 'scattered', 'guarded', 'panes', 'evensong', 'gutters', 'procession' ])
        {
            const f = new Fight(fightOptions(practiceRun(id, 'shutter'), () => {}));
            expect(f.shutter).toBe(true);
            for (const w of PRACTICE[id].waves.filter(q => q.type !== 'leadspout'))
            {
                expect(f.blocked(w.x, w.y, 18), `${id} ${w.x}, ${w.y}`).toBe(false);
                expect(Math.hypot(w.x - f.player.x, w.y - f.player.y)).toBeGreaterThan(200);
            }
        }
    });
});

describe('lifting the thumb', () =>
{
    it('uses the aim from just before', () =>
    {
        const log = [ 0, 20, 40, 60, 80, 100, 120 ].map(t => ({ t, aim: t < 90 ? 1 : 2 }));
        expect(liftAim(log, 130)).toBe(1);
        expect(liftAim([], 130)).toBeNull();
        expect(liftAim([ { t: 125, aim: 3 } ], 130)).toBe(3);
    });
});
