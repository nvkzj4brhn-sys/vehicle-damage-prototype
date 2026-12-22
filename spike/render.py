import numpy as np, matplotlib; matplotlib.use('Agg')
import matplotlib.pyplot as plt
from matplotlib.collections import LineCollection
N=[('undeformed','Undeformed'),('wall_30','Wall, 30 km/h'),('wall_56','Wall, 56 km/h'),('wall_80','Wall, 80 km/h'),('offset_56','Offset block, 56 km/h'),('pole_40','Pole, 40 km/h')]
fig,ax=plt.subplots(2,6,layout='constrained',figsize=(21,4.2))
for j,(f,t) in enumerate(N):
    d=np.loadtxt(f+'.txt'); d=d[np.argsort(d[:,6])]; cx=(d[:,0].min()+d[:,0].max())/2
    for i,(k,l) in enumerate([(2,'side'),(1,'top')]):
        s=np.stack([d[:,[0,k]],d[:,[3,3+k]]],1); s[:,:,0]-=cx
        lc=LineCollection(s,array=d[:,6],cmap='viridis_r',lw=.7); lc.set_clim(0,.4)
        a=ax[i,j]; a.add_collection(lc); a.set_aspect('equal'); a.set_xlim(-2.4,2.4); a.set_ylim(*((-.1,1.8) if k==2 else (-1.5,1.5)))
        a.set_xticks([]);a.set_yticks([]); a.set_title(t if i==0 else l+' view',fontsize=11)
fig.colorbar(lc,ax=ax,label='plastic strain in beam',shrink=.7); fig.savefig('crash_results.png',dpi=100,bbox_inches='tight')
