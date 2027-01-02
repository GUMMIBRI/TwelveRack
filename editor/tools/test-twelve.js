// Offline test with user-supplied DFUs. Never opens MIDI.
const fs=require('node:fs'),vm=require('node:vm'),path=require('node:path');
const assert=require('node:assert/strict');
const {loadMap,stockMap,restoreMap}=require('../src/js/twelve-load');
const {parse}=require('../src/js/firmware');
const context=vm.createContext({window:{addEventListener(){}},appLog(){},assert,Buffer});
for(const name of ['state','protocol','twelve-map']){
  vm.runInContext(fs.readFileSync(path.join(__dirname,'../src/js',name+'.js'),'utf8'),context);
}
assert.equal(restoreMap(null),null);
assert.deepEqual(restoreMap({mode:'stock'}),stockMap());
assert.ok(restoreMap({mode:'file',file:path.resolve('missing.dfu')}).error);
for(const filename of [null,...process.argv.slice(2)]){
  const fw=context.fw=filename?loadMap(filename):stockMap();
  if(filename){
    const choice={mode:'file',file:path.resolve(filename),digest:fw.digest};
    assert.deepEqual(restoreMap(choice),fw);
    assert.ok(restoreMap({...choice,digest:'changed'}).error);
    if(fw.digest===stockMap().digest) assert.deepEqual(fw.entries,stockMap().entries);
    const bytes=fs.readFileSync(filename);
    assert.throws(()=>parse(bytes.subarray(1)));
    if(fw.distribution){
      assert.equal(fw.rackId,null);
      assert.equal(fw.digest,fw.releaseDigest);
      const swapped=Buffer.from(bytes);
      swapped[swapped.length-10]=0;
      swapped.writeUInt32LE(require('../src/js/firmware').crc(swapped,0,swapped.length-4),swapped.length-4);
      assert.throws(()=>parse(swapped),/identity/);
    }
    if(fw.version==='T14 Shoreline'){
      assert.equal(fw.count,64);
      assert.equal(fw.drivePreview.length,14);
      assert.equal(fw.ir.rows.length,64);
      assert.equal(fw.ir.rows[63].name,'User 8');
      assert.equal(fw.entries[40].label,'Fourteen');
      assert.equal(fw.entries[43].label,'Boosted 5153');
    }
    bytes[10241]^=1;
    assert.throws(()=>parse(bytes),/checksum/);
  }
  vm.runInContext('('+function(){
    const rows=applyTwelve(fw);
    assert.equal(rows.length,fw.count);
    assert.equal(new Set(rows.map(x=>x.key)).size,fw.count);
    if(fw.version==='T8'||['T12','T13'].includes(fw.version)){
      for(let i=0;i<33;i++){
        assert.equal(fw.entries[i].profile,i);
        assert.equal(twelveStockIds[rows[i].id],rows[i].profileKey);
      }
      assert.equal(rows.slice(33,40).map(r=>r.name).join('|'),'800 TS Mod|Powerball X|VH4 Mud X|5150 II X|800 50W|Tread Raw|M2 Cap Mod');
      assert.equal(fw.entries.slice(33,40).map(x=>x.profile).join(),'14,22,22,22,14,19,15');
    }
    if(['T12','T13'].includes(fw.version)){
      assert.equal(fw.count,64);
      assert.equal(rows.slice(40,45).map(r=>r.name).join('|'),'Fourteen|5150 BL X|Warhead X|Boosted|ATX-100 X');
      assert.equal(fw.ir?.rows.length,64);
    }
    assert.equal(Object.keys(AMP_SELECT_BY_V0).length,fw.count);
    assert.equal(Object.keys(AMP_SELECT_BY_KEY).length,fw.count);
    if(['T6','T7'].includes(fw.version)){
      assert.equal(fw.entries.map(x=>x.profile).join(),[14,22,22,22,14,19,15,...Array.from({length:26},(_,i)=>i+7),0,1,2,3,4,5,6].join());
      assert.equal(rows[3].profileKey,'rb01b_red');
      assert.equal(rows[39].profileKey,'black_mini');
    }
    for(const r of rows){
      assert.equal(AMP_SELECT_BY_V0[r.v0],r);
      assert.equal(AMP_SELECT_BY_KEY[r.key],r);
      assert.equal(AMP_NAME_MAP[r.key],fw.entries[r.slot-1].label);
      assert.ok(getOrderedToneKnobs(r.key).length);
      const id=r.id??Number(Object.keys(twelveStockIds).find(k=>twelveStockIds[k]===r.key));
      const body=Buffer.alloc(8);body.write('6dls');body.writeUInt32LE(id,4);
      assert.equal(decodeAmpKey(body).key,r.key);
      if(fw.expanded) assert.equal(((r.v0+64)&127)*fw.count>>7,r.slot-1);
    }
  }.toString()+')()',context);
  console.log(fw.filename,fw.version,fw.count,'slots OK');
}
