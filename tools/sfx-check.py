# rough sfx check (Claude cannot hear): bursts by loudness, and per burst its length, main frequency, how tonal
# (a whistle is one sharp peak = tonal ~1; a crunch is noise = tonal ~0) and spectral centre
#   python tools/sfx-check.py file.ogg ...
import sys, subprocess, numpy as np
for f in sys.argv[1:]:
    sr = 32000
    raw = subprocess.run(['ffmpeg','-v','quiet','-i',f,'-ac','1','-ar',str(sr),'-f','f32le','-'],capture_output=True).stdout
    x = np.frombuffer(raw, np.float32); hop=320; win=1024
    env = np.array([np.sqrt(np.mean(x[i:i+win]**2)) for i in range(0,len(x)-win,hop)])
    thr = max(env.max()*0.12, 1e-4); on = env>thr; segs=[]; i=0
    while i<len(on):
        if on[i]:
            j=i
            while j<len(on) and (on[j] or (j+5<len(on) and on[j:j+5].any())): j+=1
            if j-i>=3: segs.append((i,j))
            i=j
        else: i+=1
    print(f.split('/')[-1], f"len={len(x)/sr:.2f}s peak={20*np.log10(np.abs(x).max()+1e-9):.1f}dB bursts={len(segs)} tail-level={20*np.log10(env[-20:].mean()/env.max()+1e-9):.0f}dB")
    for a,b in segs:
        seg=x[a*hop:b*hop+win]; S=np.abs(np.fft.rfft(seg*np.hanning(len(seg)))); fr=np.fft.rfftfreq(len(seg),1/sr)
        k=np.argmax(S); band=S[max(0,k-int(len(S)*0.004)):k+int(len(S)*0.004)+1]
        tonal=(band**2).sum()/(S**2).sum(); cen=(fr*S).sum()/S.sum()
        print(f"   {a*hop/sr:.2f}-{b*hop/sr:.2f}s main={fr[k]:.0f}Hz tonal={tonal:.2f} centre={cen:.0f}Hz loud={20*np.log10(env[a:b].max()+1e-9):.0f}dB")
