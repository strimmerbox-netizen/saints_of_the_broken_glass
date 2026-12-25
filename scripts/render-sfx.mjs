// Mixes every sound effect out of real recordings and writes public/audio/sfx/ as ogg and m4a.
//
//   npm run render-sfx               (needs ffmpeg, and the internet the first time)
//   npm run render-sfx -- /tmp/out   also keeps the wavs there
//
// The recordings are all public domain (CC0). They are listed in SOURCES below and credited in
// public/audio/sfx/CREDITS.md. They are fetched once into node_modules/.cache/grisaille-sfx, except
// the few that John picked himself, which are kept in scripts/recordings.
//
// The rules: nothing beeps. Every sound starts from something that was really hit, broken, rubbed
// or blown. Slowing a recording makes the thing sound bigger. Everything sits in the same stone room.
import { existsSync, mkdirSync, writeFileSync, renameSync } from 'node:fs';
import { execFile } from 'node:child_process';
import { promisify } from 'node:util';
import { makeRng } from '../src/rng.js';
import { SFX, DEATH_BEATS, BOSS_BEATS, filesOf } from '../src/sfxData.js';

const SR = 44100;
const run = promisify(execFile);

// ---------------------------------------------------------------- the recordings

// Single clips from Freesound that their makers gave away as CC0, as kept in the ESC-50 collection.
// The collection as a whole has a stricter license; its LICENSE file lists these clips as CC0.
const ESC = (f) => `https://raw.githubusercontent.com/karolpiczak/ESC-50/33c8ce9eb2cf0b1c2f8bcf322eb349b6be34dbb6/audio/${f}.wav`;
// Versilian Community Sample Library, CC0.
const VCSL = (f) => 'https://raw.githubusercontent.com/sgossner/VCSL/c1ea7bcc3c7309650ab0da9d15c9cd1fbc4a4c7e/' + f.split('/').map(encodeURIComponent).join('/');
// Kenney's Impact Sounds and BigSoundBank, CC0, as wavs in levyxdev/sfx.
const KIT = (f) => `https://raw.githubusercontent.com/levyxdev/sfx/e45628a034411d644a428d7b59bb75d5130bb25c/sounds/${f}.wav`;
const ST = 'Idiophones/Struck Idiophones/';
const DR = 'Membranophones/Struck Membranophones/';
const WG = 'Idiophones/Friction Idiophones/Wine Glasses/';

const SOURCES = {
    window: ESC('2-112213-A-39'), paneA: ESC('2-173559-A-39'), paneB: ESC('2-173607-A-39'), paneC: ESC('2-173618-A-39'),
    burst: ESC('3-203371-A-39'), smallA: ESC('3-203373-A-39'), smallB: ESC('3-203375-A-39'), bottle: ESC('4-212698-A-39'),
    glassA: ESC('5-233605-A-39'), glassB: ESC('5-233607-A-39'), gravel: ESC('4-117627-A-25'), steps: ESC('1-155858-E-25'),
    wind: ESC('1-29532-A-16'), fire: ESC('5-186924-A-12'),
    plateA: KIT('material-hits/hit-plate-heavy-1'), plateB: KIT('material-hits/hit-plate-heavy-3'), plateC: KIT('material-hits/hit-plate-heavy-5'),
    air: KIT('air-whooshes/whoosh-air-2'), airB: KIT('air-whooshes/whoosh-air-1'),
    drum: VCSL(DR + 'Bass Drum 1/BDrumNew_hit_v7_rr1_Sum.wav'), drumSoft: VCSL(DR + 'Bass Drum 1/BDrumNew_hit_v5_rr1_Sum.wav'),
    skin: VCSL(DR + 'Frame Drum/HDrumL_HitMuted_v3_rr1_Sum.wav'), skinB: VCSL(DR + 'Frame Drum/HDrumS_HitMuted_v3_rr1_Sum.wav'),
    anvil: VCSL(ST + 'Anvil/Anvil_Hit3_v3_rr1_Mid.wav'), brake: VCSL(ST + 'Brake Drum/BrakeDrum1_YarnM_v3_rr1_Mid.wav'),
    chime: VCSL(ST + 'Tubular Bells 1/chimes_D3_ff_rr1.wav'), chimeSoft: VCSL(ST + 'Tubular Bells 2/TB_hit_D4_v2_1.wav'),
    gong: VCSL(ST + 'Gong 1/gong_f.wav'), gongLoud: VCSL(ST + 'Gong 1/gong_fff.wav'),
    swell: VCSL(ST + 'Suspended Cymbal 1/susCymb1_cresc_2s.wav'),
    flashPowder: 'scripts/recordings/flash-powder.flac',
    ampSlam: 'scripts/recordings/amplified-slam.flac', jumpDash: 'scripts/recordings/jump-dash.flac', hardGlass: 'scripts/recordings/hard-glass-break.flac',
    pickUps: 'scripts/recordings/game-pick-up.flac', iceArrow: 'scripts/recordings/ice-arrow.flac',
    wine: VCSL(WG + 'Sustains/Fast/glass4_D5_Fast_1_Main.wav'), wineLow: VCSL(WG + 'Sustains/Fast/glass1_D#4_Fast_1_main.wav')
};

