import hashlib, pathlib, struct, sys, zlib
if not __debug__:
    raise SystemExit("Run without -O")
data = pathlib.Path(sys.argv[1]).read_bytes()
sha = lambda buf: hashlib.sha256(buf).hexdigest()
u32 = lambda buf, pos: struct.unpack_from("<I", buf, pos)[0]
tag = {
    "383efad898db706416b5ca76a446740b3df181e0078e9837f981a38216ead747": "T8",
    "fae3ae90461e956759227681057cdf465ec1cac9d201d56dec6bcd154ae58908": "T7",
    "8d2aa672c46db00882cab3f93b78dd5220352ea3fc7ff5c8e76286ec185a3068": "T6",
    "e5ab3be251c02f3aae12a3dae9e125b86b967ba2550864bced0955ec1f9a02c8": "T5",
    "6aedddeb98615c3312174559c19d384252c625408461ef1ab4d8ef53f7489473": "stock",
    "f6ce134f9d5919a6924617e63736720c944212bf9e0c2f3297aa215faa240bed": "T1",
    "7b34e27c135fe217b095402403bdd6336e8e06e6589123d99ad1382cfce0acc8": "T2",
    "3eae8d735d9391281ed7d60cb153e5c50b682cea017bc6f82b8a6e9ad2f82502": "T3",
    "f599b451ab07e2a53efdef4d2c361c887da602780a7c9ad9a52386c9487237bf": "T4",
}.get(sha(data))
print(tag, sha(data))
if not tag:
    raise SystemExit("Unrecognized build. Offsets not applied.")
assert len(data) == 5515026
assert struct.unpack_from("<5H3sB", data, len(data)-18) == (
    0xb811, 0x2001, 0xb011, 0x0dba, 0x0100, b"UFD", 18)
assert zlib.crc32(data) == 0xffffffff
a, b = bytearray(), bytearray()
for pos in range(0, len(data)-18, 1032):
    offset, size, region = struct.unpack_from("<IHH", data, pos)
    assert region in (0, 1) and size == 1024
    target = (a, b)[region]
    assert offset == len(target)
    target.extend(data[pos+8:pos+1032])
assert (len(a), len(b)) == (189440, 5282816)
n = u32(a, 8)
assert 12 <= n <= len(a) and not any(a[n:])
assert zlib.crc32(a[:n]) == 0xffffffff
assert b[:8] == bytes(4) + b"\x03YSX"
s, p = [], 8
while b[p:p+4] == b"\x01YSX":
    addr, size = struct.unpack_from("<II", b, p+4)
    end = p+12+size
    marker, crc, delta = struct.unpack_from("<4sIi", b, end)
    assert marker == b"\x02YSX" and delta == -size-24
    assert crc == (zlib.crc32(b[p+4:end], 0xffffffff) ^ 0xffffffff)
    s.append((addr, b[p+12:end]))
    p = end+12
assert len(s) == 14 and b[p:p+4] == b"\x06YSX" and not any(b[p+8:])
count = a[0x6b9a]
assert count == (33 if tag == "stock" else 40)
tables = {u32(a, i)-0x48000 for i in (0x506c,0x59a4,0x5f58,0x6f14)}
assert len(tables) == 1
table = tables.pop()
for i in range(count):
    start = u32(a, table+4*i)-0x48000
    assert 0 <= start < n
    print(i+1, a[start:a.index(0,start)].decode("ascii"))
