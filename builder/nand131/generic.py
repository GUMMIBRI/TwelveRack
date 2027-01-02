"""Create the T13.1 distribution image from an already verified Six build."""
import hashlib
from pathlib import Path
import struct
import sys
import uuid
import zlib
from verify import verify, check, LAYOUT


def generic(source):
    identity = verify(source)
    marker = uuid.UUID("eeeeeeee-eeee-4eee-aeee-eeeeeeeeeeee")
    data = bytearray(Path(source).read_bytes())
    regions = [bytearray(), bytearray()]
    frames = []
    for i in range(0, len(data)-18, 1032):
        off, n, region = struct.unpack_from("<IHH", data, i)
        check(len(regions[region]) == off and n == 1024, "Frame order")
        regions[region].extend(data[i+8:i+1032])
        frames.append((i+8, region, off))
    arm, dsp = regions
    value = str(marker)
    arm[0x2f2f0:0x2f316] = (value[:19]+'\0'+value[19:]+'\0').encode()
    dsp[5332808:5332824] = marker.bytes
    struct.pack_into('<I', arm, 0x2f364, zlib.crc32(arm[:0x2f364]) ^ 0xffffffff)
    struct.pack_into('<I', dsp, 5332828, zlib.crc32(dsp[5326608:5332824], 0xffffffff) ^ 0xffffffff)
    check(hashlib.sha256(arm+dsp).hexdigest() == LAYOUT, "Unexpected layout")
    for pos, region, off in frames:
        data[pos:pos+1024] = regions[region][off:off+1024]
    # Distribution suffix. The original Twelve Rack Flasher 1.0 must reject
    # this file. Restore 0x0100 and recompute the CRC only after assigning an ID.
    struct.pack_into('<H', data, len(data)-10, 0x0110)
    struct.pack_into('<I', data, len(data)-4, zlib.crc32(data[:-4]) ^ 0xffffffff)
    check(zlib.crc32(data) == 0xffffffff, "DFU checksum")
    check(all(token not in data for token in [identity.bytes, identity.bytes_le,
          str(identity).encode(), str(identity)[:19].encode(), str(identity)[19:].encode()]), "Rack data")
    return data


if __name__ == '__main__':
    result = generic(sys.argv[1])
    check(result == generic(sys.argv[2]), "Inputs gave different generic firmware")
    check(verify(sys.argv[1]) != verify(sys.argv[2]), "Use independently prepared inputs")
    with Path(sys.argv[3]).open('xb') as output:
        output.write(result)
    print(hashlib.sha256(result).hexdigest(), len(result))
