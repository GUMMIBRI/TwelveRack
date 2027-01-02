'use strict';
const a=require('node:assert/strict');
const {createHash}=require('node:crypto');
const fs=require('node:fs');
const ir=require('../src/js/user-ir-lab');
const audio=require('../src/js/ir-audio');
const taps=x=>{const b=Buffer.alloc(4096);b.writeFloatLE(x);return b;};
const vector=ir.record(1,'Test',taps(.25),taps(.5));
a.equal(createHash('sha256').update(vector).digest('hex'),'6e54fa83940dbd2d84b2ae4b1928f966a829cbe88c243bef447111833323cceb');
a.equal(ir.cabCodes.length,16);a.equal(new Set(ir.cabCodes).size,16);
a.deepEqual(ir.pack(Buffer.from([128,1,255])),Buffer.from([5,0,1,127]));
a.throws(()=>ir.unpack(Buffer.from([2,0])));
for(const i of [0,8,9,17,49,81,511,512,4608,8704,8712,9215]){
  const bad=Buffer.from(vector);bad[i]^=1;a.throws(()=>ir.inspect(1,bad));
}
for(const i of [-1,0,1.5,9])a.throws(()=>ir.record(i,'A',taps(1),taps(1)));
for(const name of ['','\r','X'.repeat(32),'A\x00B'])a.throws(()=>ir.record(1,name,taps(1),taps(1)));
for(const x of [0,Infinity,NaN])a.throws(()=>ir.record(1,'A',taps(x),taps(1)));
function roundTrip(slot,wav){
  const b=ir.fromWav(slot,'Round trip',wav);
  const [high,low]=audio.convert(wav).buffers;
  a.deepEqual(b.subarray(512,4608),low);a.deepEqual(b.subarray(4608,8704),high);
  const pages=ir.split(slot,b);
  a.equal(pages.length,83);
  const replies=pages.map((page,i)=>{
    const raw=ir.unpack(page);
    a.equal(raw.length,i===82?34:114);a.equal(raw.readUInt16BE(),i);
    return Buffer.concat([raw.subarray(0,2),ir.pack(raw.subarray(2))]);
  });
  a.deepEqual(ir.joinReads(slot,replies),b);
  a.throws(()=>ir.joinReads(slot,replies.slice(1)));
  a.throws(()=>ir.joinReads(slot,replies.reverse()));
}
for(let slot=1;slot<=8;slot++)roundTrip(slot,audio.wave(taps(.5)));
console.log('PASS published record vector, checksums, clock order, all 8 slots, chunk reconstruction, negative tests');
if(process.argv[2]){
  const bank=require('../src/js/ir-bank').fromFile(process.argv[2]);
  a.equal(bank.state().rows.length,64);
  for(let i=0;i<64;i++)roundTrip(1+i%8,bank.wav(i));
  console.log('PASS 64 T13 WAVs via simulated 83-chunk reads');
}
if(process.argv[3]){
  const report=JSON.parse(fs.readFileSync(process.argv[3],'utf8'));
  a.deepEqual(ir.cabCodes,report.cabinet_probe.t14_candidate_high_bytes);
  console.log('PASS candidate control values match 16 emulated panel positions');
}
