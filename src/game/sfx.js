// Plays the sound effect files (src/sfxData.js). Two ways out, same calls:
//
//   PlayerOut  a few plain <audio> elements. This is the normal one: Web Audio crackles
//              on some Android phones even on a page with no game running, and the plain player
//              doesn't (John's phone test, 2026-12-22).
//   WebOut     Web Audio. Used where the plain player can't change its volume (iPhones and
//              iPads), or with ?fx=web to compare the two on a phone. ?fx=player forces the other.
import { SFX, SFX_FILES, filesOf } from '../sfxData.js';
import { LEVELS } from '../sfxLevels.js';

const Q = typeof location !== 'undefined' ? new URLSearchParams(location.search) : new URLSearchParams();

// How much of its volume a sound keeps when others are already playing.
//   recent  the sounds that started in the last moments: { t, loud }
// Each one within a tenth of a second takes some off, so a pile of them is a crash and not many
// times as loud. Kills have their own, stricter rule below. While a big moment has the room, anything 3 dB or more below it is halved.
export function makeRoom (loud, now, recent, duck)
{
    const crowd = recent.filter(q => now - q.t < 0.1 && q.loud >= loud - 6).length;
    const under = now < duck.until && loud <= duck.loud - 3 ? 0.5 : 1;
    return under / Math.sqrt(1 + crowd);
}

// Enemies often break five or ten at a time. The first is heard whole, and each one that follows
// closely is quieter, down to a faint tinkle, so a crowd going is about as loud as one or two.
// It takes about a second and a half without a kill for the next to be heard whole again.
export class Kills
{
    constructor () { this.heat = 0; this.t = -9; }

    // The share of its volume a kill gets at this moment, or 0 to leave it out.
    next (now, weight)
    {
        const dt = now - this.t;
        const heat = this.heat * Math.exp(-dt / 0.8);
        if (heat > 0.5 && dt < 0.05) { this.heat = heat + weight * 0.5; this.t = now; return 0; }
        this.heat = Math.min(6, heat + weight);
        this.t = now;
        return Math.max(0.16, 1 / (1 + 1.3 * heat));
    }
}

function ext () { return document.createElement('audio').canPlayType('audio/ogg; codecs="vorbis"') ? '.ogg' : '.m4a'; }

// Which way out this browser gets.
export function pickOut (q, volumeWorks)
{
    if ([ 'webaudio', 'raw' ].includes(q.get('music')) || q.get('fx') === 'web') { return 'web'; }
    if (q.get('fx') === 'player') { return 'player'; }
    return volumeWorks ? 'player' : 'web';
}

function volumeWorks () { const a = document.createElement('audio'); a.volume = 0.5; return Math.abs(a.volume - 0.5) < 0.01; }

// One long uncompressed recording with every sound in it, and where each one starts and ends.
// clips: [{ name, data: Float32Array }]. A gap of silence follows each, since a voice is stopped
// by the game's clock and runs over if the page freezes.
export function strip (clips, rate, gap = 1)
{
    const at = {};
    let n = Math.round(gap * rate);
    for (const c of clips) { at[c.name] = { from: n / rate, to: (n + c.data.length) / rate }; n += c.data.length + Math.round(gap * rate); }
    const buf = new ArrayBuffer(44 + n * 2);
    const v = new DataView(buf);
    const text = (o, t) => { for (let i = 0; i < t.length; i++) { v.setUint8(o + i, t.charCodeAt(i)); } };
    text(0, 'RIFF'); v.setUint32(4, 36 + n * 2, true); text(8, 'WAVEfmt ');
    v.setUint32(16, 16, true); v.setUint16(20, 1, true); v.setUint16(22, 1, true);
    v.setUint32(24, rate, true); v.setUint32(28, rate * 2, true); v.setUint16(32, 2, true); v.setUint16(34, 16, true);
    text(36, 'data'); v.setUint32(40, n * 2, true);
    const pcm = new Int16Array(buf, 44);
    for (const c of clips)
    {
        const o = Math.round(at[c.name].from * rate);
        for (let i = 0; i < c.data.length; i++) { pcm[o + i] = Math.max(-1, Math.min(1, c.data[i])) * 32767; }
    }
    return { buf, at };
}

const RATE = 44100;

// Fetches and decodes every file up front. An offline context only decodes; it never opens the
// phone's sound output, which is the part that crackles.
async function loadStrip (ext)
{
    const AC = window.OfflineAudioContext || window.webkitOfflineAudioContext;
    const ctx = new AC(1, 1, RATE);
    const files = Object.entries(SFX).filter(([ , s ]) => !s.loop).flatMap(([ n ]) => filesOf(n));
    const clips = await Promise.all(files.map(async (name) =>
    {
        const r = await fetch(SFX_FILES + name + ext);
        if (!r.ok) { throw new Error(name); }
        const bytes = await r.arrayBuffer();
        const b = await new Promise((yes, no) => { const q = ctx.decodeAudioData(bytes, yes, no); if (q && q.catch) { q.catch(no); } });
        return { name, data: b.getChannelData(0) };
    }));
    const { buf, at } = strip(clips, RATE);
    return { at, url: URL.createObjectURL(new Blob([ buf ], { type: 'audio/wav' })) };
}

