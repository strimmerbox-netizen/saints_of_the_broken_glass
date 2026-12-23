// The steadier aim experiment, and the practice fights the tester page starts.
import { describe, it, expect, beforeEach, vi } from 'vitest';
import { traceBeam } from '../src/beam.js';
import { aimHelp, SIDE } from '../src/aim.js';
import { LIGHT } from '../src/sim/data.js';
import { Fight, STEP } from '../src/sim/fight.js';
import { PRACTICE, practiceRun } from '../src/sim/practice.js';
import * as R from '../src/sim/run.js';

const deg = 180 / Math.PI;
// How far the beam turns, in degrees, when it strikes an enemy this share of its radius off center.
const bend = (share, rules) =>
{
    const tr = traceBeam({ walls: [], litter: [], pillars: [], enemies: [ { id: 1, x: 300, y: share * 14, r: 14, mat: 'glass' } ] }, 0, 0, 0, rules);
    return tr.bendPts.length ? tr.bendPts[0].a * deg : 0;
};
const soft = { ...LIGHT.beam, softBend: LIGHT.softBend };

describe('steadier bend', () =>
{
    it('leaves the normal beam all or nothing', () =>
    {
        expect(bend(0.05, LIGHT.beam)).toBeCloseTo(-25, 6);
        expect(bend(-0.05, LIGHT.beam)).toBeCloseTo(25, 6);
    });

    it('goes straight near the center and reaches the full bend halfway out', () =>
    {
        expect(bend(0.08, soft)).toBe(0);
        expect(bend(0.3, soft)).toBeCloseTo(-12.5, 6);
        expect(bend(-0.3, soft)).toBeCloseTo(12.5, 6);
        expect(bend(0.5, soft)).toBeCloseTo(-25, 6);
        expect(bend(0.9, soft)).toBeCloseTo(-25, 6);
    });

    it('never jumps as the aim crosses the center', () =>
    {
        for (let s = -0.9; s < 0.9; s += 0.01) { expect(Math.abs(bend(s + 0.01, soft) - bend(s, soft))).toBeLessThan(1); }
    });

    it('is off unless a fight asks for it', () =>
    {
        expect(new Fight(R.fightOptions(practiceRun('chapel'))).beamRules).toBe(LIGHT.beam);
        expect(new Fight({ ...R.fightOptions(practiceRun('chapel')), steady: true }).beamRules.softBend).toBe(LIGHT.softBend);
    });
});

describe('aim help', () =>
{
    const from = { x: 0, y: 0 };
    const enemy = (mat = 'glass') => [ { id: 1, x: 300, y: 0, r: 14, mat, spawnT: 0 } ];
    const share = (aim) => Math.sin(aim) * 300 / 14;     // where the shot passes, as a share of the radius

    it('normally closes most of the gap to the center', () =>
    {
        expect(aimHelp(enemy(), from, 0.1, 0.22)).toBeCloseTo(0.02, 6);
    });

    it('keeps the side of a glass enemy you aim at when steady', () =>
    {
        expect(share(aimHelp(enemy(), from, 0.1, 0.22, true))).toBeCloseTo(SIDE, 2);
        expect(share(aimHelp(enemy(), from, -0.1, 0.22, true))).toBeCloseTo(-SIDE, 2);
    });

    it('leaves an aim that already strikes it alone when steady', () =>
    {
        expect(aimHelp(enemy(), from, 0.02, 0.22, true)).toBe(0.02);
    });

    it('still pulls to the center of what does not bend light', () =>
    {
        expect(aimHelp(enemy('stone'), from, 0.1, 0.22, true)).toBeCloseTo(0.02, 6);
    });

    it('leaves a wide miss alone', () =>
    {
        for (const steady of [ false, true ]) { expect(aimHelp(enemy(), from, 0.5, 0.22, steady)).toBe(0.5); }
    });
});

describe('practice fights', () =>
{
    let store;
    beforeEach(() =>
    {
        store = new Map();
        vi.stubGlobal('localStorage', { getItem: k => store.get(k) ?? null, setItem: (k, v) => store.set(k, v), removeItem: k => store.delete(k) });
        return () => vi.unstubAllGlobals();
    });

    it('start and run, the same way every time', () =>
    {
        for (const where of Object.keys(PRACTICE))
        {
            const play = () => { const f = new Fight(R.fightOptions(practiceRun(where))); for (let i = 0; i < 120; i++) { f.step(STEP, { mx: 0, my: 0, aim: 0, beam: true }); } return f; };
            const a = play(); const b = play();
            expect(a.arenaId).toBe(PRACTICE[where].arena);
            expect(a.schedule).toEqual(b.schedule);
            expect(a.enemies.map(e => [ e.type, e.x, e.y ])).toEqual(b.enemies.map(e => [ e.type, e.x, e.y ]));
        }
    });

    it('give the boss fight its whole set of upgrades', () =>
    {
        const run = practiceRun('boss');
        expect(run.panes).toEqual(PRACTICE.boss.panes);
        expect(Object.keys(run.roundels)).toEqual(PRACTICE.boss.roundels);
        expect(run.slots.beam).toBe('heraldsGilt');
    });

    it('never touch the save, win or lose', () =>
    {
        R.initSaves();
        const own = R.newRun(9, 'embers');       // the same seed as the practice fight
        R.save(own);
        const before = [ ...store ];
        const run = practiceRun('boss');
        R.save(run); R.saveAt(run, null); R.checkpoint(run, 5);
        run.result = 'won';
        R.settle(run);
        expect([ ...store ]).toEqual(before);
    });
});
