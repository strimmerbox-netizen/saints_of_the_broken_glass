// Three separate questions, tested separately: which enemy the player means (pickTarget and
// aimPoint), what the beam then hits (the sim), and whether it is drawn where it runs (raise).
// scripts/aim-check.mjs asks the same three in the real game, in a browser.
import { describe, it, expect } from 'vitest';
import { pickTarget, aimPoint, raise, bandOf, splitByBand, EDGE, KEEP, thumbAim } from '../src/aim.js';
import { traceBeam } from '../src/beam.js';
import { LIGHT, ENEMIES } from '../src/sim/data.js';

const LIFT = 73;
// A drawn body: feet a little below the floor circle's middle, standing up from there.
const body = (id, x, y, { r = 16, h = 138, w = 70 } = {}) => ({ id, x, y, r, cx: x, cy: y + r * 0.6 - h * 0.46, hw: w / 2, hh: h / 2 });
const raisedBody = (id, x, y, r, size) => ({ id, x, y, r, cx: x, cy: y - LIFT, hw: size / 2, hh: size / 2 });
const world = (bodies, extra = {}) => ({ walls: [], litter: [], pillars: [], enemies: bodies.map(b => ({ id: b.id, x: b.x, y: b.y, r: b.r, mat: b.mat || 'glass' })), ...extra });
const from = { x: 640, y: 430 };
const fire = (bodies, at, extra) => traceBeam(world(bodies, extra), from.x, from.y, Math.atan2(at.y - from.y, at.x - from.x), LIGHT.beam);

describe('which enemy the cursor means', () =>
{
    it('takes the enemy whose drawn body is under the cursor, feet to head', () =>
    {
        const b = body(1, 800, 400);
        for (const v of [ -0.95, -0.5, 0, 0.5, 0.95 ]) { expect(aimPoint([ b ], b.cx, b.cy + v * b.hh, LIFT).id).toBe(1); }
        expect(aimPoint([ b ], b.cx + 200, b.cy, LIFT).id).toBe(null);
    });

    it('aims at the floor straight below the cursor when it is on nobody', () =>
    {
        expect(aimPoint([], 700, 300, LIFT)).toEqual({ id: null, x: 700, y: 300 + LIFT });
    });

    it('takes the one drawn in front where two bodies overlap', () =>
    {
        const back = body(1, 800, 400); const front = body(2, 820, 440);
        expect(pickTarget([ back, front ], 815, 380).id).toBe(2);
        expect(pickTarget([ front, back ], 815, 380).id).toBe(2);
    });

    it('takes a partly covered enemy when the cursor is on the part that shows', () =>
    {
        const back = body(1, 800, 400); const front = body(2, 820, 440);
        const head = { x: 800, y: back.cy - back.hh + 5 };          // above the front one's head
        expect(pickTarget([ back, front ], head.x, head.y).id).toBe(1);
        // Even straight after aiming at the one in front.
        expect(pickTarget([ back, front ], head.x, head.y, 2).id).toBe(1);
    });

    it('forgives a small miss and ignores a bigger one', () =>
    {
        const b = body(1, 800, 400); const edge = b.cx + b.hw;
        expect(pickTarget([ b ], edge + EDGE - 1, b.cy).id).toBe(1);
        expect(pickTarget([ b ], edge + EDGE + 1, b.cy)).toBe(null);
        expect(pickTarget([ b ], edge + KEEP - 1, b.cy, 1).id).toBe(1);
        expect(pickTarget([ b ], edge + KEEP + 1, b.cy, 1)).toBe(null);
    });
});

