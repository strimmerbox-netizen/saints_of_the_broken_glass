// Breaking a picture into pieces, and Carré's steps. shatter.js and lit.js draw with Phaser,
// which needs a browser, so only a stand-in is loaded here.
import { describe, it, expect, vi } from 'vitest';
vi.mock('phaser', () => ({ default: {} }));
globalThis.location = { search: '' };
const { cells } = await import('../src/game/shatter.js');
const { stepRate, facingFor } = await import('../src/game/lit.js');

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

    it('faces one of five ways, the same for left and right', () =>
    {
        for (const [ x, y, way ] of [ [ 1, 0, 'side' ], [ -1, 0, 'side' ], [ 1, 1, 'front' ], [ -1, 1, 'front' ], [ 0, 1, 'down' ], [ 1, -1, 'back' ], [ 0, -1, 'up' ] ])
        {
            expect(facingFor(x, y)).toBe(way);
        }
    });

    it('does not flicker when a thumb wobbles on the line between two ways', () =>
    {
        const at = (deg) => [ Math.cos(deg * Math.PI / 180), Math.sin(deg * Math.PI / 180) ];
        let way = 'side';
        for (const deg of [ 20, 25, 21, 26 ]) { way = facingFor(...at(deg), way); expect(way).toBe('side'); }
        way = facingFor(...at(32), way);
        expect(way).toBe('front');
        expect(facingFor(...at(20), way)).toBe('front');
    });
});
