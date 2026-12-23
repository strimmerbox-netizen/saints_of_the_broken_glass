// Plays the sound effect files (src/sfxData.js). Two ways out, same calls:
//
//   PlayerOut  one plain <audio> element per file. This is the normal one: Web Audio crackles
//              on some Android phones even on a page with no game running, and the plain player
//              doesn't (John's phone test, 2026-12-22).
//   WebOut     Web Audio. Used where the plain player can't change its volume (iPhones and
//              iPads), or with ?fx=web to compare the two on a phone. ?fx=player forces the other.
import { SFX, SFX_FILES, filesOf } from '../sfxData.js';
import { LEVELS } from '../sfxLevels.js';

const Q = typeof location !== 'undefined' ? new URLSearchParams(location.search) : new URLSearchParams();

// Android browsers allow about 40 players on a page, and the music uses up to three.
const MAX_PLAYERS = 34;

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

// The files are fetched whole and played from memory. Left to itself, a phone on mobile data only
// loads the start of an <audio> file, so the first time each sound was wanted it came late or not
// at all. Falls back to the plain address if the fetch fails.
const held = new Map();
function fromMemory (url)
{
    if (!held.has(url))
    {
        held.set(url, fetch(url).then(r => { if (!r.ok) { throw new Error(url); } return r.blob(); }).then(b => URL.createObjectURL(b)).catch(() => { held.delete(url); return url; }));
    }
    return held.get(url);
}

export class PlayerOut
{
    constructor ()
    {
        this.ext = ext();
        this.els = new Map();   // file name -> element, least recently used first
        for (const [ name, s ] of Object.entries(SFX)) { if (!s.rare) { filesOf(name).forEach(f => this.el(f, s.loop)); } }
        // The rare ones get a player when first needed, but their files must be here by then: most of
        // the Carillon's sounds are rare, and they were lost while the phone was still fetching them.
        for (const [ name, s ] of Object.entries(SFX)) { if (s.rare) { filesOf(name).forEach(f => fromMemory(SFX_FILES + f + this.ext)); } }
    }

    el (file, loop = false)
    {
        let a = this.els.get(file);
        if (a) { this.els.delete(file); this.els.set(file, a); return a; }
        if (this.els.size >= MAX_PLAYERS)
        {
            // Let go of the one that has been quiet the longest.
            for (const [ k, old ] of this.els) { if (!old.loop && (old.paused || old.ended)) { old.gone = true; old.removeAttribute('src'); old.load(); this.els.delete(k); break; } }
        }
        a = new Audio();
        a.preload = 'auto';
        const el = a;
        fromMemory(SFX_FILES + file + this.ext).then((src) => { if (!el.gone) { el.src = src; if (el.due > performance.now()) { this.start(el); } } });
        a.loop = loop;
        this.els.set(file, a);
        return a;
    }

    busy (file) { const a = this.els.get(file); return !!a && !a.paused && !a.ended; }

    play (file, vol)
    {
        const a = this.el(file);
        a.volume = vol;
        // Not here yet: play it if it comes within a moment, since a late hit is worse than none.
        if (!a.src) { a.due = performance.now() + 150; return; }
        if (a.currentTime > 0 && !a.ended) { a.currentTime = 0; }
        if (a.paused || a.ended) { this.start(a); }
    }

    start (a) { a.play().catch(() => { /* blocked until the first tap */ }); }

    // A loop at this volume; 0 stops it.
    loop (file, vol)
    {
        const a = this.el(file, true);
        if (vol <= 0) { if (!a.paused) { a.pause(); } return; }
        a.volume = vol;
        if (a.paused && a.src) { this.start(a); }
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
        this.out.play(list[Math.floor(Math.random() * list.length)], level);
        if (this.log) { this.log.push({ t: now, name, vol: level }); }
    }

    // The beam's tone. level is 0 to 1: brighter with each bend.
    setHum (on, level = 1) { this.hum.want = on ? LEVELS.hum * (0.55 + 0.45 * level) : 0; }

    // Called every game step: eases the beam's tone in and out, so it never clicks.
    tick (dt)
    {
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
