import struct,zlib
names=[b'800 50W Dry',b'800 TS Mod Dry',b'Tread Raw Dry']
ids=[2,0x42566256,0x5643686d]
def checksum(blob):return struct.pack('<I',~zlib.crc32(blob[12:])&0xffffffff)
def blocks(blob):
    assert blob[4:8]==bytes([4])*4 and blob[8:12]==checksum(blob)
    i=40;groups=[]
    while i<len(blob):
        size=int.from_bytes(blob[i+2:i+4],'big')
        assert size%8==0 and i+4+size<=len(blob)
        keys={bytes(blob[j:j+4]):j+4 for j in range(i+4,i+4+size,8)}
        assert len(keys)*8==size
        groups.append(keys)
        i+=4+size
    assert i==len(blob) and len(groups)==11 and b'RVol' in groups[0]
    assert sum(b'sldJ' in g for g in groups)==1
    assert sum(b'bypa' in g for g in groups)==9
    return groups
def dry(original,index):
    buf=bytearray(original)
    groups=blocks(buf)
    def put(key,n):
        offset=g[key]
        struct.pack_into('>I',buf,offset,n)
    for g in groups[1:]:
        if b'bypa' in g:
            put(b'bypa',1)
        else:
            assert b'sld6' in g
            put(b'sldJ',1)
            put(b'sld5',0)
            put(b'TrOn',0)
            if index<3:
                put(b'sld6',ids[index])
                buf[12:40]=names[index].ljust(28,b'\0')
    buf[8:12]=checksum(buf)
    for g in blocks(buf)[1:]:
        def value(key):return struct.unpack_from('>I',buf,g[key])[0]
        if b'bypa' in g:assert value(b'bypa')==1
        else:
            assert value(b'sldJ')==1 and value(b'sld5')==value(b'TrOn')==0
            if index<3:assert value(b'sld6')==ids[index]
    assert len(buf)==len(original)
    return bytes(buf)
