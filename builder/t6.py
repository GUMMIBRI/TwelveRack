"""T6. Preserve T5 source rows, revise two curves, enable cabs and test the panel."""
from t5 import *
import panel6,test_panel6
BASE_HASH='e5ab3be251c02f3aae12a3dae9e125b86b967ba2550864bced0955ec1f9a02c8'
CAB={b'sldJ':0,b'sldK':5,b'sldL':1,b'sldM':1,b'sldN':0x80000000}
def set_cabs(raw):
    # The serialized cab key is not the zero-based display index.
    assert struct.unpack_from('<2I',s[8][1],0x806fd6fc-s[8][0]+10*8)==(5,10)
    assert panel.names(a,48)[43]=='4x12 Classic 30'
    mic=at(a,0x20684+4)-panel.BASE
    assert a[mic:mic+7]==b'Dyn 57\0'
    for seg,tab,shift in [(s,0x802bb744,0),(t,0x8034550c,s[8][2]+4)]:
        for i,x in enumerate(struct.unpack('<104I',dict(ci(seg))[tab])[:8]):
            off=shift+seg[8][2]+x-seg[8][0]
            n=4+4*at(raw,off)
            z=bytearray(raw[off:off+n])
            amp,=[g for g in factory.blocks(z) if b'sldJ' in g]
            assert struct.unpack_from('>I',z,amp[b'sldJ'])[0]==1
            for key,v in CAB.items():struct.pack_into('>I',z,amp[key],v)
            z[8:12]=factory.checksum(z)
            factory.blocks(z)
            raw[off:off+n]=z

def stage_grid(row,j):
    lo,hi=row[j+1:j+5].view('<f8')
    return np.linspace(lo,hi,2048,endpoint=False)

def slope(x,y):
    return (np.interp(.01,x,y)-np.interp(-.01,x,y))/.02

def pv_taper(x,y,ratio):
    # Compress the horizontal axis near the origin, smoothly reverting
    # to the original curve for peaks. No change above 0.95 input units.
    w=np.maximum(0,1-(x/.95)**2)**4
    u=x*(1+(ratio-1)*w)
    assert np.diff(u).min()>0 and np.all(u[abs(x)>=.95]==x[abs(x)>=.95])
    z=np.interp(u,x,y).astype('<f4')
    assert z.min()>=y.min() and z.max()<=y.max()
    assert np.array_equal(z[abs(x)>=.95],y[abs(x)>=.95])
    return z

def vh_soft(x,fit):
    scale=10**((-60-np.median(fit['knee_dBFS']))/20)
    peak=np.where(x<0,-x.min(),x.max())
    y=(.84*x+.16*peak*vhfit.shape(scale*x.astype(float)/peak,fit['exponent'])/scale).astype('<f4')
    assert (abs(y)<=abs(x)+1e-7).all() and np.isfinite(y).all()
    return y

