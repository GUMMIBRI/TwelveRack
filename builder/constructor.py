"""Trace stock DSP1 amp initialization only. No hardware or I/O except local listing."""
from pathlib import Path
import struct,re,sys
root=Path(__file__).resolve().parent
from inspect_sections import cache
from inspect_sections import ci,s
BANK=0x8028ee80
def simulate():
    mem={}
    for p in range(0x807009b8,0x807009d0,4):mem[p]=struct.unpack_from('<I',s[8][1],p-s[8][0])[0]
    for p,z in ci(s):
        if p>=0x1003d248 and p<0x1003d500 or BANK<=p<BANK+43032:
            for j in range(0,len(z)-3,4):mem[p+j]=int.from_bytes(z[j:j+4],'little')
    # 80713e64 calls ldexpf(1,-31), written outside the amp table.
    regs={'A4':0x30000000,'B14':0x1003d248,'B15':0xdead0000}
    due={}; branches=[]; stores={}; reads=set(); unknown=set()
    def val(x):
        if x in regs:return regs[x]
        if x[0] in 'AB':return None
        return int(x,0)&0xffffffff
    packets=[]
    for line in (cache/'one.listing').read_text().splitlines():
        if not '80713e68'<=line[:8]<'80716a40':continue
        if '||' not in line[20:30]:packets.append([])
        op=line[30:43].split('.')[0].strip()
        packets[-1].append((line[:8],op,line[43:].strip().split(',')))
    for tick,packet in enumerate(packets):
        regs.update(due.pop(tick,{}))
        if tick in branches:
            assert regs['B3']==int(packet[0][0],16),(hex(regs['B3']),packet)
            regs.update(A4=0x801f2ce0 if regs['B4']==1 else 0x801f2ce8,B5=0x801f2ce8,B0=int(regs['B4']==1))
        for pc,op,args in packet:
            out=due.setdefault(tick+1,{})
            dst=args[-1]; v=val(args[0]) if op not in ('LDW','LDDW','NOP') else None
            if op=='B':
                if args[0]=='B3':continue
                assert args[0]=='0x807f4820'
                branches.append(tick+6);continue
            if op=='NOP':continue
            if op=='ZERO':v=0
            elif op=='MVKH':v=(val(dst)&65535)|v
            elif op in ('MVK','MV'):pass
            elif op=='SET':
                assert args[1:3]==['31','31']
                v=v|0x80000000
            elif op in ('ADD','ADDAD','XOR'):
                w=val(args[1])
                v=None if v==None or w==None else (v^w if op=='XOR' else (v+w*(8 if op=='ADDAD' else 1))&0xffffffff)
            elif op in ('LDW','LDDW','STW'):
                if int(pc,16)>=0x80716974 and op!='STW' and 'B14' not in args[0]: continue
                r,j=re.fullmatch(r'\*\+(\w+)\[(\w+)\]',args[1 if op=='STW' else 0]).groups()
                addr=regs[r]+val(j)*(8 if op=='LDDW' else 4)
                if op=='STW':
                    if BANK<=addr<BANK+43032:
                        assert v!=None,(pc,args)
                        stores[addr]=v
                    mem[addr]=v
                else:
                    for off,reg in enumerate(reversed(dst.split(':'))):
                        adr=addr+off*4
                        reads.add(adr)
                        if adr not in mem:unknown.add(adr)
                        due.setdefault(tick+5,{})[reg]=mem.get(adr)
                continue
            else:raise ValueError(op)
            out[dst]=v
    return stores,unknown,reads
if __name__=='__main__':
    w,u,r=simulate()
    print(len(w),[hex(k) for k in u])
    print([hex(k) for k in sorted(r) if k>0x1003d500][:30])
