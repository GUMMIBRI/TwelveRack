import hashlib,struct,zlib
from itertools import permutations

BASE=0x48000
TABLE=0x205c4
LIMIT=TABLE+33*4
ARM_SHA='7792179b5df59bbf7e34d472a6746d274bb86966c4f03c73b29110bf6066ca91'
REFS={0x4e68:0x506c,0x569c:0x59a4,0x5d16:0x5f58,0x6ba8:0x6f14}
# Correspondence with Rack Red test/Checks.json, indices start at zero.
HR3={2:'800 50W',4:'800 TS Mod',6:'Tread Raw'}
EXTRA=('800 TS Mod','800 50W','Tread Raw','5150 II Lead','PBall II Hi','Uber','VH4 Ch 4')
def require(ok,reason):
    if not ok:raise ValueError(reason)
def word(b,p):return struct.unpack_from('<I',b,p)[0]
def crc(b):return zlib.crc32(b)^0xffffffff
def check_frame(b):
    require(len(b)>=256 and b[:8]==bytes.fromhex('ba 0d 11 b0 01 00 ec 00'),'controller header')
    n=word(b,8)
    require(256<n<=len(b) and n%4==0 and len(b)==((n+1023)//1024)*1024 and not any(b[n:]),'declared length or padding')
    require(word(b,n-4)==crc(b[:n-4]) and zlib.crc32(b[:n])==0xffffffff,'controller CRC')
    return n
def names(b,count=33):
    result=[]
    for i in range(count):
        pos=word(b,TABLE+i*4)-BASE
        require(LIMIT<=pos<word(b,8)-4,'pointer')
        result.append(b[pos:b.index(0,pos)].decode('ascii'))
    return result
def references(b):
    require(b[0x6b98:0x6b9e]==bytes.fromhex('6f 79 21 2f 04 d3'),'amp bounds')
    require(b[0x6bae:0x6bb4]==bytes.fromhex('6f 79 0f 2f 04 d3'),'cab bounds')
    for ins,lit in REFS.items():
        code=struct.unpack_from('<H',b,ins)[0]
        require(code>>8==0x49 and ((ins+4)&~3)+4*(code&255)==lit and word(b,lit)==TABLE+BASE,'literal load')
    require(word(b,0x6f18)==LIMIT+BASE,'cab pointer')
    require(b.count(struct.pack('<I',TABLE+BASE))==4,'additional table references')
def stock(b):
    n=check_frame(b)
    require(n==0x2e030 and hashlib.sha256(b).hexdigest()==ARM_SHA,'requires stock 2.0.1 ARM region')
    references(b)
    return n
