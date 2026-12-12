# The dance songs: each raw track (public/sfx/hunt/raw/dance-song-<n>.ogg, V8 music_generate) cut into a seamless loop
# of whole bars that starts on a downbeat, written as public/sfx/hunt/dance-song-<n>.ogg (and .m4a for Safari).
#   python tools/song-loop.py
# SONGS: (rough BPM, first beat (s), which beat of the bar is the downbeat). The BPM is refined here so the loop's end
# lines up with its start; the result is printed: copy it into DANCE_SONG_BPM in src/hunt/dance.ts.
import os, subprocess, numpy as np
FF = os.environ.get('FFMPEG', 'ffmpeg')  # ffmpeg on PATH, or its path here
SR = 44100
BARS = 4
SONGS = [  # measured 2026-12-12 (onset autocorrelation and the low end per beat)
    (120.0, 0.405, 1), (120.05, 0.177, 0), (120.0, 0.198, 1), (120.0, 0.282, 1), (120.0, 0.066, 1),
    (120.0, 0.246, 0), (120.0, 0.285, 0), (172.25, 0.321, 3), (120.0, 0.015, 1),
]
def load(path):
    out = subprocess.run([FF, '-v', 'quiet', '-i', path, '-ac', '1', '-ar', str(SR), '-f', 'f32le', '-'], capture_output=True, check=True).stdout
    return np.frombuffer(out, np.float32).copy()
def onsets(x, hop=256):
    n = len(x) // hop; e = (x[:n * hop].reshape(n, hop) ** 2).sum(1)
    return np.maximum(0, np.diff(np.log(e + 1e-9), prepend=0)), hop
bpms = []
for n, (bpm, ph, db) in enumerate(SONGS):
    x = load(f'public/sfx/hunt/raw/dance-song-{n}.ogg'); o, hop = onsets(x)
    beats = BARS * 4
    # the period whose loop lines up best: the onsets over two bars after the start against those after the end
    best = None
    for b in np.arange(bpm * 0.996, bpm * 1.004, bpm * 0.0001):
        P = 60 / b; s = ph + (db + 4) * P; L = beats * P
        i, j, w = int(s * SR / hop), int((s + L) * SR / hop), int(8 * P * SR / hop)
        if (s + L) * SR / hop + w >= len(o): continue
        c = float(np.dot(o[i:i + w], o[j:j + w]))
        if best is None or c > best[0]: best = (c, b, s, L)
    _, b, s, L = best
    a, m, xf = int(s * SR), int(L * SR), int(0.03 * SR)
    seg = x[a:a + m + xf].copy(); out = seg[:m].copy()
    r = np.linspace(0, 1, xf, dtype=np.float32)
    out[:xf] = seg[:xf] * r + seg[m:m + xf] * (1 - r)  # the seam: the loop's end runs on into its start
    out *= 0.89 / max(1e-6, np.abs(out).max())
    for ext, codec in (('ogg', ['-c:a', 'libvorbis', '-q:a', '3']), ('m4a', ['-c:a', 'aac', '-b:a', '80k'])):
        subprocess.run([FF, '-v', 'quiet', '-y', '-f', 'f32le', '-ar', str(SR), '-ac', '1', '-i', '-', *codec, f'public/sfx/hunt/dance-song-{n}.{ext}'], input=out.tobytes(), check=True)
    bpms.append(round(float(b), 2)); print(f'dance-song-{n}: {b:.2f} BPM, from {s:.3f} s, {L:.3f} s')
print('DANCE_SONG_BPM =', bpms)
