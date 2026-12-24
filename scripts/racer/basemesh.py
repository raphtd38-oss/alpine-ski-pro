"""basemesh.py : the free male body of the Blender Studio (CC0) that the model of the racer is fitted to. Reads src/human_male.oxb (see docs/SKIEUR.md), writes male_cc0.npz: points in metres, faces, groups."""
import struct, numpy as np
def lz4(b, n):
    o=bytearray(); i=0; L=len(b)
    while i<L:
        t=b[i]; i+=1; l=t>>4
        if l==15:
            while True:
                c=b[i]; i+=1; l+=c
                if c!=255: break
        o+=b[i:i+l]; i+=l
        if i>=L: break
        d=b[i]|b[i+1]<<8; i+=2; m=t&15
        if m==15:
            while True:
                c=b[i]; i+=1; m+=c
                if c!=255: break
        m+=4; s=len(o)-d
        if d>=m: o+=o[s:s+m]
        else:
            for k in range(m): o.append(o[s+k])
    assert len(o)==n,(len(o),n); return bytes(o)
def chunks(path):
    b=open(path,'rb').read(); assert b[:8]==b'OXYBRUSH'; p=20; out=[]
    while p<len(b):
        tag=b[p:p+4]; r,c=struct.unpack_from('<QQ',b,p+4); d=b[p+24:p+24+c]; p+=24+c; out.append((tag,lz4(d,r)))
    return out
c=dict(chunks('src/human_male.oxb')); d=c[b'CAGE']; n=struct.unpack_from('<I',d,0)[0]; v=np.frombuffer(d,'<f4',n*3,4).reshape(-1,3)
d=c[b'PLYC']; m=struct.unpack_from('<I',d,0)[0]; p=4; F=[]; G=[]
for _ in range(m):
    k=struct.unpack_from('<I',d,p)[0]; F.append(struct.unpack_from(f'<{k}I',d,p+4)); G.append(struct.unpack_from('<I',d,p+4+4*k)[0]); p+=8+4*k
print(n,'points',m,'faces',v.min(0),v.max(0))
np.savez('male_cc0.npz',v=v,q=np.array([list(f)+[-1]*(4-len(f)) for f in F]),g=np.array(G))
