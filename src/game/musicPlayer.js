// Music playback (WebAudio), separate from the sound effects in audio.js. It borrows the
// effects' AudioContext once a tap or key has unlocked it, so both share one clock and one
// output, and it never changes how any effect is made.
//
// Scenes only say what they want (want / fightStart / fightEnd / setPaused). The player
// decides how: stems of one track always run in sync and only their gains move, and a
// change of track waits for the next bar line (never more than one bar). Nothing here ever
// holds up the game.
import { TRACKS, MODES, TIMING, MUSIC_HEADROOM } from '../musicData.js';
import { resolve, accept, nextBar, beatLength, loopLength } from '../music.js';
import { placeholderStems } from '../musicTones.js';

export class MusicPlayer
{
    constructor (sfx)
    {
        this.sfx = sfx;
        this.ctx = null;
        this.mode = 'silent';
        this.hold = false;
        this.cur = null; // { id, t0, out, stems: { name: GainNode }, sources: [] }
        this.buffers = {};
        this.volume = 1;
        this.paused = false;
        this.hidden = typeof document !== 'undefined' && document.hidden;
        if (typeof document !== 'undefined') { document.addEventListener('visibilitychange', () => this.onVisibility()); }
    }

    // Called every game step. Music starts the first time the effects have a context,
    // which only happens after a tap, click or key (browsers block sound before that).
    tick ()
    {
        if (this.ctx || !this.sfx.ctx) { return; }
        const c = this.ctx = this.sfx.ctx;
        this.filter = c.createBiquadFilter();
        this.filter.type = 'lowpass';
        this.filter.frequency.value = 20000;
        // Below 90 Hz goes: phone speakers can't play it and distort trying. Then a limiter
        // catches peaks before they can clip, whatever the real stems turn out to be.
        const hp = c.createBiquadFilter();
        hp.type = 'highpass';
        hp.frequency.value = 90;
        const lim = c.createDynamicsCompressor();
        lim.threshold.value = -6;
        lim.knee.value = 3;
        lim.ratio.value = 20;
        lim.attack.value = 0.01; // not faster: a very fast limiter bends low notes into grit
        lim.release.value = 0.25;
        this.master = c.createGain();
        this.master.gain.value = this.level();
        // ?music=raw skips the high-pass and limiter, and ?music=off plays no music, so a
        // phone test can tell which part of the chain (if any) is making noise.
        const q = typeof location !== 'undefined' ? new URLSearchParams(location.search).get('music') : null;
        this.off = q === 'off';
        if (q === 'raw') { this.filter.connect(this.master).connect(c.destination); }
        else { this.filter.connect(hp).connect(lim).connect(this.master).connect(c.destination); }
        this.apply();
    }

    level () { return this.hidden ? 0 : MUSIC_HEADROOM * this.volume * (this.paused ? TIMING.pauseLevel : 1); }

    ramp (param, to, dur, at)
    {
        const t = at ?? this.ctx.currentTime;
        param.cancelScheduledValues(t);
        param.setValueAtTime(param.value, t);
        param.linearRampToValueAtTime(to, t + Math.max(0.01, dur));
    }

    // 0 to 1, from the Options screen.
    setVolume (v)
    {
        this.volume = v;
        if (this.ctx) { this.ramp(this.master.gain, this.level(), 0.05); }
    }

    // The pause menu sounds muffled and quieter, so the music itself says the game is paused.
    setPaused (p)
    {
        this.paused = !!p;
        if (this.ctx) { this.ramp(this.master.gain, this.level(), 0.2); this.setTone(0.2); }
    }

    want (mode)
    {
        if (!MODES[mode]) { return; }
        const m = accept(this.mode, mode, this.hold);
        if (m === this.mode) { return; }
        this.mode = m;
        this.apply();
    }

    // A fight's music holds until the fight ends, so nothing on the way can talk it down.
    fightStart (kind)
    {
        this.hold = false;
        this.paused = false;
        this.want(MODES[kind] ? kind : 'fight');
        this.hold = true;
        if (this.ctx) { this.ramp(this.master.gain, this.level(), 0.2); this.setTone(0.2); }
    }

    // Cleared: the fight layers fall away and the bed carries on into the map with no restart.
    // Shattered: the music falls away, leaving silence for the rebuild.
    fightEnd (result)
    {
        this.hold = false;
        this.paused = false;
        if (result === 'cleared') { this.want('map'); return; }
        this.mode = 'silent';
        if (this.ctx) { this.stopTrack(TIMING.deathFade); this.ramp(this.master.gain, this.level(), 0.2); this.setTone(0.2); }
    }

