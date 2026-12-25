// Mirrors: the Side Chapel's test ones and the Chapter House's (src/sim/data.js), and the bots' fighting styles.
import { describe, it, expect } from 'vitest';
import { Fight, STEP } from '../src/sim/fight.js';
import { FIGHT_STYLES, botInput, playFight } from '../src/sim/bot.js';
import { traceBeam } from '../src/beam.js';
import { LIGHT } from '../src/sim/data.js';
import { pointInPolygon } from '../src/geom.js';

const make = (opts = {}) => new Fight({
    arena: 'painted', depth: 5, kind: 'fight', clock: 375, seed: 77, mirrors: true,
    build: { panes: [], roundels: {}, tempers: [], tool: 'shardcast', lens: 'clear', counters: {} },
    carry: { integrity: 1e6, maxIntegrity: 1e6, ardor: 30 }, ...opts
});
const deg = 180 / Math.PI;
const gap = (a, b) => Math.abs(Math.atan2(Math.sin(a - b), Math.cos(a - b)));
// A point `u` of the way along a mirror, and the direction from it into the room.
function face (f, m, u)
{
    const x = m.ax + (m.bx - m.ax) * u; const y = m.ay + (m.by - m.ay) * u;
    const l = Math.hypot(m.bx - m.ax, m.by - m.ay);
    let nx = -(m.by - m.ay) / l; let ny = (m.bx - m.ax) / l;
    if (f.blocked(x + nx * 30, y + ny * 30, 0)) { nx = -nx; ny = -ny; }
    return { x, y, n: Math.atan2(ny, nx) };
}

describe('mirrors', () =>
{
    it('are off unless a fight asks for them', () =>
    {
        expect(make().mirrors.length).toBe(4);
        expect(make({ mirrors: false }).mirrors.length).toBe(0);
        expect(make({ mirrors: undefined }).walls.some(w => w.mat === 'lead')).toBe(false);
        expect(make({ arena: 'paintedNave' }).mirrors.length).toBe(0);
    });

    it('send the beam back out at the angle it came in, all along their length', () =>
    {
        const f = make();
        for (const m of f.mirrors)
        {
            for (const u of [ 0.03, 0.25, 0.5, 0.75, 0.97 ])
            {
                for (const lean of [ -60, -30, 0, 30, 60 ])
                {
                    const q = face(f, m, u);
                    const from = q.n + lean / deg;
                    const tr = traceBeam({ ...f.beamWorld(), pillars: [], enemies: [] }, q.x + Math.cos(from) * 25, q.y + Math.sin(from) * 25, from + Math.PI, LIGHT.beam);
                    expect(tr.mirrors).toBeGreaterThan(0);
                    const [ , a, b ] = tr.points;
                    expect(gap(Math.atan2(b.y - a.y, b.x - a.x), q.n - lean / deg) * deg).toBeLessThan(0.1);
                }
            }
        }
    });

    it('never trap the beam, at their ends or between two of them', () =>
    {
        const f = make();
        const world = f.beamWorld();
        for (const m of f.mirrors)
        {
            for (const [ x, y ] of [ [ m.ax, m.ay ], [ m.bx, m.by ] ])
            {
                for (let k = -20; k <= 20; k++)
                {
                    const tr = traceBeam(world, 640, 400, Math.atan2(y - 400, x - 640) + k * 1e-4, LIGHT.beam);
                    expect(tr.points.every(p => Number.isFinite(p.x) && Number.isFinite(p.y))).toBe(true);
                    expect(tr.points.length).toBeLessThanOrEqual(LIGHT.beam.maxTotal + 2);
                }
            }
        }
        const facing = [ { ax: 100, ay: 100, bx: 200, by: 100, mat: 'lead', mirror: true }, { ax: 100, ay: 200, bx: 200, by: 200, mat: 'lead', mirror: true } ];
        const tr = traceBeam({ walls: facing, litter: [], pillars: [], enemies: [] }, 150, 150, Math.PI / 2, LIGHT.beam);
        expect(tr.reflections).toBe(LIGHT.beam.maxTotal);
    });

    it('nothing appears on one, and no Leadspout hangs over one', () =>
    {
        const f = make();
        for (const m of f.mirrors) { expect(f.blocked((m.ax + m.bx) / 2, (m.ay + m.by) / 2, 0)).toBe(true); }
        for (const s of f.spoutSpots) { expect(f.nearMirror(s.x, s.y, 40)).toBe(false); }
        expect(f.spoutSpots.length).toBeGreaterThanOrEqual(3);
        for (let i = 0; i < 300; i++)
        {
            const s = f.spawnSpot(); expect(f.nearMirror(s.x, s.y, 30)).toBe(false);
            const w = f.wallSpot(); expect(w && f.nearMirror(w.x, w.y, 40)).toBe(false);
        }
    });

    it('push out whoever is shoved into one', () =>
    {
        const f = make();
        for (const m of f.mirrors)
        {
            for (const u of [ 0.05, 0.5, 0.95 ])
            {
                const q = face(f, m, u);
                const o = { x: q.x + Math.cos(q.n), y: q.y + Math.sin(q.n) };
                for (let i = 0; i < 8; i++) { f.collide(o, 13); }
                expect(f.nearMirror(o.x, o.y, 12.9)).toBe(false);
                expect(f.blocked(o.x, o.y, 0)).toBe(false);
            }
        }
    });

    it('enemies walk around a standing one instead of pressing against it', () =>
    {
        const f = make();
        const m = f.mirrors[2];
        for (const type of [ 'hollow', 'effigy' ])
        {
            for (const u of [ 0.2, 0.5, 0.8 ])
            {
                const g = make();
                g.schedule = [ { t: 1e9, type: 'hollow', n: 1 } ]; g.waveIdx = 0; g.hazardT = 1e9;
                const x = m.ax + (m.bx - m.ax) * u; const y = m.ay + (m.by - m.ay) * u;
                g.player.x = x - 15; g.player.y = y - 60;
                const e = g.spawn(type, x + 12, y + 35);
                while (g.time < 12 && e.y > y - 20) { g.step(STEP, { mx: 0, my: 0, aim: 0, beam: false, dash: false, flare: false, tool: false }); }
                expect(g.time, `${type} at ${u}`).toBeLessThan(12);
            }
        }
    });

    it('straight glass is a test setting: the beam passes through without bending', () =>
    {
        const bent = make({ mirrors: false }); const straight = make({ mirrors: false, straight: true });
        for (const f of [ bent, straight ])
        {
            f.enemies = []; f.spawn('hollow', 640, 400).spawnT = 0;
            f.player.x = 648; f.player.y = 520; f.player.aim = -Math.PI / 2;
        }
        expect(bent.beamShape(false)[0].bends).toBe(1);
        expect(straight.beamShape(false)[0].bends).toBe(0);
        expect(straight.beamShape(false)[0].hits.length).toBe(1);
    });

    it('counts damage after a mirror apart from other damage', () =>
    {
        const f = make();
        f.schedule = [ { t: 1e9, type: 'hollow', n: 1 } ]; f.waveIdx = 0;
        const q = face(f, f.mirrors[3], 0.5);
        const put = (a, d) => ({ x: q.x + Math.cos(q.n + a) * d, y: q.y + Math.sin(q.n + a) * d });
        const p = put(0.5, 150); const t = put(-0.5, 150);
        f.player.x = p.x; f.player.y = p.y; f.player.ardor = 90;
        const e = f.spawn('hollow', t.x, t.y); e.spawnT = 0;
        const hp = e.hp;
        f.step(STEP, { mx: 0, my: 0, aim: Math.atan2(q.y - p.y, q.x - p.x), beam: true, dash: false, flare: false, tool: false });
        expect(f.tally.mirrored).toBeCloseTo(hp - e.hp);
        expect(f.tally.mirrored).toBeGreaterThan(0);
        expect(f.tally.dealt).toBeCloseTo(f.tally.mirrored);
        expect(f.tally.bent).toBe(0);
    });
});

