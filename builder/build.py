"""Build experimental native amp images from local 2.0.1 and 2.7 inputs. No USB."""
from curves import *
from inspect_sections import a,b,f,parts,cut,t,sha
import panel
from accessors import registration
import factory
from audit_ts import split
from build_ts import sections,crc
import json,csv,zlib
OUT=cache
stock=ci(s)
def le(i):return struct.pack('<I',int(i))
def at(buf,i):return struct.unpack_from('<I',buf,i)[0]
assert __debug__ and sha(f)=='6aedddeb98615c3312174559c19d384252c625408461ef1ab4d8ef53f7489473'
# Allocate centered across the two mic columns of 1x15 OpenBack to keep both usable.
FIRST=297
ADDR=stock[FIRST][0]
NAMES=ADDR+40*1304
IDS=NAMES+160
OLD_NAMES=0x806fd2f8-s[8][0]
OLD_IDS=0x806f9cac-s[8][0]
PREV=list(struct.iter_unpack('<II',s[8][1][OLD_IDS:OLD_IDS+33*8]))
assert [j for k,j in PREV]==list(range(33))
KEYS=[k for k,j in PREV]+[int.from_bytes(('R4%02d'%j).encode(),'big') for j in range(34,41)]
assert len(set(KEYS))==40
TEST={0:'800 TS Mod',34:'800 50W',35:'Tread Raw',36:'M-2 A/B',37:'SL OD A/B',38:'Tread M A/B',39:'RB Red A/B'}
CONTROL={36:15,37:16,38:19,39:22}
DONORS={0:37,34:39,35:40}
def models():
    live,ptr,u,refs=load()
    app=source('Pedalboard')
    pairs=set((int(x),int(y)) for x,y in zip(ptr[:33].flat,live[:,IDX].flat))
    mp=dict(pairs)
    assert len(mp)==len(pairs)==len(set(mp.values()))==32
    # HR Raw's first two stages use an object absent from the 33 original rows.
    # ARM object -> 4096-float response -> identical rack response -> TI object.
    md=capstone.Cs(capstone.CS_ARCH_ARM,capstone.CS_MODE_ARM)
    arm=[(i.mnemonic,i.op_str) for i in md.disasm(app[0x762bc-32768:0x762d4-32768],0x762bc)]
    assert arm==[('movw','r2, #0xb908'),('movt','r2, #0x340'),('movw','r1, #0x5000'),('movt','r1, #0x336'),('str','r3, [r2]'),('str','r1, [r2, #4]')]
    curve=app[0x335c000:0x3360000]
    assert [p for p,z in stock if z==curve]==[0x80232d9c]
    assert at(dict(stock)[0x1003d324],0)==0x80232d94
    for line in (cache/'one.listing').read_text().splitlines():
        if '80740f28'<=line[:8]<'80740f70' or '80713e68'<=line[:8]<'80716a40':
            assert int(line.split()[1],16)==at(s[9][1],int(line[:8],16)-s[9][0])
    mp[0x340b908]=0x80232d94
    out=np.vstack((live,live[0],live[14],live[19],live[list(CONTROL.values())]))
    for dest,n in DONORS.items():
        row=out[dest]
        row[:]=u[n]
        row[REFS]=[refs[x] for x in u[n,REFS]]
        row[IDX]=[mp[x] for x in ptr[n]]
        assert row[0] in live[:,0] and row[18] in live[:,18]
        assert not row[54] and not row[60] and row[[i-1 for i in IDX]].sum()==12288
    assert len({r.tobytes() for r in out})==36
    return out,live
def arm():
    size=panel.stock(a)
    buf=bytearray(a)
    begin=size-4
    labels=panel.names(a)
    pointers=[at(a,panel.TABLE+4*i) for i in range(33)]
    pointers+=pointers[:1]+[0]*6
    labels+=labels[:1]+['']*6
    end=begin+160
    for j,name in TEST.items():
        labels[j]=name
        pointers[j]=panel.BASE+end
        buf[end:end+len(name)+1]=name.encode()+b'\0'
        end+=len(name)+1
    end=(end+3)&~3
    assert end+4<=len(a)
    buf[begin:begin+160]=struct.pack('<40I',*pointers)
    for k in panel.REFS.values():buf[k:k+4]=le(begin+panel.BASE)
    buf[0x6b9a]=40
    buf[8:12]=le(end+4)
    buf[end:end+4]=le(panel.crc(buf[:end]))
    assert panel.check_frame(buf)==end+4
    assert panel.names(buf,48)==panel.names(a,48)
    assert buf[0x6bb0]==15
    assert buf[0x6b9a:0x6b9e]==bytes.fromhex('282f04d3')
    for k in panel.REFS.values():
        for i,label in enumerate(labels):
            pos=at(buf,at(buf,k)-panel.BASE+4*i)-panel.BASE
            assert buf[pos:buf.index(0,pos)].decode()==label
    return bytes(buf),labels
def arena(rows,shorts=None):
    blob=bytearray(rows.tobytes())
    assert len(blob)==NAMES-ADDR
    names=list(struct.unpack_from('<33I',s[8][1],OLD_NAMES))
    names+=names[:1]+[0]*6
    strings=bytearray()
    for i,label in TEST.items():
        names[i]=IDS+320+len(strings)
        short=(shorts or {}).get(i) or {0:'TS8',34:'50W',35:'Raw',36:'M2B',37:'SLB',38:'TMB',39:'RBB'}[i]
        strings+=(label+'\n'+short+'\0').encode()
    blob+=struct.pack('<40I',*names)
    assert len(blob)==IDS-ADDR
    blob+=b''.join(le(k)+le(i) for i,k in enumerate(KEYS))+strings
    assert len(blob)<=13*4096
    return bytes(blob).ljust(13*4096,b'\0')
