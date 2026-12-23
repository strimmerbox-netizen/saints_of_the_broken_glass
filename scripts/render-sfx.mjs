// Makes every sound effect in code and writes it to public/audio/sfx/ as ogg and m4a.
//
//   npm run render-sfx               (needs ffmpeg)
//   npm run render-sfx -- /tmp/out   also keeps the wavs there
//
// Glass is a sharp crack, a few ringing tones that don't fit a scale, and a scatter of tiny
// pings for the pieces landing. Stone is the same idea lower down, with dull knocks for pings.
// Bells use the uneven overtones of a real bell. The weight of every hit sits between 150 and
// 450 Hz, because a phone speaker can't play anything lower.
import { mkdirSync, writeFileSync } from 'node:fs';
import { execFile } from 'node:child_process';
import { promisify } from 'node:util';
import { makeRng } from '../src/rng.js';
import { SFX, DEATH_BEATS, BOSS_BEATS, filesOf } from '../src/sfxData.js';

const SR = 44100;
const TAU = Math.PI * 2;
let rng = makeRng(1);
const rand = (a, b) => rng.range(a, b);
const make = (sec) => new Float32Array(Math.ceil(sec * SR));

// ---------------------------------------------------------------- building blocks

// A ringing tone that dies away. bend moves its pitch: 0.5 ends an octave down.
function ring (out, t, freq, amp, decay, { bend = 1, attack = 0.0008 } = {})
{
    const i0 = Math.floor(t * SR);
    const n = Math.min(out.length - i0, Math.floor(decay * 7 * SR));
    let ph = rand(0, TAU);
    for (let i = 0; i < n; i++)
    {
        const s = i / SR;
        const f = freq * (bend === 1 ? 1 : bend + (1 - bend) * Math.exp(-s / (decay * 0.5)));
        ph += TAU * f / SR;
        out[i0 + i] += Math.sin(ph) * amp * Math.exp(-s / decay) * Math.min(1, s / attack);
    }
}

// Noise through a band filter whose center can slide from f0 to f1. wide: 0.3 narrow, 2 open.
function hiss (out, t, dur, f0, f1, amp, { attack = 0.001, decay = dur / 4, wide = 1 } = {})
{
    const i0 = Math.floor(t * SR);
    const n = Math.min(out.length - i0, Math.floor(dur * SR));
    let lo = 0; let band = 0;
    for (let i = 0; i < n; i++)
    {
        const s = i / SR;
        const f = Math.min(9000, f0 * Math.pow(f1 / f0, s / dur));
        const g = 2 * Math.sin(Math.PI * f / (SR * 2));
        // Two passes keep the filter steady at high pitches.
        for (let k = 0; k < 2; k++) { const hi = rand(-1, 1) - lo - wide * band; band += g * hi; lo += g * band; }
        const env = s < attack ? s / attack : Math.exp(-(s - attack) / decay);
        out[i0 + i] += band * amp * env * Math.min(1, (dur - s) / 0.01);
    }
}

// The punch of a hit: a short tone that drops in pitch, pushed until it thickens.
function thump (out, t, f0, f1, amp, decay)
{
    const i0 = Math.floor(t * SR);
    const n = Math.min(out.length - i0, Math.floor(decay * 7 * SR));
    let ph = 0;
    for (let i = 0; i < n; i++)
    {
        const s = i / SR;
        ph += TAU * (f1 + (f0 - f1) * Math.exp(-s / (decay * 0.35))) / SR;
        out[i0 + i] += Math.tanh(2.2 * Math.sin(ph)) * amp * Math.exp(-s / decay) * Math.min(1, s / 0.001);
    }
}

const glassTones = (out, t, n, lo, hi, amp, decay) => { for (let i = 0; i < n; i++) { const f = lo * Math.pow(hi / lo, (i + rand(0.1, 0.9)) / n); ring(out, t + rand(0, 0.004), f, amp * rand(0.5, 1), decay * rand(0.5, 1.2) * Math.sqrt(lo / f)); } };

