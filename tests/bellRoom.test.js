// The Carillon one phase at a time (?start=ringers and ropes): the arenas bellGrey and bellRopes in src/sim/data.js.
import { describe, it, expect } from 'vitest';
import { Fight, STEP } from '../src/sim/fight.js';
import { fightOptions } from '../src/sim/run.js';
import { practiceRun } from '../src/sim/practice.js';
import { ARENAS, ENEMIES, LIGHT } from '../src/sim/data.js';
import { fineAim, nearMissHelp } from '../src/aim.js';
import { nearestOnPolygon, pointInPolygon } from '../src/geom.js';
import { beamResult } from '../src/game/ringerResult.js';

const still = { mx: 0, my: 0, aim: 0, beam: false, dash: false, flare: false, tool: false };
const make = (over = {}) => new Fight({ ...fightOptions(practiceRun('ringers')), bendBonus: LIGHT.bendBonus, ...over });
const parts = (f) => ({ bell: f.enemies.find(e => e.boss), men: f.enemies.filter(e => e.ringer) });
const result = (f) => { const { bell, men } = parts(f); return beamResult(f.beamTraces[0], bell.id, new Set(men.map(e => e.id)), f.beamDim); };

// Fires from a spot for a short time with the bell held still, and says what the bell lost.
function shoot (x, y, aim, ardor = 60)
{
    const f = make();
    const { bell } = parts(f);
    bell.spawnT = 0; bell.t = 0;
    const p = f.player;
    let last = null;
    for (let i = 0; i < 12; i++)
    {
        p.x = x; p.y = y; p.ardor = ardor; bell.t = 0; bell.cd = 99;
        f.step(STEP, { ...still, aim, beam: true });
        last = result(f) || last;
    }
    return { lost: bell.maxHp - bell.hp, result: last, f };
}
// Every aim from a spot, sorted by what the beam did.
function sweep (x, y)
{
    const out = { bent: [], direct: [], past: [], miss: [] };
    for (let a = -Math.PI; a < Math.PI; a += 0.02) { const s = shoot(x, y, a); out[s.result].push({ a, lost: s.lost }); }
    return out;
}

