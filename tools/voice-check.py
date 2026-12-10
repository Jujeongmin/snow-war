# rough voice check: syllable count, pitch per syllable, how voiced, how long
import sys, subprocess, numpy as np
for f in sys.argv[1:]:
    raw = subprocess.run(['ffmpeg','-v','quiet','-i',f,'-ac','1','-ar','16000','-f','f32le','-'],capture_output=True).stdout
    x = np.frombuffer(raw, np.float32); sr=16000
    hop=160; win=640
    env = np.array([np.sqrt(np.mean(x[i:i+win]**2)) for i in range(0,len(x)-win,hop)])
    thr = max(env.max()*0.18, 1e-4)
    on = env>thr; segs=[]; i=0
    while i<len(on):
        if on[i]:
            j=i
            while j<len(on) and on[j]: j+=1
            if j-i>=6: segs.append((i,j))
            i=j
        else: i+=1
    out=[]
    for a,b in segs:
        seg = x[a*hop:b*hop+win]; f0s=[]; vs=0; n=0
        for k in range(0,len(seg)-1024,320):
            fr=seg[k:k+1024]*np.hanning(1024); fr=fr-fr.mean()
            ac=np.correlate(fr,fr,'full')[1023:]
            if ac[0]<=0: continue
            lo,hi=int(sr/400),int(sr/65); p=lo+np.argmax(ac[lo:hi]); n+=1
            if ac[p]/ac[0]>0.45: vs+=1; f0s.append(sr/p)
        out.append(f"{a*hop/sr:.2f}-{b*hop/sr:.2f}s f0={np.median(f0s) if f0s else 0:.0f}Hz voiced={vs/max(n,1):.0%}")
    print(f.split('/')[-1], f"len={len(x)/sr:.2f}s peak={20*np.log10(np.abs(x).max()+1e-9):.1f}dB syllables={len(segs)}"); [print('   ',o) for o in out]
