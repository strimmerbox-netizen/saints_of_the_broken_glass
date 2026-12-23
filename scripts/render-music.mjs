// Renders the placeholder Act 1 stems into one file per layer mix, for the audio-player
// music path (src/game/musicElement.js). Web Audio crackles on some phones even on a bare
// page, while the browser's plain audio player stays clean, so the game plays files.
//
//   npm run render-music      (needs ffmpeg)
//
// Each mix holds several loops, so the small gap a plain audio player may leave when it
// jumps back to the start comes less often. All mixes share one scale, so their loudness
// matches the Web Audio path; the scale is printed for MUSIC_FILE_SCALE in musicData.js.
import { writeFileSync, mkdirSync } from 'node:fs';
import { execFileSync } from 'node:child_process';
import { placeholderStems } from '../src/musicTones.js';
import { TRACKS, MIXES } from '../src/musicData.js';

const sr = 48000;
const REPEATS = 4;
const track = TRACKS.act1;
const st = placeholderStems(track, sr);
const n = st.bed.length;
const mixes = {};
let peak = 0;
for (const [ name, g ] of Object.entries(MIXES))
{
    const a = new Float32Array(n);
    for (let i = 0; i < n; i++) { a[i] = g.bed * st.bed[i] + g.pulse * st.pulse[i] + g.edge * st.edge[i]; }
    for (const v of a) { peak = Math.max(peak, Math.abs(v)); }
    mixes[name] = a;
}
const scale = 0.89 / peak;
mkdirSync('public/audio', { recursive: true });
for (const [ name, a ] of Object.entries(mixes))
{
    const out = new Int16Array(n * REPEATS);
    for (let r = 0; r < REPEATS; r++) { for (let i = 0; i < n; i++) { out[r * n + i] = Math.round(a[i] * scale * 32767); } }
    const h = Buffer.alloc(44);
    h.write('RIFF', 0); h.writeUInt32LE(36 + out.byteLength, 4); h.write('WAVEfmt ', 8);
    h.writeUInt32LE(16, 16); h.writeUInt16LE(1, 20); h.writeUInt16LE(1, 22); h.writeUInt32LE(sr, 24);
    h.writeUInt32LE(sr * 2, 28); h.writeUInt16LE(2, 32); h.writeUInt16LE(16, 34); h.write('data', 36);
    h.writeUInt32LE(out.byteLength, 40);
    const wav = `/tmp/act1_${name}.wav`;
    writeFileSync(wav, Buffer.concat([ h, Buffer.from(out.buffer) ]));
    const base = `public/audio/act1_${name}`;
    execFileSync('ffmpeg', [ '-v', 'error', '-y', '-i', wav, '-af', 'highpass=f=90', '-c:a', 'libvorbis', '-q:a', '4', `${base}.ogg` ]);
    execFileSync('ffmpeg', [ '-v', 'error', '-y', '-i', wav, '-af', 'highpass=f=90', '-c:a', 'aac', '-b:a', '128k', `${base}.m4a` ]);
    console.log('wrote', base);
}
console.log('MUSIC_FILE_SCALE =', scale.toFixed(3));
