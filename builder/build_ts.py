import struct,zlib
def crc(data):
    # Section format uses reflected CRC-32, initial and final values zero.
    return zlib.crc32(data,0xffffffff)^0xffffffff

def sections(data):
    assert data[:8]==b'\0\0\0\0\x03YSX'
    s=8
    parts=[]
    while data[s:s+4]==b'\x01YSX':
        addr,length=struct.unpack_from('<II',data,s+4)
        stop=s+12+length
        tag,check,back=struct.unpack_from('<4sIi',data,stop)
        assert tag==b'\x02YSX' and back==-24-length
        assert crc(data[s+4:stop])==check
        parts.append((s,stop,addr))
        s=stop+12
    assert data[s:s+4]==b'\x06YSX' and not any(data[s+8:])
    return parts
