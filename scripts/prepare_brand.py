"""Trace the original client wordmark into crisp theme-aware SVG artwork.
Preserve the heart, capsule, letter silhouettes, clock, bell and swoosh.
Typeset the existing tagline as vector text so it stays readable at sidebar size.
"""
from pathlib import Path
import sys
import cv2
import numpy as np
from PIL import Image

src=Path(sys.argv[1]); out=Path(sys.argv[2]);out.mkdir(parents=True,exist_ok=True)
rgb=np.array(Image.open(src).convert('RGB'))
ch=rgb.max(2).astype(float)-rgb.min(2)
mask=((ch>23)&(rgb.min(2)<218)).astype('uint8')
mask=cv2.morphologyEx(mask,cv2.MORPH_CLOSE,np.ones((3,3),np.uint8))
n,labels,stats,_=cv2.connectedComponentsWithStats(mask,8)
mask=np.isin(labels,np.flatnonzero((stats[:,4]>=10)&(np.arange(n)>0))).astype('uint8')
y,x=np.where(mask); x0,y0,x1,y1=x.min(),y.min(),x.max()+1,y.max()+1
rgb=rgb[y0:y1,x0:x1]; mask=mask[y0:y1,x0:x1];h,w=mask.shape
n,labels,stats,_=cv2.connectedComponentsWithStats(mask,8)
keep=(stats[:,1]<h*.74)&(stats[:,4]>=10)&(np.arange(n)>0)
mask=np.isin(labels,np.flatnonzero(keep)).astype('uint8')
y,x=np.where(mask); height=y.max()+1
rgb=rgb[:height]; mask=mask[:height]; h=height
r,g,b=rgb.astype(float).transpose(2,0,1)
Y,X=np.mgrid[:h,:w]
teal=(g>r+14)&(b-g<np.maximum(15,(g-r)*.55))
blue=(X>w*.75)&(Y<h*.58)&(b>g+20)&(g>r+22)&(b>105)&~teal
teal=cv2.morphologyEx((teal&mask.astype(bool)).astype('uint8'),cv2.MORPH_CLOSE,np.ones((3,3),np.uint8))
blue=cv2.morphologyEx((blue&mask.astype(bool)).astype('uint8'),cv2.MORPH_CLOSE,np.ones((3,3),np.uint8))
def paths(m):
    cs,_=cv2.findContours(m.astype('uint8'),cv2.RETR_TREE,cv2.CHAIN_APPROX_SIMPLE)
    s=[]
    for c in cs:
        if cv2.contourArea(c)<5: continue
        p=cv2.approxPolyDP(c,.7,True).reshape(-1,2).astype(float)
        if len(p)<3: continue
        mid=(p+np.roll(p,-1,axis=0))/2
        s.append(f'M{mid[-1,0]:.1f},{mid[-1,1]:.1f} '+' '.join(f'Q{a[0]:.1f},{a[1]:.1f} {q[0]:.1f},{q[1]:.1f}' for a,q in zip(p,mid))+'Z')
    return ' '.join(s)
main=paths(mask);tealpath=paths(teal&mask);bluepath=paths(blue&mask)
pad=8; vw=w+2*pad; tagY=h+w*.057+pad; font=w*.051; H=round(tagY+font*.42+pad)
assert 2.1<vw/H<2.7
for theme in ['light','dark']:
    dark=theme=='dark'
    letter=('#ffffff','#e4edf2') if dark else ('#234775','#102b57')
    accent=('#6bede6','#1492a0') if dark else ('#2db3bb','#087b88')
    bell=('#70b7ff','#2b77c4') if dark else ('#377dc3','#134984')
    stroke='#f4fbff' if dark else '#10243b'
    tcolor='#ffffff' if dark else '#142d52'; taccent='#80e8dd' if dark else '#086d79'
    def grad(i,c):return f'<linearGradient id="{i}" x1="0" y1="0" x2="0" y2="1" gradientUnits="objectBoundingBox"><stop stop-color="{c[0]}"/><stop offset="1" stop-color="{c[1]}"/></linearGradient>'
    svg=f'<svg xmlns="http://www.w3.org/2000/svg" width="1440" height="{round(1440*H/vw)}" viewBox="0 0 {vw} {H}"><title>Medimate — Your smart Medi Care Assistant</title><defs>{grad("letters",letter)}{grad("teal",accent)}{grad("blue",bell)}<clipPath id="shape"><path fill-rule="evenodd" d="{main}"/></clipPath></defs><g transform="translate({pad} {pad})"><path d="{main}" fill="url(#letters)" stroke="{stroke}" stroke-width="1.5" stroke-linejoin="round" fill-rule="evenodd"/><g clip-path="url(#shape)"><path d="{tealpath}" fill="url(#teal)" fill-rule="evenodd"/><path d="{bluepath}" fill="url(#blue)" fill-rule="evenodd"/></g></g><text x="{vw/2}" y="{tagY:.1f}" font-family="Arial, sans-serif" font-weight="700" font-size="{font:.1f}" fill="{tcolor}" text-anchor="middle">Your smart Medi Care Assistant</text><path d="M{vw*.33:.1f} {tagY+font*.28:.1f} Q{vw*.5:.1f} {tagY-font*.02:.1f} {vw*.67:.1f} {tagY+font*.28:.1f}" fill="none" stroke="{taccent}" stroke-width="{w*.005:.1f}" stroke-linecap="round"/></svg>'
    (out/f'medimate-logo-v6-{theme}.svg').write_text(svg)
    print(theme,vw,H,len(svg))
