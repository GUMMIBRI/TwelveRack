"""Offline compression measurement for a static, deliberately partial approximation."""
import hashlib, os, subprocess, tempfile
from pathlib import Path
import numpy as np

def measure(renderer,capture):
    levels=np.arange(-90.,-5.,4.)
    hz=np.array([120.,340.,760.])
    drive=10**(levels/20)
    # The 0.5.1 file omits sample_rate. Assume 48 kHz. Discard 7200
    # samples after level changes, exceeding the 4093-sample receptive field.
    phase=hz[:,None,None]*(2*np.pi/48000)*np.arange(12000)
    x=np.sin(phase)*drive[None,:,None]
    with tempfile.TemporaryDirectory() as folder:
        src,dst=[Path(folder)/f for f in ('x.raw','y.raw')]
        x.astype('<f4').tofile(src)
        subprocess.run([renderer,capture,src,dst],check=True,timeout=120)
        y=np.fromfile(dst,'<f4').reshape(x.shape)[:,:,7200:]
    assert np.isfinite(y).all()
    mag=abs(np.mean(y*np.exp(-1j*phase[:,:,7200:]),axis=-1))*2
    return levels,hz,mag

def shape(x,p):
    return x/(1+abs(x)**p)**(1/p)

def fit(renderer,capture):
    assert hashlib.sha256(Path(capture).read_bytes()).hexdigest()==(
        '5226a9fdc91295cceec401c9d4bbee253ec26aa1bd6be0dfe7082b31978f841d')
    db,hz,m=measure(renderer,capture)
    assert np.all(m>0)
    # Fit a shared soft-clip exponent and independent transition levels.
    # Use alternate amplitudes for validation. This only estimates compression.
    train=np.arange(0,len(db),2)
    test=train+1
    target=20*np.log10(m/np.median(m[:,train[-4:]],axis=1)[:,None])
    sine=np.sin((np.arange(128)+.5)*np.pi/256)
    knees=np.arange(-84.,-47.,.125)
    signal=10**((db[None,:,None]-knees[:,None,None])/20)*sine
    best=None
    for k in range(12,101):
        p=k/10
        y=20*np.log10((shape(signal,p)*sine).mean(axis=2)/sine.mean())
        err=y[None,:,:]-target[:,None,:]
        indices=np.argmin((err[:,:,train]**2).mean(axis=2),axis=1)
        delta=err[np.arange(3),indices]
        cost=np.mean(delta[:,train]**2)
        if best is None or cost<best[0]:
            best=cost,p,knees[indices],delta
    _,p,transition,delta=best
    held=float(np.sqrt(np.mean(delta[:,test]**2)))
    assert held<1.2 and -84<min(transition)<=max(transition)<-47
    return dict(hz=hz.tolist(),knee_dBFS=transition.tolist(),exponent=p,
                assumed_Hz=48000,held_out_fundamental_rmse_dB=round(held,4),
                scope='Static fit before blending. Does not measure final amp accuracy.')

def bend(host,settings):
    # Apply the measured saturation shape in normalized output space.
    # Use a nominal -60 dBFS anchor, no absolute gain transfer. Retain host
    # asymmetry, zero crossing and peak on each side of the origin.
    scale=np.clip(10**((-60-np.median(settings['knee_dBFS']))/20),1.25,3.)
    x=host.astype(float)
    peak=np.where(x<0,-x.min(),x.max())
    p=settings['exponent']
    y=.65*x+.35*peak*shape(scale*x/peak,p)/shape(scale,p)
    z=y.astype('<f4')
    assert np.isfinite(z).all() and np.array_equal(np.sign(z),np.sign(x))
    assert z.min()==x.min() and z.max()==x.max() and .01<abs(z-x).max()<.22
    return z
