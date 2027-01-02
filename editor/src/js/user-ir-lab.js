// Pure User IR record and wire encoding. The separate rack-ir client manages MIDI.
// Wire format and slot record credit: Koen de Boeve, elevenrack-community.
// https://github.com/kdbo/elevenrack-community/blob/main/docs/user-ir-editor-integration.md
'use strict';
const {createHash}=require('node:crypto');
const audio=require('./ir-audio');
const digest=b=>createHash('sha256').update(b).digest();
function requireValid(ok,why){if(!ok) throw new Error(why);}
function slotNumber(n){
  requireValid(Number.isInteger(n)&&n>=1&&n<=8,'Invalid User IR slot');
  return n;
}
// Top seven bits of the signed panel values obtained in the b190 panel simulation.
// This table is experimental. Keep stock and T13 MIDI routing independent.
const cabCodes=Object.freeze([64,72,81,89,98,106,115,123,4,12,21,29,38,46,55,63]);
function validTaps(b){
  requireValid(Buffer.isBuffer(b)&&b.length===4096,'Expected 1024 float32 taps');
  let active=false;
  for(let i=0;i<b.length;i+=4){
    const x=b.readFloatLE(i);
    requireValid(Number.isFinite(x),'Nonfinite tap');
    if(x!==0) active=true;
  }
  requireValid(active,'Silent IR');
}
function record(slot,name,taps44,taps48){
  slotNumber(slot);
  requireValid(typeof name==='string'&&name.length>=1&&name.length<=31&&!/[^ -~]/.test(name),'Invalid IR name');
  validTaps(taps44);validTaps(taps48);
  const b=Buffer.alloc(9216,255);
  b.write('ERIRN001');b[8]=slot;b.writeBigUInt64LE(1n,9);
  b.fill(0,17,49);b.write(name,17,'ascii');
  taps44.copy(b,512);taps48.copy(b,4608);
  digest(taps44).copy(b,49);digest(taps48).copy(b,81);
  b.write('ERIRNC01',8704);digest(b.subarray(0,512)).copy(b,8712);
  return b;
}
function fromWav(slot,name,bytes){
  // Keep Twelve Edit's conservative bank gain and swap clocks into record order.
  const [taps48,taps44]=audio.convert(bytes).buffers;
  return record(slot,name,taps44,taps48);
}
function inspect(slot,b){
  slotNumber(slot);
  requireValid(Buffer.isBuffer(b)&&b.length===9216&&b[8]===slot,'Wrong slot or record length');
  const name=b.subarray(17,49).toString('latin1').split('\0')[0];
  const generation=b.readBigUInt64LE(9);
  const rebuilt=record(slot,name,b.subarray(512,4608),b.subarray(4608,8704));
  rebuilt.writeBigUInt64LE(generation,9);
  digest(rebuilt.subarray(0,512)).copy(rebuilt,8712);
  requireValid(rebuilt.equals(b),'IR record mismatch');
  return {slot,name,generation};
}
function pack(data){
  const out=[];
  for(let i=0;i<data.length;i+=7){
    const start=out.length;out.push(0);
    for(let j=0;j<7&&i+j<data.length;j++){
      const v=data[i+j];
      out[start]|=(v>>7)<<j;out.push(v&127);
    }
  }
  return Buffer.from(out);
}
function unpack(data){
  const out=[];
  for(let i=0;i<data.length;i+=8){
    const n=Math.min(7,data.length-i-1),mask=data[i];
    requireValid(n>0&&mask<(1<<n),'Invalid high-bit mask');
    for(let j=0;j<n;j++){
      const lo=data[i+1+j];requireValid(lo<128,'Invalid MIDI byte');
      out.push(lo|(((mask>>j)&1)<<7));
    }
  }
  return Buffer.from(out);
}
function split(slot,b){
  inspect(slot,b);
  return Array.from({length:83},(_,i)=>pack(Buffer.concat([Buffer.from([0,i]),b.subarray(i*112,(i+1)*112)])));
}
function joinReads(slot,bodies){
  requireValid(bodies.length===83,'Incomplete read');
  const data=[];
  for(let i=0;i<83;i++){
    const b=bodies[i];
    requireValid(Buffer.isBuffer(b)&&b[0]===0&&b[1]===i&&b.length<=130,'Wrong read sequence');
    const page=unpack(b.subarray(2));
    requireValid(page.length<=(112)&&page.length>=(i===82?32:112),'Invalid read length');
    data.push(page);
  }
  const out=Buffer.concat(data).subarray(0,9216);
  inspect(slot,out);
  return out;
}
module.exports={cabCodes,record,fromWav,inspect,pack,unpack,split,joinReads};
