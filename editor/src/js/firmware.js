// Twelve Edit • local 2.0.1 firmware reader, no transport or code execution.
(function(root) {
  'use strict';
  const crcTable = Uint32Array.from({length:256}, (_, x) => {
    for(let i=0;i<8;i++) x=(x>>>1)^((x&1)?0xedb88320:0);
    return x>>>0;
  });
  function crc(bytes,start=0,end=bytes.length,seed=0xffffffff) {
    for(let p=start;p<end;p++) seed=(seed>>>8)^crcTable[(seed^bytes[p])&255];
    return seed>>>0;
  }
  function check(ok,msg) { if(!ok) throw Error(msg); }
  function view(bytes) {
    const d=new DataView(bytes.buffer,bytes.byteOffset,bytes.length);
    return {u:p=>d.getUint32(p,true),h:p=>d.getUint16(p,true),s:p=>d.getInt32(p,true)};
  }
  function parse(bytes) {
    const b=bytes instanceof Uint8Array?bytes:new Uint8Array(bytes);
    const {u,h}=view(b), end=b.length-18;
    const nand=b.length===5649186;
    const distribution=nand&&h(end+8)===0x110;
    check((nand||b.length===5515026) && h(end)===0xb811 && h(end+2)===(nand?0x2002:0x2001) &&
      h(end+4)===0xb011 && h(end+6)===0xdba && (distribution||h(end+8)===256) &&
      u(end+10)===0x12444655,'Choose a complete supported Eleven Rack firmware file.');
    check(crc(b)===0,'The DFU checksum failed.');
    const arm=new Uint8Array(nand?193536:189440),dsp=new Uint8Array(nand?5411840:5282816);
    const dest=[arm,dsp],next=[0,0];
    for(let p=0;p<end;p+=1032){
      const i=h(p+6),off=u(p);
      check(i<2 && off===next[i] && h(p+4)===1024 && off+1024<=dest[i].length,'Invalid DFU record.');
      dest[i].set(b.subarray(p+8,p+1032),off);next[i]+=1024;
    }
    const a=view(arm),d=view(dsp),n=a.u(8);
    check(next.every((x,i)=>x===dest[i].length) && a.u(0)===0xb0110dba && n<=arm.length &&
      n>=0x2e030 && crc(arm,0,n)===0 && !arm.subarray(n).some(Boolean),'Invalid controller.');
    check(!d.u(0)&&d.u(4)===0x58535903,'Missing DSP header.');
    let p=8,ram;
    for(let i=0;i<(nand?33:14);i++) {
      const size=d.u(p+8),q=p+12+size;
      check(d.u(p)===0x58535901 && size>0 && q+12<=dsp.length &&
        d.u(q)===0x58535902 && d.s(q+8)===-24-size && crc(dsp,p+4,q,0)===d.u(q+4),'Invalid DSP section.');
      if(i===10) ram=dsp.subarray(p+12,q);
      p=q+12;
    }
    check(d.u(p)===0x58535906 && !dsp.subarray(p+8).some(Boolean),'Invalid DSP end.');
    const count=arm[0x6b9a],table=a.u(0x506c)-0x48000;
    check([33,40,64].includes(count) && table>=0x205c4 && table+count*4<=n-4 &&
       [0x59a4,0x5f58,0x6f14].every(pos=>a.u(pos)===table+0x48000),'Unsupported amp table.');
    const entries=Array.from({length:count},(_,i)=>{
      const pos=a.u(table+4*i)-0x48000;
      check(pos>=0x20648 && pos<n-4,'Invalid amp name pointer.');
      const text=arm.subarray(pos,Math.min(n-4,pos+64)), len=text.indexOf(0);
      check(len>0 && text.subarray(0,len).every(c=>c>=32&&c<127),'Invalid amp name.');
      return {slot:i+1,label:String.fromCharCode(...text.subarray(0,len)),profile:i};
    });
    if(count===33) {
      check(table===0x205c4 && arm[0x8f22]===33,'Unsupported stock layout.');
      return {count,entries,expanded:false};
    }
    check([0x8f22,0x992c,0xb33a,0xb4a4,0xc900,0xc914,0xc95a,0xc96c,0xc9c8].every(x=>arm[x]===count),
      'This build contains '+count+' records but lacks the expanded selector. Choose a supported build from T6 onward.');
    // Decode the controller's Thumb BL targets to locate its profile and feedback maps.
    function map(offset,skip,first){
      const x=a.h(offset),y=a.h(offset+2);
      check((x&0xf800)===0xf000 && (y&0xf800)===0xf800,'Unknown control routing.');
      const start=offset+4+((((x&2047)<<12)|((y&2047)<<1))<<9>>9);
      check(start>=0x2e02c && start+skip+count<=n-4 && a.h(start)===first,'Unknown control table.');
      return arm.subarray(start+skip,start+skip+count);
    }
    const profiles=map(0x11db4,24,0xb401), feedback=map(0xc916,16,0x2800|count);
    for(const copy of [map(0x12110,24,0xb401),map(0x1295c,24,0xb401),
        map(0x110dc,16,0x2b00|count),map(0x12850,24,0x4804)]) {
      check(profiles.every((v,i)=>v===copy[i]&&v<33),'Inconsistent amp control profiles.');
    }
    const other=map(0xc970,16,0x2800|count);
    check(feedback.every((v,i)=>v===other[i] && (v*count>>7)===i),'Inconsistent amp selection.');
    // DSP1 stores the model rows, name pointers and key/index pairs on contiguous
    // 1x15 response pages. Both layouts start at page 297.
    const keyOffset=count*(1304+4),pageCount=Math.ceil((keyOffset+8*count)/4096);
    const r=view(ram),base=0x8013ace0,body=new Uint8Array(4096*pageCount),pages=new Set();
    for(let page=288;page<320;page++){
      const pos=page*4104, address=r.u(pos+4)-base;
      if(address<0||address>=body.length)continue;
      check(r.u(pos)===4096 && address%4096===0 && !pages.has(address),'Invalid amp data pages.');
      pages.add(address);body.set(ram.subarray(pos+8,pos+4104),address);
    }
    check(pages.size===pageCount,'Incomplete amp data.');
    const keySet=new Set(),mem=view(body);
    entries.forEach((e,i)=>{
      const k=keyOffset+8*i;
      e.id=mem.u(k);e.profile=profiles[i];e.v0=(feedback[i]+64)&127;
      check(mem.u(k+4)===i&&!keySet.has(e.id),'Invalid rig ID table.');
      keySet.add(e.id);
    });
    if(nand){
      check(typeof module!=='undefined' && module.exports && count===64,'Use Twelve Edit to verify this NAND build.');
      return {count,entries,expanded:true,...require('./nand131').inspect(arm,dsp,crc,distribution?b:null)};
    }
    return {count,entries,expanded:true};
  }
  if(typeof module!=='undefined'&&module.exports)module.exports={parse,crc};
  else root.RackFirmware={parse};
})(globalThis);
