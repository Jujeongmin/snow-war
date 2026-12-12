# Cut the chosen window out of a raw VARCO clip: mono, short fade in/out so a cut never clicks, peak -1 dB.
#   python tools/sfx-trim.py              (every clip in CUTS: public/sfx/hunt/raw/<id>.ogg -> public/sfx/hunt/<id>.ogg)
#   python tools/sfx-trim.py <id> a b     (one clip, a window in seconds)
# CUTS is the window each clip ships with (all picked by ear 2026-12-10); change it after a listen in preview/sound-check.html and run again.
import sys, subprocess, numpy as np

CUTS = {
    'list-work': (0.00, 0.35), 'list-slip': (0.09, 0.78),
    'wrap-work': (0.00, 0.37), 'wrap-slip': (1.13, 1.48),
    'stocking-work': (0.00, 0.50), 'stocking-slip': (1.26, 1.83),
    'chimney-work': (0.00, 1.05), 'chimney-slip': (0.04, 1.75),
    'sleigh-work': (0.00, 1.25), 'sleigh-slip': (4.12, 4.71),
    'reindeer-work': (0.30, 2.45), 'reindeer-slip': (0.00, 3.00),
    'tree-work': (0.00, 0.60), 'tree-slip': (1.91, 3.99),
    'bells-far': (0.20, 7.50), 'bells-near': (0.10, 4.30),  # town: now and then, far off
    # the rest of the game's sounds (2026-12-10, V8 instead of synth), windows picked by measurement (tools/sfx-check.py)
    'step': (0.00, 0.35), 'kstep': (3.15, 3.48), 'throw': (0.20, 0.70), 'grumble': (0.10, 1.32), 'caught': (0.00, 1.42),
    'star': (0.00, 2.80), 'scrub-chimney': (2.60, 3.35), 'cap-chimney': (6.97, 7.60), 'brush-reindeer': (2.78, 3.22),
    'hay-reindeer': (0.10, 1.15), 'tick-sleigh': (0.02, 0.22), 'seat-star': (0.06, 0.40), 'plug-star': (2.15, 2.45),
    # 2026-12-11: the last kid's sting (bells into the swell, faded out)
    'last': (0.00, 2.60),
    # 2026-12-12: the dance song (V8 music_generate, Lyria, 120.19 BPM: two beats per loop of the santa's dance), cut on
    # downbeats into seamless loops (played looping while a santa dances): the sneak dance two bars from the top, the
    # forced one four bars from the busier middle
    'dance': (0.664, 4.658), 'dance-big': (8.651, 16.638),
}
# a longer fade out than the usual 60 ms (seconds); overtones (soft clip) for a sound all under 100 Hz, which a phone's
# speaker cannot play (none now: the heartbeat that needed it was dropped)
TAIL = {'last': 0.7, 'dance': 0.008, 'dance-big': 0.008}  # the dance loops: only a click-guard at the seam
GRIT: dict = {}
SR = 44100

def cut(i, a, b):
    raw = subprocess.run(['ffmpeg', '-v', 'quiet', '-ss', str(a), '-to', str(b), '-i', f'public/sfx/hunt/raw/{i}.ogg',
                          '-ac', '1', '-ar', str(SR), '-f', 'f32le', '-'], capture_output=True).stdout
    x = np.frombuffer(raw, np.float32).copy()
    if i in GRIT: x = x / max(np.abs(x).max(), 1e-6); x = np.tanh(x * GRIT[i]) + 0.35 * x ** 2 * np.sign(x) # odd + even overtones
    n_in, n_out = int(0.005 * SR), min(int(TAIL.get(i, 0.06) * SR), len(x) // 3)
    x[:n_in] *= np.linspace(0, 1, n_in); x[-n_out:] *= np.linspace(1, 0, n_out)
    x *= 10 ** (-1 / 20) / max(np.abs(x).max(), 1e-6)
    subprocess.run(['ffmpeg', '-v', 'quiet', '-y', '-f', 'f32le', '-ar', str(SR), '-ac', '1', '-i', '-', '-c:a', 'libvorbis',
                    '-q:a', '4', f'public/sfx/hunt/{i}.ogg'], input=x.tobytes(), check=True)
    print(i, f'{a:.2f}-{b:.2f}s', f'{len(x) / SR:.2f}s')

if len(sys.argv) == 4: cut(sys.argv[1], float(sys.argv[2]), float(sys.argv[3]))
else:
    for i, (a, b) in CUTS.items(): cut(i, a, b)
