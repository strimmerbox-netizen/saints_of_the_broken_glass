// Music through the browser's plain audio player (one <audio> element per layer mix), used
// instead of Web Audio because Web Audio crackles on some phones even on a page with no game
// running, while the plain player stays clean (John's phone test, 2026-12-22).
//
// Same interface as MusicPlayer. Layers are premixed files (scripts/compose-placeholder.py): a
// change of layers crossfades from one mix to another at the same position, over one beat.
// What this path can't do: the low-pass "tone" (menus and the pause menu are only quieter,
// not muffled), and bar-exact timing. Volume is moved a little every game step.
import { TRACKS, MODES, TIMING, MIXES, MUSIC_FILES, MUSIC_FILE_SCALE, MUSIC_HEADROOM } from '../musicData.js';
import { resolve, accept, beatLength } from '../music.js';

// The richest mix whose layers a mode asks for.
export function mixFor (gains)
{
    if (!gains || !gains.bed) { return null; }
    if (gains.edge) { return 'full'; }
    if (gains.pulse) { return 'pulse'; }
    return 'bed';
}

export class ElementMusic
{
    constructor (sfx)
    {
        this.sfx = sfx;
        this.started = false;
        this.mode = 'silent';
        this.hold = false;
        this.volume = 1;
        this.paused = false;
        this.fadeOut = null; // seconds for a one-off slower fade (death)
        this.els = {}; // mix name -> { a: HTMLAudioElement, vol, target, rate }
        this.hidden = typeof document !== 'undefined' && document.hidden;
        this.last = 0;
        this.off = typeof location !== 'undefined' && new URLSearchParams(location.search).get('music') === 'off';
        this.dip = 1;       // the share left while an attack has the music step back
        this.retryAt = 0;
        if (typeof document !== 'undefined')
        {
            document.addEventListener('visibilitychange', () => this.onVisibility());
            // A finger going down doesn't count as a tap yet, only lifting it does.
            for (const n of [ 'pointerup', 'touchend', 'keydown' ]) { window.addEventListener(n, () => { this.retryAt = 0; }, { passive: true }); }
        }
    }

    ext ()
    {
        const a = document.createElement('audio');
        return a.canPlayType('audio/ogg; codecs="vorbis"') ? '.ogg' : '.m4a';
    }

    el (mix)
    {
        if (this.els[mix]) { return this.els[mix]; }
        const a = new Audio(MUSIC_FILES + mix + this.ext());
        a.loop = true;
        a.preload = 'auto';
        a.volume = 0;
        return (this.els[mix] = { a, vol: 0, target: 0, rate: 1 });
    }

    beat () { return beatLength(TRACKS.act1); }

    level (modeLevel)
    {
        if (this.hidden) { return 0; }
        const v = (MUSIC_HEADROOM / MUSIC_FILE_SCALE) * this.volume * modeLevel * (this.paused ? TIMING.pauseLevel : 1);
        return Math.max(0, Math.min(1, v));
    }

    // Called every game step. Music starts after the first tap or key (the effects unlock
    // then), because browsers block sound before that.
    tick ()
    {
        const now = performance.now() / 1000;
        const dt = this.last ? Math.min(0.1, now - this.last) : 0;
        this.last = now;
        if (!this.started)
        {
            if (!this.sfx.unlocked || this.off) { return; }
            this.started = true;
            this.apply();
        }
        const retry = now >= this.retryAt;
        if (retry) { this.retryAt = now + 1; }
        // Down fast, back slowly.
        const dip = now < (this.sfx.hush || 0) ? 0.45 : 1;
        const moved = dip !== this.dip;
        this.dip = dip < this.dip ? Math.max(dip, this.dip - dt * 8) : Math.min(dip, this.dip + dt * 1.2);
        for (const e of Object.values(this.els))
        {
            // Wanted but not playing: the browser refused it (a fight opened by its own link starts
            // before the first full tap), or the phone stopped it for a call. Ask again until it plays.
            if (retry && e.target > 0 && e.a.paused && !this.hidden) { this.play(e); }
            if (e.vol === e.target) { if (moved) { e.a.volume = e.vol * this.dip; } continue; }
            const step = dt / Math.max(0.01, e.rate);
            e.vol = e.vol < e.target ? Math.min(e.target, e.vol + step) : Math.max(e.target, e.vol - step);
            e.a.volume = e.vol * this.dip;
            if (e.vol === 0 && e.target === 0) { e.a.pause(); }
        }
    }

    // Point every mix at its target: the wanted one up, the rest down. A mix that starts
    // picks up where the playing one is, so the music carries on through the change.
    apply (fade)
    {
        if (!this.started) { return; }
        const r = resolve(this.mode);
        const want = r.track ? mixFor(r.gains) : null;
        const dur = fade ?? TIMING.layerFade * this.beat();
        const playing = Object.values(this.els).find((e) => !e.a.paused && e.target > 0);
        for (const [ mix, e ] of Object.entries(this.els))
        {
            if (mix !== want) { e.target = 0; e.rate = dur; }
        }
        if (want && !this.hidden)
        {
            const e = this.el(want);
            if (e.a.paused)
            {
                if (playing && playing !== e) { try { e.a.currentTime = playing.a.currentTime; } catch (err) { /* not loaded yet */ } }
                this.play(e);
            }
            e.target = this.level(r.level);
            e.rate = dur;
        }
    }

    play (e) { e.a.play().catch(() => { /* tick asks again */ }); }

    setVolume (v) { this.volume = v; this.apply(0.05); }

    setPaused (p) { this.paused = !!p; this.apply(0.2); }

    want (mode)
    {
        if (!MODES[mode]) { return; }
        const m = accept(this.mode, mode, this.hold);
        if (m === this.mode) { return; }
        this.mode = m;
        this.apply();
    }

    fightStart (kind)
    {
        this.hold = false;
        this.paused = false;
        this.want(MODES[kind] ? kind : 'fight');
        this.hold = true;
        this.apply();
    }

    fightEnd (result)
    {
        this.hold = false;
        this.paused = false;
        if (result === 'cleared') { this.want('map'); return; }
        this.mode = 'silent';
        this.apply(TIMING.deathFade);
    }

    release ()
    {
        this.hold = false;
        this.paused = false;
        this.apply(0.2);
    }

    onVisibility ()
    {
        this.hidden = document.hidden;
        if (this.hidden)
        {
            for (const e of Object.values(this.els)) { e.target = 0; e.vol = 0; e.a.volume = 0; e.a.pause(); }
        }
        else { this.apply(0.3); }
    }
}
