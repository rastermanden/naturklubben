
import sys
import numpy as np, wave
SR=44100; DUR=50.0; N=int(SR*DUR)
rng=np.random.default_rng(7)
L=np.zeros(N); R=np.zeros(N); WL=np.zeros(N); WR=np.zeros(N)   # dry and reverb-send buses
def place(sig,t0,pan=0.0,wet=0.0,g=1.0):
    i=int(t0*SR); 
    if i>=N: return
    s=sig[:N-i]*g
    a=np.cos((pan+1)*np.pi/4); b=np.sin((pan+1)*np.pi/4)
    L[i:i+len(s)]+=s*a; R[i:i+len(s)]+=s*b
    if wet>0: WL[i:i+len(s)]+=s*a*wet; WR[i:i+len(s)]+=s*b*wet
def tt(d): return np.arange(int(d*SR))/SR
def mtof(m): return 440*2**((m-69)/12)
def env_ad(n,a,d_tau):
    t=np.arange(n)/SR; e=np.minimum(1,t/max(a,1e-4))*np.exp(-t/d_tau); return e
def fft_filt(x,lo=None,hi=None):
    X=np.fft.rfft(x); f=np.fft.rfftfreq(len(x),1/SR)
    m=np.ones_like(f)
    if lo: m*=1/(1+(lo/np.maximum(f,1e-3))**4)
    if hi: m*=1/(1+(f/hi)**4)
    return np.fft.irfft(X*m,len(x))
def pluck(m,d=1.2,bright=1.0):
    t=tt(d); f=mtof(m); s=np.zeros_like(t)
    for h,a in [(1,1),(2,.45*bright),(3,.25*bright),(4,.12*bright),(5,.06*bright)]:
        s+=a*np.sin(2*np.pi*f*h*t+rng.random()*6)*np.exp(-t*(2.2+h*1.3))
    s*=np.minimum(1,t/0.004)*np.exp(-t/(d*.45)); return s*0.5
def bell(m,d=3.0):
    t=tt(d); f=mtof(m); s=np.zeros_like(t)
    for r,a,dec in [(1,1,1.0),(2.01,.5,.7),(2.76,.35,.5),(4.07,.25,.35),(5.4,.12,.25)]:
        s+=a*np.sin(2*np.pi*f*r*t)*np.exp(-t/(d*.4*dec))
    return s*np.minimum(1,t/0.003)*0.45
def pad(ms,d,a=1.5,r=1.5,g=1.0):
    t=tt(d); s=np.zeros_like(t)
    for m in ms:
        f=mtof(m)
        for dt in (-.004,0,.004):
            s+=np.sin(2*np.pi*f*(1+dt)*t+rng.random()*6)+.3*np.sin(2*np.pi*2*f*(1+dt)*t+rng.random()*6)
    s*=np.minimum(1,t/a)*np.minimum(1,(d-t)/r)
    return s/ (len(ms)*3)*g
def kick(g=1.0,d=.35):
    t=tt(d); f=45+90*np.exp(-t*28); ph=2*np.pi*np.cumsum(f)/SR
    return np.sin(ph)*np.exp(-t*9)*g
def noise_burst(d,lo,hi,tau):
    n=rng.standard_normal(int(d*SR)); n=fft_filt(n,lo,hi); t=tt(d); return n*np.exp(-t/tau)
def hat(g=1): return noise_burst(.08,6000,14000,.018)*g*.6
def click(g=1): 
    t=tt(.05); s=noise_burst(.05,1500,7000,.006)*1.0+np.sin(2*np.pi*2400*t)*np.exp(-t/.004)*.5
    return s*g*.7
