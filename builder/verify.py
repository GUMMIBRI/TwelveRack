"""Read-back checks for the experimental native amp image. No USB or updater."""
from build import *
from types import SimpleNamespace
import subprocess,sys,io,contextlib
def walk(data):
    # independent reverse walk and residual test for outer YSX sections
    q=data.rindex(b'\6YSX')
    count=0
    while q>8:
        assert data[q-12:q-8]==b'\2YSX'
        start=q+struct.unpack_from('<i',data,q-4)[0]
        assert start>=8 and data[start:start+12]==b[start:start+12]
        assert zlib.crc32(data[start+4:q-12]+data[q-8:q-4],0xffffffff)==0xffffffff
        q=start;count+=1
    assert count==14 and q==8
def validate(img,labels,experiment=None):
    assert img[-18:-4]==f[-18:-4] and len(img)==len(f)
    ctrl,data=split(img)
    walk(data)
    n=panel.check_frame(ctrl)
    expected_panel=(experiment or {}).get('panel_image')
    if expected_panel is None:
        assert all(ctrl[p]==a[p] for p in range(0x2e02c) if p not in {8,9,10,11,0x6b9a} and all(not k<=p<k+4 for k in panel.REFS.values()))
    else:
        assert ctrl==expected_panel
    assert ctrl[0x6b9a]==40
    seg,end=parts(data)
    inner,stop=parts(seg[8][1][4:],True)
    assert stop==cut and len(inner)==14
    for x,y,changed in [(seg,s,[8,9,10]),(inner,t,[8])]:
        assert [(p,len(z),k) for p,z,k in x]==[(p,len(z),k) for p,z,k in y]
        assert [i for i,(v,w) in enumerate(zip(x,y)) if v!=w]==changed
    ram=dict(ci(seg)); old=dict(stock)
    assert list(ram)==list(old)
    owned=[p for p in ram if ram[p]!=old[p]]
    table=[ADDR+i*4096 for i in range(13)]
    extra=experiment['pages'] if experiment else {}
    assert owned==sorted(table+[stock[j][0] for j in extra])
    for j,z in extra.items():assert ram[stock[j][0]]==z
    body=b''.join(ram[p] for p in table)
    mem={p+ADDR:k[0] for p,k in zip(range(0,len(body),4),struct.iter_unpack('<I',body))}
    code=seg[9][1]
    def word(pc):return at(code,pc+0x80700000-seg[9][0])
    for x,y,d in PAIRS:
        lo,hi=word(x),word(y)
        assert ((hi>>7&65535)<<16)+(lo>>7&65535)==ADDR+d
        assert (lo>>23&31)==(hi>>23&31) and lo&2==hi&2
    assert set(i+s[9][0] for i in range(0,len(code),4) if code[i:i+4]!=s[9][1][i:i+4])==set(registration.plan(NAMES,IDS))|{0x80700000+pc for x,y,_ in PAIRS for pc in (x,y)}
    def lookup(p):
        if ADDR<=p<ADDR+len(body):raw=body[p-ADDR:]
        else:
            assert seg[8][0]+4+cut<=p<seg[8][0]+len(seg[8][1])
            raw=seg[8][1][p-seg[8][0]:]
        return raw[:raw.index(0)].decode('ascii').split('\n')[0]
    rows=[];keys=[]
    additions=experiment.get('extra_models',{}) if experiment else {}
    order=(experiment or {}).get('order',tuple(range(40)))
    assert sorted(order)==list(range(40))
    factory_order=(experiment or {}).get('rig_positions',(0,33,34,35,36,37,38,39))
    assert at(seg[8][1],OLD_NAMES)==mem[NAMES]
    assert seg[8][1][OLD_NAMES:OLD_NAMES+132]==body[NAMES-ADDR:NAMES-ADDR+132]
    for i,label in enumerate(labels):
        k=mem[IDS+8*i]
        assert mem[IDS+8*i+4]==i and k==KEYS[i]
        keys.append(k)
        for offset in panel.REFS.values():
            pos=at(ctrl,at(ctrl,offset)-panel.BASE+i*4)-panel.BASE
            assert ctrl[pos:ctrl.index(0,pos)].decode()==label
        name=lookup(mem[NAMES+4*i])
        source_index=order[i]
        if source_index in TEST:assert name==label==TEST[source_index]
        else:
            assert mem[NAMES+4*i]==at(s[8][1],OLD_NAMES+(source_index%33)*4)
            assert label==panel.names(a)[source_index%33]
        sound=body[i*1304:(i+1)*1304]
        tp='HeadRush candidate' if source_index in DONORS else ('Stock comparison '+str(CONTROL[source_index]+1) if source_index in CONTROL else 'Stock')
        if experiment and source_index==36:tp='PV51 II Lead first four curves on RB Red'
        if source_index in additions:tp=additions[source_index]
        rows.append([i+1,label,name,tp,hex(k),sha(sound)])
    distinct=37+len(additions) if experiment else 36
    assert len(set(keys))==40 and len({x[-1] for x in rows})==distinct
    for dest,src in CONTROL.items():
        if dest not in additions and (not experiment or dest!=36):assert rows[order.index(dest)][-1]==rows[order.index(src)][-1]
    actual=np.frombuffer(body[:52160],'<u4').reshape(40,326)
    if experiment:experiment['check'](actual,body,ram,seg)
    actual=actual[np.argsort(order)]
    live,ptr,u,refs=load()
    assert np.array_equal(actual[1:33],live[1:]) and np.array_equal(actual[33],live[0])
    for idx,model in DONORS.items():
        allowed=set(IDX+REFS)
        assert all(actual[idx,i]==u[model,i] for i in range(326) if i not in allowed)
        assert all(actual[idx,i]==refs[u[model,i]] for i in REFS)
        assert all(actual[idx,i] in live[:,i] or actual[idx,i] in live[:,IDX] or actual[idx,i]==0x80232d94 for i in IDX)
    for base in (0x806d4598,0x806d5858):
        values=[]
        for i in range(15):
            for j in range(16):
                for col in (0,1):
                    off=base-s[8][0]+i*320+j*16+col*4
                    v=at(seg[8][1],off);values.append(v)
                    assert v not in owned and ram[v]==old[v] and len(ram[v])==4096
                    if v!=at(s[8][1],off):
                        assert i==3 and v in [at(s[8][1],off-j*16+l*16) for l in range(16)]
        assert len(values)==480 and len(set(values))==480-len(owned)
    mirrors=[]
    for current,orig,addr in [(seg,s,0x802bb744),(inner,t,0x8034550c)]:
        rigs=[]
        for i,adr in enumerate(struct.unpack('<104I',dict(ci(current))[addr])):
            off=adr-current[8][0]
            raw=current[8][1];end=off+4+4*at(raw,off)
            blob=raw[off:end];before=orig[8][1][off:end]
            g=factory.blocks(blob)
            amp=next(item for item in g if b'sld6' in item)
            val=lambda item,name:struct.unpack_from('>I',blob,item[name])[0]
            row=keys.index(val(amp,b'sld6'))
            if i<8:
                assert row==factory_order[i]
                cab=(experiment or {}).get('cab')
                assert val(amp,b'sldJ')==int(cab is None) and val(amp,b'sld5')==0
                if cab:
                    assert all(val(amp,key)==value for key,value in cab.items())
                assert all(val(item,b'bypa')==1 for item in g if b'bypa' in item)
                assert blob[12:40].rstrip(b'\0').decode()==f'{row+1:02d} '+labels[row]
            else:assert blob==before
            rigs.append(blob)
        mirrors.append(rigs)
    assert mirrors[0]==mirrors[1]
    case=SimpleNamespace(names=NAMES,ids=IDS,mem=mem,text=code,keys=keys)
    sys.modules['native40_case']=case
    sys.path.insert(0,str(root/'accessors'))
    with contextlib.redirect_stdout(io.StringIO()) as buf:
        import simulate
        assert simulate.case is case
    assert 'both incoming key methods and invalid inputs passed' in buf.getvalue()
    report=dict(sha256=sha(img),bytes=len(img),stock_sha256=sha(f),declared_panel_bytes=n,
                panel_entries=40,TI_lookup_tests=buf.getvalue().splitlines()[-1],
                table_bytes=52160,record_bytes=1304,distinct_records=distinct,amp_address_pairs=18,
                mirrored_rigs=104,dry_test_rigs=0 if (experiment or {}).get('cab') else 8,original_rigs_unchanged=96,
                retained_original_cab_responses=480-len(owned),FX_removed=0,NAM=False,
                hardware_tested=False,audio_tested=False,updater_acceptance_tested=False)
    return rows,report
