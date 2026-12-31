import struct,re,numpy as np
MENU_START=struct.pack('<12I',0,33,1,2,3,4,5,6,34,35,7,8)
from inspect_sections import donor_path,sha
REFS=[8,12,16,26,27,274,275,276,318]
def source(product):
    if product!='Pedalboard':raise ValueError(product)
    data=donor_path.read_bytes()
    if sha(data)!='8f89943c66820fb68a363895e983e035755af3290333e1e3f41821b488af4856':
        raise ValueError('Expected extracted HeadRush Pedalboard 2.7 application')
    return data
def arm_labels(app):
    # Ordered strings passed to the menu constructor in the 2.7 Pedalboard ELF.
    labels=[]
    def imm(v):return (v&4095)|((v>>4)&61440)
    for i in range(0x15a158,0x15a648,4):
        lo,hi=struct.unpack_from('<II',app,i)
        if lo&0xfff0f000==0xe3000000 and hi&0xfff0f000==0xe3400000:
            pos=((imm(hi)<<16)|imm(lo))-32768
            name=app[pos:pos+60].split(b'\0')[0]
            if re.fullmatch(rb'[0-9][0-9] [ -~]+',name):
                labels.append(name.decode())
    assert len(labels)==53 and labels[23]=='82 Lead 800 100W' and labels[27]=='82 Lead 800 TS Mod'
    assert labels[43]=='99 PV51 II Lead' and labels[49]=='11 EPB II Hi-Lead'
    return labels

def donor(app,t):
    assert app.count(MENU_START)==1
    mapping=struct.unpack_from('<53I',app,app.index(MENU_START)-4)
    assert sorted(mapping)==list(range(53))
    needle=t[0,184:200].tobytes()
    assert app.count(needle)==1
    pos=app.index(needle)-736
    u=np.frombuffer(app,'<u4',53*326,pos).reshape(-1,326)
    h=u[:33,REFS].flatten()
    r=t[:,REFS].flatten()
    refs=dict(zip(h,r))
    assert len(set(zip(h,r)))==len(refs)==len(set(r))==89
    assert all(refs[x]==y for x,y in zip(h,r))
    return mapping,u,refs
