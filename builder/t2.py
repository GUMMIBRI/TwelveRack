"""One four-curve experiment. Offline only, requires original lab inputs."""
from verify import *
from donors import curve_targets
from unittest.mock import patch
VFT=0x808116f0
OBJ=ADDR+13*4096-32
PAGES=[289,293,310,314]
def check(actual,body,ram,seg):
    assert at(seg[3][1],VFT+12-seg[3][0])==0x807f4320
    def instr(pc):return at(seg[9][1],pc-seg[9][0])
    for pc,w in [(0x80740b50,0x020b782a),(0x80740b64,0x024040ea),(0x80740b70,0x05901059),(0x80740b7c,0x05a80275),(0x80796bc4,0x029462e6),(0x807f4320,0x000c0362),(0x807f4324,0x02102264)]:
        assert instr(pc)==w
    live,ptr,u,refs=load()
    row=actual[36]
    assert all(row[j]==live[22,j] for j in range(326) if not (31<=j<=53 and (j-31)%6<5))
    assert not row[54] and not row[60] and sum(int(row[k-1]) for k in IDX)==12288
    app=source('Pedalboard')
    for i,j in enumerate(IDX[:4]):
        assert row[j]==OBJ+i*8 and row[j-1]==2048
        v,p=struct.unpack_from('<II',body,int(row[j])-ADDR)
        assert v==VFT and p==stock[PAGES[i]][0]
        src=b''.join(ram[p+4096*k] for k in range(4))
        x=np.frombuffer(src,'<f4')
        assert src==app[0x3308000+i*16384:0x3308000+(i+1)*16384]
        assert len(x[::2])==2048 and np.isfinite(x).all() and abs(x).max()<=1
        assert np.array_equal(row[j+1:j+5],u[43,j+1:j+5])
        lo,hi=row[j+1:j+5].view('<f8')
        assert lo<0<hi
def create():
    rows,live=models()
    ctrl,labels=arm()
    donor=load()[2][43]
    app=source('Pedalboard')
    curves=curve_targets()[43]['unmapped_stage_objects']
    rows[36]=live[22]
    extra={};objs=bytearray()
    for i,j in enumerate(IDX[:4]):
        item=curves[i]
        assert item['index']==j and donor[j-1]==rows[36,j-1]==2048
        start=int(item['hr_offset'],16)
        lut=app[start:start+16384]
        assert sha(lut)==item['sha256']
        rows[36,j]=OBJ+i*8
        rows[36,j+1:j+5]=donor[j+1:j+5]
        objs+=le(VFT)+le(stock[PAGES[i]][0])
        for k in range(4):extra[PAGES[i]+k]=lut[k*4096:k*4096+4096]
    blob=arena(rows,{36:'PVX'})
    assert not any(blob[-32:]) and len(objs)==32 and len(extra)==16
    raw=bytearray(b)
    changes=remap(raw,blob[:-32]+objs,extra)
    off=s[8][2]+OLD_NAMES
    raw[off:off+4]=blob[NAMES-ADDR:NAMES-ADDR+4]
    relocate(raw)
    rigs(raw,labels)
    img=frame(raw,ctrl)
    return img,labels,changes,extra,curves
def run():
    with patch.dict(TEST,{36:'5150 II X'}):
        img,labels,changes,extra,curves=create()
        exp={'pages':extra,'check':check}
        rows,report=validate(img,labels,exp)
        for k in [289,309]:
            ctrl,raw=split(img)
            alt=bytearray(raw)
            alt[s[10][2]+k*4104+8+(4072 if k==309 else 0)]^=1
            try:validate(frame(alt,ctrl),labels,exp)
            except AssertionError:pass
            else:raise AssertionError('missed altered experimental data')
        report.update(cab_redirects_1x15=changes,experiment='37 / 5150 II X. RB-01b Red with first four PV51 II Lead tables and ranges. Stages five and six omitted.',source_tables=curves[:4],rejected_after_crc_repair=['table data','descriptor'])
        for i in range(1,41):
            assert rows[i-1][0]==i
        assert sha(img)=='7b34e27c135fe217b095402403bdd6336e8e06e6589123d99ad1382cfce0acc8', 'Unexpected output hash'
        path=OUT/'Eleven Native 40 T2.dfu'
        if not path.exists():
            with path.open('xb') as fp:fp.write(img)
        assert path.read_bytes()==img
        (OUT/'T2 checks.json').write_text(json.dumps(report,indent=2)+'\n')
        with (OUT/'T2 slots.csv').open('w',newline='') as fp:
            w=csv.writer(fp);w.writerow(['Position','Panel','DSP name','Source','Rig key','Record SHA256']);w.writerows(rows)
        print(path,sha(img))
if __name__=='__main__':run()
