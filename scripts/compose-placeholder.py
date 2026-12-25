# Act 1 placeholder music from CC0 samples (Versilian Community Sample Library, VCSL).
# Writes public/audio/act1_{bed,pulse,full}.{ogg,m4a}, the files the game plays.
#
#   git clone --filter=blob:none --depth 1 https://github.com/sgossner/VCSL.git /tmp/vcsl
#   python3 scripts/compose-placeholder.py        (needs numpy and ffmpeg)
#
# A stand-in until the real Act 1 stems exist: 128 BPM (felt at 64), D minor, 20 bars, three
# synced stems one loop long (bed, pulse, edge). The tune and chords are John's own main melody,
# taken from the first 35 seconds of his piano track "cathedral silence" (John confirmed the
# notes on 2026-12-23).
import numpy as np, subprocess, glob, os, re, sys
SR = 48000; BPM = 128; BEAT = 60 / BPM; BAR = 4 * BEAT; BARS = 20; LOOP = BAR * BARS; TAIL = 5.0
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

# John's chords under his melody, one per bar, as his piano plays them. The last two bars
# are A major so the loop pulls back to Dm at the top.
CH = ['Dm','Dm','C','Dm','Bb','C','F','F', 'Bb','C','F','Dm','Bb','C','Dm','C','Dm','Dm','A','A']
# Chords sit low (top note A3 or below) so the tune above them stays clear.
VOICE = {'Dm': ['D3','F3','A3'], 'C': ['C3','E3','G3'], 'Bb': ['Bb2','D3','F3'], 'F': ['F2','C3','A3'], 'A': ['A2','C#3','E3']}
ROOT = {'Dm': 'D2', 'C': 'C2', 'Bb': 'Bb1', 'F': 'F1', 'A': 'A1'}
# The tune: (beat from the loop's top, note). The opening D is a pickup into bar 1, so it sits
# at the end of the loop.
TUNE = [(0,'A4'),(6.5,'F4'),(8.5,'G4'),(10.5,'E4'),(12.5,'D4'),(15.5,'E4'),(16.5,'F4'),(19.5,'A4'),
        (20.5,'G4'),(22.5,'C5'),(24.5,'A4'),(29,'A4'),(33,'D5'),(35.5,'F5'),(37,'E5'),(39,'C5'),
        (41,'A4'),(42.5,'G4'),(44.5,'F4'),(48.5,'E4'),(49,'F4'),(52,'A4'),(53,'G4'),(56,'F4'),
        (56.5,'E4'),(57,'D4'),(59,'G4'),(61,'A4'),(63,'G4'),(65,'A4'),(67,'G4'),(69,'F4'),(70,'E4'),
        (71,'D4'),(73.5,'A4'),(78,'D4')]
def tune_notes():
    for i, (b, n) in enumerate(TUNE):
        end = TUNE[i + 1][0] if i + 1 < len(TUNE) else BARS * 4
        yield b * BEAT, n, (end - b) * BEAT
N = int((LOOP + TAIL) * SR)
bed, pulse, edge = np.zeros(N), np.zeros(N), np.zeros(N)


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
TROOT = {'Dm': 'D2', 'C': 'G2', 'Bb': 'F2', 'F': 'F2', 'A': 'A2'}

# The style John picked (2026-12-23): choir and organ over hard drums, like Blasphemous or
# Darkest Dungeon. VCSL has no choir, so the choir is made here: detuned saw voices with
# vibrato, shaped into a vowel by formant peaks.
def saw(f, n, t0=0.0, vib=0.0, det=0.0, top=5000):
    t = np.arange(n) / SR + t0
    ph = 2 * np.pi * f * 2 ** (det / 1200) * (t + vib * np.sin(2 * np.pi * 5.1 * t + f) / (2 * np.pi * 5.1))
    out = np.zeros(n)
    for h in range(1, int(top / f) + 1): out += np.sin(h * ph) / h
    return out
def formant(a, peaks):
    n = 1 << int(np.ceil(np.log2(len(a)))); F = np.fft.rfft(a, n); fr = np.fft.rfftfreq(n, 1 / SR)
    g = 0.04 + sum(amp * np.exp(-0.5 * ((fr - c) / bw) ** 2) for c, bw, amp in peaks)
    return np.fft.irfft(F * g, n)[: len(a)]
