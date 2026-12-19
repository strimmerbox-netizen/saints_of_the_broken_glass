// Painted rooms: their own size, and nobody leaves the painted floor.
import { describe, it, expect } from 'vitest';
import { ARENAS } from '../src/sim/data.js';
import { Fight } from '../src/sim/fight.js';
import { playFight } from '../src/sim/bot.js';
import { pointInPolygon } from '../src/geom.js';
import * as R from '../src/sim/run.js';

function fightIn (arena, seed)
{
    const run = R.newRun(seed, seed % 2 ? 'shardcast' : 'embers');
    R.enter(run, 0);
    const o = R.fightOptions(run);
    o.arena = arena;
    return new Fight(o);
}

describe('painted rooms', () =>
{
    it('the chapel is one screen in world units', () =>
    {
        expect(ARENAS.painted.w).toBe(1280);
        expect(ARENAS.painted.h).toBe(720);
    });

    it('bots clear the chapel and stay on its floor', () =>
    {
        for (let seed = 1; seed <= 4; seed++)
        {
            const f = fightIn('painted', seed);
            playFight(f);
            expect(f.over).toBe('cleared');
            expect(pointInPolygon(f.player.x, f.player.y, f.floor)).toBe(true);
        }
    });

    it('bots clear the ruined nave and stay on its floor', () =>
    {
        expect(ARENAS.paintedNave.w).toBe(2560);
        for (let seed = 1; seed <= 4; seed++)
        {
            const f = fightIn('paintedNave', seed);
            playFight(f);
            expect(f.over).toBe('cleared');
            expect(pointInPolygon(f.player.x, f.player.y, f.floor)).toBe(true);
        }
    });

    it('a room twice the screen uses its own size', () =>
    {
        // A made-up big room: the chapel's outline traced at double size.
        const A = ARENAS.painted;
        ARENAS.bigTest = { ...A, w: A.w * 2, h: A.h * 2,
            floor: A.floor.map(p => ({ x: p.x * 2, y: p.y * 2 })),
            pillars: A.pillars.map(p => ({ ...p, x: p.x * 2, y: p.y * 2 })),
            shafts: A.shafts.map(s => ({ x: s.x * 2, y: s.y * 2, w: s.w * 2, h: s.h * 2 })), start: { x: 1280, y: 1000 } };
        try
        {
            const f = fightIn('bigTest', 3);
            expect(f.W).toBe(2560);
            expect(f.player.x).toBe(1280);
            playFight(f);
            expect(f.over).toBe('cleared');
            expect(pointInPolygon(f.player.x, f.player.y, f.floor)).toBe(true);
            for (const e of f.enemies) { expect(e.x).toBeLessThanOrEqual(2560); expect(e.y).toBeLessThanOrEqual(1440); }
        }
        finally { delete ARENAS.bigTest; }
    });
});
