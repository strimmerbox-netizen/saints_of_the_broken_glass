import { describe, it, expect, vi } from 'vitest';
vi.mock('phaser', () => ({ default: {} }));
vi.stubGlobal('location', { search: '' });
const { ropePose, ROPE } = await import('../src/game/foes.js');

describe('the Lapsed on the bell ropes', () =>
{
    it('heaves again and again while the bell comes his way', () =>
    {
        const seen = []; for (let t = 0; t < 3; t += 1 / 60) { seen.push(ropePose(true, t)); }
        expect(Math.max(...seen)).toBe(4);
        expect(Math.min(...seen)).toBe(1);
        for (let i = 1; i < seen.length; i++) { expect(Math.abs(seen[i] - seen[i - 1])).toBeLessThanOrEqual(1); }
    });
    it('is pulled out to arm’s length while it swings away, and stays there', () =>
    {
        expect(ropePose(false, 0)).toBe(1);
        expect(ropePose(false, 1)).toBe(0);
        expect(ropePose(false, 30)).toBe(0);
    });
    it('has a picture, a rope end and a chest light for every pose', () =>
    {
        expect([ ROPE.keys.length, ROPE.rope.length, ROPE.chest.length ]).toEqual([ 5, 5, 5 ]);
    });
});
