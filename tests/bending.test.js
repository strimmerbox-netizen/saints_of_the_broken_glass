// The bent light experiment: extra damage for what the beam hits after glass bends it.
import { describe, it, expect } from 'vitest';
import { Fight, STEP } from '../src/sim/fight.js';
import { botInput } from '../src/sim/bot.js';

const make = (opts = {}) => new Fight({
    arena: 'painted', depth: 5, kind: 'fight', clock: 375, seed: 77,
    build: { panes: [], roundels: {}, tempers: [], tool: 'shardcast', lens: 'clear', counters: {} },
    carry: { integrity: 1e6, maxIntegrity: 1e6, ardor: 80 }, ...opts
});

// One step of beam at a Lapsed hit off center, with a second one where the beam goes after it bends.
function shot (opts = {}, still = {})
{
    const f = make(opts);
    f.schedule = []; f.enemies.length = 0;
    const p = f.player;
    const first = f.spawn('hollow', p.x - 6, p.y - 100);
    first.spawnT = 0; first.hp = first.maxHp = 1e6;
    const aim = -Math.PI / 2;
    f.player.aim = aim;
    const tr = f.beamShape(false)[0];
    const b = tr.bendPts[0];
    const second = f.spawn('hollow', b.x + Math.cos(b.a) * 80, b.y + Math.sin(b.a) * 80);
    second.spawnT = 0; second.hp = second.maxHp = 1e6;
    Object.assign(p, still);
    f.step(STEP, { mx: 0, my: 0, aim, beam: true, dash: false, flare: false, tool: false });
    return { f, first: 1e6 - first.hp, second: 1e6 - second.hp };
}

describe('bent light', () =>
{
    it('is off unless a fight asks for it', () =>
    {
        const s = shot();
        expect(s.first).toBeGreaterThan(0);
        expect(s.second).toBeCloseTo(s.first, 6);
    });

    it('adds the bonus after a bend and leaves the first hit alone', () =>
    {
        const off = shot(); const on = shot({ bendBonus: 0.5 });
        expect(on.first).toBeCloseTo(off.first, 6);
        expect(on.second).toBeCloseTo(off.second * 1.5, 6);
        expect(on.f.tally.bent).toBeCloseTo(on.second, 6);
    });

    it('counts once however many bends there were, unless told to stack', () =>
    {
        const flat = make({ bendBonus: 0.5 }); const stack = make({ bendBonus: 0.25, bendMax: 4 });
        expect([ 0, 1, 2, 4 ].map(n => flat.bendMul({ bendsBefore: n }))).toEqual([ 1, 1.5, 1.5, 1.5 ]);
        expect([ 0, 1, 2, 4 ].map(n => stack.bendMul({ bendsBefore: n }))).toEqual([ 1, 1.25, 1.5, 2 ]);
    });

    it('does nothing for the dim beam, which stops at the first enemy', () =>
    {
        const s = shot({ bendBonus: 0.5 }, { ardor: 0 });
        expect(s.first).toBeGreaterThan(0);
        expect(s.second).toBe(0);
    });

    it('leaves a planned fight identical when the bonus is 0', () =>
    {
        const run = (opts) =>
        {
            const f = make(opts); const mem = {};
            for (let i = 0; i < 1200; i++) { f.step(STEP, botInput(f, mem, 'geometric')); }
            return [ f.player.x, f.player.y, f.tally.dealt, f.enemies.length ];
        };
        expect(run({ bendBonus: 0 })).toEqual(run({}));
    });
});