    // Leaving a fight another way (save and quit, giving up): drop the hold and the pause
    // effect, and let the next screen say what it wants.
    release ()
    {
        this.hold = false;
        this.paused = false;
        if (this.ctx) { this.ramp(this.master.gain, this.level(), 0.2); this.setTone(0.2); }
    }

    setTone (dur)
    {
        const r = resolve(this.mode);
        const f = this.paused ? Math.min(r.tone, TIMING.pauseTone) : r.tone;
        this.filter.frequency.cancelScheduledValues(this.ctx.currentTime);
        this.filter.frequency.setTargetAtTime(f, this.ctx.currentTime, Math.max(0.01, dur / 3));
    }

    apply ()
    {
        if (!this.ctx) { return; }
        const r = resolve(this.mode);
        const beat = this.cur ? beatLength(TRACKS[this.cur.id]) : 0.5;
        if (!r.track) { this.stopTrack(TIMING.trackFade * beat); }
        else if (!this.cur || this.cur.id !== r.track) { this.startTrack(r); }
        else
        {
            // Same track: layers move straight away, over one beat. Stems in sync can't clash.
            for (const [ s, g ] of Object.entries(this.cur.stems)) { this.ramp(g.gain, r.gains[s] ?? 0, TIMING.layerFade * beat); }
            this.ramp(this.cur.out.gain, r.level, TIMING.layerFade * beat);
        }
        this.setTone(beat);
    }

    buffersFor (id)
    {
        if (this.buffers[id]) { return this.buffers[id]; }
        const track = TRACKS[id];
        const sr = this.ctx.sampleRate;
        const data = placeholderStems(track, sr);
        const out = {};
        for (const [ s, a ] of Object.entries(data))
        {
            const b = this.ctx.createBuffer(1, a.length, sr);
            b.copyToChannel(a, 0);
            out[s] = b;
        }
        // Keep only one act's music decoded: a 90 s stereo stem is about 32 MB in memory.
        this.buffers = { [id]: out };
        return out;
    }

    startTrack (r)
    {
        if (this.off) { return; }
        const c = this.ctx;
        const track = TRACKS[r.track];
        const bufs = this.buffersFor(r.track);
        const now = c.currentTime;
        const beat = beatLength(track);
        // A change of track lands on the old track's next bar line, at most a bar away.
        const at = this.cur ? nextBar(now, this.cur.t0, TRACKS[this.cur.id]) : now + 0.05;
        this.stopTrack(TIMING.trackFade * beat, at);
        const out = c.createGain();
        out.gain.value = 0;
        out.connect(this.filter);
        const stems = {};
        const sources = [];
        for (const s of track.stems)
        {
            const g = c.createGain();
            g.gain.value = r.gains[s] ?? 0;
            g.connect(out);
            const src = c.createBufferSource();
            src.buffer = bufs[s];
            src.loop = true;
            src.loopStart = 0;
            src.loopEnd = loopLength(track);
            src.connect(g);
            src.start(at);
            stems[s] = g;
            sources.push(src);
        }
        out.gain.setValueAtTime(0, at);
        out.gain.linearRampToValueAtTime(r.level, at + TIMING.trackFade * beat);
        this.cur = { id: r.track, t0: at, out, stems, sources };
    }

    stopTrack (fade, at)
    {
        const cur = this.cur;
        if (!cur) { return; }
        this.cur = null;
        const t = Math.max(at ?? this.ctx.currentTime, this.ctx.currentTime);
        this.ramp(cur.out.gain, 0, fade, t);
        for (const src of cur.sources) { try { src.stop(t + fade + 0.05); } catch (e) { /* already stopped */ } }
        setTimeout(() => cur.out.disconnect(), (t - this.ctx.currentTime + fade + 0.3) * 1000);
    }

    // A hidden tab fades the music out and puts the audio to sleep; it wakes on return.
    // The effects share the context, so they sleep too (the fight pauses itself on hide).
    onVisibility ()
    {
        this.hidden = document.hidden;
        if (!this.ctx) { return; }
        if (this.hidden)
        {
            this.ramp(this.master.gain, 0, TIMING.hideFade);
            setTimeout(() => { if (this.hidden && this.ctx.state === 'running') { this.ctx.suspend(); } }, TIMING.hideFade * 1000 + 50);
        }
        else
        {
            const wake = this.ctx.state === 'suspended' ? this.ctx.resume() : Promise.resolve();
            wake.then(() => this.ramp(this.master.gain, this.level(), 0.3));
        }
    }
}
