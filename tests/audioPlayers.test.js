// What the plain audio players do when the browser says no, or a file isn't here yet.
import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import { Sfx, PlayerOut, pickVoice, strip } from '../src/game/sfx.js';
import { ElementMusic } from '../src/game/musicElement.js';
import { SFX, filesOf } from '../src/sfxData.js';

let blocked, listeners;

class FakeAudio
{
    constructor (src = '') { this.src = src; this.paused = true; this.ended = false; this.currentTime = 0; this.volume = 1; this.tries = 0; }
    canPlayType () { return 'probably'; }
    play () { this.tries++; if (blocked) { return Promise.reject(new Error('NotAllowedError')); } this.paused = false; return Promise.resolve(); }
    pause () { this.paused = true; }
    load () {}
    removeAttribute () { this.src = ''; }
}

beforeEach(() =>
{
    blocked = false; listeners = {};
    vi.stubGlobal('Audio', FakeAudio);
    vi.stubGlobal('document', { hidden: false, createElement: () => new FakeAudio(), addEventListener: (n, f) => { listeners[n] = f; } });
    vi.stubGlobal('window', { addEventListener: (n, f) => { listeners[n] = f; }, OfflineAudioContext: class { decodeAudioData (b, yes) { yes({ getChannelData: () => new Float32Array(441) }); } } });
    vi.stubGlobal('fetch', () => Promise.resolve({ ok: true, arrayBuffer: () => Promise.resolve(new ArrayBuffer(8)) }));
});
afterEach(() => vi.unstubAllGlobals());

describe('audio players', () =>
{
    it('decodes every sound up front into one recording that few players share', async () =>
    {
        const out = new PlayerOut();
        out.play('bell1', 0.5);
        expect(out.voices.every(v => v.a.paused)).toBe(true);
        await out.ready;
        for (const f of Object.keys(SFX).filter(n => !SFX[n].loop).flatMap(filesOf)) { expect(out.at[f], f).toBeTruthy(); }
        // Chrome shuts idle players down past 8. The beam's loop and two spare music mixes count too.
        expect(out.voices.length + 1 + 2).toBeLessThanOrEqual(8);
        const [ f ] = filesOf('bell');
        out.play(f, 0.5);
        const v = out.voices.find(q => q.busy);
        expect(v.a.paused).toBe(false);
        expect(v.a.currentTime).toBe(out.at[f].from);
        v.a.currentTime = out.at[f].to;
        out.tick();
        expect(v.a.paused).toBe(true);
        expect(out.busy(f)).toBe(false);
        // Switching to another app stops everything, since nothing else would.
        out.play(f, 0.5);
        document.hidden = true;
        listeners.visibilitychange();
        expect(out.voices.every(q => q.a.paused)).toBe(true);
    });

    it('opens the files one by one if they can not be decoded', async () =>
    {
        window.OfflineAudioContext = undefined;
        const out = new PlayerOut();
        await out.ready;
        const [ f ] = filesOf('bell');
        out.play(f, 0.5);
        expect(out.voices.find(q => q.busy).a.src).toMatch(new RegExp(`${f}\\.ogg$`));
    });

    it('gives a full house to a louder sound and not to a quieter one', () =>
    {
        const v = (busy, since, weight, left) => ({ busy, since, weight, left });
        const old = v(false, 1, 0, 1);
        expect(pickVoice([ v(true, 0, 0.1, 1), v(false, 5, 0, 1), old ], 0.1)).toBe(old);
        const nearlyDone = v(true, 0, 0.4, 0.1);
        expect(pickVoice([ v(true, 0, 0.2, 1), nearlyDone ], 0.1)).toBe(nearlyDone);
        expect(pickVoice([ v(true, 0, 0.2, 1), v(true, 0, 0.4, 1) ], 0.1)).toBe(null);
    });

    it('weighs sounds by loudness, so a step can not cut the bell short', () =>
    {
        const s = new Sfx();
        const sent = {};
        s.unlocked = true;
        s.out = { busy: () => false, play: (f, vol, weight) => { sent[f.replace(/\d$/, '')] = weight; } };
        s.play('bell');
        s.play('step');
        expect(sent.step * 4).toBeLessThan(sent.bell);
        expect(s.hush).toBeGreaterThan(performance.now() / 1000);
    });

    it('steps the music back for the bell and brings it up again', () =>
    {
        const sfx = { unlocked: true, hush: 0 };
        const m = new ElementMusic(sfx);
        m.fightStart('boss');
        const run = (n) => { for (let i = 0; i < n; i++) { m.last -= 0.05; m.tick(); } };
        run(60);
        const { a } = m.els.full;
        const full = a.volume;
        sfx.hush = performance.now() / 1000 + 9;
        run(10);
        expect(a.volume).toBeCloseTo(full * 0.45);
        sfx.hush = 0;
        run(20);
        expect(a.volume).toBeCloseTo(full);
    });

    it('lays sounds end to end with silence between', () =>
    {
        const { buf, at } = strip([ { name: 'a', data: new Float32Array(100).fill(1) }, { name: 'b', data: new Float32Array(50).fill(-1) } ], 1000, 0.1);
        expect(at).toEqual({ a: { from: 0.1, to: 0.2 }, b: { from: 0.3, to: 0.35 } });
        const pcm = new Int16Array(buf, 44);
        expect([ pcm[99], pcm[100], pcm[199], pcm[200], pcm[300], pcm[349], pcm[350] ]).toEqual([ 0, 32767, 32767, 0, -32767, -32767, 0 ]);
        expect(pcm.length).toBe(450);
    });

    it('starts the music on the first full tap if the browser refused it when the finger went down', () =>
    {
        const m = new ElementMusic({ unlocked: true });
        blocked = true;
        m.fightStart('fight');
        m.tick();
        const { a } = m.els.pulse;
        expect(a.paused).toBe(true);
        blocked = false;
        listeners.pointerup();
        m.tick();
        expect(a.paused).toBe(false);
        // Playing now, so it isn't asked again.
        const tries = a.tries;
        listeners.pointerup();
        m.tick();
        expect(a.tries).toBe(tries);
    });
});