describe('the bell room test', () =>
{
    it('has the bell, three ringers and light, and no upgrades', () =>
    {
        const f = make();
        const { bell, men } = parts(f);
        expect(men).toHaveLength(3);
        expect(f.enemies).toHaveLength(4);
        expect(bell.r).toBe(80);
        expect(men.every(e => e.r === 34)).toBe(true);
        expect(f.shafts).toHaveLength(3);
        expect(f.build.panes).toEqual([]);
        expect(f.schedule).toEqual([]);
    });

    it('leaves the real boss as it was', () =>
    {
        const f = new Fight({ ...fightOptions(practiceRun('boss')) });
        expect(f.enemies).toHaveLength(1);
        expect(f.enemies[0].r).toBe(ENEMIES.carillon.radius);
        expect([ f.enemies[0].x, f.enemies[0].y ]).toEqual([ f.W / 2, 150 ]);
        for (const [ id, a ] of Object.entries(ARENAS)) { if (![ 'bellGrey', 'bellRopes' ].includes(id)) { expect(a.ringers || a.hatch || a.lastPhase || a.boss || a.stair || a.holds || a.lapsedR || a.startHp || a.ropeReach).toBeFalsy(); } }
    });

    it('does twice the damage after a bend, and no more than the ordinary beam without one', () =>
    {
        const s = sweep(730, 820);
        expect(s.bent.length).toBeGreaterThan(0);
        expect(s.direct.length).toBeGreaterThan(0);
        expect(s.bent[0].lost / s.direct[0].lost).toBeCloseTo(2, 1);
        for (const m of [ ...s.past, ...s.miss ]) { expect(m.lost).toBe(0); }
    }, 60000);

    it('bends the other way off the other side of a ringer', () =>
    {
        const f = make();
        const m = parts(f).men[0];
        const p = f.player;
        p.x = 380; p.y = 800; p.ardor = 60;
        const to = Math.atan2(m.y - p.y, m.x - p.x);
        const turn = (off) => { p.aim = to + off; const q = f.beamShape(false)[0].points; const d = (i) => Math.atan2(q[i + 1].y - q[i].y, q[i + 1].x - q[i].x); return Math.sin(d(q.length > 3 ? 2 : 1) - d(0)); };
        const a = turn(0.06); const b = turn(-0.06);
        expect(Math.sign(a)).toBe(-Math.sign(b));
        expect(Math.abs(a)).toBeGreaterThan(0.2);
    });

    it('never moves an aim that already strikes a ringer, and brings a near miss only to its nearest side', () =>
    {
        const f = make();
        const { men } = parts(f);
        const m = men[0];
        const p = { x: 380, y: 800 };
        const to = Math.atan2(m.y - p.y, m.x - p.x);
        const half = Math.asin(m.r / Math.hypot(m.x - p.x, m.y - p.y));
        for (const k of [ -0.9, -0.4, 0.1, 0.5, 0.9 ]) { expect(nearMissHelp([ m ], p, to + half * k, 0.22)).toBe(to + half * k); }
        for (const side of [ -1, 1 ])
        {
            // Help reaches a fixed angle from the ringer's middle: just past the edge from here, and no farther.
            expect(nearMissHelp([ m ], p, to + side * (half + 0.08), 0.22)).toBe(to + side * (half + 0.08));
            const got = nearMissHelp([ m ], p, to + side * (half + 0.03), 0.22);
            expect(Math.sign(got - to)).toBe(side);
            expect(Math.abs(got - to)).toBeLessThan(half);
        }
    });

    it('gives the thumb more room on a ringer, on both sides alike, and never turns the aim backward', () =>
    {
        const f = make();
        const { men } = parts(f);
        for (const p of [ { x: 380, y: 800 }, { x: 730, y: 820 }, { x: 1300, y: 700 }, { x: 700, y: 340 } ])
        {
            let last = null; let turned = 0;
            for (let i = 0; i <= 3600; i++)
            {
                const a = fineAim(men, p, -Math.PI + i * Math.PI / 1800);
                if (last !== null) { const d = Math.atan2(Math.sin(a - last), Math.cos(a - last)); expect(d).toBeGreaterThan(-1e-9); expect(d).toBeLessThan(0.01); turned += d; }
                last = a;
            }
            expect(turned).toBeCloseTo(2 * Math.PI, 5);
        }
        const p = { x: 380, y: 800 }; const m = men[0];
        const to = Math.atan2(m.y - p.y, m.x - p.x);
        expect(fineAim([ m ], p, to)).toBeCloseTo(to, 9);
        for (const off of [ 0.05, 0.1, 0.2 ])
        {
            expect(fineAim([ m ], p, to + off) - to).toBeCloseTo(to - fineAim([ m ], p, to - off), 9);
            expect(fineAim([ m ], p, to + off)).toBeGreaterThan(to);
        }
        expect(fineAim([ m ], p, to + 0.1) - to).toBeCloseTo(0.04, 5);
        expect(fineAim([ m ], p, to + 1.5)).toBe(to + 1.5);
    });

    it('keeps ringers standing whatever hits them', () =>
    {
        const f = make();
        const { men } = parts(f);
        const at = men.map(e => [ e.x, e.y, e.hp ]);
        const p = f.player;
        for (let i = 0; i < 60 * 12; i++)
        {
            p.integrity = p.maxIntegrity; p.ardor = 100;
            f.step(STEP, { ...still, mx: Math.cos(i / 40), my: Math.sin(i / 40), aim: i / 30, beam: i % 200 < 150, flare: i % 200 === 160, tool: i % 60 === 0, dash: i % 70 === 0 });
        }
        expect(men.map(e => [ e.x, e.y, e.hp ])).toEqual(at);
        expect(men.every(e => !e.dead)).toBe(true);
    });

    it('stops feet at the hatch and the floor edge, but not the beam', () =>
    {
        const f = make();
        const p = f.player;
        for (let i = 0; i < 60 * 40; i++)
        {
            p.integrity = p.maxIntegrity;
            f.step(STEP, { ...still, mx: Math.cos(i / 90), my: Math.sin(i / 55), dash: i % 50 === 0 });
            expect(pointInPolygon(p.x, p.y, f.hatch)).toBe(false);
            expect(nearestOnPolygon(p.x, p.y, f.hatch).d).toBeGreaterThan(p.r - 1);
            expect(pointInPolygon(p.x, p.y, f.floor)).toBe(true);
        }
        // Straight across the hatch, under the bell, to the far side.
        const { bell } = parts(f); bell.y = -500;
        p.x = 832; p.y = 400; p.aim = Math.PI / 2 + 0.2; p.ardor = 60;
        const q = f.beamShape(false)[0].points;
        expect(q[q.length - 1].y).toBeGreaterThan(640);
    });

    it('stays in phase 1 until the bell breaks, and then ends as a win', () =>
    {
        const f = make();
        const { bell } = parts(f);
        bell.spawnT = 0;
        for (const share of [ 0.6, 0.3, 0.05 ])
        {
            bell.hp = bell.maxHp * share;
            for (let i = 0; i < 60 * 4; i++) { f.player.integrity = f.player.maxIntegrity; f.step(STEP, still); }
            expect(bell.phase || 1).toBe(1);
            expect(f.enemies).toHaveLength(4);
        }
        f.damage(bell, 1e6, 'beam', 1, 0, 0);
        for (let i = 0; i < 60 * 5 && !f.over; i++) { f.step(STEP, still); }
        expect(f.over).toBe('cleared');
    });
});