if tag != "stock":
    mem = {}
    for j in range(288,320):
        k = 4104*j
        length, addr = struct.unpack_from("<II", s[10][1], k)
        assert length == 4096
        mem[addr] = s[10][1][k+8:k+4104]
    body = b"".join(mem[0x8013ace0+j*4096] for j in range(13))
    rows = [body[i*1304:(i+1)*1304] for i in range(40)]
    assert len(set(rows)) == {"T1":36, "T2":37, "T3":37, "T4":38, "T5":40,"T6":40,"T7":40,"T8":40}[tag]
    front=tag in ("T5","T6","T7")
    modern=front or tag=="T8"
    if modern:
        added=rows[:7] if front else rows[33:]
        assert sha(added[6])=="d55a51a13b951619f8ddc963f831b8dea5449a95ff297467d0b231b7844f633b"
        assert sha(added[3])=="9aa7bb84b1a9ec4fd5ac3065d7c552cf9ebc3b9ffeb09863b918dd664a6f5e21"
        assert u32(added[1],43*4)==u32(added[1],49*4)
        for i,(r,w) in enumerate(((1,37),(1,43),(2,37),(2,43))):
            if tag in ("T6","T7","T8") and (r,w)==(2,43):
                assert u32(added[r],w*4)==u32(rows[22],w*4)==0x80226d7c
                continue
            obj=u32(added[r],w*4)
            assert obj==0x80147ca0+8*i
            vt,ptr=struct.unpack_from("<II",body,obj-0x8013ace0)
            assert vt==0x808116f0 and ptr==(0x80136ce0,0x8014bce0)[i//2]+4*(i%2)
            assert u32(added[r],(w-1)*4)==2048
    else:
        assert rows[38:40] == [rows[19],rows[22]]
    if tag == "T4":
        assert sha(rows[37])=="d55a51a13b951619f8ddc963f831b8dea5449a95ff297467d0b231b7844f633b"
        assert struct.unpack_from("<II",rows[37],26*4)==(0x8029cae0,0x8029cad8)
        assert rows[37]!=rows[15]
    elif not modern:
        assert rows[37]==rows[16]
    custom_slots = set(range(7) if front else range(33,40) if modern else (0,34,35,36,37,38,39))
    keys = []
    for i in range(40):
        key, index = struct.unpack_from("<II", body, 52320+i*8)
        assert index == i
        keys.append(key)
        if i >= 33:
            assert key.to_bytes(4,"big") == ("R4%02d" % (i+1)).encode()
        if i in custom_slots:
            dsp = u32(body, 52160+i*4)-0x8013ace0
            panel = u32(a, table+i*4)-0x48000
            assert 52640 <= dsp < len(body)
            assert body[dsp:body.index(b"\n",dsp)] == a[panel:a.index(0,panel)]
    assert len(set(keys)) == 40
    pv=3 if front else 36
    print(pv+1,"record SHA-256",sha(rows[pv]))
    if tag in ("T2", "T3", "T4","T5","T6","T7","T8"):
        assert rows[pv] != rows[22]
        hashes = [
            "8172ddc6f0f4c6a4fe0b6aa054dd5a000807833740b3dc2d34950d5a403467e0",
            "6502f4d393f11b3e8974368d7b1d7984a0dd2e11b39152e661be267a84517c01",
            "70cbce0484e7f66131a30ecb2f0504e66e302279c05a6e73556c6e388d71230e",
            "affd2c30f69b0a160624d18eb4f3c915d335b1018accd8b0a84371d4de7fa3e1",
        ]
        for i, w in enumerate((31,37,43,49)):
            obj = u32(rows[pv], w*4)
            assert obj == 0x80147cc0+8*i
            vt, ptr = struct.unpack_from("<II", body, obj-0x8013ace0)
            assert vt == 0x808116f0
            assert u32(rows[pv], (w-1)*4) == 2048
            if tag == "T2":
                lut = b"".join(mem[ptr+k*4096] for k in range(4))
                assert sha(lut) == hashes[i]
            else:
                base = (0x80134ce0,0x8014cce0)[i//2]
                if modern:base=(0x80132ce0,0x80147ce0)[i//2]
                assert ptr == base + 4*(i%2)
                pair = b"".join(mem[base+k*4096] for k in range(4))
                lut = b"".join(pair[j:j+4] for j in range(4*(i%2),16384,8))
                assert len(lut) == 8192
            print("Stage",i+1,hex(ptr),sha(lut))
if tag=="T8":
    assert all(a[i]==40 for i in (0x8f22,0x992c,0xb33a,0xb4a4,0xc900,0xc914,0xc95a,0xc96c,0xc9c8,0xa86e,0xadd2,0xb4b8))
    assert a[table:table+132]==a[0x205c4:0x20648]
    for addr,size,offset in [(0x806f9cac,264,52320),(0x806fd2f8,132,52160)]:
        start=addr-s[8][0]
        assert s[8][1][start:start+size]==body[offset:offset+size]
    print('T8 original 33 amp IDs and panel and DSP name pointers passed')
if tag in ("T6","T7"):
    assert all(a[i]==40 for i in (0x8f22,0x992c,0xb33a,0xb4a4,0xc900,0xc914,0xc95a,0xc96c,0xc9c8,0xa86e,0xadd2,0xb4b8))
    # Independent search of the two embedded factory banks.
    for number in (1,2,3,4,5,6,7,23):
        address = u32(a,table+4*(number-1))-0x48000
        header=(b'%02d '%number + a[address:a.index(0,address)]).ljust(28,b'\0')
        assert b.count(header)==2
        pos=-1
        for copy in range(2):
            pos=b.index(header,pos+1)
            rig=b[pos-12:pos-8+4*u32(b,pos-12)]
            assert u32(rig,8)==(~zlib.crc32(rig[12:])&0xffffffff)
            for field,value in [(b'sld6',keys[number-1]),(b'sldJ',0),(b'sldK',5),(b'sldL',1),(b'sldM',1),(b'sldN',0x80000000)]:
                assert field+struct.pack('>I',value) in rig
    print(tag, 'controller counts and cabinet settings in both factory banks passed')
print("Readback passed", tag)
