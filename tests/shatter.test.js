// Breaking a picture into pieces, and Carré's steps. shatter.js and lit.js draw with Phaser,
// which needs a browser, so only a stand-in is loaded here.
import { describe, it, expect, vi } from 'vitest';
vi.mock('phaser', () => ({ default: {} }));
globalThis.location = { search: '' };
const { cells } = await import('../src/game/shatter.js');
const { stepRate, airHeight } = await import('../src/game/lit.js');

const area = (p) => Math.abs(p.reduce((a, q, i) => { const n = p[(i + 1) % p.length]; return a + q.x * n.y - n.x * q.y; }, 0)) / 2;

describe('cells', () =>
{
    it('covers the whole picture with no overlap', () =>
    {
        for (const [ w, h, n ] of [ [ 133, 300, 11 ], [ 120, 120, 4 ], [ 392, 640, 20 ] ])
        {
            const c = cells(w, h, n);
            expect(c.reduce((a, p) => a + area(p), 0)).toBeCloseTo(w * h, 3);
            expect(c.length).toBeGreaterThanOrEqual(n * 0.6);
        }
    });
});

describe('steps', () =>
{
    it('keeps the planted foot still at a slow walk, and never steps too fast to read', () =>
    {
        expect(stepRate(45)).toBeCloseTo(1);
        expect(stepRate(230)).toBeCloseTo(2.7);
        expect(stepRate(0)).toBe(0);
    });

    it('is off the ground only between push-off and landing, across the end of the loop too', () =>
    {
        const air = [ 0.68, 1.12 ];
        expect(airHeight(0.4, air)).toBe(0);
        expect(airHeight(0.9, air)).toBeCloseTo(1);
        expect(airHeight(0.05, air)).toBeGreaterThan(0);
        expect(airHeight(0.2, air)).toBe(0);
    });
});
