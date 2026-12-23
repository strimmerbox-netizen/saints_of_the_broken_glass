# Act 1 placeholder music from CC0 samples (Versilian Community Sample Library, VCSL).
# Writes public/audio/act1_{bed,pulse,full}.{ogg,m4a}, the files the game plays.
#
#   git clone --filter=blob:none --depth 1 https://github.com/sgossner/VCSL.git /tmp/vcsl
#   python3 scripts/compose-placeholder.py        (needs numpy and ffmpeg)
#
# A stand-in until the real Act 1 stems exist. Same form as the code tones: 128 BPM, D minor,
# 8 bars (Dm Dm Dm Bb Bb Bb C G), three synced stems one loop long (bed, pulse, edge).
import numpy as np, subprocess, glob, os, re, sys
SR = 48000; BPM = 128; BEAT = 60 / BPM; BAR = 4 * BEAT; BARS = 8; LOOP = BAR * BARS; TAIL = 5.0
V = os.environ.get('VCSL', '/tmp/vcsl')
NAMES = {'C':0,'C#':1,'D':2,'D#':3,'E':4,'F':5,'F#':6,'G':7,'G#':8,'A':9,'A#':10,'Bb':10,'B':11,'Eb':3}
def midi(n):
    m = re.match(r'([A-G][#b]?)(-?\d)', n); return 12 * (int(m.group(2)) + 1) + NAMES[m.group(1)]
cache = {}
def load(path):
    if path not in cache:
        raw = subprocess.run(['ffmpeg','-v','error','-i',path,'-f','f32le','-ac','1','-ar',str(SR),'-'], capture_output=True, check=True).stdout
        cache[path] = np.frombuffer(raw, np.float32).astype(np.float64)
    return cache[path]
def bank(pattern, rx):
    out = {}
    for p in glob.glob(pattern):
        m = re.search(rx, os.path.basename(p))
        if m: out.setdefault(midi(m.group(1)), p)
    return out
def shifted(b, note):
    m = midi(note); k = min(b, key=lambda x: abs(x - m)); a = load(b[k])
    r = 2 ** ((m - k) / 12)
    if abs(r - 1) < 1e-6: return a
    idx = np.arange(0, len(a) - 1, r); return np.interp(idx, np.arange(len(a)), a)
def place(buf, a, t, gain=1.0, dur=None, rel=0.35):
    a = a.copy()
    if dur is not None:
        n = int((dur + rel) * SR)
        a = a[:n]
        r0 = int(dur * SR)
        if len(a) > r0: a[r0:] *= np.linspace(1, 0, len(a) - r0)
    a[:64] *= np.linspace(0, 1, 64)
    i = int(round(t * SR)); n = min(len(a), len(buf) - i); buf[i:i+n] += gain * a[:n]
def onset(a, th=0.02):
    j = np.argmax(np.abs(a) > th * np.abs(a).max()); return a[max(0, j - 48):]

organ = bank(f'{V}/Aerophones/Edge-blown Aerophones/Pipe Organ/Quiet/*.wav', r'Quiet_([A-G]#?\d)_')
pedal = bank(f'{V}/Aerophones/Edge-blown Aerophones/Pipe Organ/Quiet Pedal/*.wav', r'Quiet_([A-G]#?\d)_')
harp = bank(f'{V}/Chordophones/Composite Chordophones/Concert Harp/*_mf*.wav', r'KSHarp_([A-G]#?\d)_')
bells = bank(f'{V}/Idiophones/Struck Idiophones/Tubular Bells 1/*_p*_*.wav', r'chimes_([A-G]#?\d)_')
timp = sorted(glob.glob(f'{V}/Membranophones/Struck Membranophones/Timpani 1/Hit/Timpani*_Hit_v3_rr1_Sum.wav'))
roll = sorted(glob.glob(f'{V}/Membranophones/Struck Membranophones/Timpani 1/Roll/Timpani*_Roll_v3_rr1_Sum.wav'))
gong = f'{V}/Idiophones/Struck Idiophones/Gong 1/gong_mf.wav'
frame = f'{V}/Membranophones/Struck Membranophones/Frame Drum/HDrumL_HitMuted_v2_rr1_Sum.wav'

