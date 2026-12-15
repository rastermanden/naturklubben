
import numpy as np, subprocess, sys
# rough WCAG 2.3.1 general+red flash check on 24fps frames
W,H=96,54
frames = sys.argv[1] if len(sys.argv) > 1 else '../frames/f_%04d.jpg'
cmd=['ffmpeg','-loglevel','error','-framerate','24','-i',frames,'-vf',f'scale={W}:{H}:flags=area','-f','rawvideo','-pix_fmt','rgb24','-']
raw=subprocess.run(cmd,capture_output=True).stdout
F=np.frombuffer(raw,np.uint8).reshape(-1,H,W,3).astype(np.float64)/255
n=len(F); lin=np.where(F<=0.03928,F/12.92,((F+0.055)/1.055)**2.4)
Y=0.2126*lin[...,0]+0.7152*lin[...,1]+0.0722*lin[...,2]
# red: saturated red measure per WCAG: R/(R+G+B)>=0.8 -> use (R-G-B)*320 style
Rr=F[...,0]*255;G=F[...,1]*255;B=F[...,2]*255
RED=np.maximum(0,(Rr-G-B))*320/255  # simple proxy in [0..]
def flashes(sig,thresh,gate=None):
    # per-pixel transitions: successive frames; count opposite-direction pairs within any 1 s window (24 frames)
    d=np.diff(sig,axis=0)  # n-1,H,W
    ok=np.abs(d)>=thresh
    if gate is not None:
        dark=np.minimum(sig[:-1],sig[1:])<0.8
        ok&=dark
    sgn=np.sign(d)*ok
    maxflash=np.zeros((H,W),int); 
    worst_t=np.zeros((H,W),int)
    for t0 in range(0,len(sgn)-23):
        w=sgn[t0:t0+24]
        # count direction changes among nonzero sequence
        cnt=np.zeros((H,W),int); last=np.zeros((H,W))
        for k in range(24):
            s=w[k]; chg=(s!=0)&(last!=0)&(s!=last); cnt+=chg; last=np.where(s!=0,s,last)
        # flashes = pairs of opposite changes = (changes)/2 ... WCAG: a flash is pair of opposing changes; >3 flashes => >=6 opposing changes -> use changes+? 
        upd=cnt>maxflash; worst_t=np.where(upd,t0,worst_t); maxflash=np.maximum(maxflash,cnt)
    return maxflash,worst_t
res={}
for name,sig,th,gate in [('general',Y,0.1,True),('red',RED/320,0.2,None)]:
    mf,wt=flashes(sig,th,gate)
    # flashes: n opposite changes ~ n/2 pairs (+ the initial change counts as half) -> flashes per second ~ (changes+1)/2
    fl=(mf+1)/2
    frac=(fl>3).mean()
    idx=np.unravel_index(np.argmax(mf),mf.shape)
    print(name,'max opposite-direction changes in any 1s window (single pixel):',mf.max(),'-> ~',fl.max(),'flashes/s;',
          'screen fraction exceeding 3 flashes/s: %.1f%%'%(frac*100),'worst window starts at %.2fs'%(wt[idx]/24))
# also whole-frame mean luminance flash count
m=Y.mean(axis=(1,2)); dm=np.diff(m)
big=np.where(np.abs(dm)>=0.10*np.maximum(m[:-1],m[1:]))[0]
print('frames with whole-frame mean-luminance change >=10%%: %d'%len(big), [round((i+1)/24,2) for i in big][:30])
# fast-burst windows: per-second count of whole-frame luminance reversals >=0.1 abs
d=np.diff(m); sg=np.sign(d)*(np.abs(d)>=0.1)
mx=0
for t0 in range(0,len(sg)-23):
    s=[x for x in sg[t0:t0+24] if x!=0]; ch=sum(1 for a,b in zip(s,s[1:]) if a!=b); mx=max(mx,ch)
print('whole-frame (area 100%) max opposite changes in 1s with delta>=0.1 abs luminance:',mx)
# largest region-level: 25% area test via 4x4 blocks
bl=Y.reshape(n,3,H//3,3,W//3) if False else None
