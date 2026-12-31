"""Compare startup data on Pedalboard 2.7 and Rack 2.0.1."""
from constructor import *
from inspect_sections import np
from ts_lab import donor, source, REFS
import capstone
IDX=[31,37,43,49,55,61,211,217]
def hr(app):
    offset=0x32d4210
    assert app[offset-0x9000:offset-0x9000+4]==b'\1\0\0\0'
    reg=dict(fp=0x340b8e8,r4=offset,sp=0)
    mem={}
    md=capstone.Cs(capstone.CS_ARCH_ARM,capstone.CS_MODE_ARM)
    for low,high in [(0x60eb0,0x61250),(0x61260,0x618f8)]:
        code=app[low-0x8000:high-0x8000]
        for ins in md.disasm(code,low):
            m=ins.mnemonic
            key,*args=ins.op_str.replace('[','').replace(']','').split(', ')
            def value(i):return int(i[1:],0) if i.startswith('#') else reg[i]
            if m in ('mov','movw'):reg[key]=value(args[0])
            elif m=='movt':reg[key]=(reg[key]&65535)|(value(args[0])<<16)
            elif m=='ldmib':
                assert ins.op_str=='sp, {r8, lr}'
                reg.update(r8=mem[4],lr=mem[8])
            elif m=='add':reg[key]=sum(value(x) for x in args)
            elif m=='sub':reg[key]=value(args[0])-value(args[1])
            elif m=='b':assert ins.address==0x6124c
            elif m in ('ldr','str'):
                reg['pc']=ins.address+8
                addr=sum(value(x) for x in args)
                if m=='str':mem[addr]=reg[key]
                elif args[0]=='pc':reg[key]=struct.unpack_from('<I',app,addr-0x8000)[0]
                else:reg[key]=mem[addr]
            else:raise ValueError(ins.op_str)
        assert ins.address==high-4
    byrow={(k-offset)//4:v for k,v in mem.items() if k>=offset}
    missing={i*326+j for i in range(53) for j in IDX}-byrow.keys()
    assert not missing
    assert all(v==0 for k,v in byrow.items() if k%326 not in IDX),[(divmod(k,326),hex(v)) for k,v in byrow.items() if k%326 not in IDX][:6]
    return np.array([[byrow[i*326+j] for j in IDX] for i in range(53)],dtype='<u4')
def load():
    w,unknown,reads=simulate()
    assert not unknown and len(w)==1120
    r=np.frombuffer(dict(ci(s))[BANK],'<u4').reshape(33,326)
    live=r.copy()
    for addr,v in w.items():live.flat[(addr-BANK)//4]=v
    app=source('Pedalboard')
    order,u,refs=donor(app,r)
    ptr=hr(app)
    for adr,val in w.items():
        i,j=divmod((adr-BANK)//4,326)
        if j not in IDX:assert val==u[i,j] or {val,u[i,j]}=={0,0x80000000}
    return live,ptr,u,refs
if __name__=='__main__':
    live,ptr,u,refs=load()
    pairs=set((int(x),int(y)) for x,y in zip(ptr[:33].flat,live[:,IDX].flat))
    print('distinct',len(pairs),len(dict(pairs)),len(set(dict(pairs).values())))
    for i in (14,19,20,37,38,39,40,43,49):
        print(i,[hex(int(q)) if q not in dict(pairs) else hex(dict(pairs)[q]) for q in ptr[i]])