const cache = 'node_modules/.cache/grisaille-sfx';
mkdirSync(cache, { recursive: true });
const S = {};
async function fetchSource (name)
{
    const kept = !SOURCES[name].startsWith('https:');
    const file = kept ? SOURCES[name] : `${cache}/${name}.wav`;
    if (!kept && !existsSync(file))
    {
        const r = await fetch(SOURCES[name]).catch(() => null);
        if (r && r.ok) { writeFileSync(`${file}.part`, Buffer.from(await r.arrayBuffer())); }
        else { await run('curl', [ '-sfL', '--retry', '3', '-o', `${file}.part`, SOURCES[name] ]); }
        renameSync(`${file}.part`, file);
    }
    const { stdout } = await run('ffmpeg', [ '-v', 'error', '-i', file, '-ac', '1', '-ar', String(SR), '-f', 'f32le', '-' ], { encoding: 'buffer', maxBuffer: 1 << 28 });
    S[name] = new Float32Array(stdout.buffer.slice(stdout.byteOffset, stdout.byteOffset + stdout.byteLength));
}

// ---------------------------------------------------------------- tools

let rng = makeRng(1);
const rand = (a, b) => rng.range(a, b);
const make = (sec) => new Float32Array(Math.ceil(sec * SR));

// Gentle filters, 12 dB per octave.
function filter (a, type, freq)
{
    const w = 2 * Math.PI * freq / SR; const c = Math.cos(w); const al = Math.sin(w) / Math.SQRT2;
    const k = type === 'low' ? [ (1 - c) / 2, 1 - c ] : [ (1 + c) / 2, -(1 + c) ];
    const a0 = 1 + al; let x1 = 0; let x2 = 0; let y1 = 0; let y2 = 0;
    for (let i = 0; i < a.length; i++)
    {
        const x = a[i]; const y = (k[0] * x + k[1] * x1 + k[0] * x2 + 2 * c * y1 - (1 - al) * y2) / a0;
        x2 = x1; x1 = x; y2 = y1; y1 = y; a[i] = y;
    }
    return a;
}

// Where the hit nearest to t really starts.
function onset (src, t)
{
    const i0 = Math.max(0, Math.floor((t - 0.09) * SR)); const i1 = Math.min(src.length, Math.floor((t + 0.09) * SR));
    let peak = 0;
    for (let i = i0; i < i1; i++) { peak = Math.max(peak, Math.abs(src[i])); }
    for (let i = i0; i < i1; i++) { if (Math.abs(src[i]) > peak * 0.2) { return Math.max(0, i - 90); } }
    return i0;
}

// Lay a piece of a recording into out at time t.
//   from, len  which part of it, in its own seconds; hit: start exactly on the hit nearest from
//   rate       below 1 is slower, lower and bigger
//   low, high  keep only what is below or above this pitch
//   in, out    fades, in seconds of the result
function lay (out, name, t, gain, { from = 0, len = 9, rate = 1, low = 0, high = 0, fadeIn = 0.001, fadeOut = 0.08, hit = true, back = false } = {})
{
    const src = S[name];
    const s0 = hit ? onset(src, from) : Math.floor(from * SR);
    const n = Math.min(Math.floor(Math.min(len, src.length / SR - s0 / SR) * SR / rate) - 2, out.length - Math.floor(t * SR));
    if (n <= 0) { return; }
    // Take the top off first when speeding up, so nothing folds back as a whistle.
    let a = new Float32Array(n);
    let from1 = src;
    if (rate > 1.05) { from1 = filter(filter(src.slice(s0, s0 + Math.ceil(n * rate) + 4), 'low', 19000 / rate), 'low', 19000 / rate); }
    const base = rate > 1.05 ? 0 : s0;
    for (let i = 0; i < n; i++)
    {
        const p = base + i * rate; const k = Math.floor(p); const u = p - k;
        const y0 = from1[k - 1] || 0; const y1 = from1[k] || 0; const y2 = from1[k + 1] || 0; const y3 = from1[k + 2] || 0;
        a[i] = y1 + 0.5 * u * (y2 - y0 + u * (2 * y0 - 5 * y1 + 4 * y2 - y3 + u * (3 * (y1 - y2) + y3 - y0)));
    }
    if (back) { a.reverse(); }
    if (low) { a = filter(a, 'low', low); }
    if (high) { a = filter(a, 'high', high); }
    let peak = 1e-9;
    for (const v of a) { peak = Math.max(peak, Math.abs(v)); }
    const i0 = Math.floor(t * SR); const fi = Math.max(1, fadeIn * SR); const fo = Math.min(n, fadeOut * SR);
    for (let i = 0; i < n; i++)
    {
        const e = Math.min(1, i / fi) * Math.min(1, (n - i) / fo);
        out[i0 + i] += a[i] / peak * gain * e * e;
    }
}