// Pieces landing: many small pings at first, then fewer and quieter.
function tinkle (out, t, n, len, amp, lo = 2600, hi = 8200)
{
    for (let i = 0; i < n; i++)
    {
        const u = Math.pow(rand(0, 1), 1.7);
        const f = rand(lo, hi);
        const a = amp * rand(0.25, 1) * (1 - 0.75 * u);
        const d = rand(0.008, 0.035);
        ring(out, t + u * len, f, a, d);
        ring(out, t + u * len, f * rand(1.4, 1.9), a * 0.4, d * 0.6);
    }
}

function rubble (out, t, n, len, amp, lo = 350, hi = 1500)
{
    for (let i = 0; i < n; i++)
    {
        const u = Math.pow(rand(0, 1), 1.5);
        const a = amp * rand(0.3, 1) * (1 - 0.7 * u);
        const f = rand(lo, hi);
        hiss(out, t + u * len, 0.05, f, f * 0.7, a, { decay: rand(0.006, 0.018), wide: 0.5 });
        ring(out, t + u * len, f * 0.6, a * 0.5, rand(0.008, 0.02));
    }
}

const crack = (out, t, amp) => { hiss(out, t, 0.03, 5200, 2600, amp * 3.2, { decay: 0.006, wide: 1.4 }); hiss(out, t + 0.004, 0.09, 1900, 1200, amp * 1.3, { decay: 0.022, wide: 0.9 }); };

// A bell's overtones, as multiples of its struck note.
const BELL = [ [ 0.5, 0.5, 1.6 ], [ 1, 0.8, 1 ], [ 1.19, 0.6, 0.8 ], [ 1.5, 0.35, 0.6 ], [ 2, 0.7, 0.5 ], [ 2.66, 0.3, 0.3 ], [ 3.01, 0.25, 0.25 ], [ 4.1, 0.18, 0.15 ], [ 5.4, 0.1, 0.1 ] ];
function bell (out, t, freq, amp, decay, sour = 0)
{
    for (const [ m, a, d ] of BELL)
    {
        ring(out, t, freq * m, amp * a * 0.5, decay * d, { attack: 0.002 });
        ring(out, t, freq * m * (1.003 + sour * rand(0.01, 0.05)), amp * a * 0.5, decay * d * 0.9, { attack: 0.002 });
    }
    hiss(out, t, 0.04, 2400, 1200, amp * 0.5, { decay: 0.008 });
}

// A stone room around the sound: echoes that lose their brightness as they go.
function room (dry, wet, size = 1, damp = 0.35)
{
    const out = Float32Array.from(dry);
    const sum = new Float32Array(dry.length);
    for (const [ ms, fb ] of [ [ 29.7, 0.8 ], [ 37.1, 0.78 ], [ 41.1, 0.76 ], [ 43.7, 0.74 ] ])
    {
        const d = new Float32Array(Math.floor(ms * size * SR / 1000));
        let k = 0; let lp = 0;
        for (let i = 0; i < dry.length; i++) { const y = d[k]; lp += (y - lp) * (1 - damp); d[k] = dry[i] + lp * fb; k = (k + 1) % d.length; sum[i] += y * 0.25; }
    }
    for (const ms of [ 5, 1.7 ])
    {
        const d = new Float32Array(Math.floor(ms * SR / 1000)); let k = 0;
        for (let i = 0; i < sum.length; i++) { const y = d[k]; const x = sum[i] + y * 0.7; d[k] = x; sum[i] = y - x * 0.7; k = (k + 1) % d.length; }
    }
    for (let i = 0; i < out.length; i++) { out[i] += sum[i] * wet; }
    return out;
}

