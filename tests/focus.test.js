import { describe, expect, it } from 'vitest';
import { NEAR, along, lensSpan } from '../src/game/focus.js';

describe('floating lens', () =>
{
    it('never floats past the first thing the beam strikes', () =>
    {
        for (const len of [ 1, 20, 60, 149, 150, 900 ])
        {
            const s = lensSpan(len);
            expect(s.at).toBeLessThan(len);
            expect(s.at).toBeLessThan(s.near);
            expect(s.near).toBeLessThanOrEqual(Math.min(len, NEAR));
        }
    });

    it('hangs on the line the beam is traced on', () =>
    {
        const a = { x: 100, y: 200 }; const b = { x: 400, y: 600 };
        const q = along(a, b, lensSpan(500).at);
        expect((q.x - a.x) * (b.y - a.y) - (q.y - a.y) * (b.x - a.x)).toBeCloseTo(0, 6);
    });
});
