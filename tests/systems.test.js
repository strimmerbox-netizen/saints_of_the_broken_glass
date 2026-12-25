import { describe, it, expect } from 'vitest';
import { Fight } from '../src/sim/fight.js';
import * as R from '../src/sim/run.js';
import { PANES } from '../src/sim/data.js';
import { botInput } from '../src/sim/bot.js';

const build = (panes = [], tool = 'shardcast', lens = 'clear') => ({ panes, roundels: {}, tempers: [], tool, lens, counters: {} });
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
    const idle = { mx: 0, my: 0, aim: 0, beam: false, dash: false, flare: false, tool: false };

    it('keeps a dim beam on at an empty gauge, weaker and with no bends', () =>
    {
        const f = new Fight({ arena: 'nave', depth: 1, kind: 'fight', build: build(), carry: { ...carry, ardor: 0 }, clock: 0, seed: 3 });
        f.player.ardor = 0;
        const e = f.spawn('hollow', f.player.x + 200, f.player.y); e.spawnT = 0;
        const e2 = f.spawn('hollow', f.player.x + 320, f.player.y); e2.spawnT = 0;
        f.step(1 / 60, { ...idle, beam: true });
        expect(f.beamFiring).toBe(true);
        expect(f.beamDim).toBe(true);
        expect(f.beamTrace.bends).toBe(0);
        expect(f.beamTrace.hits.length).toBe(1);
        expect(e.hp).toBeLessThan(e.maxHp);
        expect(e2.hp).toBe(e2.maxHp);
    });

    it('opens with a brimming blast from a full gauge', () =>
    {
        const f = new Fight({ arena: 'nave', depth: 1, kind: 'fight', build: build(), carry: { ...carry, ardor: 100 }, clock: 0, seed: 3 });
        f.step(1 / 60, { ...idle, beam: true });
        expect(f.beamBrim).toBe(true);
        for (let i = 0; i < 70; i++) { f.step(1 / 60, { ...idle, beam: true }); }
        expect(f.beamBrim).toBe(false);
    });

    it('fires the tool only when pressed', () =>
    {
        const f = new Fight({ arena: 'nave', depth: 1, kind: 'fight', build: build(), carry, clock: 0, seed: 3 });
        for (let i = 0; i < 120; i++) { f.step(1 / 60, idle); }
        expect(f.shots.length).toBe(0);
        f.step(1 / 60, { ...idle, tool: true });
        expect(f.shots.length).toBe(3);
        f.step(1 / 60, { ...idle, tool: true });
        expect(f.shots.length).toBeLessThanOrEqual(3);
    });

    it('throws a Kiln fire that gives light to stand in', () =>
    {
        const f = new Fight({ arena: 'nave', depth: 1, kind: 'fight', build: build([], 'embers'), carry, clock: 0, seed: 3 });
        f.player.aim = 0;
        f.step(1 / 60, { ...idle, tool: true });
        expect(f.embers.length).toBe(1);
        f.player.x = f.embers[0].x; f.player.y = f.embers[0].y;
        const a = f.player.ardor;
        for (let i = 0; i < 30; i++) { f.step(1 / 60, idle); }
        expect(f.player.ardor).toBeGreaterThan(a);
    });

    it("fans Herald's Gilt rays out at bends and rolls Bronze Peal rings down the beam", () =>
    {
        const g = new Fight({ arena: 'nave', depth: 1, kind: 'fight', build: build([ 'heraldsGilt' ]), carry, clock: 0, seed: 3 });
        g.schedule = []; g.enemies = [];
        const a = g.spawn('hollow', g.player.x + 150, g.player.y + 8); a.spawnT = 0;
        g.step(1 / 60, { ...idle, beam: true });
        expect(g.beamTrace.bends).toBeGreaterThan(0);
        expect(g.beamTraces.filter(t => t.ray).length).toBe(2 * g.beamTrace.bends);

        const c = new Fight({ arena: 'nave', depth: 1, kind: 'fight', build: build([ 'bronzePeal' ]), carry: { ...carry, ardor: 100 }, clock: 0, seed: 3 });
        for (let i = 0; i < 62; i++) { c.step(1 / 60, { ...idle, beam: true }); }
        expect(c.peals.length).toBe(1);
    });

    it('splits the Prism lens into three beams', () =>
    {
        const f = new Fight({ arena: 'nave', depth: 1, kind: 'fight', build: build([], 'shardcast', 'prism'), carry, clock: 0, seed: 3 });
        f.step(1 / 60, { ...idle, beam: true });
        expect(f.beamTraces.length).toBe(3);
    });

    it('sends Hollows at Carre instead of parking them in shafts', () =>
    {
        const f = new Fight({ arena: 'nave', depth: 1, kind: 'fight', build: build(), carry, clock: 0, seed: 3 });
        f.schedule = []; f.enemies = [];
        const e = f.spawn('hollow', f.player.x + 600, f.player.y); e.spawnT = 0;
        const d0 = Math.hypot(e.x - f.player.x, e.y - f.player.y);
        for (let i = 0; i < 120; i++) { f.step(1 / 60, idle); }
        expect(Math.hypot(e.x - f.player.x, e.y - f.player.y)).toBeLessThan(d0 - 50);
    });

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

    it('still fills Ardor from the light after a win, but not away from it', () =>
    {
        const f = new Fight({ arena: 'nave', depth: 1, kind: 'fight', build: build(), carry, clock: 0, seed: 3 });
        f.end('cleared');
        const s = f.shafts[0];
        const p = f.player;
        const rest = { mx: 0, my: 0, aim: 0, beam: true, dash: false, flare: false };
        p.ardor = 0;
        p.x = s.x - 200; p.y = s.y - 200;
        if (!f.inShaft(p.x, p.y)) { f.stroll(1 / 60, rest); }
        expect(p.ardor).toBe(0);
        // Doused in the fight: it comes back on its own, then fills him.
        s.dousedT = 1;
        for (let i = 0; i < 240; i++) { p.x = s.x + s.w / 2; p.y = s.y + s.h / 2; f.stroll(1 / 60, rest); }
        expect(p.ardor).toBeGreaterThan(90);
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
