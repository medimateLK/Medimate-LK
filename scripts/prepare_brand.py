"""Clean the approved high-resolution logo's existing alpha channel; preserve 3D artwork."""
from pathlib import Path
import sys
import numpy as np
from PIL import Image
from scipy import ndimage as nd
out=Path(sys.argv[2]);out.mkdir(parents=True,exist_ok=True)
im=Image.open('assets/approved-medimate-transparent.webp').convert('RGBA')
p=np.array(im);rgb=p[:,:,:3].astype(float); a=p[:,:,3].astype(float)/255
# Remove isolated transparency artifacts and pale halos, retaining connected artwork.
core=a>.90
lab,n=nd.label(core); sizes=np.bincount(lab.ravel()); keep=sizes>=100;keep[0]=False;core=keep[lab]
near=nd.binary_dilation(core,iterations=2)
a=np.where(near,a,0)
a[a<.08]=0
# Preserve opaque white lettering and colored symbols, including clock face.
ys,xs=np.where(a>.5); x0=max(0,xs.min()-8);x1=min(im.width,xs.max()+9);y0=max(0,ys.min()-8);y1=min(im.height,ys.max()+9)
rgb=rgb[y0:y1,x0:x1];a=a[y0:y1,x0:x1]
h,w=a.shape
Y,X=np.mgrid[:h,:w]
# Neutral white letter surfaces only. The clock face remains white.
ch=rgb.max(2)-rgb.min(2)
neutral=np.clip((35-ch)/25,0,1)
clock=(((X+x0-1450)/110)**2+((Y+y0-324)/105)**2<1.12)&(Y+y0<414)
neutral*=~clock
# Light variant uses navy shading rather than white-on-white.
lum=rgb@np.array([.2126,.7152,.0722])
for theme in ['light','dark']:
 c=rgb.copy()
 if theme=='light':
  L=np.clip((lum-35)/220,0,1)**2.8
  target=np.stack([7+L*53,17+L*75,42+L*115],axis=2)
  c=c*(1-neutral[...,None])+target*neutral[...,None]
 result=Image.fromarray(np.uint8(np.clip(np.dstack([c,a*255]),0,255)),'RGBA')
 result=result.resize((1600,round(h*1600/w)),Image.Resampling.LANCZOS)
 result.save(out/f'medimate-logo-v10-{theme}.png',optimize=True)
 print(theme,result.size)
