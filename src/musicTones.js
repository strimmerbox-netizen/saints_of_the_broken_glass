// Placeholder stems made in code, so the music system can be built and tested before the
// real Act 1 stems exist (and so no Suno free-plan audio goes on the public site).
// They follow the main theme's measured shape: 128 BPM, D minor, the bar pattern
// Dm Dm Dm Bb Bb Bb C G heard at 58 s. They are not meant to be good music.
import { loopLength, beatLength } from './music.js';

const NOTE = { G1: 49, Bb1: 58.27, C2: 65.41, D2: 73.42, G2: 98, B2: 123.47, Bb2: 116.54, C3: 130.81, D3: 146.83, E3: 164.81, F3: 174.61, G3: 196, A3: 220, D5: 587.33 };
const CHORDS = {
    Dm: [ 'D2', 'D3', 'F3', 'A3' ],
    Bb: [ 'Bb1', 'Bb2', 'D3', 'F3' ],
    C: [ 'C2', 'C3', 'E3', 'G3' ],
    G: [ 'G1', 'G2', 'B2', 'D3' ]
};
const BARS = [ 'Dm', 'Dm', 'Dm', 'Bb', 'Bb', 'Bb', 'C', 'G' ];
const TAIL = 2; // seconds of ring-out folded back onto the loop's start

// Writes a sound into `out` starting at time t (s), wrapping nothing; tails past the end
// land in the spare TAIL seconds and are folded back later.
function add (out, sr, t, dur, fn)
{
    const i0 = Math.round(t * sr);
    const n = Math.min(Math.round(dur * sr), out.length - i0);
    for (let i = 0; i < n; i++) { out[i0 + i] += fn(i / sr); }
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
        const root = NOTE[CHORDS[c][1]];
        for (let k = 0; k < 8; k++)
        {
            const f = k % 2 ? root * 1.5 : root; // root and fifth, in eighths
            const acc = k % 2 ? 0.6 : 1;
            add(buf, sr, b * bar + k * beat / 2, 0.4, (t) => acc * Math.exp(-t / 0.09) * (Math.sin(2 * Math.PI * f * t) + 0.4 * Math.sin(4 * Math.PI * f * t)));
        }
        // Struck metal on beats 1 and 3: inharmonic partials, like a small bell.
        for (const k of [ 0, 2 ])
        {
            add(buf, sr, b * bar + k * beat, 1.6, (t) =>
            {
                let s = 0;
                for (const [ r, a, d ] of [ [ 1, 1, 0.9 ], [ 2.76, 0.5, 0.5 ], [ 5.4, 0.3, 0.25 ], [ 8.93, 0.15, 0.12 ] ]) { s += a * Math.exp(-t / d) * Math.sin(2 * Math.PI * NOTE.D5 * r * t); }
                return 0.25 * s;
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
            add(buf, sr, b * bar + k * beat, 0.6, (t) => Math.exp(-t / 0.18) * Math.sin(2 * Math.PI * (45 * t + 40 * 0.08 * (1 - Math.exp(-t / 0.08)))));
        }
        // A brass-like swell on the chord's low root, rising through the bar.
        const f = NOTE[CHORDS[c][0]] * 2;
        add(buf, sr, b * bar, bar + 0.3, (t) =>
        {
            const env = Math.pow(Math.min(1, t / bar), 2) * (t > bar ? Math.exp(-(t - bar) / 0.08) : 1);
            let s = 0;
            for (let h = 1; h <= 6; h++) { s += Math.sin(2 * Math.PI * f * h * t) / h; }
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