# D minor, like John's theme, but darker than its phrase: no major C or G, a minor iv (Gm)
# and the dominant A for pull back to Dm.
CH = ['Dm','Dm','Bb','Bb','Gm','Gm','A','A']
VOICE = {'Dm': ['D3','A3','D4','F4'], 'Bb': ['Bb2','F3','D4','F4'], 'Gm': ['G2','D3','Bb3','D4'], 'A': ['A2','E3','C#4','E4']}
ROOT = {'Dm': 'D2', 'Bb': 'Bb1', 'Gm': 'G1', 'A': 'A1'}
ARP = {'Dm': ['D3','A3','D4','F4','A4','F4','D4','A3'], 'Bb': ['Bb2','F3','Bb3','D4','F4','D4','Bb3','F3'],
       'Gm': ['G2','D3','G3','Bb3','D4','Bb3','G3','D3'], 'A': ['A2','E3','A3','C#4','E4','C#4','A3','E3']}
N = int((LOOP + TAIL) * SR)
bed, pulse, edge = np.zeros(N), np.zeros(N), np.zeros(N)

# Bed: held organ chords on a quiet stop, with the pedal root an octave down.
b = 0
while b < BARS:
    c = CH[b]; L = 1
    while b + L < BARS and CH[b + L] == c: L += 1
    for n in VOICE[c]: place(bed, shifted(organ, n), b * BAR, 0.5, dur=L * BAR - 0.05, rel=0.6)
    place(bed, shifted(pedal, ROOT[c]), b * BAR, 0.6, dur=L * BAR - 0.05, rel=0.6)
    b += L

# Pulse: harp in eighths through the chord, and a tubular bell that walks chord tones,
# every other bar, so it never repeats one note for long.
BELLNOTE = {0: 'D3', 2: 'D3', 4: 'D3', 6: 'C#3'}
for b, c in enumerate(CH):
    for k, n in enumerate(ARP[c]):
        acc = 1.0 if k % 4 == 0 else 0.7
        place(pulse, onset(shifted(harp, n)), b * BAR + k * BEAT / 2, 0.55 * acc, dur=1.2, rel=0.4)
for b, n in BELLNOTE.items():
    place(pulse, onset(shifted(bells, n)), b * BAR, 0.35)
# The fight's drive: a frame drum in a running pattern (open hits on the strong beats,
# muted hits between), and a low timpani on each bar's downbeat. Fights need a pulse you
# can feel in your chest, not only harmony.
fopen = onset(load(f'{V}/Membranophones/Struck Membranophones/Frame Drum/HDrumL_Hit_v3_rr1_Sum.wav'))
fmute = [onset(load(f'{V}/Membranophones/Struck Membranophones/Frame Drum/HDrumL_HitMuted_v2_rr{r}_Sum.wav')) for r in (1, 2)]
fsmall = onset(load(f'{V}/Membranophones/Struck Membranophones/Frame Drum/HDrumS_HitMuted_v2_rr1_Sum.wav'))
# sixteenths per bar: 1 = open, 2 = muted, 3 = small high muted, 0 = rest
GROOVE = [1,0,3,2, 0,3,2,0, 1,0,3,2, 0,3,1,3]
for b in range(BARS):
    for k, h in enumerate(GROOVE):
        t = b * BAR + k * BEAT / 4
        if h == 1: place(pulse, fopen, t, 0.75)
        elif h == 2: place(pulse, fmute[k % 2], t, 0.45)
        elif h == 3: place(pulse, fsmall, t, 0.25)

