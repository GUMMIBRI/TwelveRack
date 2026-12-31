"""T6 panel. Separate the 40 visible amp indices from the 33 stock control profiles."""
import struct
import panel
from build import a,le,at

# Readback, knob and selection feedback, then write. The adjacent cab uses 15.
COUNTS={0x8f22:(0x8f28,0x7bbe),0x992c:(0x992e,0x7bbe),
        0xb33a:(0xb33e,0x7bbe),0xb4a4:(0xb4a6,0x7bbe),
        0xc900:(0xc902,0x7bbe),0xc914:(0xc916,0x7c4c),
        0xc95a:(0xc95c,0x7bfa),0xc96c:(0xc970,0x7c4c),
        0xc9c8:(0xc9ca,0x7bf8)}
# The byte at +0x247 uses 33 as an unset value. Move it past the last valid choice.
SENTINELS={0xa86e:0x20,0xadd2:0x20,0xb4b8:0x29}
PROFILE=bytes([14,22,22,22,14,19,15,*range(7,33),*range(7)])
CAB=bytes([14]*7+list(range(7,33))+list(range(7)))
DISPATCH=0x1a7b4
SWITCHES={0x11db4:27,0x12110:27,0x1295c:30,0x126ec:33}

def words(*values):return struct.pack('<%dH'%len(values),*values)
def bl(pc,target):
    delta=target-pc-4
    assert delta%2==0 and -(1<<22)<=delta<(1<<22)
    return words(0xf000|((delta>>12)&2047),0xf800|((delta>>1)&2047))

def extend(original):
    size=panel.check_frame(original)
    assert original[0x6b9a]==40 and len(PROFILE)==len(CAB)==40
    assert original[DISPATCH:DISPATCH+28].hex()=='7847c04601c05ee50c0053e10330de370c30de2783c08ee01cff2fe1'
    buf=bytearray(original)
    for pos,(call,fn) in COUNTS.items():
        assert buf[pos:pos+2]==words(0x2121) and buf[call:call+4]==bl(call,fn)
        buf[pos]=40
    for pos,reg in SENTINELS.items():
        assert buf[pos:pos+2]==bytes([33,reg])
        buf[pos]=40
    end=size-4
    def append(data):
        nonlocal end
        start=end
        end+=len(data)
        assert end%4==0 and end+4<=len(buf)
        buf[start:end]=data
        return start
    def remap(mapping):
        # Save r0. Map valid r3, preserve the original LR (inline jump table).
        # Tail call the stock Thumb/ARM dispatcher through ip. Its bounds
        # check still chooses the original default for out-of-range indices.
        return append(words(0xb401,0x2b28,0xd201,0xa004,0x5cc3,0x4802,
                            0x4684,0xbc01,0x4760,0x46c0)+le(panel.BASE+DISPATCH+1)+mapping)
    controls=remap(PROFILE)
    cabs=remap(CAB)
    for pos,n in SWITCHES.items():
        assert buf[pos:pos+4]==bl(pos,DISPATCH) and buf[pos+4]==n
        buf[pos:pos+4]=bl(pos,cabs if pos==0x126ec else controls)
    # Control labels. Only the amp branch, after the caller saved LR.
    assert buf[0x110da:0x110e2].hex()=='2900230028001c39'
    names=append(words(0x2b28,0xd201,0xa002,0x5cc3,0x0018,0x0019,0x0023,0x4770)+PROFILE)
    buf[0x110da:0x110e0]=words(0x002b)+bl(0x110dc,names)
    # Amp-specific switch options. Preserve the cmp flags for the following beq.
    assert buf[0x12850:0x12858].hex()=='4d480e2d807b07d0'
    assert at(a,0x12988)==0x7fd00a24
    options=append(words(0x4804,0x7b80,0x2828,0xd203,0xb402,0xa103,0x5c08,
                         0xbc02,0x2d0e,0x4770)+le(at(a,0x12988))+PROFILE)
    buf[0x12850:0x12856]=bl(0x12850,options)+words(0x46c0)
    # The stock indicator divides by N-1 whereas the input divides by N.
    # Use interior points of the actual 40 bins for amp feedback only.
    levels=bytes([0]+[(128*i+64)//40 for i in range(1,39)]+[127])
    feedback=append(words(0x2828,0xd202,0xa102,0x5c08,0x4770,0x2000,
                          0x4770,0x46c0)+levels)
    for pc in (0xc916,0xc970):
        buf[pc:pc+4]=bl(pc,feedback)
    buf[8:12]=le(end+4)
    buf[end:end+4]=le(panel.crc(buf[:end]))
    assert panel.check_frame(buf)==end+4
    return bytes(buf)