def riser(d,f0,f1,g=1):
    n=rng.standard_normal(int(d*SR)); t=tt(d); X=np.fft.rfft(n); f=np.fft.rfftfreq(len(n),1/SR)
    # time-varying via overlapped segments
    out=np.zeros(len(n)); seg=int(.05*SR)
    for i in range(0,len(n)-seg,seg//2):
        c=f0*(f1/f0)**(i/len(n)); S=np.fft.rfft(n[i:i+seg]*np.hanning(seg)); ff=np.fft.rfftfreq(seg,1/SR)
        m=np.exp(-((np.log(np.maximum(ff,1)/c))**2)/.5); out[i:i+seg]+=np.fft.irfft(S*m,seg)
    out*= (t/d)**2.0
    gl=np.sin(2*np.pi*np.cumsum(200*(8**(t/d)))/SR)*(t/d)**2*.35
    return (out/np.max(np.abs(out))*.8+gl)*g
def impact(g=1):
    d=3.2; t=tt(d); f=34+60*np.exp(-t*7); ph=2*np.pi*np.cumsum(f)/SR
    s=np.sin(ph)*np.exp(-t/1.1)*1.0
    s+=fft_filt(rng.standard_normal(len(t)),None,900)*np.exp(-t/.5)*.5
    return s*g

D2,D3,A3,Fs4,E4,A4,D4,Fs3,E3=38,50,57,66,64,69,62,54,52
# ---- 0-6 hook pad swell ----
place(pad([D2,A3,Fs4,E4+0],7.0,a=2.0,r=1.5,g=1.1),0,0,.6)
# ---- 6-13.667 pulse ----
B=1/3
arp=[D3+12,A3+12-0,Fs4,A4,E4+12,A4,Fs4,A3+12]  # D4 A4 F#4 A4 E5? keep consonant
arp=[62,69,66,74,64,71,66,69]
for i,tb in enumerate(np.arange(6.0,13.667,B)):
    prog=(tb-6)/7.667
    place(kick(.55+.3*prog),tb,0,0.05)
    place(hat(.3+.5*prog),tb+B/2,.3)
    for k in range(2):
        tn=tb+k*B/2; j=int((tn-6)/(B/2))
        place(pluck(arp[j%8],.5,.6+prog),tn,(-.4 if j%2 else .4),.35,.28+.22*prog)
place(pad([D2,D3,A3,Fs4],8,a=.5,r=1.0,g=.6),6.0,0,.4)
place(riser(7.667,300,6000,.35),6.0,0,.2)
# ---- 13.667-14.667 burst: thin riser + shutter clicks ----
place(riser(1.0,500,9000,.9),13.667,0,.15)
for k in range(8): place(click(1.0),13.667+k*.125,(-.5 if k%2 else .5))
# ---- 14.667 impact + warm chord ----
place(impact(1.0),14.667,0,.2)
place(pad([D2,A3,Fs4,E4,A4,D4+12],4.0,a=.15,r=1.4,g=.9),14.667,0,.8)
# ---- 17-24.333 half-time motif ----
mot=[62,66,69,64, 62,66,71,69]
for i,tb in enumerate(np.arange(17.0,24.333,2*B)):
    place(pluck(mot[i%8],1.4,.8),tb,(-.3 if i%2 else .3),.5,.42)
    if i%2==0: place(kick(.4),tb,0,.05)
place(pad([D2,A3,Fs4],7.5,a=1.0,r=1.5,g=.45),17.0,0,.7)
# ---- 24.333-31.333 proof pulse medium ----
for i,tb in enumerate(np.arange(24.333,31.333,B)):
    place(kick(.42),tb,0,.05); place(hat(.3),tb+B/2,-.3)
    for k in range(2):
        tn=tb+k*B/2; j=int((tn-24.333)/(B/2))
        place(pluck(arp[j%8],.5,.6),tn,(.4 if j%2 else -.4),.4,.2)
place(pad([D2,D3,A3,E4],7.2,a=.6,r=1.0,g=.5),24.333,0,.5)
for tc in (26.333,29.833): place(click(.8),tc,0)
# ---- 31.333-41.333 BRAL + golf ----

for i,tb in enumerate(np.arange(31.333,38.0,B)):
    prog=(tb-31.333)/6.667
    place(kick(.5+.25*prog),tb,0,0.05); place(hat(.3+.4*prog),tb+B/2,.3)
    for k in range(2):
        tn=tb+k*B/2; j=int((tn-31.333)/(B/2))
        place(pluck(arp[j%8],.5,.6+.5*prog),tn,(.4 if j%2 else -.4),.4,.22+.12*prog)
place(pad([D2,D3,A3,E4],6.7,a=.3,r=.6,g=.5),31.333,0,.5)
# melt crackle 32.0-32.667
for k in range(60):
    tc=32.0+rng.random()*.667; place(noise_burst(.02,2000,9000,.004),tc,rng.uniform(-.6,.6),.1,.35*rng.random()+.1)
# pour sizzle 32.667-33.333
place(fft_filt(rng.standard_normal(int(.7*SR)),3000,10000)*np.minimum(1,tt(.7)/.1)*np.exp(-tt(.7)/.5)*.5,32.667,0,.1)
# hammer taps (macro) and strike clang
place(kick(.9,.25),33.333,0,.05); place(click(.9),33.667,0,0)
place(bell(79,1.6)*1.0,34.25,0,.6,.7); place(bell(83.3,1.0),34.25,0,.5,.4); place(impact(.8),34.25,0,.2); place(noise_burst(.25,3000,12000,.05),34.25,0,.3,.7)
# hero: warm chord, coin flip whoosh, ring, text beat
place(pad([D2,A3,Fs4,E4,D4+12],3.4,a=.05,r=1.2,g=.9),34.667,0,.8)
place(riser(.6,800,6000,.8),35.167,0,.2)
place(bell(86,2.5),35.767,0,.6,.45)
place(pluck(74,1.2,1),36.4,-.3,.5,.4); place(pluck(78,1.2,1),36.55,.3,.5,.4); place(bell(62,2.0),36.4,0,.6,.35)
# golf: ball strike, whoosh, landing
place(pad([D3,A3,Fs4,A4],3.4,a=.4,r=.8,g=.45),38.0,0,.7)
for i,tn in enumerate(np.arange(38.0,41.333,2*B)): place(pluck(mot[i%8],1.4,.8),tn,(-.3 if i%2 else .3),.5,.35)
place(fft_filt(rng.standard_normal(int(.25*SR)),600,5000)*(tt(.25)/.25)**2*.5,38.9,0,.1)
place(noise_burst(.06,1200,5000,.01)*1.0+np.sin(2*np.pi*900*tt(.06))*np.exp(-tt(.06)/.012)*.6,39.15,0,.15,.9)
place(fft_filt(rng.standard_normal(int(1.2*SR)),800,6000)*np.sin(np.linspace(0,np.pi,int(1.2*SR)))*.2,39.2,.2,.1)
place(noise_burst(.12,100,900,.03),40.35,.3,.2,.7); place(pluck(81,1.2,1),40.4,.2,.5,.4)

# ---- 41.333-44.667 reassembly ----
place(riser(3.334,400,8000,.5),41.333,0,.2)
place(pad([D2,A3,Fs4,E4],3.5,a=1.5,r=.2,g=.55),41.333,0,.5)
for i,tc in enumerate((42.0,42.667,43.333,44.0)):
    place(click(1.0),tc,(-.5+i*.33)); place(pluck(74+[0,2,4,7][i],.6,1),tc,(-.5+i*.33),.4,.35)
# ---- 34.667 lineup four hits ----
for i,(tc,m) in enumerate(zip((44.667,45.0,45.333,45.667),(50,54,57,62))):
    place(kick(.8+.1*i),tc,0,.1); place(bell(m+12*0,4.0 if i==3 else .6),tc,0,.5,.5+.12*i)
    place(bell(m+12,3.0 if i==3 else .5),tc,0,.5,.3+.1*i)
place(pad([D2,D3,A3,Fs4,A4],2.4,a=.05,r=1.2,g=.55),45.667,0,.8)
# ---- 36.667 last note ----
place(bell(74,2.2),46.667,0,.7,.35)
# tail gone by 47.9, then digital silence
# reverb
def reverb(x):
    d=2.6; n=int(d*SR); ir=rng.standard_normal(n)*np.exp(-np.arange(n)/SR/.55); ir=fft_filt(ir,200,7000)
    return np.fft.irfft(np.fft.rfft(x,N+n)*np.fft.rfft(ir,N+n),N+n)[:N]*0.045
L+=reverb(WL); R+=reverb(WR)
# fades & hard silence
fade_end=47.9; i0=int((fade_end-0.5)*SR); i1=int(fade_end*SR)
for ch in (L,R):
    ch[i0:i1]*=np.linspace(1,0,i1-i0); ch[i1:]=0
    ch[:int(.02*SR)]*=np.linspace(0,1,int(.02*SR))
# loudness & limiter
x=np.stack([L,R]); 
rms=np.sqrt(np.mean(x[:,:int(47.9*SR)]**2)); x*= 10**(-18.5/20)/rms
x=np.tanh(x*1.2)/np.tanh(1.2)
pk=np.max(np.abs(x)); x*=10**(-1.2/20)/pk
x[:,i1:]=0
pcm=(np.clip(x.T,-1,1)*32767).astype('<i2')
out = sys.argv[1] if len(sys.argv) > 1 else 'audio.wav'
with wave.open(out,'wb') as w:
    w.setnchannels(2); w.setsampwidth(2); w.setframerate(SR); w.writeframes(pcm.tobytes())
print('ok',rms,pk)
