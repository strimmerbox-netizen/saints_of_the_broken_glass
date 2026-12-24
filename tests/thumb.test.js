// The push to fire test: when the aiming thumb aims, and when it fires.
import { describe, it, expect } from 'vitest';
import { pushAim, ringAt, BACK, DEAD, RING } from '../src/thumb.js';
import { W, H } from '../src/sim/data.js';

const at = (dx, dy, was = false, ox = 900, oy = 400) => pushAim({ ox, oy, x: ox + dx, y: oy + dy }, was, W, H);

describe('push to fire', () =>
{
    it('does nothing until the thumb has moved', () => expect(at(DEAD - 1, 0)).toEqual({ aim: null, fire: false }));

    it('aims inside the ring without firing', () =>
    {
        const q = at(0, -(RING - 5));
        expect(q.aim).toBeCloseTo(-Math.PI / 2, 6);
        expect(q.fire).toBe(false);
    });

    it('fires past the ring, with the same aim', () =>
    {
        const a = at(30, 30), b = at(60, 60);
        expect(b.fire).toBe(true);
        expect(b.aim).toBeCloseTo(a.aim, 6);
    });

    it('keeps firing a little inside the ring, then stops', () =>
    {
        expect(at(RING * (BACK + 0.05), 0, true).fire).toBe(true);
        expect(at(RING * (BACK + 0.05), 0, false).fire).toBe(false);
        expect(at(RING * (BACK - 0.05), 0, true).fire).toBe(false);
    });

    it('can fire in every direction from anywhere a thumb can come down', () =>
    {
        for (let ox = 30; ox <= W - 30; ox += 35)
        {
            for (let oy = 30; oy <= H - 30; oy += 35)
            {
                for (let k = 0; k < 16; k++)
                {
                    const a = k * Math.PI / 8;
                    const r = ringAt(ox, oy, a, W, H) + 1;
                    const x = ox + Math.cos(a) * r, y = oy + Math.sin(a) * r;
                    expect(x > 0 && x < W && y > 0 && y < H).toBe(true);
                    expect(pushAim({ ox, oy, x, y }, false, W, H).fire).toBe(true);
                }
            }
        }
    });

    it('always leaves room to aim before firing', () =>
    {
        for (let k = 0; k < 64; k++) { expect(ringAt(W - 5, H - 5, k * Math.PI / 32, W, H) * BACK).toBeGreaterThan(DEAD); }
    });
});
