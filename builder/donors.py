from curves import *
from inspect_sections import sha,b
def curve_targets():
    live,ptr,u,refs=load()
    app=source('Pedalboard')
    regs={};data={}
    md=capstone.Cs(capstone.CS_ARCH_ARM,capstone.CS_MODE_ARM)
    for ins in md.disasm(app[0x760c4-32768:0x76544-32768],0x760c4):
        x=ins.op_str.split(', ')
        if ins.mnemonic=='movw':regs[x[0]]=int(x[1][1:],0)
        elif ins.mnemonic=='movt':regs[x[0]]|=int(x[1][1:],0)<<16
        elif ins.mnemonic=='str' and len(x)==3:
            assert x[1:]==['[r2','#4]']
            data[regs['r2']]=regs[x[0]]-0x9000
    mp=dict(zip(ptr[:33].flat,live[:,IDX].flat))
    out={}
    for n in (37,39,40,43,49):
        items=[]
        for j,p in zip(IDX,ptr[n]):
            if p in mp or not u[n,j-1]:continue
            off=data[p]
            z=app[off:off+16384]
            assert len(z)==16384 and np.isfinite(np.frombuffer(z,'<f4')).all()
            items.append(dict(index=j,hr_offset=hex(off),rack_exact=b.find(z)>=0,sha256=sha(z)))
        out[n]=dict(unmapped_stage_objects=items,distinct_missing_bytes=16384*len({k['sha256'] for k in items if not k['rack_exact']}),
                    runtime_elements=int(u[n,[x-1 for x in IDX]].sum()))
    return out
