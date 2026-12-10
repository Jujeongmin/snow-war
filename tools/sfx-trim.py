# Cut the chosen window out of a raw VARCO clip: mono, short fade in/out so a cut never clicks, peak -1 dB.
#   python tools/sfx-trim.py              (every clip in CUTS: public/sfx/hunt/raw/<id>.ogg -> public/sfx/hunt/<id>.ogg)
#   python tools/sfx-trim.py <id> a b     (one clip, a window in seconds)
# CUTS is the window each clip ships with; change it after a listen in preview/sound-check.html and run again.
import sys, subprocess, numpy as np

CUTS = {
    'list-work': (0.00, 0.35), 'list-slip': (0.10, 2.85),
    'wrap-work': (0.00, 1.05), 'wrap-slip': (0.00, 1.50),
    'stocking-work': (0.00, 0.50), 'stocking-slip': (0.05, 1.90),
    'chimney-work': (0.00, 1.05), 'chimney-slip': (0.05, 3.40),
    'sleigh-work': (0.00, 1.25), 'sleigh-slip': (1.35, 4.60),
    'reindeer-work': (0.30, 2.45), 'reindeer-slip': (0.00, 3.00),
    'tree-work': (0.00, 0.60), 'tree-slip': (0.05, 3.70),
}
SR = 44100

def cut(i, a, b):
    raw = subprocess.run(['ffmpeg', '-v', 'quiet', '-ss', str(a), '-to', str(b), '-i', f'public/sfx/hunt/raw/{i}.ogg',
                          '-ac', '1', '-ar', str(SR), '-f', 'f32le', '-'], capture_output=True).stdout
    x = np.frombuffer(raw, np.float32).copy()
    n_in, n_out = int(0.005 * SR), min(int(0.06 * SR), len(x) // 3)
    x[:n_in] *= np.linspace(0, 1, n_in); x[-n_out:] *= np.linspace(1, 0, n_out)
    x *= 10 ** (-1 / 20) / max(np.abs(x).max(), 1e-6)
    subprocess.run(['ffmpeg', '-v', 'quiet', '-y', '-f', 'f32le', '-ar', str(SR), '-ac', '1', '-i', '-', '-c:a', 'libvorbis',
                    '-q:a', '4', f'public/sfx/hunt/{i}.ogg'], input=x.tobytes(), check=True)
    print(i, f'{a:.2f}-{b:.2f}s', f'{len(x) / SR:.2f}s')

if len(sys.argv) == 4: cut(sys.argv[1], float(sys.argv[2]), float(sys.argv[3]))
else:
    for i, (a, b) in CUTS.items(): cut(i, a, b)