// Cut what a phone speaker only rattles on, glue the peaks, set the level, fade the end.
function finish (a, { drive = 1.4, fade = 0.25, loop = false } = {})
{
    let x1 = 0; let y1 = 0;
    const k = Math.exp(-TAU * 110 / SR);
    if (!loop) { for (let i = 0; i < a.length; i++) { const y = k * (y1 + a[i] - x1); x1 = a[i]; y1 = y; a[i] = y; } }
    let peak = 1e-9;
    for (const v of a) { peak = Math.max(peak, Math.abs(v)); }
    const f = Math.min(a.length, Math.floor(fade * a.length));
    for (let i = 0; i < a.length; i++)
    {
        a[i] = 0.89 * Math.tanh(drive * a[i] / peak) / Math.tanh(drive);
        const left = a.length - i;
        if (!loop && left < f) { a[i] *= left / f; }
    }
    return a;
}

// ---------------------------------------------------------------- the sounds

const D = 293.66; // the music sits in D, so everything with a clear note does too

const MAKE = {
    hitGlass (o = make(0.16)) { hiss(o, 0, 0.03, 6000, 4000, 0.5, { decay: 0.004 }); glassTones(o, 0, 4, 2800, 6800, 0.5, 0.03); return finish(o); },
    hitStone (o = make(0.14)) { hiss(o, 0, 0.06, 1500, 700, 1, { decay: 0.012, wide: 0.6 }); ring(o, 0, rand(480, 600), 0.6, 0.018); return finish(o); },
    beamOn (o = make(0.5)) { hiss(o, 0, 0.22, 900, 5200, 0.7, { attack: 0.02, decay: 0.05, wide: 0.7 }); thump(o, 0, 420, 240, 0.35, 0.035); for (const m of [ 4, 6, 8 ]) { ring(o, 0.015, D * m, 0.22, 0.09, { attack: 0.01 }); } return finish(room(o, 0.25)); },
    shatter (o = make(0.65)) { crack(o, 0, 0.8); thump(o, 0, 430, 260, 0.45, 0.022); glassTones(o, 0, 6, 2200, 7600, 0.32, 0.07); tinkle(o, 0.03, 16, 0.38, 0.3); return finish(room(o, 0.15)); },
    break (o = make(1.25))
    {
        crack(o, 0, 1.1); crack(o, rand(0.03, 0.05), 0.6);
        thump(o, 0, 380, 165, 0.95, 0.06);
        hiss(o, 0, 0.3, 2400, 900, 0.7, { decay: 0.05, wide: 1 });
        glassTones(o, 0, 9, 1100, 7000, 0.34, 0.14);
        tinkle(o, 0.05, 44, 0.75, 0.34, 2000, 7800);
        return finish(room(o, 0.28), { drive: 1.8 });
    },
    stone (o = make(1.2))
    {
        hiss(o, 0, 0.03, 2600, 1200, 1, { decay: 0.006 });
        thump(o, 0, 300, 150, 0.8, 0.075);
        hiss(o, 0, 0.12, 2200, 900, 1.6, { decay: 0.03, wide: 0.8 });
        hiss(o, 0, 0.5, 800, 300, 1.3, { decay: 0.11, wide: 0.9 });
        rubble(o, 0.05, 34, 0.7, 1.3, 400, 2200);
        return finish(room(o, 0.22, 1, 0.55), { drive: 2 });
    },
    lead (o = make(0.95)) { thump(o, 0, 330, 180, 0.8, 0.05); hiss(o, 0, 0.05, 2200, 1200, 0.7, { decay: 0.008 }); for (const [ f, a, d ] of [ [ 312, 0.6, 0.16 ], [ 547, 0.5, 0.13 ], [ 873, 0.4, 0.1 ], [ 1311, 0.28, 0.07 ], [ 2140, 0.15, 0.04 ] ]) { ring(o, 0, f, a, d); ring(o, 0.21, f * 1.02, a * 0.35, d * 0.7); } rubble(o, 0.2, 7, 0.3, 0.3); return finish(room(o, 0.2)); },
    cloth (o = make(1.3)) { hiss(o, 0, 0.9, 2300, 420, 0.9, { attack: 0.05, decay: 0.24, wide: 0.6 }); for (const m of [ 1.5, 1.587, 2.24 ]) { ring(o, 0.01, D * m, 0.2, 0.3, { bend: 0.8, attack: 0.05 }); } tinkle(o, 0.12, 12, 0.6, 0.12); return finish(room(o, 0.5)); },
    hurt (o = make(0.6)) { crack(o, 0, 1.2); thump(o, 0, 340, 160, 0.85, 0.06); for (const f of [ 611, 934, 1467 ]) { ring(o, 0, f, 0.35, 0.07, { bend: 0.85 }); } tinkle(o, 0.05, 9, 0.25, 0.22); return finish(room(o, 0.12), { drive: 2.2 }); },
    dash (o = make(0.42)) { hiss(o, 0, 0.13, 700, 3200, 0.9, { attack: 0.035, decay: 0.06, wide: 0.5 }); hiss(o, 0.09, 0.26, 2800, 700, 0.6, { attack: 0.02, decay: 0.06, wide: 0.5 }); tinkle(o, 0.02, 6, 0.16, 0.1, 3400, 7000); return finish(o); },
    step (o = make(0.09)) { hiss(o, 0, 0.04, 1100, 600, 0.8, { decay: 0.008, wide: 0.6 }); ring(o, 0.002, rand(2300, 3300), 0.25, 0.012); return finish(o); },
    flare (o = make(1.9))
    {
        thump(o, 0, 330, 140, 1.2, 0.13);
        hiss(o, 0, 0.9, 5200, 420, 1, { attack: 0.004, decay: 0.17, wide: 1 });
        for (const [ m, a ] of [ [ 2, 0.4 ], [ 3, 0.32 ], [ 4, 0.3 ], [ 6, 0.2 ], [ 8, 0.12 ] ]) { ring(o, 0.01, D * m, a, 0.38, { attack: 0.012 }); ring(o, 0.01, D * m * 1.004, a, 0.36, { attack: 0.012 }); }
        tinkle(o, 0.1, 22, 0.9, 0.13);
        return finish(room(o, 0.4, 1.2), { drive: 1.9 });
    },
    flareWeak (o = make(0.6)) { thump(o, 0, 280, 150, 0.8, 0.06); hiss(o, 0, 0.4, 2600, 420, 0.7, { decay: 0.08 }); ring(o, 0.01, D * 2, 0.2, 0.12, { attack: 0.01 }); return finish(room(o, 0.2)); },
    mote (o = make(0.22), i) { ring(o, 0, D * (i ? 8 : 6), 0.6, 0.045, { attack: 0.003 }); ring(o, 0, D * (i ? 16 : 12), 0.14, 0.02); return finish(o, { drive: 1 }); },
    shot (o = make(0.16)) { hiss(o, 0, 0.08, 5200, 2400, 0.8, { decay: 0.014, wide: 0.6 }); ring(o, 0, 2900, 0.35, 0.02, { bend: 0.8 }); return finish(o); },
    impact (o = make(0.5)) { thump(o, 0, 320, 140, 1.1, 0.06); hiss(o, 0, 0.12, 1300, 500, 0.9, { decay: 0.025 }); hiss(o, 0, 0.05, 2600, 1400, 1.6, { decay: 0.012 }); rubble(o, 0.03, 9, 0.22, 1, 500, 2000); return finish(room(o, 0.12), { drive: 2 }); },
    toll (o = make(1.6)) { bell(o, 0, D * 1.5, 0.7, 0.42); thump(o, 0, 260, 150, 0.35, 0.05); return finish(room(o, 0.3)); },
    grasp (o = make(0.5)) { for (let i = 0; i < 9; i++) { const t = i * 0.045 + rand(0, 0.012); hiss(o, t, 0.05, 900 + i * 130, 700 + i * 130, 0.35 + i * 0.07, { decay: 0.01, wide: 0.35 }); ring(o, t, 1500 + i * 190, 0.12 + i * 0.02, 0.02); } return finish(o); },
    chime (o = make(1)) { [ 5.04, 6, 7.56, 8 ].forEach((m, i) => { ring(o, i * 0.055, D * m, 0.4, 0.13); ring(o, i * 0.055, D * m * 2.76, 0.12, 0.05); }); tinkle(o, 0.1, 10, 0.4, 0.12); return finish(room(o, 0.4)); },
    spit (o = make(0.4)) { hiss(o, 0, 0.18, 420, 1100, 1, { attack: 0.02, decay: 0.05, wide: 0.35 }); thump(o, 0.03, 420, 200, 0.6, 0.04); hiss(o, 0.05, 0.25, 2600, 1500, 0.25, { decay: 0.07 }); return finish(o); },
    move (o = make(0.08)) { ring(o, 0, D * 4, 0.5, 0.012); ring(o, 0, 3300, 0.2, 0.006); return finish(o); },
    pick (o = make(0.45)) { ring(o, 0, D * 4, 0.5, 0.07); ring(o, 0.035, D * 6, 0.45, 0.09); ring(o, 0, D * 11, 0.12, 0.03); return finish(room(o, 0.25)); },
    clear (o = make(2.4)) { bell(o, 0, D * 2, 0.5, 0.5); bell(o, 0.17, D * 3, 0.45, 0.5); bell(o, 0.4, D * 4, 0.4, 0.6); return finish(room(o, 0.45, 1.2)); },
    death (o = make(3.8))
    {
        DEATH_BEATS.cracks.forEach((t, i) => { crack(o, t, 0.6 + 0.2 * i); glassTones(o, t, 4, 1500 - 200 * i, 5200, 0.2, 0.06); thump(o, t, 300, 180, 0.35 + 0.15 * i, 0.035); tinkle(o, t + 0.02, 5, 0.14, 0.14); });
        const b = DEATH_BEATS.burst;
        crack(o, b, 1.3); thump(o, b, 340, 150, 0.95, 0.11);
        hiss(o, b, 0.7, 3000, 500, 0.9, { decay: 0.12 });
        glassTones(o, b, 12, 800, 7000, 0.36, 0.22);
        tinkle(o, b + 0.05, 95, 1.7, 0.34, 1800, 7600);
        bell(o, b + 0.55, D, 0.4, 0.75);
        return finish(room(o, 0.45, 1.25), { drive: 1.9, fade: 0.2 });
    },
    hiss (o = make(0.7)) { hiss(o, 0, 0.65, 2600, 3800, 0.8, { attack: 0.12, decay: 0.16, wide: 0.9 }); return finish(o); },
    charge (o = make(0.75)) { hiss(o, 0, 0.6, 260, 900, 1, { attack: 0.18, decay: 0.2, wide: 0.4 }); for (let i = 0; i < 9; i++) { ring(o, 0.03 + i * 0.045, rand(1500, 2900), 0.16, 0.03); } thump(o, 0, 240, 170, 0.5, 0.08); return finish(room(o, 0.15)); },
    warp (o = make(1)) { for (const m of [ 6, 6.35, 9 ]) { ring(o, 0, D * m, 0.35, 0.22, { bend: 0.35, attack: 0.04 }); } hiss(o, 0, 0.5, 4200, 600, 0.6, { attack: 0.06, decay: 0.12, wide: 0.4 }); return finish(room(o, 0.5)); },
    slam (o = make(1.7)) { thump(o, 0, 290, 135, 1, 0.14); hiss(o, 0, 0.9, 1200, 260, 1.6, { decay: 0.2 }); hiss(o, 0, 0.09, 3200, 1500, 2.4, { decay: 0.02 }); rubble(o, 0.06, 42, 1, 1.2, 400, 2000); return finish(room(o, 0.35, 1.3, 0.5), { drive: 2.4 }); },
    bell (o = make(3)) { bell(o, 0, D * 0.75, 1, 0.95); thump(o, 0, 240, 150, 0.4, 0.06); return finish(room(o, 0.35, 1.3)); },
    heal (o = make(1.2)) { [ 4, 5, 6, 8 ].forEach((m, i) => ring(o, i * 0.07, D * m, 0.4, 0.17, { attack: 0.006 })); return finish(room(o, 0.4), { drive: 1 }); },
    bossfall (o = make(5))
    {
        BOSS_BEATS.cracks.forEach((t, i) => { bell(o, t, D * 0.75 * (1 - 0.04 * i), 0.55, 0.4, 1 + i); crack(o, t, 0.9); thump(o, t, 300, 150, 0.7, 0.07); rubble(o, t + 0.03, 8, 0.25, 0.4); });
        const b = BOSS_BEATS.burst;
        thump(o, b, 300, 135, 1.2, 0.2);
        crack(o, b, 1.3); hiss(o, b, 1.4, 1400, 240, 1.4, { decay: 0.32 });
        bell(o, b, D * 0.63, 0.9, 1, 3); bell(o, b + 0.33, D * 0.94, 0.4, 0.6, 2); bell(o, b + 0.71, D * 0.71, 0.3, 0.7, 2);
        rubble(o, b + 0.1, 80, 1.9, 1.4, 400, 2000);
        return finish(room(o, 0.45, 1.4, 0.45), { drive: 2.3, fade: 0.2 });
    },
    // Rubbed-glass tone. Every part fits the loop a whole number of times, so it joins up.
    hum ()
    {
        const len = 16; const o = make(len);
        const fit = (f) => Math.round(f * len) / len;
        for (const [ m, a, w ] of [ [ 0.75, 0.5, 3 ], [ 1, 0.55, 5 ], [ 1.5, 0.4, 7 ], [ 2, 0.4, 11 ], [ 3, 0.2, 9 ], [ 4, 0.12, 13 ], [ 6, 0.05, 17 ] ])
        {
            for (const det of [ 1, 1.0035 ])
            {
                const f = fit(D * m * det); const p = rand(0, TAU);
                for (let i = 0; i < o.length; i++) { const s = i / SR; o[i] += a * Math.sin(TAU * f * s + p) * (0.75 + 0.25 * Math.sin(TAU * w * s / len + p)); }
            }
        }
        return finish(o, { drive: 1.2, loop: true });
    }
};

