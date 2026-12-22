// Tiny code-built sound kit (WebAudio). Every sound tells the player something.
export class Sfx
{
    constructor ()
    {
        this.ctx = null;
        this.muted = false;
        this.master = null;
        this.hum = null;
        this.lastPlayed = {};
    }

    unlock ()
    {
        if (this.ctx) { if (this.ctx.state === 'suspended') { this.ctx.resume(); } return; }
        const AC = window.AudioContext || window.webkitAudioContext;
        if (!AC) { return; }
        // 'balanced' asks for a slightly bigger audio buffer than the default. On phones the
        // smallest buffer can run dry when the game is busy drawing, which is heard as crackle.
        // ?latency=interactive|balanced|playback lets a phone test compare buffer sizes.
        const q = typeof location !== 'undefined' ? new URLSearchParams(location.search).get('latency') : null;
        const hint = [ 'interactive', 'balanced', 'playback' ].includes(q) ? q : 'balanced';
        try { this.ctx = new AC({ latencyHint: hint }); }
        catch (e) { this.ctx = new AC(); }
        this.master = this.ctx.createGain();
        this.master.gain.value = this.muted ? 0 : 0.35 * (this.volume ?? 1);
        this.master.connect(this.ctx.destination);
    }

    setMuted (m)
    {
        this.muted = m;
        if (this.master) { this.master.gain.value = m ? 0 : 0.35 * (this.volume ?? 1); }
    }

    // 0 to 1, from the Options screen.
    setVolume (v)
    {
        this.volume = v;
        if (this.master) { this.master.gain.value = this.muted ? 0 : 0.35 * v; }
    }

    // Cap how often one sound can play, so a swarm doesn't stack copies.
    gate (name, gap)
    {
        if (!this.ctx) { return false; }
        const now = this.ctx.currentTime;
        if (this.lastPlayed[name] && now - this.lastPlayed[name] < gap) { return false; }
        this.lastPlayed[name] = now;
        return true;
    }

    tone (freq, dur, type = 'sine', vol = 0.3, slideTo = null)
    {
        const c = this.ctx;
        if (!c) { return; }
        const t = c.currentTime;
        const o = c.createOscillator();
        const g = c.createGain();
        o.type = type;
        o.frequency.setValueAtTime(freq, t);
        if (slideTo) { o.frequency.exponentialRampToValueAtTime(slideTo, t + dur); }
        g.gain.setValueAtTime(vol, t);
        g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
        o.connect(g).connect(this.master);
        o.start(t);
        o.stop(t + dur + 0.02);
    }

    noise (dur, freq, vol = 0.3)
    {
        const c = this.ctx;
        if (!c) { return; }
        const t = c.currentTime;
        const len = Math.max(1, Math.floor(c.sampleRate * dur));
        const buf = c.createBuffer(1, len, c.sampleRate);
        const d = buf.getChannelData(0);
        for (let i = 0; i < len; i++) { d[i] = (Math.random() * 2 - 1) * (1 - i / len); }
        const src = c.createBufferSource();
        src.buffer = buf;
        const f = c.createBiquadFilter();
        f.type = 'highpass';
        f.frequency.value = freq;
        const g = c.createGain();
        g.gain.value = vol;
        src.connect(f).connect(g).connect(this.master);
        src.start(t);
    }

    // Slight random pitch on repeated sounds (cosmetic only, not game logic).
    vary (f) { return f * (0.94 + Math.random() * 0.12); }

    shatter () { if (this.gate('shatter', 0.035)) { this.noise(0.12, 2800, 0.22); this.tone(this.vary(2400), 0.08, 'triangle', 0.05); } }
    crack () { if (this.gate('crack', 0.06)) { this.noise(0.2, 900, 0.3); this.tone(this.vary(700), 0.18, 'triangle', 0.08); } }
    hurt () { if (this.gate('hurt', 0.1)) { this.tone(220, 0.22, 'sawtooth', 0.12, 110); this.noise(0.15, 1500, 0.2); } }
    dash () { if (this.gate('dash', 0.05)) { this.noise(0.09, 3500, 0.12); } }
    flare (power) { if (this.gate('flare', 0.1)) { this.tone(160, 0.45, 'sine', 0.3, 60); this.tone(660 + power * 4, 0.35, 'triangle', 0.12, 990); } }
    flockChime () { if (this.gate('chime', 0.25)) { this.tone(880, 0.5, 'sine', 0.07, 1760); } }
    graspCue () { if (this.gate('grasp', 0.15)) { this.tone(330, 0.3, 'square', 0.035, 440); } }
    mote () { if (this.gate('mote', 0.05)) { this.tone(this.vary(1320), 0.07, 'sine', 0.05); } }
    shot () { if (this.gate('shot', 0.06)) { this.tone(this.vary(1700), 0.05, 'triangle', 0.04); } }
    lowGauge () { if (this.gate('low', 0.9)) { this.tone(520, 0.12, 'square', 0.04); } }
    clear () { this.tone(523, 0.3, 'sine', 0.2); setTimeout(() => this.ctx && this.tone(784, 0.5, 'sine', 0.2), 160); }

    setHum (on, level = 1)
    {
        if (!this.ctx) { return; }
        if (on && !this.hum)
        {
            const o = this.ctx.createOscillator();
            const o2 = this.ctx.createOscillator();
            const g = this.ctx.createGain();
            o.type = 'sawtooth'; o.frequency.value = 110;
            o2.type = 'sine'; o2.frequency.value = 220.7;
            const f = this.ctx.createBiquadFilter();
            f.type = 'lowpass'; f.frequency.value = 700;
            g.gain.value = 0.0;
            o.connect(f); o2.connect(f); f.connect(g).connect(this.master);
            o.start(); o2.start();
            this.hum = { o, o2, g, f };
        }
        if (this.hum)
        {
            const target = on ? 0.06 * level : 0;
            this.hum.g.gain.setTargetAtTime(target, this.ctx.currentTime, 0.03);
            this.hum.f.frequency.setTargetAtTime(500 + level * 600, this.ctx.currentTime, 0.05);
        }
    }
}
