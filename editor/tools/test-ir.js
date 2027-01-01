// node tools/test-ir.js <local-IR.dfu> [scratch folder]
'use strict';
const fs=require('fs'),path=require('path'),os=require('os'),assert=require('assert/strict');
const api=require('../src/js/ir-bank'),audio=require('../src/js/ir-audio');
const dir=fs.mkdtempSync(path.join(process.argv[3]||os.tmpdir(),'twelve-ir-'));
const original=fs.readFileSync(process.argv[2]),bank=api.fromFile(process.argv[2]);
assert.deepEqual(bank.render().data,original);
const size=bank.state().rows.length,last=size-1;
assert.ok(size===128||size===64);
const fw=require('../src/js/twelve-load').loadMap(process.argv[2]);
const t12=fw.count===64;
if(t12)assert.ok(['T12','T13'].includes(fw.version));else assert.equal(fw.version,size===64?'T11':'T10');
assert.equal(fw.ir.version,fw.version);
if(t12)assert.equal(size,64);
if(size===64){
  const first=t12?40:0;
  assert.deepEqual([first,first+1,first+2,first+3,first+4,34,35,36].map(i=>fw.entries[i].label),
    ['Fourteen','5150 BL X','Warhead X','Boosted','ATX-100 X','Powerball X','VH4 Mud X','5150 II X']);
  assert.equal(fw.entries[first].profile,fw.entries[first+3].profile);
  assert.equal(fw.entries[first+4].profile,16);
  assert.deepEqual([...new Set(fw.ir.rows.map(r=>r.cab))],[0,1,2,4]);
}
assert.throws(()=>bank.wav(size),/Invalid slot/);
assert.throws(()=>bank.swap(0,size),/Invalid slot/);
assert.equal(new Set(bank.state().rows.map(r=>[r.cab,r.mic,r.on].join('/'))).size,size);
assert.ok(!api.openBank(original,{...bank.render().meta,sha256:'stale'}).state().named);
const a=bank.wav(0),b=bank.wav(last);
bank.swap(0,last);assert.deepEqual(bank.wav(last),a);assert.deepEqual(bank.wav(0),b);
bank.back();assert.deepEqual(bank.wav(0),a);
const bad=Buffer.from(a);bad.writeUInt16LE(2,22);
const input=bytes=>({name:'Test.wav',bytes});
assert.throws(()=>bank.importBytes(0,[input(b),input(bad)]),/mono/);
assert.throws(()=>bank.importBytes(last,[input(a),input(b)]),/many/);
assert.throws(()=>audio.convert(Buffer.alloc(48)));
assert.throws(()=>audio.convert(audio.wave(Buffer.alloc(4096))),/Silent/);
assert.deepEqual(bank.render().data,original);
bank.importBytes(last,[input(a)]);bank.rename(last,'End of test');
const target=path.join(dir,'verify.dfu');
api.save(bank,target);
assert.throws(()=>api.save(bank,target),/new name/);
const restored=api.fromFile(target);
const reopened=require('../src/js/twelve-load').loadMap(target);
assert.equal(reopened.version,fw.version);
assert.deepEqual(reopened.entries,fw.entries);
assert.equal(reopened.ir.rows[last].name,'End of test');
assert.equal(restored.state().rows[last].name,'End of test');
for(let i=0;i<size;i++)assert.deepEqual(bank.wav(i),restored.wav(i));
const before=api.inspect(original),after=api.inspect(restored.render().data);
let n=0;
for(const {offsets} of before.slots)for(const off of offsets)
  if(!before.dsp.subarray(off,off+4096).equals(after.dsp.subarray(off,off+4096)))n++;
assert.equal(n,2);
assert.deepEqual(before.slots[last].offsets.map(o=>after.dsp.subarray(o,o+4096)),audio.convert(a).buffers);
original[12943]^=1;assert.throws(()=>api.openBank(original));
console.log('PASS exact round trip, '+size+' routes, undo, invalid inputs, isolated slot '+size+' (both clocks), label binding, overwrite guard and corruption');
for(const f of [target,target+'.irs.json'])fs.unlinkSync(f);
fs.rmdirSync(dir);
