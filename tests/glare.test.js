// Glare on elites and the boss (src/sim/fight.js, glare).
import { describe, it, expect } from 'vitest';
import { Fight, STEP } from '../src/sim/fight.js';

const still = { mx: 0, my: 0, aim: 0, beam: false, dash: false, flare: false, tool: false };
function duel (type)
{
    const boss = type === 'carillon';
    const f = new Fight({
        arena: boss ? 'tower' : 'nave', depth: boss ? 9 : 5, kind: boss ? 'boss' : 'fight', clock: 300, seed: 11,
        build: { panes: [], roundels: {}, tempers: [], tool: 'shardcast', lens: 'clear', counters: {} },
        carry: { integrity: 1e6, maxIntegrity: 1e6, ardor: 30 }
    });
    if (!boss) { f.schedule = [ { t: 1e9, type: 'hollow', n: 1 } ]; f.waveIdx = 0; }
    const e = boss ? f.enemies[0] : f.spawn(type, 900, 200);
    e.spawnT = 0; e.hp = e.maxHp = 1e9;
    return { f, e };
}
// Tries to Glare it every `every` seconds. Returns each Glare that landed and the share of time it was up.
function hit (type, seconds, every)
{
    const { f, e } = duel(type);
    const landed = []; let up = 0; let next = 0; let steps = 0;
    while (f.time < seconds)
    {
        if (f.time >= next - 1e-9)
        {
            next += every;
            const was = e.glareT;
            f.glare(e, 4);
            if (e.glareT > was) { landed.push([ f.time, e.glareT ]); }
        }
        f.step(STEP, still);
        steps++;
        if (e.glareT > 0) { up++; }
    }
    return { landed, share: up / steps };
}

describe('Glare resistance', () =>
{
    for (const type of [ 'acolyte', 'fallen', 'carillon' ])
    {
        it(`${type}: constant hits give 4, 2, 1 and 0.5 s, then nothing until 10 s after the last`, () =>
        {
            const { landed } = hit(type, 40, STEP);
            expect(landed.slice(0, 8).map(l => l[1])).toEqual([ 4, 2, 1, 0.5, 4, 2, 1, 0.5 ]);
            expect(landed[4][0] - landed[3][0]).toBeCloseTo(10, 1);
        });
    }

    it('is up half of the first minute and 44% over ten under constant hits', () =>
    {
        expect(hit('acolyte', 60, STEP).share).toBeCloseTo(0.5, 2);
        expect(hit('acolyte', 600, STEP).share).toBeCloseTo(0.445, 2);
    });

    it('is never up more than 55% of a minute, whatever the rhythm', () =>
    {
        for (const every of [ 0.25, 0.5, 1, 2, 3, 5, 8, 10.5, 11, 15 ]) { expect(hit('acolyte', 60, every).share, `every ${every} s`).toBeLessThan(0.55); }
    });

    it('a rejected hit changes nothing', () =>
    {
        const { f, e } = duel('acolyte');
        f.glare(e, 4);
        const up = [ e.glareT, e.resistN, e.resistT ];
        f.glare(e, 4);                                      // already Glared
        expect([ e.glareT, e.resistN, e.resistT ]).toEqual(up);
        e.glareT = 0; e.resistN = 4; e.resistT = 3;
        const n = f.stats.glares;
        f.glare(e, 4);                                      // would last 0.25 s
        expect([ e.glareT, e.resistN, e.resistT, f.stats.glares ]).toEqual([ 0, 4, 3, n ]);
    });

    it('normal enemies keep the old rule: a new Glare refreshes the time', () =>
    {
        const { f, e } = duel('hollow');
        f.glare(e, 4);
        for (let i = 0; i < 60; i++) { f.step(STEP, still); }
        f.glare(e, 4);
        expect(e.glareT).toBe(4);
        expect(e.resistN).toBe(0);
    });
});