// Debris: many short grains of real gravel and stone, thinning out.
const GRIT = [ [ 'gravel', 0.17 ], [ 'gravel', 0.83 ], [ 'gravel', 1.4 ], [ 'gravel', 3.2 ], [ 'gravel', 3.72 ], [ 'gravel', 4.33 ], [ 'plateA', 0.17 ], [ 'plateB', 0.22 ], [ 'plateC', 0.27 ] ];
function rubble (out, t, n, len, gain, rate = 0.7, low = 4200)
{
    for (let i = 0; i < n; i++)
    {
        const u = Math.pow((i + rand(0, 1)) / n, 1.5);
        const [ name, from ] = GRIT[Math.floor(rand(0, GRIT.length - 0.001))];
        lay(out, name, t + u * len, gain * rand(0.25, 1) * (1 - 0.8 * u), { from, len: rand(0.05, 0.14), rate: rate * rand(0.8, 1.3), low, high: 140, fadeOut: 0.05 });
    }
}

// Pieces of glass settling on a stone floor, from the quiet ends of real breaks.
function settle (out, t, gain, { rate = 0.8, low = 6500, len = 1.2 } = {})
{
    lay(out, 'paneB', t, gain, { from: 0.86, len, rate, low, fadeOut: len * 0.6 });
    lay(out, 'window', t + 0.12, gain * 0.6, { from: 1.89, len: len * 0.8, rate: rate * 0.9, low, fadeOut: len * 0.5 });
}

// The church: noise that dies away and loses its brightness, as sound does in a big stone room.
// Folded in with a fourier transform, since a few plain echoes would ring like a tin can.
function fft (re, im, inv)
{
    const n = re.length;
    for (let i = 1, j = 0; i < n; i++) { let b = n >> 1; for (; j & b; b >>= 1) { j ^= b; } j ^= b; if (i < j) { [ re[i], re[j] ] = [ re[j], re[i] ]; [ im[i], im[j] ] = [ im[j], im[i] ]; } }
    for (let len = 2; len <= n; len <<= 1)
    {
        const h = len >> 1; const st = (inv ? 2 : -2) * Math.PI / len;
        const cs = new Float64Array(h); const sn = new Float64Array(h);
        for (let k = 0; k < h; k++) { cs[k] = Math.cos(st * k); sn[k] = Math.sin(st * k); }
        for (let i = 0; i < n; i += len) { for (let k = 0; k < h; k++) { const a = i + k; const b = a + h; const xr = re[b] * cs[k] - im[b] * sn[k]; const xi = re[b] * sn[k] + im[b] * cs[k]; re[b] = re[a] - xr; im[b] = im[a] - xi; re[a] += xr; im[a] += xi; } }
    }
}

function room (out, wet, secs = 1.6, low = 3200)
{
    const own = makeRng(7);
    const ir = make(Math.min(secs, out.length / SR));
    for (let i = 0; i < ir.length; i++) { const s = i / SR; ir[i] = s < 0.014 ? 0 : own.range(-1, 1) * Math.exp(-6.9 * s / secs) * Math.min(1, (s - 0.014) / 0.02); }
    // The late part is darker than the early part.
    const late = filter(ir.slice(), 'low', low * 0.35); filter(ir, 'low', low);
    let e = 0;
    for (let i = 0; i < ir.length; i++) { const u = Math.min(1, i / SR / (secs * 0.35)); ir[i] = ir[i] * (1 - u) + late[i] * u * 1.5; e += ir[i] * ir[i]; }
    let n = 1; while (n < out.length + ir.length) { n <<= 1; }
    const ar = new Float64Array(n); const ai = new Float64Array(n); ar.set(out);
    const g = wet / Math.sqrt(e);
    for (let i = 0; i < ir.length; i++) { ai[i] = ir[i] * g; }
    // Both signals go through one transform, as the real and imaginary parts.
    fft(ar, ai, false);
    const pr = new Float64Array(n); const pi = new Float64Array(n);
    for (let i = 0; i < n; i++)
    {
        const j = (n - i) & (n - 1);
        const xr = (ar[i] + ar[j]) / 2; const xi = (ai[i] - ai[j]) / 2; const yr = (ai[i] + ai[j]) / 2; const yi = (ar[j] - ar[i]) / 2;
        pr[i] = xr * yr - xi * yi; pi[i] = xr * yi + xi * yr;
    }
    fft(pr, pi, true);
    for (let i = 0; i < out.length; i++) { out[i] += pr[i] / n; }
    return out;
}

// Even out slow swells, by amount 0 to 1.
function level (a, amount)
{
    const e = make(a.length / SR); const k = 1 / (0.12 * SR); let y = 0;
    for (let i = 0; i < a.length; i++) { y += (a[i] * a[i] - y) * k; e[i] = y; }
    for (let i = a.length - 1; i >= 0; i--) { y += (e[i] - y) * k; a[i] *= Math.pow(Math.sqrt(y) + 0.003, -amount); }
    return a;
}

