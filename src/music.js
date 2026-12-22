// Pure music logic: no Phaser, no WebAudio, so it can be tested in node.
import { TRACKS, MODES, PRIORITY, TIMING } from './musicData.js';

export function beatLength (track) { return 60 / track.bpm; }
export function barLength (track) { return beatLength(track) * track.beatsPerBar; }
export function loopLength (track) { return barLength(track) * track.bars; }

// What the player should be doing for a mode: which track and each stem's gain.
export function resolve (mode)
{
    const m = MODES[mode];
    if (!m) { throw new Error(`Unknown music mode: ${mode}`); }
    if (!m.track) { return { track: null, gains: {}, tone: 20000, level: 0 }; }
    const track = TRACKS[m.track];
    const gains = {};
    for (const s of track.stems) { gains[s] = m.gains[s] ?? 0; }
    return { track: m.track, gains, tone: m.tone ?? 20000, level: m.level ?? 1 };
}

// A fight holds its music until it ends: while `holding` names a fight mode, only a higher
// mode (or the fight's own end, which clears the hold) can replace it.
export function accept (current, wanted, holding)
{
    if (!holding) { return wanted; }
    return PRIORITY[wanted] >= PRIORITY[current] ? wanted : current;
}

// The clock time of the next bar line after `now` for a loop that started at `t0`,
// capped so a change never waits more than TIMING.maxWaitBars.
export function nextBar (now, t0, track)
{
    const bar = barLength(track);
    if (now <= t0) { return t0; }
    const n = Math.ceil((now - t0) / bar - 1e-9);
    const t = t0 + n * bar;
    return Math.min(t, now + TIMING.maxWaitBars * bar);
}
