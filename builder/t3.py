"""T3 preserves T2's observed lookup sequence with two interleaved tables."""
from t2 import *
from recall import exercise
STARTS=(291,315)
def build_compact():
    ref,labels,_,old,curves=create()
    assert sha(ref)=='7b34e27c135fe217b095402403bdd6336e8e06e6589123d99ad1382cfce0acc8'
    ctrl,dsp=split(ref)
    ram=dict(ci(parts(dsp)[0]))
    arena=bytearray().join(ram[ADDR+i*4096] for i in range(13))
    extra={}
    for pair,start in enumerate(STARTS):
        packed=np.empty(4096,dtype='<u4')
        for lane in range(2):
            i=2*pair+lane
            buf=b''.join(old[PAGES[i]+q] for q in range(4))
            assert sha(buf)==curves[i]['sha256']
            packed[lane::2]=np.frombuffer(buf,'<u4')[::2]
            struct.pack_into('<I',arena,OBJ-ADDR+8*i+4,stock[start][0]+4*lane)
        for q in range(4):extra[start+q]=packed[q*1024:(q+1)*1024].tobytes()
    raw=bytearray(b)
    changes=remap(raw,arena,extra)
    off=s[8][2]+OLD_NAMES
    raw[off:off+4]=arena[NAMES-ADDR:NAMES-ADDR+4]
    relocate(raw)
    rigs(raw,labels)
    return frame(raw,ctrl),labels,changes,extra,ref,curves

def compact_check(actual,body,ram,seg,starts=STARTS,position=36):
    text=seg[9][1]
    off=0x80796b80-seg[9][0]
    assert sha(text[off:off+0x240])=='e4811b65dba53cce435a7f393cd01360ea19ec50ddc86ca5c1ab084a9669e60e'
    assert at(seg[3][1],VFT+12-seg[3][0])==0x807f4320
    assert at(text,0x807f4324-seg[9][0])==0x02102264
    app=source('Pedalboard')
    seen=set()
    for i,j in enumerate(IDX[:4]):
        row=actual[position]
        size=int(row[j-1])
        assert size==2048 and int(row[j])==OBJ+8*i
        v,p=struct.unpack_from('<II',body,OBJ-ADDR+8*i)
        assert v==VFT and p==stock[starts[i//2]][0]+4*(i%2)
        for x in range(0,4096,4096//size):
            q=p+4*x
            assert q not in seen
            seen.add(q)
            page=ADDR+((q-ADDR)//4096)*4096
            assert at(ram[page],q-page)==at(app,0x3308000+i*16384+4*x)
    assert len(seen)==8192
    assert seen=={stock[start][0]+4*i for start in starts for i in range(4096)}

def run():
    with patch.dict(TEST,{36:'5150 II X'}):
        img,labels,changes,extra,ref,curves=build_compact()
        ctrl,data=split(img)
        oldctrl,old=split(ref)
        assert ctrl==oldctrl
        seg=parts(data)[0]
        prev=parts(old)[0]
        assert seg[9]==prev[9]
        assert [dict(ci(seg))[ADDR+i*4096] for i in range(12)]==[dict(ci(prev))[ADDR+i*4096] for i in range(12)]
        assert dict(ci(seg))[ADDR+12*4096][:-32]==dict(ci(prev))[ADDR+12*4096][:-32]
        exp={'check':compact_check,'pages':extra}
        rows,report=validate(img,labels,exp)
        for p,delta in [(291,0),(291,4),(318,4092),(309,4076)]:
            bad=bytearray(data)
            bad[s[10][2]+4104*p+8+delta]^=1
            try:validate(frame(bad,ctrl),labels,exp)
            except AssertionError:pass
            else:raise AssertionError('undetected corruption')
        report.update(cab_redirects_1x15=changes,experiment='Same 40 records as T2. Position 37 uses two pairs of interleaved four-byte values.',
                      source_tables=curves[:4],T2_bytes_reclaimed=32768,source_words_compared=8192,
                      source_stride=2,corruptions_rejected=4,rig_check=exercise(img))
        assert sha(img)=='3eae8d735d9391281ed7d60cb153e5c50b682cea017bc6f82b8a6e9ad2f82502', 'Unexpected output hash'
        path=OUT/'Eleven Native 40 T3.dfu'
        if not path.exists():
            with path.open('xb') as fp:fp.write(img)
        assert path.read_bytes()==img
        (OUT/'T3 checks.json').write_text(json.dumps(report,indent=2)+'\n')
        with (OUT/'T3 slots.csv').open('w',newline='') as fp:
            w=csv.writer(fp)
            w.writerow(['Position','Panel','DSP name','Source','Rig key','Record SHA256'])
            w.writerows(rows)
        print(path,sha(img))
if __name__=='__main__':run()
