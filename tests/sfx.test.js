// The effect files exist, and what each browser gets to play them with.
import { describe, it, expect } from 'vitest';
import { existsSync, readFileSync, readdirSync } from 'node:fs';
import { SFX, filesOf, DEATH_BEATS, BOSS_BEATS } from '../src/sfxData.js';
import { LEVELS } from '../src/sfxLevels.js';
import { pickOut, makeRoom, Kills } from '../src/game/sfx.js';

const root = new URL('../', import.meta.url);

describe('sound effects', () =>
{
    it('has both files for every version of every sound', () =>
    {
        for (const name of Object.keys(SFX)) { for (const f of filesOf(name)) { for (const e of [ 'ogg', 'm4a' ]) { expect(existsSync(new URL(`public/audio/sfx/${f}.${e}`, root)), `${f}.${e}`).toBe(true); } } }
    });

    it('only plays sounds that exist', () =>
    {
        const dir = new URL('src/game/', root);
        for (const n of readdirSync(dir).filter(q => q.endsWith('.js')))
        {
            const code = readFileSync(new URL(n, dir), 'utf8');
            for (const [ , call ] of code.matchAll(/(?:\bs|sfx|sfxOf\(this(?:\.scene)?\))\.play\(([^;]*)\);/g))
            {
                for (const [ , name ] of call.matchAll(/'([a-zA-Z-]+)'/g)) { if (![ 'wraith', 'acolyte', 'lead', 'stone', 'glass' ].includes(name)) { expect(SFX, `${n}: ${name}`).toHaveProperty(name); } }
            }
        }
    });

    it('stays under the number of players Android allows, with the music', () =>
    {
        const upFront = Object.entries(SFX).filter(([ , s ]) => !s.rare).flatMap(([ n ]) => filesOf(n));
        expect(upFront.length).toBeLessThanOrEqual(34);
    });

    it('uses the plain player unless volume does not work there or a flag asks', () =>
    {
        const q = (s) => new URLSearchParams(s);
        expect(pickOut(q(''), true)).toBe('player');
        expect(pickOut(q(''), false)).toBe('web');
        expect(pickOut(q('fx=web'), true)).toBe('web');
        expect(pickOut(q('fx=player'), false)).toBe('player');
        expect(pickOut(q('music=webaudio'), true)).toBe('web');
    });

    it('has a volume for every sound', () =>
    {
        expect(Object.keys(LEVELS)).toEqual(Object.keys(SFX));
        for (const v of Object.values(LEVELS)) { expect(v).toBeGreaterThan(0); expect(v).toBeLessThanOrEqual(1); }
    });

    it('is louder for bigger moments', () =>
    {
        const order = [ 'death', 'flare', 'hurt', 'break', 'shatter', 'dash', 'hitGlass', 'step' ].map(n => SFX[n].loud);
        expect(order).toEqual([ ...order ].sort((a, b) => b - a));
    });

    it('makes room in a crowd and under a big moment', () =>
    {
        const none = { until: -1, loud: 0 };
        expect(makeRoom(-20, 5, [], none)).toBe(1);
        const eight = Array.from({ length: 7 }, () => ({ t: 4.95, loud: -20 }));
        expect(makeRoom(-20, 5, eight, none)).toBeCloseTo(1 / Math.sqrt(8));
        expect(makeRoom(-20, 5, eight.map(q => ({ ...q, t: 4 })), none)).toBe(1);
        expect(makeRoom(-24, 5, [], { until: 6, loud: -17 })).toBe(0.5);
        expect(makeRoom(-17, 5, [], { until: 6, loud: -17 })).toBe(1);
    });

    // Energy, since that is what adds up when sounds overlap.
    const total = (times) => { const k = new Kills(); return times.reduce((n, t) => n + k.next(t, 1) ** 2, 0); };

    it('keeps ten kills about as loud as one or two', () =>
    {
        expect(total([ 1 ])).toBe(1);
        expect(total(Array(10).fill(1))).toBeLessThan(1.5);
        expect(total(Array.from({ length: 10 }, (_, i) => 1 + i * 0.1))).toBeLessThan(2);
        expect(total(Array.from({ length: 10 }, (_, i) => 1 + i * 0.3))).toBeLessThan(2.5);
    });

    it('lets a kill be heard whole again after a pause', () =>
    {
        const k = new Kills();
        for (let i = 0; i < 3; i++) { k.next(1 + i * 0.2, 1); }
        expect(k.next(4.5, 1)).toBeGreaterThan(0.9);
    });

    it('breaks after the last crack', () =>
    {
        for (const b of [ DEATH_BEATS, BOSS_BEATS ]) { expect(b.burst).toBeGreaterThan(Math.max(...b.cracks)); }
    });
});
