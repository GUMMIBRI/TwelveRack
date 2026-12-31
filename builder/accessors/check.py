"""Disassemble the isolated modified instruction packets only. No firmware output."""
from pathlib import Path
import hashlib,json,re,sys,struct,tempfile,subprocess
import registration as r
folder=Path(__file__).resolve().parent
integ=folder.parent
sys.path.insert(0,str(integ))
from inspect_sections import s,f,ELFFile
assert hashlib.sha256(f).hexdigest()=='6aedddeb98615c3312174559c19d384252c625408461ef1ab4d8ef53f7489473'
base,text,_=s[9]
names,ids=0x80a0ff80,0x80a10040 # synthetic addresses across a 64 KiB boundary
case=sys.modules.get('native40_case')
if case is not None:
    names,ids=case.names,case.ids
expected=r.plan(names,ids)
new=r.apply(text,base,names,ids)
if case is not None:
    for pc in expected:
        k=pc-base
        assert case.text[k:k+4]==new[k:k+4]
assert {base+i for i in range(0,len(text),4) if new[i:i+4]!=text[i:i+4]}==set(expected)
for addr,(old,word) in expected.items():
    assert (old^word)&1==0
    bad=bytearray(text)
    bad[addr-base]^=1
    try: r.apply(bad,base,names,ids)
    except ValueError: pass
    else: raise AssertionError("stale instruction accepted")
for args in [(1,8),(8,8),(8,0xfffffffc)]:
    try:r.plan(*args)
    except ValueError:pass
    else: raise AssertionError("bad address accepted")
# verify virtual method pointers
vt=s[3][1]
for n,addr in [(5,0x807baea0),(27,0x807d8500),(33,0x807c7120),(35,0x807dfc20)]:
    assert struct.unpack_from('<I',vt,0x8080f4c8-s[3][0]+4*n)[0]==addr
    assert vt.count(struct.pack('<I',addr))==(2 if n==27 else 1)
# TI sees just the modified 32-byte fetch packets in a scratch object.
from inspect_sections import template, dis6x, cache
with template.open('rb') as fh:
    elf=ELFFile(fh)
    sh=elf.header.e_shoff+elf.get_section_index('.text')*elf.header.e_shentsize
buf=bytearray(template.read_bytes())
align=(len(buf)+63)&~63
packets=sorted({addr&~31 for addr in expected})
raw=b''.join(new[p-base:p-base+32] for p in packets)
struct.pack_into('<III',buf,sh+12,0x80000000,align,len(raw))
with tempfile.TemporaryDirectory(dir=cache) as d:
    temp=Path(d)/'packets.elf'
    temp.write_bytes(buf.ljust(align,b'\0')+raw)
    lines=subprocess.check_output([str(dis6x),'-q','-d',str(temp)]).decode().splitlines()
results={}
for line in lines:
    if not re.match('^8000[0-9a-f]{4} ',line):continue
    x=int(line[:8],16)-0x80000000
    addr=packets[x//32]+x%32
    if addr not in expected:continue
    old,word=expected[addr]
    assert int(line.split()[1],16)==word
    assert any(op in line for op in ('MVK.', 'MVKH.', 'NOP', 'MV.D1'))
    results[addr]=f'{old:08x} -> '+line[11:].strip()
assert set(results)==set(expected)
for hi,lo,addr in ((0x807baeb0,0x807baeac,ids),(0x807c7128,0x807c7124,ids),(0x807d8550,0x807d854c,names),(0x807dfc40,0x807dfc3c,ids)):
    assert ((expected[hi][1]>>7&65535)<<16)|(expected[lo][1]>>7&65535)==addr
for p in [0x807baeb8,0x807c7130,0x807d8540,0x807dfc48,0x807baee4,0x807baef0,0x807baefc,0x807baf48,0x807c715c,0x807c7164,0x807c7170,0x807c71bc]:
    assert '0x0028,' in results[p]
assert '0x0027,A8' in results[0x8071be34]
assert 'MV.D1' in results[0x807dfc6c] and 'A10,A3' in results[0x807dfc6c]
stock={int(x[:8],16):x for x in (cache/'one.listing').read_text().splitlines() if re.match(r'^[0-9a-f]{8} ',x)}
for addr in expected:
    p=addr
    while int(stock[p-4].split()[1],16)&1:p-=4
    units=set()
    while True:
        unit=re.search(r'\w+\.([LDMS][12])',results.get(p,stock[p]))
        if unit:
            assert unit[1] not in units,(p,units)
            units.add(unit[1])
        if not int(stock[p].split()[1],16)&1:break
        p+=4
print('\n'.join(f'{p:08x}  {v}' for p,v in results.items()))
if case is None:
    (cache/'instructions.txt').write_text('Synthetic table addresses only. Not an image layout.\n'+'\n'.join(f'{p:08x}  {v}' for p,v in results.items())+'\n')