// ---------------------------------------------------------------- writing files

function wav (a)
{
    const pcm = Int16Array.from(a, v => Math.round(Math.max(-1, Math.min(1, v)) * 32767));
    const h = Buffer.alloc(44);
    h.write('RIFF', 0); h.writeUInt32LE(36 + pcm.byteLength, 4); h.write('WAVEfmt ', 8);
    h.writeUInt32LE(16, 16); h.writeUInt16LE(1, 20); h.writeUInt16LE(1, 22); h.writeUInt32LE(SR, 24);
    h.writeUInt32LE(SR * 2, 28); h.writeUInt16LE(2, 32); h.writeUInt16LE(16, 34); h.write('data', 36);
    h.writeUInt32LE(pcm.byteLength, 40);
    return Buffer.concat([ h, Buffer.from(pcm.buffer) ]);
}

const run = promisify(execFile);
const tmp = process.argv[2] || '/tmp/grisaille-sfx';
const dir = 'public/audio/sfx';
mkdirSync(tmp, { recursive: true });
mkdirSync(dir, { recursive: true });
let seed = 100;
const jobs = [];
for (const name of Object.keys(SFX))
{
    filesOf(name).forEach((file, i) =>
    {
        rng = makeRng(seed++);
        const src = `${tmp}/${file}.wav`;
        writeFileSync(src, wav(MAKE[name](undefined, i)));
        jobs.push([ '-c:a', 'libvorbis', '-q:a', '4', '-bitexact', `${dir}/${file}.ogg` ], [ '-c:a', 'aac', '-b:a', '96k', '-bitexact', `${dir}/${file}.m4a` ]);
        for (const j of jobs.slice(-2)) { j.unshift('-v', 'error', '-y', '-i', src); }
    });
}
await Promise.all([ 0, 1, 2, 3 ].map(async (w) => { for (let i = w; i < jobs.length; i += 4) { await run('ffmpeg', jobs[i]); } }));
console.log(`wrote ${jobs.length} files to ${dir}`);
