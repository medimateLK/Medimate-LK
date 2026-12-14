"""Generate transparent theme-aware logos from the original client artwork.
Usage: python scripts/prepare_brand.py assets/medimate-logo.png public
No generative redraw: preserve the original wordmark and symbol geometry.
"""
from pathlib import Path
import sys
import numpy as np
from PIL import Image, ImageFilter
from scipy import ndimage as nd

src=Path(sys.argv[1]); out=Path(sys.argv[2]); out.mkdir(parents=True,exist_ok=True)
img=Image.open(src).convert('RGB')
rgb=np.asarray(img,dtype=np.float32)
bg=np.median(np.concatenate([rgb[:8].reshape(-1,3),rgb[-8:].reshape(-1,3),rgb[:,:8].reshape(-1,3),rgb[:,-8:].reshape(-1,3)]),axis=0)
ch=rgb.max(2)-rgb.min(2); delta=np.max(np.abs(rgb-bg),axis=2)
core=(ch>23)&(delta>33)
labels,num=nd.label(core); counts=np.bincount(labels.ravel()); keep=counts>=10;keep[0]=False;core=keep[labels]
y,x=np.where(core)
x0,y0,x1,y1=(max(0,x.min()-12),max(0,y.min()-12),min(img.width,x.max()+13),min(img.height,y.max()+13))
rgb=rgb[y0:y1,x0:x1];core=core[y0:y1,x0:x1];ch=ch[y0:y1,x0:x1];delta=delta[y0:y1,x0:x1]
h,w=core.shape
_,idx=nd.distance_transform_edt(~core,return_indices=True); fg=rgb[idx[0],idx[1]]
base=fg-bg; obs=rgb-bg
alpha=np.clip(np.sum(obs*base,axis=2)/np.maximum(np.sum(base*base,axis=2),1),0,1)
alpha=np.where(core,1,alpha);alpha=np.where(nd.binary_dilation(core,iterations=2)&(ch>5)&(delta>7),alpha,0)
inner=nd.binary_closing(core,iterations=1);alpha=np.where(inner,1,alpha)
fg=np.where((core|inner)[...,None],rgb,np.where(alpha[...,None]>.04,(rgb-bg*(1-alpha[...,None]))/np.maximum(alpha[...,None],.04),fg));fg=np.clip(fg,0,255)
Y,X=np.mgrid[:h,:w]; nx=X/max(w-1,1); ny=Y/max(h-1,1)
navy=np.clip((fg[:,:,2]-fg[:,:,1]-.45*(fg[:,:,1]-fg[:,:,0])-3)/12,0,1)
navy*=~((nx>.78)&(ny<.43))
navy=nd.maximum_filter(navy,size=3); navy=nd.gaussian_filter(navy,.55)
for theme in ['light','dark']:
    color=fg.copy()
    if theme=='dark':
        lum=np.sum(fg*np.array([.2126,.7152,.0722]),axis=2)
        white=np.clip(224+(lum-35)*.24,211,255)
        target=np.stack([white,np.minimum(255,white+2),np.minimum(255,white+4)],axis=2)
        accent=fg*.9+255*.1
        color=accent*(1-navy[...,None])+target*navy[...,None]
    im=Image.fromarray(np.uint8(np.round(np.dstack([color,alpha*255]))),'RGBA')
    W=1440;H=round(h*W/w);im=im.resize((W,H),Image.Resampling.LANCZOS)
    a=im.getchannel('A');c=im.convert('RGB');sharp=c.filter(ImageFilter.UnsharpMask(radius=1.2,percent=95,threshold=4));im=Image.merge('RGBA',(*sharp.split(),a))
    edge=a.filter(ImageFilter.MaxFilter(3)); outline=Image.new('RGBA',im.size,(8,15,25,0) if theme=='light' else (247,252,255,0));outline.putalpha(edge.point(lambda v:round(v*.86)));outline.alpha_composite(im);im=outline
    im.save(out/f'medimate-logo-v5-{theme}.png',optimize=True)
    assert im.size[0]==1440 and 2.1<im.width/im.height<2.5
    assert all(im.getpixel(p)[3]==0 for p in [(0,0),(im.width-1,0),(0,im.height-1),(im.width-1,im.height-1)])
    print(theme,im.size)
