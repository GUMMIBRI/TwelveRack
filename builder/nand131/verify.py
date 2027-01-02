"""Verify a local T13.1 NAND image without printing its private rack ID."""
from pathlib import Path
import argparse
import hashlib
import struct
import uuid
import zlib

LAYOUT = "7a194ba147f20c2da6876d031a7df0271751bec22d79b023af01be37f9efbacc"


def check(ok, message):
    if not ok:
        raise ValueError(message)


def verify(path):
    data = Path(path).read_bytes()
    check(len(data) == 5649186 and zlib.crc32(data) == 0xffffffff, "Bad size or DFU CRC")
    check(struct.unpack("<5H3sB", data[-18:-4]) == (0xb811, 0x2002, 0xb011, 0xdba, 256, b'UFD', 18), "Target")
    arm, dsp = bytearray(), bytearray()
    for i in range(0, len(data)-18, 1032):
        off, count, k = struct.unpack_from("<IHH", data, i)
        check(k < 2 and count == 1024, "Record")
        buf = (arm, dsp)[k]
        check(len(buf) == off, "Ordering")
        buf.extend(data[i+8:i+1032])
    check(len(arm) == 193536 and len(dsp) == 5411840, "Regions")
    check(zlib.crc32(arm[:0x2f368]) == 0xffffffff, "Panel CRC")
    pos = 8
    for _ in range(33):
        n, = struct.unpack_from("<I", dsp, pos+8)
        end = pos + 12 + n
        check(zlib.crc32(dsp[pos+4:end]+dsp[end+4:end+8], 0xffffffff) == 0xffffffff, "DSP CRC")
        pos = end + 12
    identity = uuid.UUID(bytes=bytes(dsp[5332808:5332824]))
    def label(u):
        return (str(u)[:19]+'\0'+str(u)[19:]+'\0').encode()
    marker = uuid.UUID("eeeeeeee-eeee-4eee-aeee-eeeeeeeeeeee")
    check(identity.version == 4 and identity != marker and arm[0x2f2f0:0x2f316] == label(identity), "Rack ID")
    arm[0x2f2f0:0x2f316] = label(marker)
    dsp[5332808:5332824] = marker.bytes
    struct.pack_into("<I", arm, 0x2f364, zlib.crc32(arm[:0x2f364]) ^ 0xffffffff)
    struct.pack_into("<I", dsp, 5332828, zlib.crc32(dsp[5326608:5332824], 0xffffffff) ^ 0xffffffff)
    check(hashlib.sha256(arm+dsp).hexdigest() == LAYOUT, "Not the tested T13.1 layout")
    return identity


if __name__ == "__main__":
    parser = argparse.ArgumentParser()
    parser.add_argument("image", nargs="+")
    args = parser.parse_args()
    ids = [verify(p) for p in args.image]
    check(len(set(ids)) == len(ids), "Duplicate rack ID")
    print("Verified", len(ids), "unique T13.1 NAND image(s), 33 DSP sections each.")