describe('changing targets', () =>
{
    // Sweep the cursor from one enemy to another a unit at a time; report where the target changes.
    const sweep = (a, b) =>
    {
        let id = a.id; const log = [];
        for (let x = a.cx; x <= b.cx; x++) { const t = pickTarget([ a, b ], x, a.cy, id); const now = t ? t.id : null; if (now !== id) { log.push({ x, id: now }); id = now; } }
        return log;
    };

    it('switches the moment the cursor touches another body, however close the two stand', () =>
    {
        for (const gap of [ 0, 1, 4, 8, 11 ])
        {
            const a = body(1, 700, 400); const b = body(2, 700 + 70 + gap, 400);
            const log = sweep(a, b);
            expect(log).toHaveLength(1);
            expect(log[0].id).toBe(2);
            expect(log[0].x - (b.cx - b.hw), `gap ${gap}`).toBeLessThanOrEqual(1);
        }
    });

    it('switches as soon as an overlapping enemy in front is touched', () =>
    {
        const a = body(1, 700, 400); const b = body(2, 740, 430);
        const log = sweep(a, b);
        expect(log).toHaveLength(1);
        expect(log[0].x - (b.cx - b.hw)).toBeLessThanOrEqual(1);
    });

    it('changes target once, not back and forth, when the cursor trembles on an edge', () =>
    {
        const b = body(1, 800, 400); const edge = b.cx + b.hw + EDGE;
        let id = null; let changes = 0;
        for (let i = 0; i < 60; i++) { const t = pickTarget([ b ], edge + (i % 2 ? 3 : -3), b.cy, id); const now = t ? t.id : null; if (now !== id) { changes++; id = now; } }
        expect(changes).toBe(1);
    });

    it('does not swap between two overlapping enemies that bob past each other', () =>
    {
        let id = null; const seen = new Set();
        for (let i = 0; i < 120; i++)
        {
            const a = body(1, 800, 400 + Math.sin(i * 0.5) * 2); const b = body(2, 810, 400 + Math.cos(i * 0.5) * 2);
            id = pickTarget([ a, b ], 805, 370, id).id;
            seen.add(id);
        }
        expect(seen.size).toBe(1);
    });

    it('drops a target that dies or disappears, on the next frame', () =>
    {
        const a = body(1, 800, 400); const b = body(2, 815, 380);
        expect(pickTarget([ a, b ], 805, 360).id).toBe(1);
        expect(pickTarget([ b ], 805, 360, 1).id).toBe(2);         // someone behind it
        expect(aimPoint([], 805, 360, LIFT, 1)).toEqual({ id: null, x: 805, y: 360 + LIFT });
    });

    it('stays on a moving enemy without jumping while the cursor follows it', () =>
    {
        let id = null; let last = null;
        for (let i = 0; i < 180; i++)
        {
            const b = body(1, 760 + i, 300 + i * 0.6);            // about 70 units a second
            const at = aimPoint([ b ], b.cx + 8 * Math.sin(i * 0.3), b.cy - 30, LIFT, id);
            id = at.id;
            expect(id).toBe(1);
            const a = Math.atan2(at.y - from.y, at.x - from.x);
            if (last !== null) { expect(Math.abs(a - last)).toBeLessThan(0.03); }
            last = a;
        }
    });

    it('lets go of an enemy that walks out from under a still cursor', () =>
    {
        let id = 1; let left = null;
        for (let i = 0; i < 100 && left === null; i++) { const b = body(1, 800 + i, 400); const t = pickTarget([ b ], 800, b.cy, id); if (!t) { left = i; } }
        expect(left).toBe(35 + KEEP + 1);
    });
});

describe('what the beam hits', () =>
{
    const kinds = Object.entries(ENEMIES).filter(([ id ]) => id !== 'carillon');
    it.each(kinds)('hits the %s the cursor is on, from 8 sides, anywhere on its body', (id, d) =>
    {
        for (let k = 0; k < 8; k++)
        {
            const x = from.x + Math.cos(k * Math.PI / 4) * 190; const y = from.y + Math.sin(k * Math.PI / 4) * 150;
            const b = id === 'shardling' || id === 'leadspout' ? raisedBody(1, x, y, d.radius, id === 'shardling' ? 40 : 92) : body(1, x, y, { r: d.radius });
            for (const u of [ -0.95, 0, 0.95 ])
            {
                for (const v of [ -0.95, 0, 0.95 ])
                {
                    const at = aimPoint([ b ], b.cx + u * b.hw, b.cy + v * b.hh, LIFT);
                    expect(fire([ { ...b, mat: d.mat } ], at).hits[0]?.id, `side ${k} at ${u}, ${v}`).toBe(1);
                }
            }
        }
    });

    it('lets the player choose which side of a glass enemy to strike, and so which way the beam bends', () =>
    {
        const b = body(1, from.x + 300, from.y);
        const above = fire([ b ], aimPoint([ b ], b.cx, b.cy - b.hh * 0.6, LIFT)).bendPts[0].a;
        const below = fire([ b ], aimPoint([ b ], b.cx, b.cy + b.hh * 0.6, LIFT)).bendPts[0].a;
        expect(above).toBeLessThan(-0.3);
        expect(below).toBeGreaterThan(0.3);
    });

    it('keeps aiming at an enemy behind a pillar and lets the pillar stop the beam', () =>
    {
        const b = body(1, from.x + 300, from.y); const pillar = { x: from.x + 150, y: from.y, r: 40 };
        const at = aimPoint([ b ], b.cx, b.cy, LIFT);
        expect(at.id).toBe(1);
        const tr = fire([ b ], at, { pillars: [ pillar ] });
        expect(tr.hits).toHaveLength(0);
        expect(tr.stoppedBy).toBe(pillar);
    });
});

