// Falling glass and fires in the painted rooms (src/sim/fight.js, updateHazards).
import { describe, it, expect } from 'vitest';
import { Fight, STEP } from '../src/sim/fight.js';

const still = { mx: 0, my: 0, aim: 0, beam: false, dash: false, flare: false, tool: false };
const make = (arena, seed, dropping = true) =>
{
    const f = new Fight({
        arena, depth: 5, kind: 'fight', clock: 300, seed,
        build: { panes: [], roundels: {}, tempers: [], tool: 'shardcast', lens: 'clear', counters: {} },
        carry: { integrity: 1e6, maxIntegrity: 1e6, ardor: 30 }
    });
    f.schedule = [ { t: 1e9, type: 'hollow', n: 1 } ]; f.waveIdx = 0;
    if (!dropping) { f.inReach = () => true; }              // the old rule
    return f;
};
// Every hazard a fight shows, as "time x y".
function shown (f, seconds)
{
    const seen = new Set(); const out = [];
    while (f.time < seconds)
    {
        f.step(STEP, still);
        for (const z of f.zones) { if (!seen.has(z) && [ 'mark', 'fire' ].includes(z.kind)) { seen.add(z); out.push({ key: `${f.time.toFixed(3)} ${z.x} ${z.y}`, x: z.x, y: z.y, reach: (z.kind === 'fire' ? z.max : z.r) + f.player.r * 0.5 }); } }
    }
    return out;
}
// Can he be hurt there? A finer look than the sim's own: a grid of every 2 units, and the rim.
function touches (f, h)
{
    for (let y = -h.reach; y <= h.reach; y += 2) { for (let x = -h.reach; x <= h.reach; x += 2) { if (Math.hypot(x, y) <= h.reach && !f.blocked(h.x + x, h.y + y, f.player.r)) { return true; } } }
    for (let a = 0; a < 720; a++) { if (!f.blocked(h.x + Math.cos(a * Math.PI / 360) * h.reach, h.y + Math.sin(a * Math.PI / 360) * h.reach, f.player.r)) { return true; } }
    return false;
}

describe('hazards', () =>
{
    for (const [ arena, max ] of [ [ 'paintedNave', 0.8 ], [ 'painted', 0.99 ] ])
    {
        it(`${arena}: every one shown can reach Carre, and those keep their old time and place`, () =>
        {
            let before = 0; let after = 0;
            for (let seed = 1; seed <= 5; seed++)
            {
                const f = make(arena, seed);
                const now = shown(f, 300);
                const old = shown(make(arena, seed, false), 300);
                for (const h of now) { expect(touches(f, h), h.key).toBe(true); }
                expect(now.map(h => h.key)).toEqual(old.filter(h => f.inReach(h.x, h.y, h.reach)).map(h => h.key));
                before += old.length; after += now.length;
            }
            expect(after).toBeGreaterThan(before * 0.3);
            expect(after).toBeLessThan(before * max);
        });

        it(`${arena}: 1,000 rolls agree with a finer look at the floor`, () =>
        {
            const f = make(arena, 9);
            const reach = arena === 'painted' ? 76.5 : 48.5;
            let differ = 0;
            for (let i = 0; i < 1000; i++)
            {
                const x = f.rng.range(140, f.W - 140); const y = f.rng.range(120, f.H - 120);
                const a = f.inReach(x, y, reach); const b = touches(f, { x, y, reach });
                if (a !== b) { differ++; }
            }
            expect(differ).toBeLessThan(5);                   // hazards that only graze a corner
        });
    }

    it('leaves the old one-screen rooms alone', () =>
    {
        const f = make('nave', 3);
        expect(shown(f, 60).length).toBe(shown(make('nave', 3, false), 60).length);
    });
});
