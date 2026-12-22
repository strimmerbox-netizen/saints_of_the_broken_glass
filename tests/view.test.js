// Attacks from off screen (src/sim/fight.js, inView) and the last enemies' arrows (strays).
import { describe, it, expect } from 'vitest';
import { Fight, STEP } from '../src/sim/fight.js';
import { botInput } from '../src/sim/bot.js';
import { W, H, VIEW } from '../src/sim/data.js';

const make = (arena, over = {}) => new Fight({
    arena, depth: 5, kind: 'fight', clock: 300, seed: 77,
    build: { panes: [], roundels: {}, tempers: [], tool: 'shardcast', lens: 'clear', counters: {} },
    carry: { integrity: 1e6, maxIntegrity: 1e6, ardor: 30 }, ...over
});
const still = { mx: 0, my: 0, aim: 0, beam: false, dash: false, flare: false, tool: false };
// An empty room with one enemy, nothing in the way and Carre held in place.
function duel (type, dx, dy, over)
{
    const f = make('paintedNave', over);
    f.schedule = [ { t: 1e9, type: 'hollow', n: 1 } ]; f.waveIdx = 0; f.hazardT = 1e9;
    f.pillars = []; f.walls = f.walls.slice(0, 4); f.floor = null; f.updateHazards = () => {};
    const at = { x: f.W / 2, y: f.H / 2 };
    const e = f.spawn(type, at.x + dx, at.y + dy);
    e.spawnT = 0; e.cd = 0; e.orbT = 0; e.hp = e.maxHp = 1e6;
    return { f, e, step: (n = 1) => { for (let i = 0; i < n; i++) { f.player.x = at.x; f.player.y = at.y; if (type !== 'leadspout') { e.x = at.x + dx; e.y = at.y + dy; } f.step(STEP, still); } }, move: (x) => { at.x += x; dx -= x; } };
}
const started = ({ f, e }) => e.state === 'windup' || e.state === 'dust' || f.hostile.length > 0;

describe('the view', () =>
{
    it('is 1164 x 655 units in painted rooms, and the whole room elsewhere', () =>
    {
        expect(VIEW.zoom).toBe(1.1);
        const { w, h } = make('paintedNave').view;
        expect([ Math.round(w), Math.round(h) ]).toEqual([ 1164, 655 ]);
        for (const a of [ 'nave', 'chapel', 'cloister', 'belfry', 'gallery', 'tower' ]) { expect(make(a).view).toBe(null); }
    });

    it('never looks past the walls', () =>
    {
        const f = make('paintedNave');
        const v = f.view;
        f.player.x = 100; f.player.y = 100;
        expect(f.inView({ type: 'hollow', x: v.w - 1, y: v.h - 1 }, 0)).toBe(true);
        expect(f.inView({ type: 'hollow', x: v.w + 1, y: v.h - 1 }, 0)).toBe(false);
        f.player.x = f.W - 5; f.player.y = f.H - 5;
        expect(f.inView({ type: 'hollow', x: f.W - v.w + 1, y: f.H - v.h + 1 }, 0)).toBe(true);
        expect(f.inView({ type: 'hollow', x: f.W - v.w - 1, y: f.H - v.h + 1 }, 0)).toBe(false);
    });

    it('follows the zoom it is given', () =>
    {
        expect(make('paintedNave', { zoom: 1.6 }).view).toEqual({ w: W / 1.6, h: H / 1.6 });
    });
});

describe('attacks from off screen', () =>
{
    for (const type of [ 'leadspout', 'acolyte' ])
    {
        it(`${type} waits outside the view, then attacks as soon as it is inside`, () =>
        {
            const d = duel(type, 700, 0);
            d.step(300);
            expect(started(d)).toBe(false);
            d.move(300);
            d.step(3);
            expect(started(d)).toBe(true);
        });
    }

    it('holds the Fallen Effigy slam when it is close but above the screen', () =>
    {
        const d = duel('fallen', 0, -330);
        d.step(300);
        expect(d.e.state).not.toBe('dust');
        const near = duel('fallen', 0, -200);
        near.step(3);
        expect(near.e.state).toBe('dust');
    });

    it('lets an attack finish after Carre walks away from it', () =>
    {
        const d = duel('leadspout', 300, 0);
        d.step(3);
        expect(d.e.state).toBe('windup');
        d.move(-500);
        d.step(60);
        expect(d.f.hostile.some(h => h.kind === 'glob')).toBe(true);
    });

    it('never happens in whole seeded fights', () =>
    {
        let attacks = 0;
        for (const [ i, arena ] of [ 'painted', 'paintedNave', 'painted', 'paintedNave', 'paintedNave', 'paintedNave' ].entries())
        {
            const f = make(arena, { kind: i > 3 ? 'elite' : 'fight', depth: i === 5 ? 7 : 5, seed: 600 + i });
            const mem = {}; const was = new Map();
            while (!f.over && f.time < 60)
            {
                f.step(STEP, botInput(f, mem));
                for (const e of f.enemies)
                {
                    const orb = e.type === 'acolyte' && e.orbT > (was.get(`${e.id}orb`) ?? 9);
                    if (orb || ([ 'windup', 'dust' ].includes(e.state) && was.get(e.id) !== e.state)) { attacks++; expect(f.inView(e, 0), `${e.type} at ${f.time}`).toBe(true); }
                    was.set(e.id, e.state); was.set(`${e.id}orb`, e.orbT);
                }
            }
        }
        expect(attacks).toBeGreaterThan(20);
    });
});

describe('the last enemies', () =>
{
    it('are named once nothing more is coming and three or fewer are left', () =>
    {
        const f = make('paintedNave');
        f.enemies.length = 0;
        const add = () => { const e = f.spawn('hollow', 500, 500); return e; };
        const a = add(); add(); add();
        expect(f.strays()).toEqual([]);                      // waves are still due
        f.waveIdx = f.schedule.length; f.pending.length = 0; f.warnings.length = 0;
        expect(f.strays()).toHaveLength(3);
        const d = add();
        expect(f.strays()).toEqual([]);                      // four are left
        d.dead = true; a.dead = true;
        expect(f.strays()).toHaveLength(2);
        f.over = 'cleared';
        expect(f.strays()).toEqual([]);
    });
});