// Which voice should play a sound this loud: the one that has been quiet the longest, or else
// the busy one with the least left to lose, if that is less than the new sound. null for none.
//   voices  [{ busy, since, weight, left }], left from 1 at the start of a sound to 0 at its end
export function pickVoice (voices, weight)
{
    const free = voices.filter(v => !v.busy);
    if (free.length) { return free.reduce((a, v) => (v.since < a.since ? v : a)); }
    const least = voices.reduce((a, v) => (v.weight * v.left < a.weight * a.left ? v : a));
    return least.weight * least.left < weight ? least : null;
}

// Chrome shuts a paused player down at once when more than 8 are idle, and starting it again is
// slow. With a player per sound, nearly all of them had to restart, so sounds came late and a
// crowd dying at once held up the game. So: a few voices that share one recording and jump to
// the sound they need. With the beam's loop and the music's spare mixes they stay within 8.
const VOICES = 5;

export class PlayerOut
{
    constructor ()
    {
        this.ext = ext();
        this.voices = Array.from({ length: VOICES }, () => { const a = new Audio(); a.preload = 'auto'; return { a, busy: false, since: 0, weight: 0, file: null, clip: null }; });
        this.loops = new Map();
        this.at = null;
        // The game's clock stops while the page is hidden, so nothing would stop a voice then.
        document.addEventListener('visibilitychange', () => { if (document.hidden) { this.quiet(); } });
        this.ready = loadStrip(this.ext).then(({ at, url }) => { this.at = at; for (const v of this.voices) { v.a.src = url; } })
            .catch(() => { this.plain = true; });   // can't decode here: each voice opens the sound's own file
    }

    busy (file) { return this.voices.some(v => v.busy && v.file === file); }

    play (file, vol, weight = vol)
    {
        const clip = this.at ? this.at[file] : null;
        if (!clip && !this.plain) { return; }   // still loading, and a late hit is worse than none
        this.tick();
        for (const v of this.voices) { v.left = v.busy && v.clip ? 1 - Math.max(0, v.a.currentTime - v.clip.from) / (v.clip.to - v.clip.from) : 1; }
        const v = pickVoice(this.voices, weight);
        if (!v) { return; }
        Object.assign(v, { busy: true, since: performance.now(), weight, file, clip });
        v.a.volume = vol;
        if (clip) { v.a.currentTime = clip.from; } else { v.a.src = SFX_FILES + file + this.ext; }
        if (v.a.paused || v.a.ended) { this.start(v.a, () => { v.busy = false; }); }
    }

    start (a, failed) { a.play().catch(() => { if (failed) { failed(); } /* blocked until the first tap */ }); }

    // Stops each voice at the end of its sound, before it runs on into the next one.
    tick ()
    {
        for (const v of this.voices)
        {
            if (!v.busy) { continue; }
            if (v.clip ? !v.a.seeking && v.a.currentTime >= v.clip.to : v.a.ended) { v.a.pause(); v.busy = false; v.since = performance.now(); }
        }
    }

    quiet ()
    {
        for (const v of this.voices) { if (v.busy) { v.a.pause(); v.busy = false; v.since = performance.now(); } }
        for (const a of this.loops.values()) { a.pause(); }
    }

    // A loop at this volume; 0 stops it.
    loop (file, vol)
    {
        let a = this.loops.get(file);
        if (!a) { a = new Audio(SFX_FILES + file + this.ext); a.preload = 'auto'; a.loop = true; this.loops.set(file, a); }
        if (vol <= 0) { if (!a.paused) { a.pause(); } return; }
        a.volume = vol;
        if (a.paused) { this.start(a); }
    }
}

class WebOut
{
    constructor ()
    {
        this.ext = ext();
        this.buffers = new Map();
        this.until = new Map();
        this.loops = new Map();
        // 'balanced' asks for a slightly bigger buffer than the default, which runs dry less often.
        const q = Q.get('latency');
        const hint = [ 'interactive', 'balanced', 'playback' ].includes(q) ? q : 'balanced';
        const AC = window.AudioContext || window.webkitAudioContext;
        try { this.ctx = new AC({ latencyHint: hint }); }
        catch (e) { this.ctx = new AC(); }
        for (const name of Object.keys(SFX)) { filesOf(name).forEach(f => this.load(f)); }
    }