// Set the level, round off only the very top of the peaks, fade the end.
function finish (a, { fade = 0.35, low = 0, high = 70 } = {})
{
    if (high) { filter(a, 'high', high); }
    if (low) { filter(a, 'low', low); }
    let peak = 1e-9;
    for (const v of a) { peak = Math.max(peak, Math.abs(v)); }
    const f = Math.floor(fade * a.length);
    for (let i = 0; i < a.length; i++)
    {
        const left = a.length - i;
        a[i] = 0.92 * Math.tanh(1.25 * a[i] / peak) / Math.tanh(1.25) * (left < f ? (left / f) ** 2 : 1);
    }
    return a;
}

// How loud the loudest 150 ms of a sound is to the ear, in decibels. Halfway between good
// headphones and a phone, whose speaker plays little below 300 Hz.
function loudness (a)
{
    const ear = (x) =>
    {
        // Ears are a little keener above 1500 Hz.
        const top = filter(x.slice(), 'high', 1500);
        const y = x.map((v, i) => v + 0.58 * top[i]);
        let sum = 0; let best = 0; const w = Math.floor(0.15 * SR);
        for (let i = 0; i < y.length; i++) { sum += y[i] * y[i] - (i >= w ? y[i - w] * y[i - w] : 0); best = Math.max(best, sum); }
        return 10 * Math.log10(best / w + 1e-12);
    };
    return (ear(filter(a.slice(), 'high', 40)) + ear(filter(a.slice(), 'high', 300))) / 2;
}

// ---------------------------------------------------------------- the sounds

const HALF = Math.pow(2, 1 / 12);

