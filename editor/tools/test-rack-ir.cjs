'use strict';
const assert=require('node:assert/strict'),crypto=require('node:crypto');
const RackIR=require('../src/js/rack-ir'),wire=require('../src/js/user-ir-lab');
function mock(){
  // Implements the public protocol independently of the editor's MIDI link.
  const device={slots:[],stores:0,id:Buffer.alloc(16,17)};
  const u=n=>[n>>7,n&127],name=s=>[s.length,...Buffer.from(s)];
  function receive(packet,emit){
    const [f0,a,b,d,k,h,c]=packet;
    assert.deepEqual([f0,a,b,d,k,h,packet.at(-1)],[240,19,11,0,1,121,247]);
    const data=wire.unpack(packet.slice(7,-1)),slot=data[0],r=device.slots[slot];
    const mask=()=>device.slots.reduce((m,s,i)=>s?m|(1<<(i-1)):m,0);
    const send=(body=[],status=0)=>emit([240,19,11,0,18,121,c,status,...body,247]);
    if(device.drop===c)return;
    switch(c){
    case 96:return send([1,...u(190),3,1,...u(mask()),...wire.pack(device.id)]);
    case 97:return send(r?[slot,1,0,0,0,r.gen,...name(r.name)]:[slot,0,0,0,0,0,0]);
    case 98:device.data=Buffer.alloc(0);return send([0,0]);
    case 99:
      assert.equal(data[1]*112,device.data.length);
      device.data=Buffer.concat([device.data,data.subarray(2)]);
      return send(u(device.data.length+(device.gap?1:0)));
    case 100:{
      const bytes=device.data,meta=wire.inspect(slot,bytes);
      const gen=(r?.gen||0)+1;device.stores++;
      bytes.writeBigUInt64LE(BigInt(gen),9);
      crypto.createHash('sha256').update(bytes.subarray(0,512)).digest().copy(bytes,8712);
      device.slots[slot]={bytes,gen,name:meta.name};
      if(!device.missed)emit([240,19,11,15,2,121,106,slot,0,0,...u(mask()),0,0,0,gen,...name(meta.name),247]);
      device.last=slot;return send();
    }
    case 101:return send([2,0,device.last,...u(9216)]);
    case 102:{
      if(device.busy){device.busy=false;return send([],1);}
      const i=data[2],payload=Buffer.from(r.bytes.subarray(i*112,i*112+112));
      if(device.corrupt&&i===12)payload[2]^=1;
      return send([0,i,...wire.pack(payload)]);
    }
    default:throw Error('Unexpected MIDI command');
    }
  }
  device.receive=receive;
  return device;
}
module.exports=mock;
if(require.main===module)(async()=>{
  const dev=mock(),link=new RackIR(frame=>dev.receive(frame,reply=>{
    link.receive(reply.slice(0,3));link.receive([248]);link.receive(reply.slice(3));
  }),100);
  const saved=[];
  const make=n=>wire.record(n,'Rack '+n,Buffer.alloc(4096,n),Buffer.alloc(4096,n+1));
  let snapshot=await link.list();
  for(let slot=1;slot<=8;slot++)snapshot=await link.store(snapshot,slot,make(slot),old=>saved.push(old));
  assert.equal(snapshot.mask,255);assert.equal(saved.length,0);
  dev.busy=dev.missed=true;
  snapshot=await link.store(snapshot,8,make(8),old=>saved.push(old));
  assert.equal(saved.length,1);assert.equal(wire.inspect(8,saved[0]).generation,1n);
  assert.equal(snapshot.slots[7].generation,2);
  dev.missed=false;
  const upload=()=>link.store(snapshot,8,make(8),()=>{});
  dev.gap=true;await assert.rejects(upload,/offset/);dev.gap=false;
  dev.id[0]++;await assert.rejects(upload,/changed/);dev.id[0]--;
  dev.drop=99;await assert.rejects(upload,/No response/);dev.drop=null;
  assert.equal(dev.stores,9);
  await assert.rejects(link.store(snapshot,8,make(8),()=>{dev.corrupt=true;}),/mismatch/);
  assert.equal(dev.stores,10);
  console.log('PASS 8 slots, fragmented replies, early and missing events, busy, backup, stale device, offsets, timeout and failed readback');
})().catch(e=>{console.error(e);process.exitCode=1;});