    async load (file)
    {
        try
        {
            const data = await (await fetch(SFX_FILES + file + this.ext)).arrayBuffer();
            this.buffers.set(file, await new Promise((ok, no) => this.ctx.decodeAudioData(data, ok, no)));
        }
        catch (e) { /* this effect stays silent */ }
    }

    busy (file) { return (this.until.get(file) || 0) > this.ctx.currentTime; }

    start (file, vol, loop)
    {
        const buffer = this.buffers.get(file);
        if (!buffer) { return null; }
        const src = this.ctx.createBufferSource();
        const g = this.ctx.createGain();
        src.buffer = buffer; src.loop = loop; g.gain.value = vol;
        src.connect(g).connect(this.ctx.destination);
        src.start();
        this.until.set(file, this.ctx.currentTime + buffer.duration);
        return { src, g };
    }

    play (file, vol) { this.start(file, vol, false); }

    loop (file, vol)
    {
        let l = this.loops.get(file);
        if (vol <= 0) { if (l) { l.src.stop(); l.g.disconnect(); this.loops.delete(file); } return; }
        if (!l) { l = this.start(file, vol, true); if (l) { this.loops.set(file, l); } return; }
        l.g.gain.setTargetAtTime(vol, this.ctx.currentTime, 0.02);
    }
}

export class Sfx
{
    constructor ()
    {
        this.kind = pickOut(Q, volumeWorks());
        this.out = this.kind === 'player' ? new PlayerOut() : null;   // Web Audio has to wait for a tap
        this.unlocked = false;
        this.volume = 1;
        this.last = {};
        this.recent = [];
        this.kills = new Kills();
        this.duck = { until: -1, loud: 0 };
        this.hush = 0;     // the music steps back until then, in seconds
        this.hum = { vol: 0, want: 0, on: 0 };
        this.log = null;   // tests set this to an array to see what was played
    }

    // The Web Audio context, when there is one (the Web Audio music player shares it).
    get ctx () { return this.out && this.out.ctx ? this.out.ctx : null; }

    // Browsers block sound until the first tap or key.
    unlock ()
    {
        if (!this.out) { if (!(window.AudioContext || window.webkitAudioContext)) { return; } this.out = new WebOut(); }
        if (this.ctx && this.ctx.state === 'suspended') { this.ctx.resume(); }
        this.unlocked = true;
    }

    // 0 to 1, from the Options screen.
    setVolume (v) { this.volume = v; }

    // vol scales the sound's own level, for a hit that is nearer or heavier than usual.
    play (name, vol = 1)
    {
        const s = SFX[name];
        const now = performance.now() / 1000;
        if (!this.unlocked || this.volume <= 0 || now - (this.last[name] ?? -9) < s.gap) { return; }
        if (s.kill)
        {
            const share = this.kills.next(now, s.kill);
            if (!share) { return; }
            vol *= share;
        }
        this.last[name] = now;
        // A random version, but not one that is still sounding if another is free.
        const files = filesOf(name);
        const free = files.filter(f => !this.out.busy(f));
        const list = free.length ? free : files;
        this.recent = this.recent.filter(q => now - q.t < 0.1);
        const level = Math.min(1, LEVELS[name] * vol * makeRoom(s.loud, now, s.kill ? [] : this.recent, this.duck) * this.volume);
        this.recent.push({ t: now, loud: s.loud });
        if (s.duck && (now >= this.duck.until || s.loud >= this.duck.loud)) { this.duck = { until: now + s.duck, loud: s.loud }; }
        if (s.hush) { this.hush = now + s.hush; }
        // How loud it really is, for deciding what may cut what short. The volume alone doesn't say:
        // the files differ, so a step can have nearly the volume of the boss's bell.
        const weight = level / LEVELS[name] * 10 ** (s.loud / 20);
        this.out.play(list[Math.floor(Math.random() * list.length)], level, weight);
        if (this.log) { this.log.push({ t: now, name, vol: level }); }
    }

    // The beam's tone. level is 0 to 1: brighter with each bend.
    setHum (on, level = 1) { this.hum.want = on ? LEVELS.hum * (0.55 + 0.45 * level) : 0; }

    // Called every game step: eases the beam's tone in and out, so it never clicks.
    tick (dt)
    {
        if (this.out && this.out.tick) { this.out.tick(); }
        const h = this.hum;
        if (!this.unlocked || (h.vol === 0 && h.want === 0)) { return; }
        const want = h.want * (performance.now() / 1000 < this.duck.until ? 0.5 : 1);
        h.vol += (want - h.vol) * Math.min(1, dt * (want > h.vol ? 14 : 9));
        if (h.want === 0 && h.vol < 0.004) { h.vol = 0; }
        const v = Math.min(1, h.vol * this.volume);
        this.out.loop('hum', v);
        if (this.log) { this.log.push({ t: performance.now() / 1000, name: 'hum', vol: v }); }
    }
}
