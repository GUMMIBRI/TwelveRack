from pathlib import Path
import hashlib,os,struct,sys,subprocess,tempfile
import numpy as np
from elftools.elf.elffile import ELFFile
from audit_ts import split
if not __debug__:raise RuntimeError('Run without -O')
here=Path(__file__).resolve().parent
cache=here.parent/'out'
cache.mkdir(exist_ok=True)
stock_path=Path(os.environ.get('RACK_STOCK',here.parent/'inputs/stock.dfu')).resolve()
donor_path=Path(os.environ.get('RACK_DONOR',here.parent/'inputs/Pedalboard.arm')).resolve()
bindir=Path(os.environ.get('TI_C6000','C:/c6000_7.4.24')).resolve()/'bin'
dis6x=bindir/'dis6x.exe'
template=cache/'stub.obj'
def sha(buf):return hashlib.sha256(buf).hexdigest()
f=stock_path.read_bytes()
if sha(f)!='6aedddeb98615c3312174559c19d384252c625408461ef1ab4d8ef53f7489473':
    raise ValueError('Expected stock Eleven Rack 2.0.1')
a,b=split(f)
def parts(b,inner=False):
 j=0 if inner else 8
 seg=[]
 while b[j:j+4]==b'\x01YSX':
  _,p,n=struct.unpack_from('<III',b,j)
  seg.append((p,b[j+12:j+12+n],j+12))
  j+=12+n+(0 if inner else 12)
 assert b[j:j+4]==b'\x06YSX'
 return seg,j+8

s,_=parts(b)
t,cut=parts(s[8][1][4:],True)
def ci(seg):
 data=seg[10][1];i=0;out=[]
 while i+8<=len(data):
  n,p=struct.unpack_from('<II',data,i)
  assert n and i+n+8<=len(data)
  out.append((p,data[i+8:i+n+8]))
  i+=8+(n+7)//8*8
 return out

def prepare():
    (cache/'stub.c').write_text('int rack_stub(int a){return a+1;}\n')
    subprocess.run([str(bindir/'cl6x.exe'),'-mv6700+','--abi=eabi','--compile_only','stub.c'],cwd=cache,check=True)
    with template.open('rb') as file:
        elf=ELFFile(file)
        sh=elf.header.e_shoff+elf.header.e_shentsize*elf.get_section_index('.text')
        assert elf.header.e_shentsize==40
    buf=bytearray(template.read_bytes())
    addr,z,_=s[9]
    align=(len(buf)+63)&~63
    struct.pack_into('<III',buf,sh+12,addr,align,len(z))
    path=cache/'dsp1.obj'
    path.write_bytes(buf.ljust(align,b'\0')+z)
    listing=subprocess.check_output([str(dis6x),'-q','-d',str(path)])
    assert b'80713e68' in listing and b'80740f28' in listing
    (cache/'one.listing').write_bytes(listing)
if __name__=='__main__':prepare()
