import struct,binascii
def split(file):
    assert len(file)%1032==18 and file[-8:-4]==b'UFD\x12'
    assert (binascii.crc32(file[:-4]) ^ int.from_bytes(file[-4:],'little'))==0xffffffff
    regions=[bytearray(),bytearray()]
    for start in range(0,len(file)-18,1032):
        addr,n,region=struct.unpack_from('<IHH',file,start)
        assert region<=1 and addr==len(regions[region]) and n==1024
        regions[region].extend(file[start+8:start+1032])
    return [bytes(x) for x in regions]
