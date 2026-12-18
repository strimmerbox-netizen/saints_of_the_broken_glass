import { describe, it, expect } from 'vitest';
import { traceBeam } from '../src/beam.js';

const opts = { maxLen: 2000, maxGlassBends: 4, maxTotal: 6, bendDeg: 25 };
const empty = () => ({ walls: [], litter: [], pillars: [], enemies: [] });
const angleOf = (a, b) => Math.atan2(b.y - a.y, b.x - a.x) * 180 / Math.PI;

describe('traceBeam', () =>
{
    it('goes straight to its full length in an empty room', () =>
    {
        const r = traceBeam(empty(), 0, 0, 0, opts);
        expect(r.points.at(-1).x).toBeCloseTo(2000);
        expect(r.bends).toBe(0);
    });

    it('stops at stone and damages nothing beyond it', () =>
    {
        const w = empty();
        w.walls.push({ ax: 100, ay: -50, bx: 100, by: 50, mat: 'stone' });
        w.enemies.push({ id: 1, x: 200, y: 0, r: 10, mat: 'glass' });
        const r = traceBeam(w, 0, 0, 0, opts);
        expect(r.points.at(-1).x).toBeCloseTo(100);
        expect(r.hits.length).toBe(0);
    });

    it('bends left (up the screen) when it strikes left of center', () =>
    {
        // Beam heading right (+x). Its left side is up (-y) on screen.
        // Enemy sits slightly below the beam, so the beam strikes its upper (left) half.
        const w = empty();
        w.enemies.push({ id: 1, x: 200, y: 5, r: 12, mat: 'glass' });
        const r = traceBeam(w, 0, 0, 0, opts);
        expect(r.bends).toBe(1);
        const last = r.points.at(-1);
        const prev = r.points.at(-2);
        expect(angleOf(prev, last)).toBeCloseTo(-25, 3);
    });

    it('bends right when it strikes right of center', () =>
    {
        const w = empty();
        w.enemies.push({ id: 1, x: 200, y: -5, r: 12, mat: 'glass' });
        const r = traceBeam(w, 0, 0, 0, opts);
        expect(angleOf(r.points.at(-2), r.points.at(-1))).toBeCloseTo(25, 3);
    });

    it('caps glass bends at 4 but keeps hitting glass after', () =>
    {
        const w = empty();
        // A dense field of glass: the beam meets far more than 4 enemies.
        let id = 0;
        for (let gx = 0; gx < 20; gx++)
        {
            for (let gy = -20; gy <= 20; gy++)
            {
                w.enemies.push({ id: id++, x: 60 + gx * 40, y: gy * 40 + 7, r: 15, mat: 'glass' });
            }
        }
        const r = traceBeam(w, 0, 0, 0, opts);
        expect(r.bends).toBe(4);
        expect(r.hits.length).toBeGreaterThan(4);
    });

    it('reflects off lead like a mirror', () =>
    {
        const w = empty();
        w.walls.push({ ax: 100, ay: -100, bx: 100, by: 100, mat: 'lead' });
        const r = traceBeam(w, 0, 0, 0, opts);
        expect(r.reflections).toBe(1);
        expect(r.points.at(-1).x).toBeLessThan(0);
    });

    it('slides past litter lying along its own line', () =>
    {
        const w = empty();
        w.litter.push({ ax: 100, ay: 0, bx: 130, by: 0 });
        const r = traceBeam(w, 0, 0, 0, opts);
        expect(r.reflections).toBe(0);
    });

    it('caps bends and reflections together at 6', () =>
    {
        // Two parallel mirrors: the beam bounces between them until the cap stops it.
        const w = empty();
        w.walls.push({ ax: -1000, ay: -50, bx: 5000, by: -50, mat: 'lead' });
        w.walls.push({ ax: -1000, ay: 50, bx: 5000, by: 50, mat: 'lead' });
        const r = traceBeam(w, 0, 0, Math.PI / 4, { ...opts, maxLen: 100000 });
        expect(r.reflections).toBe(6);
    });

    it('does not pass the same enemy twice in one trace', () =>
    {
        const w = empty();
        w.enemies.push({ id: 7, x: 100, y: 0, r: 20, mat: 'glass' });
        const r = traceBeam(w, 0, 0, 0, opts);
        expect(r.hits.filter(h => h.id === 7).length).toBe(1);
    });
});