def build6():
    prev=(OUT/'Eleven Native 40 T5.dfu').read_bytes()
    assert sha(prev)==BASE_HASH
    before,orig=split(prev)
    seg=parts(orig)[0]
    ram=dict(ci(seg))
    buf=bytearray(b''.join(ram[ADDR+4096*i] for i in range(13)))
    table=np.frombuffer(buf,'<u4',40*326).reshape(40,326)
    old=table.copy()
    _,labels=panel_order()
    ctrl=panel6.extend(before)
    panel_results=test_panel6.test(ctrl,before)
    assert panel_results['stock_max']==33 and panel_results['t6_max']==40
    extra={k:ram[stock[k][0]] for start in BASES for k in range(start,start+4)}
    def pair(start):
        return np.frombuffer(b''.join(extra[k] for k in range(start,start+4)),'<f4').reshape(-1,2).copy()
    def savepair(start,arr):
        assert arr.shape==(2048,2) and np.isfinite(arr).all() and abs(arr).max()<=1
        for k in range(4):extra[start+k]=arr[512*k:512*(k+1)].tobytes()
    pv=pair(289)
    vh=pair(314)
    def native(i,j):return np.frombuffer(ram[int(old[i,j])+8],'<f4')[::2]
    px=stage_grid(old[3],31)
    target=slope(stage_grid(old[1],31),native(1,31))
    base=slope(px,pv[:,0])
    ratio=target/base
    assert 1.41<ratio<1.42
    pv[:,0]=pv_taper(px,pv[:,0],ratio)
    assert abs(slope(px,pv[:,0])-target)<.002
    savepair(289,pv)
    fit=dict(knee_dBFS=[-58.625,-67.375,-74.875],exponent=8.8)
    for i,j in enumerate((37,43)):
        assert np.array_equal(vh[:,i],vhfit.bend(native(22,j),fit))
    vh[:,0]=vh_soft(native(22,37),fit)
    vh[:,1]=native(22,43)
    savepair(314,vh)
    # Use the stock third-stage pointer directly, leaving its packed lane idle.
    table[2,43]=old[22,43]
    raw=bytearray(orig)
    changes=remap(raw,buf,extra)
    set_cabs(raw)
    img=frame(raw,ctrl)
    def check(actual,body,newram,newseg):
        assert newseg[9]==seg[9] and body==buf
        assert np.argwhere(actual!=old).tolist()==[[2,43]]
        assert np.flatnonzero(actual[2]!=old[22]).tolist()==[37]
        assert np.array_equal(actual[1],old[1])
        assert np.array_equal(actual[33:],load()[0][:7])
        assert newram[int(actual[2,43])+8]==ram[int(old[22,43])+8]
        for idx,j,start,lane,expected in [(2,37,314,0,vh[:,0]),(1,37,293,0,pair(293)[:,0]),
                (1,43,293,1,pair(293)[:,1]),(1,49,293,1,pair(293)[:,1])]+[
                (3,k,BASES[i//2],i%2,pair(BASES[i//2])[:,i%2]) for i,k in enumerate(IDX[:4])]:
            vt,ptr=struct.unpack_from('<II',body,int(actual[idx,j])-ADDR)
            assert (vt,ptr)==(VFT,stock[start][0]+4*lane)
            assert actual[idx,j-1]==2048
            loaded=b''.join(newram[stock[start+q][0]] for q in range(4))
            assert np.array_equal(np.frombuffer(loaded,'<f4')[lane::2],expected)
            if idx==1 or (idx==3 and j!=31):
                prior=b''.join(ram[stock[start+q][0]] for q in range(4))
                assert np.array_equal(np.frombuffer(prior,'<f4')[lane::2],expected)
        assert [k for k in range(288,320) if newram[stock[k][0]]!=ram[stock[k][0]] and k not in range(289,293) and k not in range(314,318)]==[297]
    exp=dict(panel_image=ctrl,pages=extra,check=check,order=ORDER,rig_positions=DRY,cab=CAB,
             extra_models={37:'M-2 Lead Cap Mod',38:'EPB II Hi-Lead first four curves on RB Red',
                           39:'VH4 MudKiller softer stage two on RB Red',})
    records,report=validate(img,labels,exp)
    records[3][3]='PV51 II Lead first four curves on RB Red / tapered input'
    assert len(changes)==29 and len(set(labels))==40
    for pg,offset in [(289,256),(314,3016),(297,2608+43*4)]:
        corrupt=bytearray(raw)
        corrupt[s[10][2]+pg*4104+8+offset]^=1
        try:validate(frame(corrupt,ctrl),labels,exp)
        except AssertionError:pass
        else:raise AssertionError('damaged T6 accepted')
    report.update(panel_test=panel_results,cab_redirects_1x15=changes,
                  test_cab='4x12 Classic 30 / Dyn 57 / mic axis 1 / breakup minimum',
                  cabs_enabled_on_factory_rigs=8,rig_check=exercise(img),corruptions_rejected=3,
                  first_stage_slopes=dict(powerball=target,lead_before=base,lead_after=slope(px,pv[:,0])),
                  factory_positions=[i+1 for i in DRY],
                  sound_changes=[3,4],notes='Slot 04 changes LUT contents at the same address. All 40 positions verified offline only.')
    return img,records,report

def run():
    with patch.dict(TEST,TITLES):img,records,report=build6()
    assert sha(img)=='8d2aa672c46db00882cab3f93b78dd5220352ea3fc7ff5c8e76286ec185a3068'
    print(sha(img),report['panel_test'],report['first_stage_slopes'])
    path=OUT/'Eleven Native 40 T6.dfu'
    if not path.exists():
        with path.open('xb') as fp:fp.write(img)
    assert path.read_bytes()==img
    (OUT/'T6 checks.json').write_text(json.dumps(report,indent=2)+'\n')
    with (OUT/'T6 slots.csv').open('w',newline='') as fp:
        w=csv.writer(fp)
        w.writerow(['Position','Panel','DSP name','Source','Rig key','Record SHA256'])
        w.writerows(records)
if __name__=='__main__':run()
