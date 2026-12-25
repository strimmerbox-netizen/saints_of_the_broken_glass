// What a save keeps when the player quits or the page closes (src/sim/run.js, "saves").
import { describe, it, expect, beforeEach, afterEach } from 'vitest';
import { Fight, STEP } from '../src/sim/fight.js';
import * as R from '../src/sim/run.js';

const still = { mx: 0, my: 0, aim: 0, beam: false, dash: false, flare: false, tool: false };
let writes;
beforeEach(() =>
{
    const m = new Map(); writes = 0;
    globalThis.localStorage = { getItem: k => m.has(k) ? m.get(k) : null, setItem: (k, v) => { writes++; m.set(k, String(v)); }, removeItem: k => m.delete(k) };
    R.useSlot(1);
});
afterEach(() => { delete globalThis.localStorage; });

// Enters the first room the way the map does.
function enterRoom (health = 80, type = 'fight')
{
    const run = R.newRun(42, 'shardcast');
    run.integrity = health;
    R.save(run);
    const nd = R.enter(run, 0);
    if (type !== 'fight') { nd.type = type; if (type === 'boss') { nd.arena = 'tower'; } }
    R.saveAt(run, { scene: 'Fight' });
    return run;
}
const finish = (run, over) => { const f = new Fight(R.fightOptions(run)); f.step(STEP, still); f.over = over; f.time = 30; return f; };

describe('after a win', () =>
{
    it('keeps Ardor gathered on the walk to the door, and still comes back at the reward', () =>
    {
        const run = enterRoom(80);
        const f = finish(run, 'cleared');
        const reward = R.finishFight(run, f);
        R.saveAt(run, { scene: 'Choice', data: { mode: reward.type, reward } });
        R.keepArdor(run, 88);
        const back = R.load();
        expect(back.ardor).toBe(88);
        expect(back.pending.scene).toBe('Choice');
        expect(back.integrity).toBe(run.integrity);
    });
});

describe('quitting in the middle of a fight', () =>
{
    it('restarts the room with the health he left with, and the same enemies', () =>
    {
        const run = enterRoom(80);
        const first = R.fightOptions(run);
        R.checkpoint(run, 30);
        const back = R.load();
        const again = R.fightOptions(back);
        expect(again.carry.integrity).toBe(30);
        expect(again.seed).toBe(first.seed);
        expect(new Fight(again).schedule).toEqual(new Fight(first).schedule);
        expect(back.pending).toEqual({ scene: 'Fight' });
    });

    it('never gives back more than he came in with', () =>
    {
        const run = enterRoom(80);
        R.checkpoint(run, 30);
        R.checkpoint(run, 95);                               // healed past where he started
        expect(R.fightOptions(R.load()).carry.integrity).toBe(80);
        R.checkpoint(run, 30);
        R.checkpoint(run, 50);                               // healed part of the damage
        expect(R.fightOptions(R.load()).carry.integrity).toBe(50);
    });

    it('can only lose health over repeated tries', () =>
    {
        enterRoom(80);
        let last = 80;
        for (const h of [ 60, 100, 40, 80, 41 ])
        {
            const run = R.load();
            R.checkpoint(run, h);
            const now = R.fightOptions(R.load()).carry.integrity;
            expect(now).toBe(Math.min(last, h));
            last = now;
        }
        expect(last).toBe(40);
    });

    it('keeps nothing else: not Roundel counters, light, Jewels or fight counts', () =>
    {
        const run = enterRoom(80);
        const before = R.load();
        const opts = R.fightOptions(run);
        opts.build.counters.kills = 14;                      // the fight shares these with the run
        run.ardor = 100; run.jewels = 999;
        R.checkpoint(run, 30);
        expect(R.load()).toEqual({ ...before, fightHealth: 30 });
    });

    it('leaves the run being played alone', () =>
    {
        const run = enterRoom(80);
        const was = structuredClone(run);
        R.checkpoint(run, 30);
        expect(run).toEqual(was);
    });

    it('is forgotten once the room is won or the next one is entered', () =>
    {
        enterRoom(80);
        let run = R.load();
        R.checkpoint(run, 30);
        run = R.load();
        R.finishFight(run, finish(run, 'cleared'));
        expect(run.fightHealth).toBeUndefined();
        expect(run.integrity).toBe(30);
        run.fightHealth = 5;
        R.enter(run, R.reachable(run)[0]);
        expect(R.startHealth(run)).toBe(30);
    });

    it('does not write into another run, another room or a room already won', () =>
    {
        const run = enterRoom(80);
        const old = structuredClone(run);
        R.saveAt(run, null);
        R.checkpoint(run, 10);
        expect(R.load().fightHealth).toBeUndefined();        // already past the fight
        R.enter(run, R.reachable(run)[0]);
        R.saveAt(run, { scene: 'Fight' });
        R.checkpoint(old, 10);
        expect(R.load().fightHealth).toBeUndefined();        // an earlier room
        R.save(R.newRun(43, 'embers'));
        R.checkpoint(run, 10);
        expect(R.load().fightHealth).toBeUndefined();        // another run
    });

    it('loads saves made before this existed', () =>
    {
        enterRoom(80);
        expect(R.fightOptions(R.load()).carry.integrity).toBe(80);
    });
});

describe('the end of a run', () =>
{
    for (const [ over, type, wins ] of [ [ 'shattered', 'fight', 0 ], [ 'cleared', 'boss', 1 ] ])
    {
        it(`${over === 'cleared' ? 'a win' : 'a death'} is counted once and removes the run in one write`, () =>
        {
            const run = enterRoom(80, type);
            const f = finish(run, over);
            R.finishFight(run, f);
            const w = writes;
            R.settle(run);
            expect(writes).toBe(w + 1);
            expect(R.load()).toBe(null);
            const meta = R.meta();
            expect([ meta.wins, meta.bestDepth ]).toEqual([ wins, 1 ]);
            const s = structuredClone(run.stats);
            R.finishFight(run, f); R.settle(run); R.settle(run); R.checkpoint(run, 50);
            expect(R.load()).toBe(null);
            expect(R.meta()).toEqual(meta);
            expect(run.stats).toEqual(s);
        });
    }

    it('does not touch a newer run', () =>
    {
        const run = enterRoom(80);
        run.result = 'shattered';
        R.save(R.newRun(43, 'embers'));
        R.settle(run);
        expect(R.load().seed).toBe(43);
    });

    it('does nothing to a run still going', () =>
    {
        const run = enterRoom(80);
        R.settle(run);
        expect(R.load()).not.toBe(null);
        expect(run.settled).toBeUndefined();
    });
});

describe('a won room', () =>
{
    it('comes back at the same offer, with Jewels and time counted once', () =>
    {
        const run = enterRoom(80);
        const f = finish(run, 'cleared');
        const reward = R.finishFight(run, f);
        R.saveAt(run, { scene: 'Choice', data: { mode: reward.type, reward } });
        const jewels = run.jewels;
        expect(R.finishFight(run, f)).toBe(reward);
        const back = R.load();
        expect(back.pending.data.reward).toEqual(reward);
        expect([ back.jewels, back.clock, back.stats.fights ]).toEqual([ jewels, 30, 1 ]);
        expect(run.jewels).toBe(jewels);
    });
});

it('plays on without saving when storage is blocked', () =>
{
    delete globalThis.localStorage;
    const run = R.newRun(1, 'shardcast');
    R.enter(run, 0);
    expect(() => { R.saveAt(run, { scene: 'Fight' }); R.checkpoint(run, 10); run.result = 'shattered'; R.settle(run); }).not.toThrow();
});