AH = [(700, 110, 1.0), (1220, 130, 0.5), (2600, 170, 0.25)]
OO = [(400, 90, 1.0), (800, 100, 0.35), (2500, 160, 0.1)]
def choir(buf, note, t, dur, gain, voices=6, att=0.6, rel=0.8):
    n = int((dur + rel) * SR); f = 440 * 2 ** ((midi(note) - 69) / 12)
    a = sum(saw(f, n, t0=k * 0.37, vib=0.004, det=(k - voices / 2) * 4) for k in range(voices)) / voices
    tt = np.arange(n) / SR
    env = np.minimum(1, tt / att) * np.where(tt > dur, np.exp(-(tt - dur) / (rel / 3)), 1)
    i = int(t * SR); m = min(n, len(buf) - i); buf[i:i + m] += gain * (a * env)[:m]
def strings(buf, note, t, dur, gain):
    # A low string section playing short, hard notes: bright attack, quick decay.
    n = int((dur + 0.15) * SR); f = 440 * 2 ** ((midi(note) - 69) / 12)
    a = sum(saw(f, n, t0=k * 0.21, vib=0.002, det=(k - 1) * 6, top=3000) for k in range(3)) / 3
    tt = np.arange(n) / SR
    env = np.minimum(1, tt / 0.008) * np.exp(-tt / 0.16) * np.where(tt > dur, np.exp(-(tt - dur) / 0.03), 1)
    i = int(t * SR); m = min(n, len(buf) - i); buf[i:i + m] += gain * (a * env)[:m]

D = f'{V}/Membranophones/Struck Membranophones'
kick = onset(load(f'{D}/Bass Drum 2/bassdrum_hit_ff.wav'))
snare = [onset(load(f'{D}/Snare Drum, Modern 1/Snare2_HitSN_v6_rr{r}_Mid.wav')) for r in (1, 2)]
tom = [onset(load(f'{D}/Tom 1/Stick/TomH_HitS_v4_rr{r}_Mid.wav')) for r in (1, 2)]
crash = onset(load(f'{V}/Idiophones/Struck Idiophones/Suspended Cymbal 1/susCymb1_hit_f1.wav'))
swell = load(f'{V}/Idiophones/Struck Idiophones/Suspended Cymbal 1/susCymb1_cresc_2s.wav')
def thump(n=int(0.35 * SR)):
    tt = np.arange(n) / SR
    return np.sin(2 * np.pi * (45 * tt + 70 * 0.04 * (1 - np.exp(-tt / 0.04)))) * np.exp(-tt / 0.12)

choirbus = np.zeros(N)
# Bed (map, menus): organ chords and a choir on "ah", held through each chord.
b = 0
while b < BARS:
    c = CH[b]; L = 1
    while b + L < BARS and CH[b + L] == c: L += 1
    for n in VOICE[c]: place(bed, shifted(organ, n), b * BAR, 0.35, dur=L * BAR - 0.05, rel=0.6)
    place(bed, shifted(pedal, ROOT[c]), b * BAR, 0.5, dur=L * BAR - 0.05, rel=0.6)
    for n in VOICE[c][1:]: choir(choirbus, n, b * BAR, L * BAR - 0.1, 0.18)
    b += L
bed += formant(choirbus, AH) * 0.9
# The tune on the organ, so the map carries the hook quietly.
for t, n, d in tune_notes(): place(bed, shifted(organ, n), t, 0.3, dur=d - 0.03, rel=0.4)

# Pulse (fights): hard drums in a half-time feel (kick on 1, the and-of-2 and before 4,
# snare on 3) and low strings hammering eighths on the root.
for b, c in enumerate(CH):
    for k in (0, 1.5, 2.75):
        place(pulse, kick, b * BAR + k * BEAT, 0.9 if k == 0 else 0.7)
        place(pulse, thump(), b * BAR + k * BEAT, 0.5 if k == 0 else 0.35)
    place(pulse, snare[b % 2], b * BAR + 2 * BEAT, 0.8)
    if b % 2: place(pulse, snare[0], b * BAR + 3.75 * BEAT, 0.3)
    r = ROOT[c][:-1] + str(int(ROOT[c][-1]) + 1)
    for k in range(8):
        strings(pulse, r, b * BAR + k * BEAT / 2, BEAT / 2 - 0.03, 0.5 if k % 2 == 0 else 0.35)