describe('where the beam is drawn', () =>
{
    it('lifts every point by the same amount, so lengths and angles stay true', () =>
    {
        const bodies = [ body(1, 800, 425), body(2, 950, 500) ];
        const tr = fire(bodies, { x: 800, y: 420 }, { litter: [ { ax: 1100, ay: 200, bx: 1100, by: 900 } ] });
        expect(tr.bends).toBeGreaterThan(0);
        const drawn = raise(tr.points, LIFT);
        expect(drawn).toHaveLength(tr.points.length);
        drawn.forEach((q, i) => { expect(q.x).toBe(tr.points[i].x); expect(q.y).toBeCloseTo(tr.points[i].y - LIFT, 9); });
    });

    it('leaves the traced points alone and keeps what they carry', () =>
    {
        const pts = [ { x: 1, y: 100, a: 0.5 } ];
        expect(raise(pts, LIFT)).toEqual([ { x: 1, y: 27, a: 0.5 } ]);
        expect(pts[0].y).toBe(100);
    });

    it('passes through the cursor when nobody is under it', () =>
    {
        const cursor = { x: 900, y: 250 };
        const [ a, b ] = raise(fire([], aimPoint([], cursor.x, cursor.y, LIFT)).points, LIFT);
        const cross = (b.x - a.x) * (cursor.y - a.y) - (b.y - a.y) * (cursor.x - a.x);
        expect(Math.abs(cross) / Math.hypot(b.x - a.x, b.y - a.y)).toBeLessThan(1e-6);
    });

    it('is cut level with each pillar it passes, and loses no length', () =>
    {
        const cuts = [ 270, 400 ];
        expect([ 200, 300, 450 ].map(y => bandOf(y, cuts))).toEqual([ 0, 1, 2 ]);
        for (const [ a, b, bands ] of [ [ { x: 0, y: 200 }, { x: 300, y: 500 }, [ 0, 1, 2 ] ], [ { x: 300, y: 500 }, { x: 0, y: 200 }, [ 2, 1, 0 ] ], [ { x: 0, y: 420 }, { x: 900, y: 420 }, [ 2 ] ], [ { x: 0, y: 400 }, { x: 50, y: 300 }, [ 1 ] ] ])
        {
            const got = splitByBand(a, b, cuts);
            expect(got.map(q => q.band)).toEqual(bands);
            expect(got[0].a).toEqual(a);
            expect(got.at(-1).b).toEqual(b);
            got.slice(1).forEach((q, k) => { expect(q.a).toEqual(got[k].b); });
        }
        expect(splitByBand({ x: 0, y: 0 }, { x: 5, y: 900 }, [])).toHaveLength(1);
    });
});

describe('finer aim in a crowd (?fine=off removes it)', () =>
{
    const from = { x: 0, y: 0 };
    const at = (deg, d, r = 16, mat = 'glass') => ({ x: Math.cos(deg * Math.PI / 180) * d, y: Math.sin(deg * Math.PI / 180) * d, r, mat, spawnT: 0 });
    const aimed = (list, deg) => thumbAim(list, from, deg * Math.PI / 180, 0.22) * 180 / Math.PI;
    const turned = (a, b) => Math.atan2(Math.sin(b - a), Math.cos(b - a));

    it('turns slower on a glass enemy, the same on both sides', () =>
    {
        const m = at(20, 250);
        expect(aimed([ m ], 23) - 20).toBeGreaterThan(0.5);
        expect(aimed([ m ], 23) - 20).toBeLessThan(2);
        expect(aimed([ m ], 23) - 20).toBeCloseTo(20 - aimed([ m ], 17), 6);
    });

    it('leaves an aim at a stone enemy alone', () => expect(aimed([ at(20, 250, 16, 'stone') ], 22)).toBeCloseTo(22, 6));

    it('gives no room to Shardlings, or to glass hidden behind something', () =>
    {
        const m = at(20, 250);
        expect(aimed([ m, at(24, 200, 7) ], 22)).toBeCloseTo(aimed([ m ], 22), 6);
        expect(aimed([ m, at(20.5, 500) ], 22)).toBeCloseTo(aimed([ m ], 22), 6);
    });

    it('lets the thumb reach both sides of everyone it can see, in any crowd, and never turns backward on glass', () =>
    {
        let seed = 1;
        const rnd = () => (seed = seed * 16807 % 2147483647) / 2147483647;
        for (let k = 0; k < 60; k++)
        {
            const crowd = Array.from({ length: 8 }, () => at(rnd() * 360, 60 + rnd() * 500, 13 + rnd() * 5));
            let last = null; let total = 0;
            for (let i = 0; i <= 3600; i++)
            {
                const a = thumbAim(crowd, from, i * Math.PI / 1800, 0);    // no near miss help, which jumps to an edge on purpose
                if (last !== null) { const d = turned(last, a); expect(d).toBeGreaterThan(-1e-9); expect(d).toBeLessThan(0.03); total += d; }
                last = a;
            }
            expect(total).toBeCloseTo(2 * Math.PI, 5);
        }
    });
});
