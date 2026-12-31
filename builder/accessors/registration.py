"""Offline DSP1 Amp Type accessor plan for Eleven Rack 2.0.1. No I/O.
Names: 40 LE pointers. IDs: 40 LE (key, zero-based row) pairs.
Existing fixed-size construction arrays MUST remain at 33.
"""
import struct

def mvk(reg, value, *, high=False, side=1, pred=0, parallel=0):
    return (pred<<28)|(reg<<23)|((value & 65535)<<7)|0x28|(0x40 if high else 0)|((side-1)<<1)|parallel

def plan(names_address, ids_address):
    for addr,length in [(names_address,160),(ids_address,320)]:
        if not 0 < addr <= 0x100000000-length or addr % 4:
            raise ValueError("Address must be aligned and in the 32-bit address space")
    if names_address+160>ids_address and ids_address+320>names_address:
        raise ValueError("Names and IDs overlap")
    # Set max=39 on sld6. Route the amp-specific label accessor to
    # immutable pointers instead of the embedded array at this+96.
    edits={
        0x8071be34:(0x04001029,mvk(8,39,parallel=1)),
        0x807d8540:(0x92940264,mvk(5,40,pred=9)),
        0x807d854c:(0x01b00058,mvk(3,names_address)),
        0x807d8550:(0x018d9ec0,mvk(3,names_address>>16,high=True)),
        # Index -> sld6 key. A10 is saved at 0x807dfc30, restored
        # at 0x807dfc70. A3 retains the static base across this restore.
        0x807dfc3c:(0x0180f828,mvk(10,ids_address)),
        0x807dfc40:(0x01a861e1,mvk(10,ids_address>>16,high=True,parallel=1)),
        0x807dfc48:(0x918c0264,mvk(3,40,pred=9)),
        0x807dfc6c:(0x01abbec0,0x01a80940), # MV.D1 A10,A3 alongside ZERO.L1
    }
    # Key -> index. Replace the object-relative count load, key base
    # and sentinel in both sibling methods. Keep branch delays intact.
    for start,oldbase,checks,tail in (
        (0x807baeac,0x082bbec0,(0x807baee4,0x807baef0,0x807baefc),0x807baf48),
        (0x807c7124,0x0847bec0,(0x807c715c,0x807c7164,0x807c7170),0x807c71bc),
    ):
        edits.update({
            start:(0x0180f828,mvk(16,ids_address)),
            start+4:((0x01a86078 if start==0x807baeac else 0x01c46078),mvk(16,ids_address>>16,high=True)),
            start+12:(0x028c0266,mvk(5,40,side=2)),
            start+20:(oldbase,0), # NOP
            checks[0]:(0x020010aa,mvk(4,40,side=2)),
            checks[1]:(0x040010a9,mvk(8,40,parallel=1)),
            checks[2]:(0x930010ab,mvk(6,40,side=2,pred=9,parallel=1)),
            tail:(0x321002e6,mvk(4,40,side=2,pred=3)),
        })
    return dict(sorted(edits.items()))

def apply(text_section, text_base, names_address, ids_address):
    data=bytearray(text_section)
    for addr,(old,new) in plan(names_address,ids_address).items():
        i=addr-text_base
        if i<0 or i+4>len(data) or struct.unpack_from('<I',data,i)[0]!=old:
            raise ValueError(f"Expected DSP1 instruction {old:08x} at {addr:08x}")
        struct.pack_into('<I',data,i,new)
    return bytes(data)
