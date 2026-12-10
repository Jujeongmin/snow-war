# Make a seamless loop from a clip: keep [a, b], crossfade the last `xf` seconds into the start (equal power),
# set the loudness to `rms` dBFS, mono ogg.
#   python tools/loop-make.py in.ogg out.ogg a b xf rms [highpass Hz]  (highpass: drop a hum under the sound)
import sys, subprocess, numpy as np
src, dst = sys.argv[1], sys.argv[2]; a, b, xf, rms = map(float, sys.argv[3:7]); SR = 44100
hp = ['-af', f'highpass=f={sys.argv[7]},highpass=f={sys.argv[7]}'] if len(sys.argv) > 7 else []
x = np.frombuffer(subprocess.run(['ffmpeg', '-v', 'quiet', '-ss', str(a), '-to', str(b), '-i', src, *hp, '-ac', '1', '-ar', str(SR),
                                  '-f', 'f32le', '-'], capture_output=True).stdout, np.float32).copy()
n = int(xf * SR); t = np.linspace(0, np.pi / 2, n)
head, body, tail = x[:n], x[n:-n], x[-n:]
x = np.concatenate([tail * np.cos(t) + head * np.sin(t), body])  # the end flows into the start
x *= 10 ** (rms / 20) / np.sqrt(np.mean(x ** 2))
x = np.clip(x, -0.98, 0.98)
subprocess.run(['ffmpeg', '-v', 'quiet', '-y', '-f', 'f32le', '-ar', str(SR), '-ac', '1', '-i', '-', '-c:a', 'libvorbis', '-q:a', '3', dst],
               input=x.astype(np.float32).tobytes(), check=True)
print(dst, f'{len(x) / SR:.2f}s', 'peak', f'{20 * np.log10(np.abs(x).max()):.1f}dB')