if __name__=='__main__':
    img,labels,changes=make()
    rows,report=validate(img,labels)
    # Trigger one corruption per integrity layer, keeping the other layers valid.
    def reject(image):
        try:validate(image,labels)
        except (ValueError,AssertionError):return
        raise RuntimeError('Unexpected acceptance')
    def corrupt(blob,off,outer=True):
        alt=bytearray(blob)
        alt[off]^=1
        if outer:alt[-4:]=le(panel.crc(alt[:-4]))
        return bytes(alt)
    reject(corrupt(img,24,False))
    def put(frame,region,offset):
        for k in range(0,len(frame)-18,1032):
            p,n,r=struct.unpack_from('<IHH',frame,k)
            if r==region and p<=offset<p+n:return corrupt(frame,k+8+offset-p)
        raise AssertionError('missing frame')
    reject(put(img,0,0x6b9a))
    reject(put(img,1,s[9][2]+4))
    ctrl,data=split(img)
    reject(frame(bytearray(corrupt(data,s[10][2]+FIRST*4104+8+1304,False)),ctrl))
    report['rejected_corruptions']=['outer','panel','DSP section','amp data despite corrected CRCs']
    report['cab_redirects_1x15']=changes
    assert sha(img)=='f6ce134f9d5919a6924617e63736720c944212bf9e0c2f3297aa215faa240bed', 'Unexpected output hash'
    path=OUT/'Eleven Native 40 T1.dfu'
    OUT.mkdir(exist_ok=True)
    if not path.exists():
        with path.open('xb') as fp:fp.write(img)
    assert path.read_bytes()==img
    (OUT/'Checks.json').write_text(json.dumps(report,indent=2)+'\n')
    with (OUT/'Slots.csv').open('w',newline='') as fp:
        w=csv.writer(fp)
        w.writerow(['Position','Panel','DSP name','Source','Rig key','Record SHA256'])
        w.writerows(rows)
    print(path,sha(img))
