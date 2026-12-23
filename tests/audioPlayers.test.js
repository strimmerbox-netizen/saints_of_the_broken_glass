// What the plain audio players do when the browser says no, or a file isn't here yet.
import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import { PlayerOut } from '../src/game/sfx.js';
import { ElementMusic } from '../src/game/musicElement.js';
import { SFX, filesOf } from '../src/sfxData.js';

let blocked, made, fetched, listeners;

class FakeAudio
{
    constructor (src = '') { this.src = src; this.paused = true; this.ended = false; this.currentTime = 0; this.volume = 1; this.tries = 0; made.push(this); }
    canPlayType () { return 'probably'; }
    play () { this.tries++; if (blocked) { return Promise.reject(new Error('NotAllowedError')); } this.paused = false; return Promise.resolve(); }
    pause () { this.paused = true; }
    load () {}
    removeAttribute () { this.src = ''; }
}

const settle = () => new Promise(r => setTimeout(r, 0));

beforeEach(() =>
{
    blocked = false; made = []; fetched = []; listeners = {};
    vi.stubGlobal('Audio', FakeAudio);
    vi.stubGlobal('document', { hidden: false, createElement: () => new FakeAudio(), addEventListener () {} });
    vi.stubGlobal('window', { addEventListener: (n, f) => { listeners[n] = f; } });
    vi.stubGlobal('fetch', (url) => { fetched.push(url); return Promise.resolve({ ok: true, blob: () => Promise.resolve(new Blob([ 'x' ])) }); });
});
afterEach(() => vi.unstubAllGlobals());

describe('audio players', () =>
{
    it('fetches every sound up front and plays a rare one the first time it is asked for', async () =>
    {
        const out = new PlayerOut();
        const all = Object.keys(SFX).flatMap(filesOf);
        for (const f of all) { expect(fetched.some(u => u.endsWith(`/${f}.ogg`)), f).toBe(true); }
        await settle();
        const [ rare ] = filesOf(Object.keys(SFX).find(n => SFX[n].rare));
        expect(out.els.has(rare)).toBe(false);
        out.play(rare, 0.5);
        await settle();
        expect(out.els.get(rare).paused).toBe(false);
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
