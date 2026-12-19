import { describe, it, expect } from 'vitest';
import { Fight } from '../src/sim/fight.js';
import * as R from '../src/sim/run.js';
import { PANES } from '../src/sim/data.js';
import { botInput } from '../src/sim/bot.js';

const build = (panes = []) => ({ panes, roundels: {}, tempers: [], tool: 'shardcast', counters: {} });
const carry = { integrity: 100, maxIntegrity: 100, ardor: 30 };

function play (opts, seconds)
{
    const f = new Fight(opts);
    const mem = {};
    while (!f.over && f.time < seconds) { f.step(1 / 60, botInput(f, mem)); }
    return f;
}

describe('fight simulation', () =>
{
    it('replays exactly from the same seed and inputs', () =>
    {
        const o = { arena: 'nave', depth: 3, kind: 'fight', carry, clock: 120, seed: 42 };
        const a = play({ ...o, build: build() }, 20);
        const b = play({ ...o, build: build() }, 20);
        expect(a.player.x).toBe(b.player.x);
        expect(a.stats.kills).toBe(b.stats.kills);
    });

    it('drops the beam when the fight ends and keeps it off on the walk out', () =>
    {
        const f = new Fight({ arena: 'nave', depth: 1, kind: 'fight', build: build(), carry, clock: 0, seed: 3 });
        const hold = { mx: 0, my: 0, aim: 0, beam: true, dash: false, flare: false };
        for (let i = 0; i < 30; i++) { f.step(1 / 60, hold); }
        expect(f.beamTrace).not.toBeNull();
        f.end('cleared');
        expect(f.beamFiring).toBe(false);
        expect(f.beamTrace).toBeNull();
        const x0 = f.player.x;
        for (let i = 0; i < 30; i++) { f.stroll(1 / 60, { ...hold, mx: 1 }); }
        expect(f.player.x).toBeGreaterThan(x0);
        expect(f.beamTrace).toBeNull();
        expect(f.beamFiring).toBe(false);
    });

    it('introduces the newest enemy for the depth', () =>
    {
        const f = new Fight({ arena: 'cloister', depth: 5, kind: 'fight', build: build(), carry, clock: 0, seed: 7 });
        expect(f.schedule[0].type).toBe('effigy');
    });

    it('raises enemy health with the difficulty clock', () =>
    {
        const early = new Fight({ arena: 'nave', depth: 1, kind: 'fight', build: build(), carry, clock: 0, seed: 1 });
        const late = new Fight({ arena: 'nave', depth: 1, kind: 'fight', build: build(), carry, clock: 600, seed: 1 });
        expect(late.spawn('hollow', 300, 300).maxHp).toBeGreaterThan(early.spawn('hollow', 300, 300).maxHp);
    });

    it('Toll knocks enemies away and Glare makes them walk to where Carré was', () =>
    {
        const f = new Fight({ arena: 'cloister', depth: 1, kind: 'fight', build: build([ 'gildedCarillon' ]), carry, clock: 0, seed: 3 });
        const e = f.spawn('hollow', 900, 150);
        e.spawnT = 0;
        f.toll(860, 150, 90, 1);
        expect(e.kx).toBeGreaterThan(0);
        expect(e.glareT).toBeGreaterThan(0);
        expect(e.seenX).toBe(f.player.x);
    });

    it('bosses resist repeated Glare', () =>
    {
        const f = new Fight({ arena: 'tower', depth: 9, kind: 'boss', build: build(), carry, clock: 0, seed: 3 });
        const b = f.enemies[0];
        f.glare(b, 4);
        const first = b.glareT;
        b.glareT = 0;
        f.glare(b, 4);
        expect(b.glareT).toBe(first / 2);
    });
});

describe('run', () =>
{
    it('builds a connected Act 1 map that ends in the Carillon', () =>
    {
        const run = R.newRun(123, 'shardcast');
        expect(run.map.at(-1)[0].type).toBe('boss');
        for (let r = 1; r < run.map.length; r++)
        {
            run.map[r].forEach((_, j) => expect(run.map[r - 1].some(n => n.links.includes(j))).toBe(true));
        }
    });

    it("offers only slot Panes on a saint's first offer, and passives need their Pane", () =>
    {
        const run = R.newRun(5, 'shardcast');
        run.row = 0; run.col = 0;
        const first = R.paneOffer(run, 'aurel');
        expect(first.every(id => PANES[id].slot !== 'passive')).toBe(true);
        expect(R.eligible(run, 'prismPride')).toBe(false);
        R.takePane(run, 'heraldsGilt');
        expect(R.eligible(run, 'prismPride')).toBe(true);
    });

    it('a new slot Pane replaces the old one', () =>
    {
        const run = R.newRun(5, 'shardcast');
        R.takePane(run, 'heraldsGilt');
        expect(R.takePane(run, 'bronzePeal')).toBe('heraldsGilt');
        expect(run.panes).toEqual([ 'bronzePeal' ]);
    });

    it('Roundels stack', () =>
    {
        const run = R.newRun(5, 'embers');
        R.takeRoundel(run, 'mason');
        R.takeRoundel(run, 'mason');
        expect(run.roundels.mason).toBe(2);
    });
});
