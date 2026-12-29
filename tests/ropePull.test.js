import { describe, it, expect } from 'vitest';
import { PULL, ROPE_END, CHEST, SWING, swingTime, haul, haulFrame, sag } from '../src/game/ropePull.js';

const all = []; for (let s = 0; s < SWING; s += 1 / 60) { all.push(s); }

describe('the Lapsed on the bell ropes', () =>
{
    it('has a rope end and a chest light for every frame', () =>
    {
        expect([ ROPE_END.length, CHEST.length ]).toEqual([ PULL, PULL ]);
    });
    it('moves smoothly: his hands never jump between two screen refreshes', () =>
    {
        for (let i = 0; i < all.length; i++)
        {
            const a = ROPE_END[haulFrame(haul(all[i], 141))]; const b = ROPE_END[haulFrame(haul(all[(i + 1) % all.length], 141))];
            expect(Math.abs(a[0] - b[0]) * 324 * 139.4 / 308).toBeLessThan(4);
        }
    });
    it('throws his weight back as the bell turns toward him, and is drawn out again as it leaves', () =>
    {
        const right = Math.PI / 2 / 0.6;       // the bell is farthest right, so the man on the left starts there
        expect(swingTime(right + 0.001, 1)).toBeCloseTo(0.001);
        expect(swingTime(right, -1)).toBeCloseTo(SWING / 2);
        expect(haul(0, 141)).toBeCloseTo(0);
        expect(haul(1.8, 141)).toBeGreaterThan(0.9);
        expect(haul(SWING / 2, 141)).toBeLessThan(0.65);
        expect(haul(SWING - 1.8, 141)).toBeGreaterThan(0.85);
        expect(haul(SWING, 141)).toBeCloseTo(0);
    });
    it('hangs a rope lower the closer its ends are, and not at all when it is tight', () =>
    {
        expect(sag(400, 400)).toBe(0);
        expect(sag(400, 410)).toBe(0);
        expect(sag(400, 390)).toBeLessThan(sag(400, 350));
    });
});
