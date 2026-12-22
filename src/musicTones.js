// Placeholder stems made in code, so the music system can be built and tested before the
// real Act 1 stems exist (and so no Suno free-plan audio goes on the public site).
// They follow the main theme's measured shape: 128 BPM, D minor, the bar pattern
// Dm Dm Dm Bb Bb Bb C G heard at 58 s. They are not meant to be good music.
import { loopLength, beatLength } from './music.js';

const NOTE = { F4: 349.23, A4: 440, D4: 293.66, E4: 329.63, G4: 392, B3: 246.94, G1: 49, Bb1: 58.27, C2: 65.41, D2: 73.42, G2: 98, B2: 123.47, Bb2: 116.54, C3: 130.81, D3: 146.83, E3: 164.81, F3: 174.61, G3: 196, A3: 220, Bb4: 466.16, C5: 523.25, D5: 587.33, E5: 659.25, F5: 698.46, G5: 783.99, A5: 880, B4: 493.88 };
// The lowest note of each chord sits at about 100 to 150 Hz: phone speakers can't play
// much lower, and pushing them there is what crackles.
const CHORDS = {
    Dm: [ 'D3', 'A3', 'D4', 'F4' ],
    Bb: [ 'Bb2', 'F3', 'D4', 'F4' ],
    C: [ 'C3', 'G3', 'E4', 'G4' ],
    G: [ 'G2', 'D3', 'B3', 'D4' ]
};
const BARS = [ 'Dm', 'Dm', 'Dm', 'Bb', 'Bb', 'Bb', 'C', 'G' ];
// The bell's line, bar by bar: [beat, note, loudness]. Chord tones only, falling and rising
// so each bar sounds different; the last bar (G major) is the lift back into Dm.
const BELL = [
    [ [ 0, 'A5', 1 ], [ 2.5, 'F5', 0.5 ] ],
    [ [ 0, 'D5', 0.8 ] ],
    [ [ 0, 'F5', 0.9 ], [ 1.5, 'E5', 0.4 ], [ 2, 'D5', 0.6 ] ],
    [ [ 0, 'F5', 1 ], [ 3, 'D5', 0.5 ] ],
    [ [ 0, 'Bb4', 0.7 ] ],
    [ [ 0, 'D5', 0.8 ], [ 2, 'F5', 0.6 ] ],
    [ [ 0, 'E5', 1 ], [ 2, 'G5', 0.7 ] ],
    [ [ 0, 'B4', 0.9 ], [ 1, 'D5', 0.5 ], [ 2, 'G5', 0.8 ], [ 3.5, 'A5', 0.4 ] ]
];
const TAIL = 2; // seconds of ring-out folded back onto the loop's start

// Writes a sound into `out` starting at time t (s), wrapping nothing; tails past the end
// land in the spare TAIL seconds and are folded back later.
// Every sound gets a 3 ms fade in and a 25 ms fade out, so no note starts or stops with a
// jump in the waveform (a jump is heard as a click).
const FADE_IN = 0.003;
const FADE_OUT = 0.025;
function add (out, sr, t, dur, fn)
{
    const i0 = Math.round(t * sr);
    const n = Math.min(Math.round(dur * sr), out.length - i0);
    const a = Math.round(FADE_IN * sr), z = Math.round(FADE_OUT * sr);
    for (let i = 0; i < n; i++)
    {
        const e = Math.min(1, i / a, (n - i) / z);
        out[i0 + i] += e * fn(i / sr);
    }
}

function fold (buf, sr, len)
{
    const n = Math.round(len * sr);
    const out = buf.slice(0, n);
    for (let i = n; i < buf.length; i++) { out[i - n] += buf[i]; }
    return out;
}

function normalize (a, peak)
{
    let m = 0;
    for (let i = 0; i < a.length; i++) { m = Math.max(m, Math.abs(a[i])); }
    if (m > 0) { const k = peak / m; for (let i = 0; i < a.length; i++) { a[i] *= k; } }
    return a;
}

