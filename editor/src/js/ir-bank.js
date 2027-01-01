// T10 through T13 have different writable IR banks. Mask only those pages.
// The digest below fixes the rest of the local template, including address maps.
'use strict';
const fs=require('fs'),crypto=require('crypto'),path=require('path');
const {parse,crc}=require('./firmware'),{convert,wave}=require('./ir-audio');
const cabs=[0,1,2,4,5,6,7,8], hash=b=>crypto.createHash('sha256').update(b).digest('hex');
const shape11='158c49752974020df0b42d89ae0a32fcc0180ec75a4aefb77f008ccc3635e23e';
const clubShape='6154aaf889655cabc2a0b91bf2d796992d061ae5fe38de2120a7bd774354988a';
const t13Knob='40c9d55140fe986cd508160290ad4a70625ea7b7deaa65f0d1b279acc711f7be';
const t13Gain='752802e11b84ee2c2295e6ca07fb9938696b801b21e296fda60c1c1aad405b70';
const shape12='570ebf52db86718019b3e63506b67d44f54b165b23a6737ab3187525334013b6';
const shape='a4fd076646c0582dea4106b390740f68ad67a7a64e74d1006e67a2eec1e358cd';
const check=(ok,msg)=>{if(!ok)throw Error(msg||'Unsupported IR layout')};
function inspect(buf){
  const fw=parse(buf);
  const family=fw.count===64?'T12':fw.entries[3]?.label==='Boosted'?'T11':'T10';
  const writable=family==='T10'?cabs:cabs.slice(0,4);
  const dsp=Buffer.alloc(5282816),arm=Buffer.alloc(189440);
  for(let i=0;i<buf.length-18;i+=1032)
    buf.copy(buf.readUInt16LE(i+6)?dsp:arm,buf.readUInt32LE(i),i+8,i+1032);
  let p=8,table,ram,end;
  for(let i=0;i<=10;i++){
    const q=p+12+dsp.readUInt32LE(p+8);
    if(i===8)table=p+12+0x806d4598-dsp.readUInt32LE(p+4);
    if(i===10){ram=p+12;end=q;}
    p=q+12;
  }
  const used=new Set(),masked=Buffer.from(dsp),slots=[];
  for(const cab of writable)for(let j=0;j<16;j++){
    const offsets=[0,4].map(col=>{
      const at=table+320*cab+16*j+col,address=dsp.readUInt32LE(at);
      const k=(address-0x80011ce0)/4096,off=ram+4104*k;
      check(Number.isInteger(k)&&k>=0&&k<480&&(k<288||k>=320)&&!used.has(k)&&
        dsp.readUInt32LE(at+4800)===address && dsp.readUInt32LE(off)===4096 && dsp.readUInt32LE(off+4)===address);
      used.add(k);masked.fill(0,off+8,off+4104);
      return off+8;
    });
    slots.push({cab,mic:j>>1,on:!(j&1),offsets});
  }
  masked.fill(0,end+4,end+8);
  const layout=hash(Buffer.concat([arm,masked]));
  const version=family==='T12' && [t13Knob,t13Gain].includes(layout)?'T13':family;
  return {dsp,slots,ram,end,version,layout};
}
const title=s=>String(s||'').replace(/[\x00-\x1f\x7f]/g,' ').trim().slice(0,64);
function openBank(buf,meta){
  const {dsp,slots,ram,end,version,layout}=inspect(buf);
  check((version==='T13'&&[t13Knob,t13Gain].includes(layout))||(version==='T12'&&layout===clubShape)||layout===({T10:shape,T11:shape11,T12:shape12})[version],'Choose a T10, T11, T12 or T13 IR build or one of its exports.');
  const digest=hash(buf);
  const named=meta?.format==='TwelveIR1'&&meta.sha256===digest&&Array.isArray(meta.names)&&
    meta.names.length===slots.length&&meta.names.every(v=>typeof v==='string'&&title(v));
  let rows=slots.map((s,i)=>({
    name:named?title(meta.names[i]):'IR '+String(i+1).padStart(3,'0'),
    buffers:s.offsets.map(o=>Buffer.from(dsp.subarray(o,o+4096)))
  }));
  let undo=[];
  function put(changes){
    undo.push(changes.map(([i])=>[i,rows[i]]));
    if(undo.length>64)undo.shift();
    changes.forEach(([i,r])=>rows[i]=r);
  }
  function render(){
    const raw=Buffer.from(dsp),data=Buffer.from(buf);
    rows.forEach((r,i)=>r.buffers.forEach((b,k)=>b.copy(raw,slots[i].offsets[k])));
    raw.writeUInt32LE(crc(raw,ram-8,end,0),end+4);
    for(let i=0;i<data.length-18;i+=1032)if(data.readUInt16LE(i+6)===1){
      const off=data.readUInt32LE(i);
      raw.copy(data,i+8,off,off+1024);
    }
    data.writeUInt32LE(crc(data,0,data.length-4),data.length-4);
    const again=inspect(data);
    check(again.layout===layout,'Unexpected change outside IR pages');
    rows.forEach((r,i)=>r.buffers.forEach((b,k)=>{
      const off=again.slots[i].offsets[k];
      check(b.equals(again.dsp.subarray(off,off+4096)),'IR readback mismatch');
    }));
    return {data,meta:{format:'TwelveIR1',sha256:hash(data),names:rows.map(r=>r.name)}};
  }
  function valid(i){check(Number.isInteger(i)&&i>=0&&i<slots.length,'Invalid slot');}
  return {
    digest,render,
    importBytes(i,files){
      valid(i);check(files?.length&&files.length<=slots.length-i,'Too many WAVs for the remaining slots.');
      put(files.map(({name,bytes},j)=>{
        check(bytes instanceof Uint8Array && bytes.length<=16777216 && /\.wav$/i.test(name),'Choose WAV files only.');
        return [i+j,{...convert(Buffer.from(bytes)),name:title(path.parse(name).name)||'IR'}];
      }));
    },
    state:()=>({version,cabKnob:layout===t13Knob,named:!!named,dirty:!!undo.length,rows:rows.map((r,i)=>({
      name:r.name,cab:slots[i].cab,mic:slots[i].mic,on:slots[i].on,rate:r.rate,frames:r.frames
    }))}),
    replace(i,files){
      valid(i);check(files.length&&files.length<=slots.length-i,'Select fewer files or start at an earlier slot. Nothing changed.');
      put(files.map((file,j)=>{
        try{
          check(path.extname(file).toLowerCase()==='.wav'&&fs.statSync(file).isFile()&&fs.statSync(file).size<=16777216,'Expected a WAV up to 16 MB.');
          return [i+j,{...convert(fs.readFileSync(file)),name:title(path.parse(file).name)||'IR'}];
        }catch(err){throw Error(path.basename(file)+' — '+err.message);}
      }));
    },
    swap(i,j){valid(i);valid(j);if(i!==j)put([[i,rows[j]],[j,rows[i]]]);},
    rename(i,name){valid(i);check(title(name),'Enter a name');put([[i,{...rows[i],name:title(name)}]]);},
    back(){(undo.pop()||[]).forEach(([i,r])=>rows[i]=r);},
    wav(i){valid(i);return wave(rows[i].buffers[0]);}
  };
}
function fromFile(file){
  check(fs.statSync(file).size===5515026);
  let meta;
  try{
    const p=file+'.irs.json';
    if(fs.statSync(p).size<=65536)meta=JSON.parse(fs.readFileSync(p,'utf8'));
  }catch{}
  return openBank(fs.readFileSync(file),meta);
}
function save(bank,file){
  check(path.extname(file).toLowerCase()==='.dfu','Use the .dfu extension.');
  const {data,meta}=bank.render(),labels=file+'.irs.json';
  check(!fs.existsSync(file)&&!fs.existsSync(labels),'Choose a new name. Existing firmware and labels will be preserved.');
  const created=[];
  function write(name,bytes){
    const fd=fs.openSync(name,'wx');created.push(name);
    try{fs.writeFileSync(fd,bytes);fs.fsyncSync(fd);}finally{fs.closeSync(fd);}
  }
  try{
    write(labels,JSON.stringify(meta,null,2)+'\n');
    write(file,data);
    const verified=fromFile(file);
    check(verified.digest===meta.sha256&&verified.state().named,'Disk verification failed');
  }catch(err){for(const f of created.reverse())try{fs.unlinkSync(f);}catch{}throw err;}
  return meta;
}
module.exports={openBank,fromFile,save,inspect};