def remap(raw,blob,extra=None):
    assert len(blob)==13*4096
    payload={FIRST+i:blob[i*4096:i*4096+4096] for i in range(13)}
    assert not set(payload).intersection(extra or {})
    payload.update(extra or {})
    pages={stock[i][0] for i in payload}
    for i,chunk in payload.items():
        assert 288<=i<320 and len(chunk)==4096
        p,z=stock[i]
        off=s[10][2]+i*4104+8
        assert p==ADDR+(i-FIRST)*4096 and b[off-8:off]==le(4096)+le(p) and b[off:off+4096]==z
        assert b.count(le(p))==3
        raw[off:off+4096]=chunk
    orig=dict(stock)
    changes={}
    for view in (0x806d4598,0x806d5858):
        offset=s[8][2]+view-s[8][0]+3*320
        for col in (0,1):
            arr=[offset+16*i+4*col for i in range(16)]
            refs=[at(b,o) for o in arr]
            viable=[v for v in refs if v not in pages]
            assert len(viable)>=(1 if extra else 8)
            def ir(k):return np.frombuffer(orig[k],'<f4').astype('float64')
            for i,(off,k) in enumerate(zip(arr,refs)):
                if k in pages:
                    choice=min(viable,key=lambda v:np.linalg.norm(ir(k)-ir(v)))
                    raw[off:off+4]=le(choice)
                    changes[f'position {i+1} column {col+1}']=refs.index(choice)+1
    assert len(changes)==len(pages)
    return changes
PAIRS=[
(0x216a8,0x216ac,1272),(0x2174c,0x2175c,0),(0x21800,0x21804,0),
(0x2185c,0x21878,0),(0x218b8,0x218c0,0),(0x28b94,0x28b98,0),
(0x591c8,0x591f0,0),(0x59350,0x5935c,0),(0x5bbf4,0x5bc00,0),
(0x5be08,0x5be1c,0),(0x6ee7c,0x6eeac,80),(0x6ef34,0x6ef38,80),
(0x7f068,0x7f070,0),(0x7f080,0x7f090,736),(0xac770,0xac780,0),
(0xb0adc,0xb0aec,0),(0xb1210,0xb123c,1064),(0xc0d98,0xc0d9c,0)]
def relocate(raw):
    p,txt,k=s[9]
    z=bytearray(registration.apply(txt,p,NAMES,IDS))
    for lo,hi,d in PAIRS:
        for pc,shift in [(lo,0),(hi,16)]:
            i=pc+0x80700000-p
            w=at(z,i)
            assert w&0x7c==(0x68 if shift else 0x28)
            assert w>>7&65535==(BANK+d)>>shift&65535
            z[i:i+4]=le((w&~(65535<<7))|((((ADDR+d)>>shift)&65535)<<7))
    assert sum(z[i:i+4]!=txt[i:i+4] for i in range(0,len(txt),4))==60
    raw[k:k+len(z)]=z
def rigs(raw,labels,positions=(0,33,34,35,36,37,38,39)):
    assert len(positions)==len(set(positions))==8 and all(0<=i<40 for i in positions)
    both=[]
    for seg,tab,shift in [(s,0x802bb744,0),(t,0x8034550c,s[8][2]+4)]:
        data=[]
        for i,x in enumerate(struct.unpack('<104I',dict(ci(seg))[tab])):
            off=shift+seg[8][2]+x-seg[8][0]
            n=4+4*at(b,off)
            z=b[off:off+n]
            if i<8:
                slot=positions[i]
                z=bytearray(factory.dry(z,8))
                z[12:40]=(f'{slot+1:02d} '+labels[slot]).encode().ljust(28,b'\0')
                group=next(g for g in factory.blocks(bytes(b[off:off+n])) if b'sld6' in g)
                struct.pack_into('>I',z,group[b'sld6'],KEYS[slot])
                z[8:12]=factory.checksum(z)
                assert len(z)==n
                raw[off:off+n]=z
            factory.blocks(z)
            data.append(bytes(z))
        both.append(data)
    assert both[0]==both[1]
def frame(raw,controller):
    for start,stop,p in sections(b):
        raw[stop+4:stop+8]=le(crc(raw[start+4:stop]))
    assert sections(raw)==sections(b)
    buf=bytearray(f)
    for i in range(0,len(f)-18,1032):
        addr,n,k=struct.unpack_from('<IHH',f,i)
        buf[i+8:i+1032]=[controller,raw][k][addr:addr+n]
    buf[-4:]=le(panel.crc(buf[:-4]))
    assert split(buf)==[controller,bytes(raw)] and len(buf)==len(f)
    return bytes(buf)
def make():
    rows,live=models()
    controller,labels=arm()
    raw=bytearray(b)
    packed=arena(rows)
    changes=remap(raw,packed)
    # Keep the fixed-size constructor's old first name consistent too.
    off=s[8][2]+OLD_NAMES
    raw[off:off+4]=packed[NAMES-ADDR:NAMES-ADDR+4]
    relocate(raw)
    rigs(raw,labels)
    return frame(raw,controller),labels,changes
if __name__=='__main__':
    image,labels,changes=make()
    print(sha(image),labels,changes)
