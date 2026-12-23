// The effect files exist, and what each browser gets to play them with.
import { describe, it, expect } from 'vitest';
import { existsSync, readFileSync, readdirSync } from 'node:fs';
import { SFX, filesOf, DEATH_BEATS, BOSS_BEATS } from '../src/sfxData.js';
import { pickOut } from '../src/game/sfx.js';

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

    it('breaks after the last crack', () =>
    {
        for (const b of [ DEATH_BEATS, BOSS_BEATS ]) { expect(b.burst).toBeGreaterThan(Math.max(...b.cracks)); }
    });
});