const MAKE = {
    // The beam touching something: a hairline crack in glass, grit coming off stone.
    hitGlass (i) { const o = make(0.4); lay(o, [ 'glassA', 'paneB', 'smallB' ][i], 0, 0.8, { from: [ 0.44, 1.68, 0.43 ][i], len: 0.16, rate: 0.75, low: 4500, fadeOut: 0.12 }); return finish(room(o, 0.1, 0.8)); },
    hitStone (i) { const o = make(0.4); lay(o, 'gravel', 0, 0.8, { from: [ 0.83, 3.72 ][i], len: 0.12, rate: 0.7, low: 3200 }); lay(o, 'plateA', 0, 0.4, { len: 0.1, rate: 0.7, low: 2500, high: 200 }); return finish(room(o, 0.1, 0.8)); },
    // Light catching: a breath, and the edge of a glass starting to sing.
    beamOn () { const o = make(0.9); lay(o, 'airB', 0, 0.8, { from: 0.2, hit: false, len: 0.4, rate: 0.8, fadeIn: 0.04, fadeOut: 0.25 }); lay(o, 'fire', 0, 0.3, { from: 1, hit: false, len: 0.4, low: 3500, fadeIn: 0.05, fadeOut: 0.3 }); lay(o, 'wine', 0, 0.25, { from: 3, hit: false, len: 0.4, rate: 0.5, fadeIn: 0.12, fadeOut: 0.6 }); return finish(room(o, 0.25)); },
    // A small glass body going.
    shatter (i)
    {
        const o = make(1.1);
        const [ name, from, rate ] = [ [ 'smallA', 0.27, 0.72 ], [ 'glassB', 0.15, 0.7 ], [ 'glassA', 0.44, 0.66 ] ][i];
        lay(o, name, 0, 0.8, { from, len: 0.6, rate, low: 6500, fadeOut: 0.3 });
        lay(o, 'bottle', 0, 0.45, { from: 0.51, len: 0.12, rate: 0.9, low: 2500 });
        return finish(room(o, 0.16, 1.2));
    },
    // A whole figure of glass: the pane goes, then the pieces come down.
    break (i)
    {
        const o = make(2.2);
        lay(o, 'hardGlass', 0, 1, { from: 0.066, hit: false, len: 0.95, rate: [ 1, 0.86 ][i], fadeOut: 0.3 });
        lay(o, 'skin', 0, 0.3, { rate: 0.85, low: 1500 });
        settle(o, 0.35, 0.12);
        return finish(room(o, 0.2, 1.8));
    },
    // Stone giving way: a crack, the weight of it, then blocks and grit.
    stone (i)
    {
        const o = make(2);
        lay(o, i ? 'plateB' : 'plateC', 0, 0.9, { rate: 0.62, fadeOut: 0.2 });
        lay(o, 'gravel', 0, 0.7, { from: i ? 4.33 : 0.83, len: 0.2, rate: 0.8, low: 7000, high: 600, fadeOut: 0.15 });
        lay(o, 'skin', 0, 0.7, { rate: 0.7, low: 1200 });
        lay(o, 'drum', 0, 0.6, { rate: 1.5, len: 0.7, low: 600, fadeOut: 0.3 });
        rubble(o, 0.05, 30, 0.9, 0.65, 0.75, 6500);
        return finish(room(o, 0.22, 1.8, 2400));
    },
    // Lead sags and drops: dull metal, no ring to it.
    lead () { const o = make(1.4); lay(o, 'brake', 0, 0.8, { rate: 0.42, low: 1800, len: 0.4, fadeOut: 0.5 }); lay(o, 'anvil', 0, 0.3, { rate: 0.3, low: 2200, len: 0.12, fadeOut: 0.2 }); lay(o, 'plateA', 0, 0.7, { rate: 0.7, low: 2500 }); lay(o, 'skin', 0, 0.6, { rate: 0.7 }); lay(o, 'plateB', 0.24, 0.25, { rate: 0.8, low: 2000 }); return finish(room(o, 0.18, 1.4, 2200)); },
    // A robe with nobody left in it.
    cloth () { const o = make(1.9); lay(o, 'air', 0, 0.8, { from: 0.16, hit: false, len: 0.5, rate: 0.55, fadeIn: 0.05, fadeOut: 0.4 }); lay(o, 'wind', 0, 0.35, { from: 1, hit: false, len: 0.9, rate: 0.7, low: 2500, fadeIn: 0.12, fadeOut: 0.9 }); lay(o, 'skinB', 0.42, 0.25, { rate: 0.7, low: 900 }); settle(o, 0.4, 0.1, { len: 0.7 }); return finish(room(o, 0.35, 2)); },
    // Carré is hit: a blow to the body, and his glass cracks.
    hurt () { const o = make(1.1); lay(o, 'skin', 0, 1, { rate: 0.95 }); lay(o, 'drumSoft', 0, 0.7, { rate: 1.7, len: 0.6, fadeOut: 0.25 }); lay(o, 'glassB', 0, 0.75, { from: 0.54, len: 0.3, rate: 0.6, low: 4500, fadeOut: 0.25 }); lay(o, 'bottle', 0, 0.5, { from: 0.51, len: 0.12, rate: 0.7, low: 2500 }); return finish(room(o, 0.14, 1)); },
    // The dash John picked is short and low, so the rush of air stays behind it for small speakers.
    dash () { const o = make(0.6); lay(o, 'jumpDash', 0, 1, { from: 0.05, hit: false, len: 0.12, fadeOut: 0.04 }); lay(o, 'air', 0, 0.5, { from: 0.17, hit: false, len: 0.44, rate: 1.05, fadeIn: 0.03, fadeOut: 0.2 }); return finish(room(o, 0.1, 0.8)); },
    step (i) { const o = make(0.35); lay(o, 'steps', 0, 0.8, { from: [ 0.39, 0.93, 1.48, 2.01 ][i], len: 0.16, rate: 1.1, low: 7000 }); return finish(room(o, 0.1, 0.8), { high: 130 }); },
    // All the light at once: a deep blow, air torn outward, and loose glass shivering after it.
    flare ()
    {
        const o = make(3);
        lay(o, 'drum', 0, 1, { rate: 1.35, fadeOut: 0.6 }); lay(o, 'skin', 0, 0.6, { rate: 0.6 });
        lay(o, 'airB', 0, 0.55, { from: 0.25, hit: false, len: 0.35, rate: 0.5, fadeIn: 0.01, fadeOut: 0.5 });
        lay(o, 'fire', 0, 0.35, { from: 1, hit: false, len: 1, rate: 0.6, low: 2600, fadeIn: 0.02, fadeOut: 1.4 });
        lay(o, 'air', 0.03, 0.5, { from: 0.17, hit: false, len: 0.45, rate: 0.4, fadeIn: 0.02, fadeOut: 0.8 });
        lay(o, 'wind', 0.05, 0.3, { from: 1, hit: false, len: 1.2, rate: 0.7, low: 2600, fadeIn: 0.1, fadeOut: 1.4 });
        settle(o, 0.25, 0.12, { len: 1, rate: 0.7 });
        lay(o, 'wine', 0.02, 0.08, { from: 3, hit: false, len: 1.4, rate: 0.5, fadeIn: 0.25, fadeOut: 2 });
        return finish(room(o, 0.35, 2.4), { fade: 0.5 });
    },
    flareWeak () { const o = make(1); lay(o, 'drumSoft', 0, 0.9, { rate: 1.5, len: 0.8, fadeOut: 0.4 }); lay(o, 'airB', 0, 0.5, { from: 0.25, hit: false, len: 0.3, rate: 0.7, fadeIn: 0.01, fadeOut: 0.3 }); return finish(room(o, 0.2)); },
    // An old camera going off: the shutter snaps, then the flash powder catches. The recording starts with half a second of quiet.
    shutter () { const o = make(1.2); lay(o, 'flashPowder', 0, 1, { from: 0.568, hit: false, len: 1.15, fadeOut: 0.6 }); return finish(room(o, 0.12)); },
    // Shardcast: the shards leave with an icy ring. The recording swells for half a second first, too late for a button.
    shards () { const o = make(1.2); lay(o, 'iceArrow', 0, 1, { from: 0.45, hit: false, len: 0.85, fadeIn: 0.004, fadeOut: 0.5 }); return finish(room(o, 0.1, 1)); },
    // Light picked up off the floor. These five are the ones in the recording without a synth beep.
    pickup (i) { const o = make(0.6); lay(o, 'pickUps', 0, 0.8, { from: [ 3.88, 9.14, 11.28, 12.76, 14.44 ][i], hit: false, len: 0.4, fadeOut: 0.12 }); return finish(room(o, 0.1, 0.8), { high: 150 }); },
    // Light gathered: one splinter touching stone. Meant to be barely there.
    mote (i) { const o = make(0.5); lay(o, 'window', 0, 0.7, { from: [ 3.71, 4.69 ][i], len: 0.14, rate: 0.8, low: 5000, high: 500, fadeOut: 0.12 }); return finish(room(o, 0.3, 1.2)); },
    shot () { const o = make(0.4); lay(o, 'airB', 0, 0.8, { from: 0.2, hit: false, len: 0.3, rate: 1.4, fadeIn: 0.01, fadeOut: 0.12 }); lay(o, 'smallB', 0, 0.35, { from: 0.6, len: 0.08, rate: 0.7, low: 4500 }); return finish(room(o, 0.08, 0.7)); },
    impact () { const o = make(1); lay(o, 'skin', 0, 0.9, { rate: 0.75 }); lay(o, 'plateB', 0, 0.7, { rate: 0.7, low: 3500 }); lay(o, 'drumSoft', 0, 0.6, { rate: 1.6, len: 0.5, fadeOut: 0.25 }); rubble(o, 0.04, 9, 0.35, 0.4); return finish(room(o, 0.16, 1.2, 2400)); },
    toll () { const o = make(3); lay(o, 'chimeSoft', 0, 0.8, { rate: 0.5, len: 1.5, low: 1800, fadeOut: 2 }); return finish(room(o, 0.3, 2.4), { fade: 0.6 }); },
    // A Lapsed reaching for him: its robe drags in air, and the glass strains, cracking faster and
    // faster until it grabs. No held note anywhere: a creaking door slowed down here came out as a trumpet.
    grasp ()
    {
        const o = make(1.1);
        lay(o, 'air', 0, 0.55, { from: 0.17, hit: false, len: 0.44, rate: 0.8, low: 3800, fadeIn: 0.04, fadeOut: 0.1, back: true });
        lay(o, 'wind', 0, 0.3, { from: 1, hit: false, len: 0.5, rate: 0.8, low: 2600, fadeIn: 0.2, fadeOut: 0.3 });
        [ [ 0, 'glassA', 0.44 ], [ 0.17, 'smallB', 0.43 ], [ 0.3, 'paneB', 1.68 ], [ 0.4, 'glassA', 0.44 ], [ 0.47, 'smallB', 0.6 ], [ 0.52, 'glassB', 0.54 ] ]
            .forEach(([ t, name, from ], i) => lay(o, name, t, 0.4 + 0.08 * i, { from, len: 0.07, rate: 0.62 + 0.03 * i, low: 5000, high: 350, fadeOut: 0.06 }));
        rubble(o, 0.05, 8, 0.45, 0.25);
        return finish(room(o, 0.14, 1, 2600));
    },
    chime () { const o = make(2); lay(o, 'wine', 0, 0.7, { from: 5, hit: false, len: 1.2, rate: 0.75, fadeIn: 0.12, fadeOut: 1.2 }); settle(o, 0.05, 0.12, { len: 0.6 }); return finish(room(o, 0.4, 2.2), { fade: 0.5 }); },
    spit () { const o = make(0.7); lay(o, 'skinB', 0, 0.8, { rate: 0.75, low: 1400 }); lay(o, 'airB', 0, 0.5, { from: 0.25, hit: false, len: 0.25, rate: 0.7, fadeIn: 0.01, fadeOut: 0.2 }); lay(o, 'fire', 0.03, 0.3, { from: 2, hit: false, len: 0.35, low: 3000, fadeOut: 0.3 }); return finish(room(o, 0.12, 1)); },
    // Menus: a fingertip on wood, and a knuckle on the same wood with the room behind it.
    move () { const o = make(0.16); lay(o, 'skinB', 0, 0.8, { rate: 1.5, len: 0.12, low: 1800, fadeOut: 0.08 }); return finish(o, { high: 150 }); },
    pick () { const o = make(1.2); lay(o, 'skinB', 0, 0.8, { rate: 1.05, low: 1800 }); lay(o, 'chimeSoft', 0, 0.16, { rate: 1, len: 1, low: 2000, fadeOut: 0.8 }); return finish(room(o, 0.3, 1.8), { high: 120, fade: 0.5 }); },
    // The room is quiet again: one bell, far off.
    clear () { const o = make(4.5); lay(o, 'chime', 0, 0.8, { rate: 0.5, len: 2.2, low: 1500, fadeOut: 3 }); lay(o, 'wine', 0.3, 0.12, { from: 4, hit: false, len: 1.6, rate: 0.5, fadeIn: 1, fadeOut: 2 }); return finish(room(o, 0.7, 3), { fade: 0.6 }); },
    death ()
    {
        const o = make(5);
        DEATH_BEATS.cracks.forEach((t, i) => { lay(o, [ 'smallB', 'glassA', 'glassB' ][i], t, 0.35 + 0.12 * i, { from: [ 0.43, 0.44, 0.54 ][i], len: 0.22, rate: 0.68 - 0.05 * i, low: 5000, fadeOut: 0.2 }); lay(o, 'skin', t, 0.2 + 0.1 * i, { rate: 0.9 }); });
        const b = DEATH_BEATS.burst;
        lay(o, 'bottle', b, 1, { from: 0.51, len: 0.6, rate: 0.6, low: 6500, fadeOut: 0.3 });
        lay(o, 'paneA', b, 0.9, { from: 0.13, len: 1.4, rate: 0.66, low: 6000, fadeOut: 0.8 });
        lay(o, 'paneC', b + 0.02, 0.6, { from: 0.02, len: 1.6, rate: 0.7, low: 5500, fadeOut: 1 });
        lay(o, 'drum', b, 0.8, { rate: 1.3, fadeOut: 0.6 });
        settle(o, b + 0.7, 0.22, { len: 1.8, rate: 0.7 });
        lay(o, 'chime', b + 0.6, 0.22, { rate: 0.5, len: 1.7, low: 1400, fadeIn: 0.01, fadeOut: 2.6 });
        return finish(room(o, 0.4, 3), { fade: 0.4 });
    },
    hiss () { const o = make(1.1); lay(o, 'wind', 0, 0.8, { from: 1.5, hit: false, len: 1, low: 5000, fadeIn: 0.25, fadeOut: 0.6 }); return finish(room(o, 0.15, 1.2)); },
    // The Censer Bearer throws itself forward: a blow, a rush of air and fire, and its iron rattling.
    charge ()
    {
        const o = make(1.1);
        lay(o, 'skin', 0, 0.6, { rate: 0.8, low: 1500 });
        lay(o, 'air', 0, 0.9, { from: 0.17, hit: false, len: 0.44, rate: 0.72, fadeIn: 0.05, fadeOut: 0.3 });
        lay(o, 'fire', 0, 0.45, { from: 1, hit: false, len: 0.7, rate: 0.9, low: 3500, fadeIn: 0.05, fadeOut: 0.4 });
        [ 0.02, 0.13, 0.22, 0.34, 0.43 ].forEach((t, i) => lay(o, [ 'plateA', 'plateB', 'plateC' ][i % 3], t, 0.35 - 0.04 * i, { len: 0.09, rate: 0.95 + 0.06 * (i % 2), low: 4500, high: 400, fadeOut: 0.06 }));
        rubble(o, 0, 10, 0.6, 0.3);
        return finish(room(o, 0.15, 1.2));
    },
    warp () { const o = make(1.8); lay(o, 'swell', 0, 0.6, { from: 0.6, hit: false, len: 1.1, rate: 0.9, low: 4000, fadeIn: 0.4, fadeOut: 0.25 }); lay(o, 'wine', 0, 0.35, { from: 6, hit: false, len: 0.8, rate: 0.5 * HALF, fadeIn: 0.5, fadeOut: 0.4 }); lay(o, 'air', 0.9, 0.5, { from: 0.16, hit: false, len: 0.45, rate: 0.8, fadeOut: 0.3 }); return finish(room(o, 0.4, 2.2)); },
    // The low blow and its echo are one recording. A phone can't play that low, so stone cracks on top of it.
    slam () { const o = make(2.6); lay(o, 'ampSlam', 0, 1, { from: 0.35, hit: false, len: 1.9, fadeOut: 0.6 }); lay(o, 'plateC', 0, 0.7, { rate: 0.5, low: 3500, fadeOut: 0.3 }); rubble(o, 0.05, 45, 1.3, 0.55, 0.7, 5500); return finish(room(o, 0.28, 2.2, 2200)); },
    // The low bell alone is lost in the organ and on a phone, so the clapper's clang and the air
    // the wave pushes out are heard on top.
    bell () { const o = make(4.5); lay(o, 'chime', 0, 0.55, { rate: 0.75, len: 1.2, high: 500, fadeOut: 1.2 }); lay(o, 'plateB', 0, 0.5, { from: 0.22, len: 0.3, rate: 0.8, high: 700, fadeOut: 0.2 }); lay(o, 'air', 0.04, 0.4, { from: 0.17, hit: false, len: 0.45, rate: 0.5, fadeIn: 0.03, fadeOut: 0.7 }); lay(o, 'chime', 0, 0.9, { rate: 0.375, len: 1.6, low: 1700, fadeOut: 3 }); lay(o, 'gong', 0, 0.4, { rate: 0.8, len: 3, low: 1200, fadeOut: 2.5 }); lay(o, 'skin', 0, 0.3, { rate: 0.7 }); return finish(room(o, 0.3, 2.8), { fade: 0.6 }); },
    heal () { const o = make(2.6); lay(o, 'wine', 0, 0.7, { from: 4, hit: false, len: 1.2, rate: 0.5, fadeIn: 0.5, fadeOut: 1.2 }); lay(o, 'wine', 0.35, 0.4, { from: 8, hit: false, len: 1.5, rate: 0.75, fadeIn: 0.6, fadeOut: 1.1 }); return finish(room(o, 0.4, 2.4), { fade: 0.4 }); },
    bossfall ()
    {
        const o = make(6.5);
        BOSS_BEATS.cracks.forEach((t, i) => { lay(o, 'chime', t, 0.45, { rate: 0.375 * (1 - 0.045 * i), len: 0.5, low: 2600, fadeOut: 0.8 }); lay(o, 'plateB', t, 0.55, { rate: 0.55, low: 4000 }); lay(o, 'skin', t, 0.45, { rate: 0.65 }); rubble(o, t + 0.03, 6, 0.25, 0.3); });
        const b = BOSS_BEATS.burst;
        lay(o, 'gongLoud', b, 0.9, { rate: 0.75, len: 3.5, low: 2600, fadeOut: 3 });
        lay(o, 'chime', b, 0.5, { rate: 0.33, len: 1.4, low: 1800, fadeOut: 3 });
        lay(o, 'drum', b, 1, { rate: 1.2, fadeOut: 0.8 }); lay(o, 'skin', b, 0.8, { rate: 0.5 });
        lay(o, 'plateC', b, 0.9, { rate: 0.45, low: 3500 }); lay(o, 'plateA', b + 0.4, 0.5, { rate: 0.5, low: 3000 });
        lay(o, 'paneC', b, 0.3, { from: 0.02, len: 1.4, rate: 0.6, low: 4500, fadeOut: 1 });
        rubble(o, b + 0.1, 85, 2.4, 0.7, 0.7, 5500);
        return finish(room(o, 0.35, 3.2, 2400), { fade: 0.45 });
    },
    // The beam: wet fingers on wine glasses, slowed until they hum. The end is folded into the start.
    hum ()
    {
        const len = 12; const over = 2; const o = make(len + over);
        lay(o, 'wine', 0, 0.8, { from: 1.2, hit: false, len: 7, rate: 0.5, fadeOut: 0.01 });
        lay(o, 'wineLow', 0, 0.5, { from: 4, hit: false, len: 8, rate: 0.5 / HALF, fadeOut: 0.01 });
        lay(o, 'wine', 0, 0.3, { from: 0.1, hit: false, len: 13.9, rate: 0.98, fadeOut: 0.01 });
        lay(o, 'wind', 0, 0.05, { from: 0.2, hit: false, len: 4.7, rate: 0.33, low: 1800, fadeOut: 0.01 });
        level(o, 0.8);
        const a = make(len);
        for (let i = 0; i < a.length; i++) { const u = i / (over * SR); a[i] = u < 1 ? o[i] * Math.sin(u * Math.PI / 2) + (o[a.length + i] || 0) * Math.cos(u * Math.PI / 2) : o[i]; }
        return finish(a, { fade: 0, high: 0 });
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

const pool = (list, n, fn) => Promise.all(Array.from({ length: n }, async (_, w) => { for (let i = w; i < list.length; i += n) { await fn(list[i]); } }));

const tmp = process.argv[2] || '/tmp/grisaille-sfx';
const dir = 'public/audio/sfx';
mkdirSync(tmp, { recursive: true });
mkdirSync(dir, { recursive: true });
await pool(Object.keys(SOURCES), 6, fetchSource);
let seed = 100;
const jobs = [];
const levels = {};
for (const name of Object.keys(SFX))
{
    // Every version of a sound is brought down to the quietest one, so no copy jumps out.
    const made = filesOf(name).map((file, i) => { rng = makeRng(seed++); return MAKE[name](i); });
    const heard = made.map(loudness);
    const low = Math.min(...heard);
    levels[name] = Math.min(1, Math.pow(10, (SFX[name].loud - low) / 20));
    if (SFX[name].loud > low) { console.warn(`${name} can only reach ${low.toFixed(1)}, not ${SFX[name].loud}`); }
    filesOf(name).forEach((file, i) =>
    {
        const g = Math.pow(10, (low - heard[i]) / 20);
        const src = `${tmp}/${file}.wav`;
        writeFileSync(src, wav(made[i].map(v => v * g)));
        const from = [ '-v', 'error', '-y', '-i', src ];
        jobs.push([ ...from, '-c:a', 'libvorbis', '-q:a', '4', '-bitexact', `${dir}/${file}.ogg` ], [ ...from, '-c:a', 'aac', '-b:a', '96k', '-bitexact', `${dir}/${file}.m4a` ]);
    });
}
writeFileSync('src/sfxLevels.js', `// Written by scripts/render-sfx.mjs: the volume that makes each sound as loud as sfxData.js asks.\nexport const LEVELS = {\n${Object.entries(levels).map(([ k, v ]) => `    ${k}: ${v.toFixed(4)}`).join(',\n')}\n};\n`);
await pool(jobs, 4, (j) => run('ffmpeg', j));
console.log(`wrote ${jobs.length} files to ${dir}`);