describe('the phase 2 test', () =>
{
    const start = (over = {}) => { const o = fightOptions(practiceRun('ropes')); return new Fight({ ...o, bendBonus: LIGHT.bendBonus, ...over }); };
    const run = (f, s, each = () => {}) => { for (let i = 0; i < 60 * s; i++) { f.player.integrity = f.player.maxIntegrity; f.step(STEP, still); each(f); } };
    // Straight to phase 2.
    const lit = () => { const f = start(); const { bell, men } = parts(f); bell.hp = bell.maxHp * 0.65; f.step(STEP, still); return { f, bell, men }; };
    const glass = (f) => f.enemies.filter(e => !e.boss && !e.ringer && !e.dead);

    it('begins in phase 1, just before the ropes catch fire', () =>
    {
        const f = start();
        const { bell, men } = parts(f);
        expect(men).toHaveLength(3);
        expect(bell.hp / bell.maxHp).toBeCloseTo(0.7, 5);
        run(f, 5);
        expect(bell.phase).toBe(1);
        expect(bell.ropes).toBe(null);
    });

    it('lets the front ringer go to walk and break like any Lapsed, while the two at the sides hold on', () =>
    {
        const { f, bell, men } = lit();
        expect(bell.phase).toBe(2);
        expect(men.map(e => !!e.ringer)).toEqual([ true, true, false ]);
        expect(men.map(e => e.r)).toEqual([ 34, 34, 28 ]);
        const was = { x: men[2].x, y: men[2].y };
        run(f, 2);
        expect(Math.hypot(men[2].x - was.x, men[2].y - was.y)).toBeGreaterThan(40);
        for (const e of men) { f.damage(e, 1e4, 'beam', 1, 0, 0); }
        expect(men.map(e => !!e.dead)).toEqual([ false, false, true ]);
        // The swinging bell tugs both of them the same way, and never far.
        const xs = [];
        run(f, 11, () => { xs.push(men[0].x); expect(men[1].x - men[0].x).toBeCloseTo(580, 3); expect(men[0].y).toBeCloseTo(640, 3); });
        expect(Math.max(...xs) - Math.min(...xs)).toBeGreaterThan(50);
        expect(Math.max(...xs) - Math.min(...xs)).toBeLessThan(70);
    });

    it('leaves a bent shot open from both front pools of light through the whole swing', () =>
    {
        const { f, bell, men } = lit();
        run(f, 2);
        f.enemies.splice(0, 99, bell, men[0], men[1]);
        const p = f.player;
        for (const x of [ 405, 1259 ])
        {
            for (let i = 0; i < 11; i++)
            {
                run(f, 1);
                Object.assign(p, { x, y: 800, ardor: 60 });
                let open = 0;
                for (let a = -Math.PI; a < 0; a += 0.02) { p.aim = a; const h = f.beamShape(false)[0].hits.find(q => q.id === bell.id); if (h && h.bendsBefore) { open++; } }
                expect(open).toBeGreaterThan(2);
            }
        }
    });

    it('sends every later Lapsed up the stair, and at once when none are left walking', () =>
    {
        const { f, bell } = lit();
        const seen = new Set(glass(f).map(e => e.id));
        const spots = [];
        run(f, 20, () => { for (const e of glass(f)) { if (!seen.has(e.id)) { seen.add(e.id); spots.push([ e.x, e.y ]); } } });
        expect(spots.length).toBeGreaterThanOrEqual(8);
        for (const [ x, y ] of spots) { expect(Math.hypot(x - 485, y - 300)).toBeLessThan(40); }
        while (f.warnings.length || f.pending.length) { f.step(STEP, still); }
        for (const e of glass(f)) { f.damage(e, 1e4, 'beam', 1, 0, 0); }
        bell.crowdT = 8;
        run(f, 1.2);
        expect(glass(f).length).toBeGreaterThan(0);
    });

    it('starts the rope on the far side of the bell, and takes it all the way around', () =>
    {
        const { f, bell } = lit();
        const p = f.player;
        const away = Math.atan2(bell.y - p.y, bell.x - p.x);
        expect(Math.cos(bell.ropes[0] - away)).toBeGreaterThan(0.99);
        const seen = new Set();
        run(f, 15, () => seen.add(Math.floor(((bell.ropes[0] % 6.2832) + 6.2832) % 6.2832)));
        expect(seen.size).toBe(7);
        expect(f.stats.hurtBy['Burning bell rope']).toBeGreaterThan(0);
    });

    it('brings the Lapsed around the hatch to him, from the stair to every side', () =>
    {
        for (const [ x, y ] of [ [ 832, 655 ], [ 1200, 800 ], [ 1060, 540 ], [ 832, 425 ] ])
        {
            const { f, bell, men } = lit();
            for (const m of men) { if (!m.ringer) { m.dead = true; } }
            bell.crowdT = 99;
            const e = f.spawn('hollow', 485, 300); e.r = 28;
            let least = Infinity;
            run(f, 24, () => { f.player.x = x; f.player.y = y; bell.crowdT = 99; least = Math.min(least, Math.hypot(e.x - f.player.x, e.y - f.player.y)); });
            expect(least).toBeLessThan(60);
        }
    });

    it('stays in phase 2 until the bell breaks, and then ends as a win', () =>
    {
        const { f, bell } = lit();
        for (const share of [ 0.3, 0.05 ]) { bell.hp = bell.maxHp * share; run(f, 3); expect(bell.phase).toBe(2); expect(bell.ropes).toHaveLength(1); }
        f.damage(bell, 1e6, 'beam', 1, 0, 0);
        run(f, 5);
        expect(f.over).toBe('cleared');
    });
});