function bed (buf, sr, beat)
{
    const bar = beat * 4;
    BARS.forEach((c, b) =>
    {
        // Held chords: a new note only where the chord changes, so a repeated chord sustains.
        if (b > 0 && BARS[b - 1] === c) { return; }
        let len = 1;
        while (BARS[b + len] === c) { len++; }
        const dur = len * bar;
        for (const n of CHORDS[c])
        {
            const f = NOTE[n];
            add(buf, sr, b * bar, dur + 1.2, (t) =>
            {
                const env = Math.min(1, t / 0.8) * (t > dur ? Math.exp(-(t - dur) / 0.35) : 1);
                const w = Math.sin(2 * Math.PI * f * t) + 0.6 * Math.sin(2 * Math.PI * f * 1.004 * t) + 0.15 * Math.sin(4 * Math.PI * f * t);
                return 0.25 * env * w * (0.85 + 0.15 * Math.sin(2 * Math.PI * 0.3 * t));
            });
        }
    });
}

function pulse (buf, sr, beat)
{
    const bar = beat * 4;
    BARS.forEach((c, b) =>
    {
        const root = NOTE[CHORDS[c][0]];
        for (let k = 0; k < 8; k++)
        {
            const f = k % 2 ? root * 1.5 : root; // root and fifth, in eighths
            const acc = k % 2 ? 0.6 : 1;
            add(buf, sr, b * bar + k * beat / 2, 0.4, (t) => acc * Math.min(1, t / 0.008) * Math.exp(-t / 0.09) * (Math.sin(2 * Math.PI * f * t) + 0.2 * Math.sin(4 * Math.PI * f * t)));
        }
        // Struck metal: a small bell that walks through the chord's notes, so it changes with
        // the harmony and never repeats one note for long.
        for (const [ k, note, vel ] of BELL[b])
        {
            const f = NOTE[note];
            add(buf, sr, b * bar + k * beat, 1.8, (t) =>
            {
                let s = 0;
                for (const [ r, a, d ] of [ [ 1, 1, 1.0 ], [ 2.76, 0.3, 0.45 ], [ 5.4, 0.1, 0.2 ] ]) { s += a * Math.exp(-t / d) * Math.sin(2 * Math.PI * f * r * t); }
                return 0.2 * vel * Math.min(1, t / 0.004) * s;
            });
        }
    });
}

function edge (buf, sr, beat)
{
    const bar = beat * 4;
    BARS.forEach((c, b) =>
    {
        // Low drum on 1 and 3: a falling sine thump.
        for (const k of [ 0, 2 ])
        {
            add(buf, sr, b * bar + k * beat, 0.8, (t) => Math.exp(-t / 0.15) * Math.sin(2 * Math.PI * (90 * t + 60 * 0.08 * (1 - Math.exp(-t / 0.08)))));
        }
        // A brass-like swell on the chord's low root, rising through the bar.
        const f = NOTE[CHORDS[c][0]] * 2;
        add(buf, sr, b * bar, bar + 0.3, (t) =>
        {
            const env = Math.pow(Math.min(1, t / bar), 2) * (t > bar ? Math.exp(-(t - bar) / 0.08) : 1);
            let s = 0;
            for (let h = 1; h <= 4; h++) { s += Math.sin(2 * Math.PI * f * h * t) / (h * h); }
            return 0.3 * env * s;
        });
    });
}

const MAKERS = { bed, pulse, edge };
const PEAK = { bed: 0.55, pulse: 0.45, edge: 0.5 };

// One Float32Array per stem, exactly one loop long at sample rate sr.
export function placeholderStems (track, sr)
{
    const len = loopLength(track);
    const beat = beatLength(track);
    const out = {};
    for (const s of track.stems)
    {
        const buf = new Float32Array(Math.round((len + TAIL) * sr));
        MAKERS[s](buf, sr, beat);
        out[s] = normalize(fold(buf, sr, len), PEAK[s]);
    }
    return out;
}
