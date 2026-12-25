import { describe, expect, it } from 'vitest';
import { depthAt } from '../src/game/depth.js';
import { NEAR, along, lensDepth, lensSpan } from '../src/game/focus.js';

describe('floating lens', () =>
{
    it('never floats past the first thing the beam strikes', () =>
    {
        for (const len of [ 1, 20, 60, 149, 150, 900 ]) for (const aim of [ 0, 1.57, -0.8, -1.57 ])
        {
            const s = lensSpan(len, aim);
            expect(s.at).toBeLessThan(len);
            expect(s.at).toBeLessThan(s.near);
            expect(s.near).toBeLessThanOrEqual(Math.min(len, NEAR));
        }
    });

    it('clears his head when he aims up the room', () =>
    {
        // On screen his head is a circle of about 20, 38 above the chest the lens is measured from. The lens is 26 tall.
        const [ straight, slant ] = [ -Math.PI / 2, -Math.PI / 4 ].map(a => { const d = lensSpan(900, a).at; return Math.hypot(d * Math.cos(a), d * Math.sin(a) + 38); });
        expect(straight).toBeGreaterThan(20 + 26);
        expect(slant).toBeGreaterThan(20 + 26);
        expect(lensSpan(900, Math.PI / 2).at).toBe(lensSpan(900, 0).at);
    });

    it('one frame of running moves him farther in the drawing order than the lens sits from him', () =>
    {
        // So last frame's depth would put the lens on the wrong side of him.
        const step = Math.abs(depthAt(400 + 230 / 60, 720) - depthAt(400, 720));
        expect(step).toBeGreaterThan(Math.abs(lensDepth(1, 1.57) - 1));
        expect(lensDepth(1, -1.57)).toBeLessThan(1);
        expect(lensDepth(1, 1.57)).toBeGreaterThan(1);
    });

    it('hangs on the line the beam is traced on', () =>
    {
        const a = { x: 100, y: 200 }; const b = { x: 400, y: 600 };
        const q = along(a, b, lensSpan(500, Math.atan2(400, 300)).at);
        expect((q.x - a.x) * (b.y - a.y) - (q.y - a.y) * (b.x - a.x)).toBeCloseTo(0, 6);
    });
});
