// The light Carre sees on the floor must be the light that fills his Ardor.
import { describe, it, expect } from 'vitest';
import { existsSync, readFileSync } from 'node:fs';
import { ARENAS, LIGHT } from '../src/sim/data.js';
import { Fight, STEP } from '../src/sim/fight.js';
import { pointInPolygon } from '../src/geom.js';

const PICTURES = JSON.parse(readFileSync(new URL('../src/game/windowLight.json', import.meta.url)));
const painted = Object.entries(ARENAS).filter(([ , a ]) => a.art);

describe('window light', () =>
{
    for (const [ id, a ] of painted)
    {
        it(`has pictures that match its shafts: ${id}`, () =>
        {
            const pics = PICTURES[a.art];
            expect(existsSync(new URL(`../public/art/rooms/${a.art}_light.webp`, import.meta.url))).toBe(true);
            expect(pics).toHaveLength(a.shafts.length);
            a.shafts.forEach((s, i) =>
            {
                const b = pics[i].floor;
                const k = a.artScale;
                // Out of date pictures fail here: run scripts/window-light.py again.
                expect(b.x * k).toBeLessThanOrEqual(s.x);
                expect(b.y * k).toBeLessThanOrEqual(s.y);
                expect((b.x + b.w) * k).toBeGreaterThanOrEqual(s.x + s.w);
                expect((b.y + b.h) * k).toBeGreaterThanOrEqual(s.y + s.h);
                expect(b.w * k - s.w).toBeLessThan(34 * k);
            });
        });

        it(`has shafts whose middle is lit and on the floor: ${id}`, () =>
        {
            for (const s of a.shafts)
            {
                const x = s.x + s.w / 2;
                const y = s.y + s.h / 2;
                expect(pointInPolygon(x, y, s.shape)).toBe(true);
                expect(pointInPolygon(x, y, a.floor)).toBe(true);
            }
        });
    }

    it('fills Ardor inside the light, and not in the dark corner of the box around it', () =>
    {
        const f = new Fight({ arena: 'painted', depth: 1, kind: 'fight', seed: 5, clock: 0,
            build: { panes: [], roundels: {}, tempers: [], tool: 'embers', lens: 'clear', counters: {} }, carry: { integrity: 100, maxIntegrity: 100, ardor: 30 } });
        const s = f.shafts[2];
        expect(f.inShaft(s.x + s.w / 2, s.y + s.h / 2)).toBe(s);
        expect(f.inShaft(s.x + 4, s.y + 4)).toBeNull();
        f.player.x = s.x + s.w / 2; f.player.y = s.y + s.h / 2; f.player.ardor = 40;
        f.gather(STEP);
        expect(f.player.ardor).toBeCloseTo(40 + LIGHT.shaftFill * STEP, 5);
    });
});
