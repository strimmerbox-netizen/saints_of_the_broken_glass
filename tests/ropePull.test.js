import { describe, it, expect } from 'vitest';
import { PULL, ROPE_END, CHEST, SWING, swingTime, haulFrame, yank, slack } from '../src/game/ropePull.js';

const all = []; for (let s = 0; s < SWING; s += 1 / 60) { all.push(s); }

describe('the Lapsed on the bell ropes', () =>
{
    it('has a rope end and a chest light for every frame', () =>
    {
        expect([ ROPE_END.length, CHEST.length ]).toEqual([ 2 * PULL, 2 * PULL ]);
    });
    it('moves smoothly: his hands never jump between two screen refreshes', () =>
    {
        for (let i = 0; i < all.length; i++)
        {
            const a = ROPE_END[haulFrame(all[i])]; const b = ROPE_END[haulFrame(all[(i + 1) % all.length])];
            expect(Math.abs(a[0] - b[0]) * 324 * 139.4 / 308).toBeLessThan(5);
        }
    });
    it('starts a heave as the bell turns back toward him, and the two men take turns', () =>
    {
        // The bell is farthest right when sin(t * 0.6) is 1: the man on the left starts there.
        const right = Math.PI / 2 / 0.6;
        expect(swingTime(right + 0.001, 1)).toBeCloseTo(0.001);
        expect(swingTime(right, -1)).toBeCloseTo(SWING / 2);
    });
    it('rocks the bell toward him only after he has begun to pull, and lets it settle', () =>
    {
        expect(yank(0.2)).toBe(0);
        expect(yank(1.6)).toBeCloseTo(1);
        expect(Math.abs(yank(SWING))).toBeLessThan(0.02);
    });
    it('keeps the rope tight while he heaves', () =>
    {
        for (const s of [ 0.8, 1.6, 4, 4.8, 7 ]) { expect(slack(s)).toBeLessThan(0.05); }
        expect(slack(2.9)).toBeGreaterThan(0.9);
    });
});