# Edge: timpani on 1 and the and-of-3, a roll into the last bar, a muted frame drum on 2 and 4,
# a gong at the top of the loop.
def tuned(files, note):
    # Each drum is one pitch: pick the drum closest to the note by its strongest low partial.
    best = None
    for f in files:
        a = onset(load(f))[: SR // 2]; sp = np.abs(np.fft.rfft(a * np.hanning(len(a))))
        fr = np.fft.rfftfreq(len(a), 1 / SR); band = (fr > 50) & (fr < 250); f0 = fr[band][np.argmax(sp[band])]
        m0 = 69 + 12 * np.log2(f0 / 440); d = midi(note) - m0
        if best is None or abs(d) < abs(best[1]): best = (f, d)
    a = onset(load(best[0])); r = 2 ** (best[1] / 12)
    return np.interp(np.arange(0, len(a) - 1, r), np.arange(len(a)), a)
TROOT = {'Dm': 'D2', 'Bb': 'F2', 'Gm': 'G2', 'A': 'A2'}
for b, c in enumerate(CH):
    place(pulse, tuned(timp, TROOT[c]), b * BAR, 0.45)
    t = tuned(timp, TROOT[c])
    place(edge, t, b * BAR + 1.5 * BEAT, 0.6)
    place(edge, t, b * BAR + 2.5 * BEAT, 0.5)
    place(edge, t, b * BAR + 3.5 * BEAT, 0.4)
place(edge, tuned(roll, 'A2')[: int(BAR * SR)] * np.linspace(0.2, 1, int(BAR * SR))[: len(tuned(roll, 'A2')[: int(BAR * SR)])], 7 * BAR, 0.5)
place(edge, onset(load(gong)), 0, 0.35)

# A large stone room: exponential noise tail, about 2.8 s, mixed into every stem.
rng = np.random.default_rng(7)
ir_n = int(2.8 * SR); tt = np.arange(ir_n) / SR
ir = rng.standard_normal(ir_n) * np.exp(-tt / 0.55)
ir *= np.minimum(1, tt / 0.02)
# darker over time: simple one-pole low-pass on the IR
for i in range(1, ir_n): ir[i] = 0.75 * ir[i] + 0.25 * ir[i - 1]
ir /= np.sqrt((ir ** 2).sum())
def verb(a, wet):
    n = 1 << int(np.ceil(np.log2(len(a) + ir_n)))
    w = np.fft.irfft(np.fft.rfft(a, n) * np.fft.rfft(ir, n), n)[: len(a)]
    return (1 - wet) * a + wet * w
stems = {'bed': verb(bed, 0.35), 'pulse': verb(pulse, 0.2), 'edge': verb(edge, 0.25)}
L = int(round(LOOP * SR))
out = {}
for k, a in stems.items():
    s = a[:L].copy(); s[: len(a) - L] += a[L:]      # fold the tail onto the start: seamless loop
    out[k] = s
peak = max(np.abs(out['bed'] + out['pulse'] + out['edge']).max(), 1e-9)
for k in out: out[k] = (out[k] * 0.89 / peak).astype(np.float32)
# One file per layer mix, four loops long (see src/game/musicElement.js).
MIXES = {'bed': ['bed'], 'pulse': ['bed', 'pulse'], 'full': ['bed', 'pulse', 'edge']}
for name, parts in MIXES.items():
    a = np.tile(sum(out[p] for p in parts), 4).astype(np.float32)
    raw = f'/tmp/act1_{name}.f32'; a.tofile(raw)
    base = f'public/audio/act1_{name}'
    common = ['ffmpeg', '-v', 'error', '-y', '-f', 'f32le', '-ar', str(SR), '-ac', '1', '-i', raw, '-af', 'highpass=f=60']
    subprocess.run(common + ['-c:a', 'libvorbis', '-q:a', '5', base + '.ogg'], check=True)
    subprocess.run(common + ['-c:a', 'aac', '-b:a', '160k', base + '.m4a'], check=True)
    print('wrote', base, 'rms dB', round(20 * np.log10(np.sqrt((a ** 2).mean())), 1))