describe('fighting styles', () =>
{
    for (const style of Object.keys(FIGHT_STYLES))
    {
        it(`${style} finishes a fight, the same way each time`, () =>
        {
            const end = [ 0, 1 ].map(() =>
            {
                const f = make({ depth: 3, clock: 225 }); const mem = {};
                while (!f.over && f.time < 200) { f.step(STEP, botInput(f, mem, style)); }
                return [ f.over, f.time, f.player.x, f.player.y, f.rng.next(), f.tally.dealt ];
            });
            expect(end[0][0]).toBe('cleared');
            expect(end[1]).toEqual(end[0]);
        });
    }
});

describe('the Chapter House', () =>
{
    const house = (over = {}) => make({ arena: 'chapterHouse', mirrors: undefined, ...over });

    it('has its mirrors without asking, and can be fought without them', () =>
    {
        expect(house().mirrors.length).toBe(7);
        expect(house({ mirrors: false }).mirrors.length).toBe(0);
    });

    it('lets the beam over the benches to the mirrors, but nobody onto the benches', () =>
    {
        const f = house();
        for (const m of f.mirrors)
        {
            const x = (m.ax + m.bx) / 2; const y = (m.ay + m.by) / 2;
            expect(f.blocked(x, y, 0)).toBe(true);
            const from = { x: x + (960 - x) * 0.3, y: y + (760 - y) * 0.3 };
            const tr = traceBeam({ ...f.beamWorld(), pillars: [], enemies: [] }, from.x, from.y, Math.atan2(y - from.y, x - from.x), LIGHT.beam);
            expect(tr.mirrors).toBeGreaterThan(0);
            expect(Math.hypot(tr.points[1].x - x, tr.points[1].y - y)).toBeLessThan(2);
        }
    });

    it('reaches an enemy hidden behind the pillar by way of a mirror', () =>
    {
        const f = house();
        // From the left of the room to its far right, with the pillar in between.
        const world = { ...f.beamWorld(), enemies: [ { id: 1, x: 1400, y: 560, r: 16, mat: 'glass' } ] };
        const shot = (aim) => traceBeam(world, 500, 800, aim, LIGHT.beam).hits[0];
        expect(shot(Math.atan2(560 - 800, 1400 - 500))).toBeUndefined();
        expect(Array.from({ length: 720 }, (_, i) => shot(i * Math.PI / 360)).some(h => h && h.mirrorsBefore > 0)).toBe(true);
    });

    it('has no Leadspouts, and bots clear it on its floor', () =>
    {
        for (let seed = 1; seed <= 4; seed++)
        {
            const f = house({ seed, depth: 6, carry: { integrity: 1e6, maxIntegrity: 1e6, ardor: 30 } });
            expect(f.schedule.some(w => w.type === 'leadspout')).toBe(false);
            playFight(f);
            expect(f.over).toBe('cleared');
            expect(pointInPolygon(f.player.x, f.player.y, f.floor)).toBe(true);
        }
    });
});