# In fights the choir sings the tune on "ah" over the organ.
lead = np.zeros(N)
for t, n, d in tune_notes(): choir(lead, n, t, d - 0.05, 0.45, voices=5, att=0.06, rel=0.35)
pulse += formant(lead, AH)

# Edge (elites, boss): timpani, a tom fill into the loop's top, crash and cymbal swells, and a
# high choir on "oo" holding each chord's fifth above the tune.
FIFTH = {'Dm': 'A5', 'C': 'G5', 'Bb': 'F5', 'F': 'C6', 'A': 'E5'}
hi = np.zeros(N)
for b, c in enumerate(CH):
    tp = tuned(timp, TROOT[c])
    place(edge, tp, b * BAR, 0.8); place(edge, tp, b * BAR + 2 * BEAT, 0.5)
    choir(hi, FIFTH[c], b * BAR, BAR - 0.05, 0.16, att=0.25, rel=0.5)
for k in range(8):
    place(edge, tom[k % 2], (BARS - 1) * BAR + 2 * BEAT + k * BEAT / 4, 0.35 + 0.06 * k)
place(edge, crash, 0, 0.45); place(edge, crash, 8 * BAR, 0.35)
sw = swell[: int(2 * SR)]
place(edge, sw, 8 * BAR - len(sw) / SR, 0.4); place(edge, sw, BARS * BAR - len(sw) / SR, 0.4)
edge += formant(hi, OO) * 0.9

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
# Balance: the drums' sharp peaks would set the level of every file, leaving the map quiet,
# so the drum layers are gently saturated and the bed is lifted.
def soft(a, k): return np.tanh(a * k) / k
stems = {'bed': verb(bed, 0.35) * 2.5, 'pulse': soft(verb(pulse, 0.2), 1.6), 'edge': soft(verb(edge, 0.25), 1.4)}
L = int(round(LOOP * SR))
out = {}
for k, a in stems.items():
    s = a[:L].copy(); s[: len(a) - L] += a[L:]      # fold the tail onto the start: seamless loop
    out[k] = s
peak = max(np.abs(out['bed'] + out['pulse'] + out['edge']).max(), 1e-9)
for k in out: out[k] = (out[k] * 0.85 / peak).astype(np.float32)
# Under the map and menus only: a drone John picked (scripts/recordings/drone.flac, CC0). It hums near
# E, so it is brought down to the D the music rests on, with a quiet copy an octave up for phones.
def drone(semis, gain):
    a = load('scripts/recordings/drone.flac'); r = 2 ** (semis / 12)
    a = np.interp(np.arange(0, len(a) - 1, r), np.arange(len(a)), a)
    k = len(a) - L
    if k <= 0: a = np.concatenate([a, a[::-1]]); k = int(3 * SR)
    k = min(k, int(3 * SR)); s = a[:L].copy(); u = np.linspace(0, np.pi / 2, k)
    s[:k] = s[:k] * np.sin(u) + a[L:L + k] * np.cos(u)
    return gain * s / np.sqrt((s ** 2).mean())
bedrms = np.sqrt((out['bed'] ** 2).mean())
out['drone'] = (bedrms * (drone(-1.95, 0.8) + drone(10.05, 0.4))).astype(np.float32)
# One file per layer mix, two loops long (see src/game/musicElement.js).
MIXES = {'bed': ['bed', 'drone'], 'pulse': ['bed', 'pulse'], 'full': ['bed', 'pulse', 'edge']}
for name, parts in MIXES.items():
    a = np.tile(sum(out[p] for p in parts), 2).astype(np.float32)
    raw = f'/tmp/act1_{name}.f32'; a.tofile(raw)
    base = f'public/audio/act1_{name}'
    common = ['ffmpeg', '-v', 'error', '-y', '-f', 'f32le', '-ar', str(SR), '-ac', '1', '-i', raw, '-af', 'highpass=f=60']
    subprocess.run(common + ['-c:a', 'libvorbis', '-q:a', '5', base + '.ogg'], check=True)
    subprocess.run(common + ['-c:a', 'aac', '-b:a', '160k', base + '.m4a'], check=True)
    print('wrote', base, 'rms dB', round(20 * np.log10(np.sqrt((a ** 2).mean())), 1))
