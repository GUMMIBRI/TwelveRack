"""Small accessor-only disassembly walker, NOT a cycle simulator."""
from check import stock,results,ids,names,struct,s,re
orig=s[8][1]
keys=[k for k,i in struct.iter_unpack('<II',orig[0x806f9cac-s[8][0]:0x806f9cac-s[8][0]+264])]+[0x4e410000+i for i in range(7)]
mem={ids+i*8:k for i,k in enumerate(keys)}
mem.update({ids+i*8+4:i for i in range(40)})
mem.update({names+i*4:0x123400+i for i in range(40)})
from check import case
if case is not None:
    mem=case.mem
    keys=case.keys
def run(p,end,v,out):
    reg={'A4':v if p in [0x807d8534,0x807dfc3c] else 0x900,'A10':0x900,'A12':0x900,'B4':v,'B5':0,'B3':0,'B15':0x30000}
    reg['A11']=0
    branch=None
    def val(x):return reg[x] if x[0] in 'AB' else int(x,0)
    for tick in range(3000):
        if p==end:return reg[out]
        writes={}
        step=1
        while True:
            w=results.get(p,stock[p])
            pred=re.search(r'\[ *(!?)([AB][0-2])\] +[A-Z]',w)
            ins=re.search(r'\b([A-Z]+)(?:\.\w+)?\s*([^ ]*)$',w.strip())
            nextword=int(stock[p].split()[1],16)&1
            p+=4
            if not pred or bool(reg[pred[2]])!=bool(pred[1]):
                op,args=ins.groups()
                arg=args.split(',')
                x,y=arg[0],arg[-1]
                if op=='NOP':step=int(x or 1)
                elif op=='B':branch=(tick+5,val(x))
                elif op=='STW':pass
                elif op=='MVK':writes[y]=val(x)
                elif op=='MVKH':writes[y]=(reg[y]&65535)|val(x)
                elif op=='MV':writes[y]=val(x)
                elif op=='ZERO':writes[y]=0
                elif op=='LDW':
                    m=re.fullmatch(r'\*\+(\w+)\[(\w+)\]',x)
                    if m[1]!='B15':writes[y]=mem[val(m[1])+4*val(m[2])]
                else:
                    l=val(x)
                    r=val(arg[1].split(':')[-1])
                    writes[y]={'ADD':l+r,'ADDAD':l+8*r,'CMPEQ':int(l==r),'CMPGT':int(l>r),'CMPLT':int(l<r)}[op]
            if not nextword:break
        reg.update(writes)
        if branch:
            if branch[1]==p:raise AssertionError('loop')
            if branch[0]<=tick+step-1:p=branch[1];branch=None
        # Account for extra NOP cycles by decreasing the branch due tick.
        if branch:branch=(branch[0]-step+1,branch[1])
    raise AssertionError(('timeout',hex(p),reg,v))
for i,k in enumerate(keys):
    assert run(0x807d8534,0x807d856c,i,'B4')==mem[names+4*i]
    assert run(0x807dfc3c,0x807dfc80,i,'A4')==k
    assert run(0x807baea0,0x807baf74,k,'A17')==i
    assert run(0x807c7120,0x807c71e8,k,'A18')==i
for i in (-1,40,41):
    assert run(0x807d8534,0x807d856c,i,'B4')==mem[names]
    assert run(0x807dfc3c,0x807dfc80,i,'A4')==keys[0]
for k in (99,0x50544553):
    assert run(0x807baea0,0x807baf74,k,'A17')==k
    assert run(0x807c7120,0x807c71e8,k,'A18')==k
print('40 keys, 40 names, both incoming key methods and invalid inputs passed')
