# AAC (.m4a) twins of every sound the game ships, for browsers that cannot decode Ogg Vorbis (older iOS Safari):
# the game asks canPlayType and loads one or the other.
#   FFMPEG=<path to ffmpeg> python tools/m4a.py     (run after tools/sfx-trim.py; tools/song-loop.py writes its own)
import glob, os, subprocess
FF = os.environ.get('FFMPEG', 'ffmpeg')
for f in sorted(glob.glob('public/sfx/hunt/*.ogg') + glob.glob('public/music/*.ogg')):
    if os.path.basename(f).startswith('dance-song-'): continue
    music = f.startswith(os.path.join('public', 'music')) or '/music/' in f.replace('\\', '/')
    subprocess.run([FF, '-v', 'quiet', '-y', '-i', f, '-map_metadata', '-1', '-c:a', 'aac', '-b:a', '128k' if music else '80k', f[:-4] + '.m4a'], check=True)
    print(f[:-4] + '.m4a', os.path.getsize(f[:-4] + '.m4a'))
