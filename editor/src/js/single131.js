// T13.1 single IR study. Protect 56 installed responses and all amp identities.
'use strict';
const {crc}=require('./firmware');
const hash=b=>require('crypto').createHash('sha256').update(b).digest('hex');
const shape='2bd4a4bb8d276e2bfff9de2806019fdb23fc920482aa18245d0e2841538b95bf';
const driveTestShape='80fde917ad80953003343af721d94a806644c682f4a7b48c19e20c45f53bad2d';
const micShape='1f1e5428b45ffccb8b30b15a89caf76f0fc9608647d890f7686b3961722991d1';
function inspect(arm,dsp,ram,end){
  if(arm.toString('ascii',0x2c980,0x2c983)!=='IR\0'||arm.length!==189440)return null;
  const a=Buffer.from(arm),d=Buffer.from(dsp);
  const names=[],slots=[];
  for(let i=0;i<64;i++){
    const p=i<56?0x2c684+10*i:0x2c930+10*(i-56);
    const label=a.toString('latin1',p,p+10).split('\0')[0];
    if(!/^[ -~]{1,9}$/.test(label)||a[p+9]!==0)return null;
    names.push(label);
    if(i>=56)a.fill(0,p,p+10);
    const spans=[0,1].map(rate=>{
      let pos=91*4096+(30+2*i+rate)*4128,remaining=4096;
      const parts=[];
      while(remaining){
        const len=Math.min(remaining,4096-pos%4096);
        const off=ram+4104*Math.floor(pos/4096)+8+pos%4096;
        if(i>=56)d.fill(0,off,off+len);
        parts.push([off,len]);remaining-=len;pos+=len;
      }
      return parts;
    });
    slots.push({spans});
  }
  d.fill(0,end+4,end+8);a.fill(0,a.length-4);
  const layout=hash(Buffer.concat([a,d]));
  if(!supports(layout))throw Error('Unrecognized single-IR layout '+layout);
  return {layout,slots,lcd:names,arm,dsp,ram,end,version:layout===micShape?'T13.1 Mics':layout===driveTestShape?'T13.1 Drives':'T13.1 Single IR'};
}
function page(dsp,parts){
  return Buffer.concat(parts.map(([o,n])=>dsp.subarray(o,o+n)));
}
function render(state,rows){
  const {buf,arm,dsp,slots,ram,end}=state;
  const a=Buffer.from(arm),d=Buffer.from(dsp),file=Buffer.from(buf);
  for(let i=56;i<64;i++){
    const p=0x2c930+(i-56)*10;
    const text=rows[i].name.replace(/^U[1-8] /,'').replace(/[^ -~]/g,'').trim().slice(0,6);
    if(!text)throw Error('Use a short printable name for User '+(i-55));
    a.fill(0,p,p+10);a.write('U'+(i-55)+' '+text,p,'ascii');
    rows[i].buffers.forEach((b,rate)=>{
      let from=0;
      for(const [o,n] of slots[i].spans[rate]){
        b.copy(d,o,from,from+n);from+=n;
      }
      if(from!==4096||b.length!==from)throw Error('Expected a 1024-tap response.');
    });
  }
  a.writeUInt32LE(crc(a,0,a.length-4),a.length-4);
  d.writeUInt32LE(crc(d,ram-8,end,0),end+4);
  for(let i=0;i<file.length-18;i+=1032){
    const off=file.readUInt32LE(i);
    (file.readUInt16LE(i+6)?d:a).copy(file,i+8,off,off+1024);
  }
  file.writeUInt32LE(crc(file,0,file.length-4),file.length-4);
  const checked=require('./ir-bank').inspect(file);
  if(!supports(state.layout)||checked.layout!==state.layout||!checked.arm.equals(a)||!checked.dsp.equals(d))throw Error('Single IR export mismatch.');
  return {data:file,meta:{format:'TwelveIR1',sha256:hash(file),names:rows.map(r=>r.name)}};
}
function supports(layout){return layout===shape||layout===driveTestShape||layout===micShape;}
module.exports={inspect,page,render,shape,supports};
