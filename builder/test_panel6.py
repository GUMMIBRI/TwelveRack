"""Execute the panel's actual lookup, control layout and quantization code offline."""
from unicorn import Uc, UC_ARCH_ARM, UC_MODE_THUMB, UC_PROT_READ, UC_PROT_EXEC
from unicorn.arm_const import *
import panel6 as plan
from panel import BASE,check_frame
from build import at

class Panel:
    def __init__(self,data):
        self.data=data
        check_frame(data)
        u=self.u=Uc(UC_ARCH_ARM,UC_MODE_THUMB)
        u.mem_map(BASE,0x31000,UC_PROT_READ|UC_PROT_EXEC)
        u.mem_write(BASE,data)
        u.mem_map(0x7fd00000,0x10000)
        u.mem_map(0x100000,0x4000)
    def call(self,start,*args,end=0x30000,max_steps=3000):
        u=self.u
        for i in range(8):u.reg_write(UC_ARM_REG_R0+i,args[i] if i<len(args) else 0)
        u.reg_write(UC_ARM_REG_SP,0x103000)
        u.reg_write(UC_ARM_REG_LR,BASE+0x30001)
        try:u.emu_start(BASE+start+1,BASE+end,count=max_steps)
        except Exception as exc:raise AssertionError((hex(start),hex(u.reg_read(UC_ARM_REG_PC)),args)) from exc
        assert u.reg_read(UC_ARM_REG_PC)==BASE+end and u.reg_read(UC_ARM_REG_SP)==0x103000
        return u.reg_read(UC_ARM_REG_R0)
    def model(self,i):
        self.u.mem_write(0x7fd00a32,bytes([i]))
    def reg(self,i):return self.u.reg_read(UC_ARM_REG_R0+i)
    def branch(self,offset,index,profile):
        self.u.ctl_flush_tb()
        inline=offset+4
        target=inline+2*self.data[inline+1+min(self.data[inline],profile)]
        self.call(offset,21,22,23,index,end=target)
        assert [self.reg(j) for j in range(3)]==[21,22,23]
        self.u.ctl_flush_tb()
        return target

def test(ctrl,stock,*,stock_first=False):
    before=Panel(stock)
    after=Panel(ctrl)
    for i in range(40):
        j = (i+33 if i<7 else i-33 if i>=33 else i) if stock_first else i
        host=[14,22,22,22,14,19,15][j] if j<7 else (j if j<33 else j-33)
        cab=14 if j<7 else host
        before.model(host)
        after.model(i)
        for site in plan.SWITCHES:
            chosen=cab if site==0x126ec else host
            assert before.branch(site,chosen,chosen)==after.branch(site,i,chosen)
        assert after.call(0x126e8,i)==before.call(0x126e8,cab)
        assert after.call(0x12958,i)==before.call(0x12958,host)
        for control in range(1,26):
            assert after.call(0x11026,0,control,i)==before.call(0x11026,0,control,host)
            after.call(0x12850,0,123,0,0,0,control,end=0x12856)
            assert after.reg(0)==host and after.reg(1)==123
            assert (after.u.reg_read(UC_ARM_REG_CPSR)>>30)&1==int(control==14)
    for i in (40,41,127,255):
        for site in plan.SWITCHES:after.branch(site,i,i)
    def exercise(u,count):
        # Execute the actual Thumb instructions at each validated immediate.
        for pos in plan.COUNTS:
            u.call(pos,end=pos+2)
            assert u.reg(1)==count
        bins=[u.call(0x7bfa,v,count) for v in range(128)]
        assert set(bins)==set(range(count)) and bins==sorted(bins)
        for i in range(count):
            raw=u.call(0x7bf8,i,count)
            assert u.call(0x7bbe,raw,count)==i
            if count==40:
                for pc in (0xc916,0xc970):
                    u.u.ctl_flush_tb()
                    level=u.call(pc,i,count,end=pc+4)
                    assert 0<=level<128 and bins[level]==i
            else:
                assert bins[min(127,u.call(0x7c4c,i,count))]==i
        return bins
    old=exercise(before,33)
    new=exercise(after,40)
    if stock_first:
        return dict(profile_positions=40,control_labels=1000,stock_max=old[-1]+1,
                    expanded_max=new[-1]+1,knob_values=128,first_added_value=new.index(33),
                    last_added_value=new.index(39),scope='Emulated controller routines, no hardware')
    return dict(profile_positions=40,control_labels=1000,stock_max=old[-1]+1,
                t6_max=new[-1]+1,knob_values=128,first_fender_value=new.index(33),
                last_fender_value=new.index(39),scope='Emulated controller routines, no hardware')
