import numpy as np, subprocess, sys
W,H=96,54
frames = sys.argv[1] if len(sys.argv) > 1 else '../frames/f_%04d.jpg'
cmd=['ffmpeg','-loglevel','error','-framerate','24','-i',frames,'-vf',f'scale={W}:{H}:flags=area','-f','rawvideo','-pix_fmt','rgb24','-']
F=np.frombuffer(subprocess.run(cmd,capture_output=True).stdout,np.uint8).reshape(-1,H,W,3).astype(float)/255
lin=np.where(F<=0.03928,F/12.92,((F+0.055)/1.055)**2.4)
Y=0.2126*lin[...,0]+0.7152*lin[...,1]+0.0722*lin[...,2]
d=np.diff(Y,axis=0); ok=(np.abs(d)>=0.1)&(np.minimum(Y[:-1],Y[1:])<0.8); sg=np.sign(d)*ok

mx3=0;mx2=0;w3=0;w2=0;mxany=0
for t0 in range(0,len(sg)-23):
    cnt=np.zeros((H,W),int);last=np.zeros((H,W))
    for k in range(24):
        x=sg[t0+k];chg=(x!=0)&(last!=0)&(x!=last);cnt+=chg;last=np.where(x!=0,x,last)
    fl=(cnt+1)/2
    a=(fl>3).mean(); b=(fl>=3).mean(); c=(fl>=2).mean()
    if a>mx3: mx3=a;w3=t0/24
    if b>mx2: mx2=b;w2=t0/24
    if c>mxany: mxany=c;w4=t0/24
print('max screen fraction with >3 flashes/s in any 1 s window: %.2f%% (at %.2fs)'%(mx3*100,w3))
print('max screen fraction with >=3 flashes/s: %.2f%% (at %.2fs)'%(mx2*100,w2))
print('max screen fraction with >=2 flashes/s: %.2f%% (at %.2fs)'%(mxany*100,w4))
