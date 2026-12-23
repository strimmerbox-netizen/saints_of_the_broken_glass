import { describe, it, expect } from 'vitest';
import { TRACKS, MODES, PRIORITY, TIMING } from '../src/musicData.js';
import { resolve, accept, nextBar, barLength, loopLength } from '../src/music.js';
import { placeholderStems } from '../src/musicTones.js';

const act1 = TRACKS.act1;

describe('music modes', () =>
{
    it('gives every mode a priority and only known stems', () =>
    {
        for (const [ name, m ] of Object.entries(MODES))
        {
            expect(PRIORITY[name]).toBeTypeOf('number');
            if (!m.track) { continue; }
            expect(TRACKS[m.track]).toBeTruthy();
            for (const s of Object.keys(m.gains)) { expect(TRACKS[m.track].stems).toContain(s); }
        }
    });

    it('layers Act 1 as the proposal says', () =>
    {
        expect(resolve('map').gains).toEqual({ bed: 1, pulse: 0, edge: 0 });
        expect(resolve('fight').gains).toEqual({ bed: 1, pulse: 1, edge: 0 });
        expect(resolve('elite').gains).toEqual({ bed: 1, pulse: 1, edge: 1 });
        expect(resolve('silent').track).toBe(null);
        // Map and fight share one track, so leaving a fight never restarts the bed.
        expect(resolve('map').track).toBe(resolve('fight').track);
        expect(resolve('menu').tone).toBeLessThan(resolve('fight').tone);
    });

    it('rejects unknown modes', () => { expect(() => resolve('party')).toThrow(); });
});

describe('fight hold', () =>
{
    it('lets anything through when nothing is held', () =>
    {
        expect(accept('elite', 'map', false)).toBe('map');
    });
    it('keeps a fight from being talked down, but lets a bigger moment in', () =>
    {
        expect(accept('fight', 'map', true)).toBe('fight');
        expect(accept('boss', 'elite', true)).toBe('boss');
        expect(accept('fight', 'boss', true)).toBe('boss');
    });
});

describe('timing', () =>
{
    it('has a 1.875 s bar and a 15 s loop at 128 BPM', () =>
    {
        expect(barLength(act1)).toBeCloseTo(1.875, 9);
        expect(loopLength(act1)).toBeCloseTo(15, 9);
    });
    it('finds the next bar line', () =>
    {
        expect(nextBar(10.1, 10, act1)).toBeCloseTo(11.875, 9);
        expect(nextBar(11.875, 10, act1)).toBeCloseTo(11.875, 9);
        expect(nextBar(12, 10, act1)).toBeCloseTo(13.75, 9);
        expect(nextBar(5, 10, act1)).toBe(10); // loop not started yet
    });
    it('never waits more than the cap', () =>
    {
        for (let now = 10; now < 40; now += 0.137)
        {
            const t = nextBar(now, 10, act1);
            expect(t).toBeGreaterThanOrEqual(now - 1e-9);
            expect(t - now).toBeLessThanOrEqual(TIMING.maxWaitBars * barLength(act1) + 1e-9);
        }
    });
});

describe('placeholder stems', () =>
{
    const sr = 8000;
    const stems = placeholderStems(act1, sr);
    it('makes every stem exactly one loop long', () =>
    {
        for (const s of act1.stems) { expect(stems[s].length).toBe(Math.round(loopLength(act1) * sr)); }
    });
    it('stays in range and is not silent', () =>
    {
        for (const s of act1.stems)
        {
            let peak = 0;
            for (const v of stems[s]) { peak = Math.max(peak, Math.abs(v)); }
            expect(peak).toBeGreaterThan(0.1);
            expect(peak).toBeLessThanOrEqual(0.6);
        }
    });
    it('loops without a jump at the seam', () =>
    {
        // The step from the last sample to the first should be no bigger than ordinary steps.
        for (const s of act1.stems)
        {
            const a = stems[s];
            let maxStep = 0;
            for (let i = 1; i < a.length; i++) { maxStep = Math.max(maxStep, Math.abs(a[i] - a[i - 1])); }
            expect(Math.abs(a[0] - a[a.length - 1])).toBeLessThanOrEqual(maxStep);
        }
    });
});

describe('audio-player mixes', () => {
    it('picks the richest mix a mode asks for', async () => {
        const { mixFor } = await import('../src/game/musicElement.js');
        expect(mixFor(resolve('menu').gains)).toBe('bed');
        expect(mixFor(resolve('map').gains)).toBe('bed');
        expect(mixFor(resolve('fight').gains)).toBe('pulse');
        expect(mixFor(resolve('elite').gains)).toBe('full');
        expect(mixFor(resolve('boss').gains)).toBe('full');
        expect(mixFor(resolve('silent').gains)).toBe(null);
    });
});
