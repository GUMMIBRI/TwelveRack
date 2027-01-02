// T10 through T13 have different writable IR banks. Mask only those pages.
// The digest below fixes the rest of the local template, including address maps.
'use strict';
const fs=require('fs'),crypto=require('crypto'),path=require('path');
const single=require('./single131');
const {parse,crc}=require('./firmware'),{convert,wave}=require('./ir-audio');
const cabs=[0,1,2,4,5,6,7,8], hash=b=>crypto.createHash('sha256').update(b).digest('hex');
const shape11='158c49752974020df0b42d89ae0a32fcc0180ec75a4aefb77f008ccc3635e23e';
const clubShape='6154aaf889655cabc2a0b91bf2d796992d061ae5fe38de2120a7bd774354988a';
const t13Knob='40c9d55140fe986cd508160290ad4a70625ea7b7deaa65f0d1b279acc711f7be';
const t13Gain='752802e11b84ee2c2295e6ca07fb9938696b801b21e296fda60c1c1aad405b70';
// Internal 32-response lab. Only allow the measured scaffold, keep exports disabled.
const lab32='1f644abb31cac2c6cd0aca80a4a795795d6882c7833aa37bd6f9b17bd7849def';
const lab56='9a0e2607da58f206efb24db734ba28712259440fdb6f70588f765601eb070982';
const labShape=layout=>layout===lab32||layout===lab56;
const shape12='570ebf52db86718019b3e63506b67d44f54b165b23a6737ab3187525334013b6';
const shape='a4fd076646c0582dea4106b390740f68ad67a7a64e74d1006e67a2eec1e358cd';
const check=(ok,msg)=>{if(!ok)throw Error(msg||'Unsupported IR layout')};
function inspect(buf){
  const fw=parse(buf);
  const family=fw.count===64?'T12':fw.entries[3]?.label==='Boosted'?'T11':'T10';
  const compact=fw.count===64&&fw.entries[43]?.label==='Boosted 5153';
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
  const picker=compact&&single.inspect(arm,dsp,ram,end);
  if(picker)return picker;
  const used=new Set(),masked=Buffer.from(dsp),slots=[];
  const n=compact?arm[0x2ca2e]:writable.length*16;
  if(compact&&n===32){
    for(const [alias,src] of [[2,0],[4,1]])for(const copy of [0,4800]){
      const p=table+copy+320*alias,q=table+copy+320*src;
      check(dsp.subarray(p,p+256).equals(dsp.subarray(q,q+256)),'IR alias mismatch.');
    }
  }
  if(compact&&n===56)for(const copy of [0,4800]){
    const q=table+copy,p=q+320*4+128;
    check(dsp.subarray(p,p+128).equals(dsp.subarray(q,q+128)),'Legacy IR alias mismatch.');
  }
  check(!compact||n===32||n===56,'Unknown lab size.');
  for(const cab of writable)for(let j=0;j<16&&slots.length<n;j++){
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
  const version=compact&&labShape(layout)?'T13.1 lab':family==='T12' && [t13Knob,t13Gain].includes(layout)?'T13':family;
  const lcd=labShape(layout)?slots.map((_,i)=>arm.toString('ascii',0x2c72c+10*i,0x2c72c+10*i+10).split('\0')[0]):null;
  return {dsp,slots,ram,end,version,layout,lcd};
}
const title=s=>String(s||'').replace(/[\x00-\x1f\x7f]/g,' ').trim().slice(0,64);
function openBank(buf,meta){
  const parsed=inspect(buf);
  if(single.supports(parsed.layout)){
    const digest=hash(buf),named=meta?.format==='TwelveIR1'&&meta.sha256===digest&&meta.names?.length===64;
    const rows=parsed.slots.map((s,i)=>({name:(named&&title(meta.names[i]))||parsed.lcd[i],
      buffers:s.spans.map(sp=>single.page(parsed.dsp,sp))}));
    return draft({...parsed,buf,digest,named:true,rows});
  }
  const {dsp,slots,ram,end,version,layout,lcd}=parsed;
  check(labShape(layout)||(version==='T13'&&[t13Knob,t13Gain].includes(layout))||(version==='T12'&&layout===clubShape)||layout===({T10:shape,T11:shape11,T12:shape12})[version],'Choose a T10, T11, T12 or T13 IR build or one of its exports.');
  const digest=hash(buf);
  const named=meta?.format==='TwelveIR1'&&meta.sha256===digest&&Array.isArray(meta.names)&&
    meta.names.length===slots.length&&meta.names.every(v=>typeof v==='string'&&title(v));
  let rows=slots.map((s,i)=>({
    name:named?title(meta.names[i]):lcd?lcd[i]:'IR '+String(i+1).padStart(3,'0'),
    buffers:s.offsets.map(o=>Buffer.from(dsp.subarray(o,o+4096)))
  }));
  return draft({buf,dsp,slots,ram,end,version,layout,lcd,digest,named,rows});
}
// A data-only local preview, containing panel metadata and the pairs of
// IR pages. It has no flash image, transport, or on-device model numbers.
function preview131(file){
  check(fs.statSync(file).size===618192,'Unexpected preview length.');
  const bytes=fs.readFileSync(file),digest=hash(bytes);
  check(digest==='2031e156e7b6e29c7a64104fe61a47b98426a89ce043aea01e483744f694bb5c','Unexpected preview data.');
  const {entries,ir,models}=JSON.parse(bytes);
  const slots=ir.map((r,i)=>({cab:[0,1,2,4][i>>4],mic:(i%16)>>1,on:!(i&1)}));
  const rows=ir.map(({name,pcm})=>{
    const data=Buffer.from(pcm,'base64');
    check(data.length===8192);
    return {name,buffers:[data.subarray(0,4096),data.subarray(4096)]};
  });
  const version='T13.1 lab';
  const bank=draft({version,layout:lab56,slots,lcd:rows.map(r=>r.name),digest,named:true,rows});
  const cabFile=path.join(path.dirname(file),'Original 15.t12cabs');
  if(fs.existsSync(cabFile)){
    const stock=fs.readFileSync(cabFile);
    check(stock.length===480*4096&&hash(stock)==='b7f58fe0827776cae1d27e807499aafcc3be51cc96ecf70aabc49629f518fbf7','Invalid original cabinet data.');
    bank.exportPair=({left,right,cc,axis,trim=0,invert=false})=>{
      check(typeof axis==='boolean','Invalid axis.');
      const mixer=require('./route14');
      mixer.mode(cc);
      if(Number.isInteger(left)&&Number.isInteger(right)){
        check(left>=0&&left<15&&right>=0&&right<8,'Invalid cabinet or mic.');
        const p=8192*(16*left+2*right+Number(!axis));
        return wave(stock.subarray(p,p+4096));
      }
      const source=(v,isLeft=false)=>{
        if(isLeft&&Number.isInteger(v)){
          check(v>=0&&v<15,'Invalid cabinet.');
          const p=8192*(16*v+require('./native131').fixed[v]);
          return Float64Array.from({length:1024},(_,i)=>stock.readFloatLE(p+i*4));
        }
        if(v==='off')return null;
        check(typeof v==='string'&&/^ir:(0|[1-9][0-9]?)$/.test(v)&&+v.slice(3)<56,'Choose an IR or Off.');
        const b=rows[+v.slice(3)].buffers[0];
        return Float64Array.from({length:1024},(_,i)=>b.readFloatLE(i*4));
      };
      check(left!=='off'||right!=='off','Both slots are off.');
      const taps=mixer.combine(source(left,true),source(right),{cc,trim,invert});
      const page=Buffer.alloc(4096);
      for(let i=0;i<1024;i++){
        const fade=taps.length>1024&&i>=960?.5+.5*Math.cos(Math.PI*(i-959)/64):1;
        page.writeFloatLE(taps[i]*fade,i*4);
      }
      return wave(page);
    };
  }
  const map={version,filename:'Offline preview · Local patches only',expanded:true,stock15:!!bank.exportPair,
    count:entries.length,entries,digest,models,ir:{...bank.state(),stock15:!!bank.exportPair},preview:true};
  return {map,bank};
}
function draft({buf,arm,dsp,slots,ram,end,version,layout,lcd,digest,named,rows}){
  let undo=[];
  function put(changes){
    if(single.supports(layout))check(changes.every(([i])=>i>=56&&i<64),'Choose a user slot from 57 to 64. The first 56 are fixed.');
    undo.push(changes.map(([i])=>[i,rows[i]]));
    if(undo.length>64)undo.shift();
    changes.forEach(([i,r])=>rows[i]=r);
  }
  function render(){
    if(single.supports(layout))return single.render({buf,arm,dsp,slots,ram,end,layout},rows);
    check(!labShape(layout),'T13.1 is an offline DSP test. Save a routing project instead.');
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
  function mixPages(left,right,{cc,trim,invert,shorten}){
    const router=require('./route14');
    const read=(item,k)=>!item?null:Float64Array.from({length:1024},(_,j)=>item.buffers[k].readFloatLE(4*j));
    return [0,1].map(k=>{
      const taps=router.combine(read(left,k),read(right,k),{cc,trim,invert});
      if(taps.length>1024)check(shorten===true,'Series needs permission to shorten the tail.');
      const out=Buffer.alloc(4096);
      let energy=0;
      for(let i=0;i<1024;i++){
        const fade=taps.length>1024&&i>=960?.5+.5*Math.cos(Math.PI*(i-959)/64):1;
        const v=Math.fround(taps[i]*fade);
        check(Number.isFinite(v)&&Math.abs(v)<=16,'Mix exceeds the supported tap range.');
        out.writeFloatLE(v,i*4);energy+=v*v;
      }
      check(energy>1e-12,'The saved part of this IR is silent.');
      return out;
    });
  }
  return {
    digest,render,
    // Local overrides are scoped to one verified single-IR image. Restore
    // both clock rates without normalizing the exported 48 kHz WAV again.
    restoreUser(i,name,buffers){
      check(single.supports(layout)&&Number.isInteger(i)&&i>=56&&i<64,'Invalid user position.');
      check(!undo.length&&typeof name==='string'&&title(name)&&buffers.length===2,'Invalid user response.');
      for(const b of buffers){
        check(Buffer.isBuffer(b)&&b.length===4096,'Invalid IR length.');
        let power=0;
        for(let k=0;k<4096;k+=4)power+=b.readFloatLE(k)**2;
        check(power>0&&power<=.130,'Invalid user response level.');
      }
      rows[i]={name:title(name),buffers,local:true};
    },
    placeRoute(dest,project,label){
      valid(dest);
      put([[dest,this.renderRoute(project,label)]]);
    },
    renderRoute(project,label){
      const route=require('./nam-route').route(project.slots,project.cc,project.trim,project.invert);
      check(route.slots.some(s=>s.kind!=='off')&&title(label),'Choose at least one sound and name the IR.');
      const sources=route.slots.map(s=>{
        if(s.kind==='off')return null;
        if(s.kind==='nam')return require('./nam-ir').convertedSlot(s);
        check(s.kind==='ir','Only NAM and IR sources can be rendered. Set unused slots to Off.');
        const page=Buffer.from(s.f32le,'base64');
        const original=rows.find(r=>r.buffers[0].equals(page));
        if(original)return original;
        // Keep the exact 48 kHz page and match its scale at the alternate clock.
        const alt=convert(wave(page)).buffers;
        let dot=0,power=0;
        for(let n=0;n<960*4;n+=4){
          const x=alt[0].readFloatLE(n);dot+=page.readFloatLE(n)*x;power+=x*x;
        }
        check(power>1e-12,'Cannot scale the imported response.');
        const b=Buffer.alloc(4096);
        for(let n=0;n<4096;n+=4)b.writeFloatLE(alt[1].readFloatLE(n)*dot/power,n);
        return {buffers:[page,b]};
      });
      const buffers=mixPages(...sources,{...route,shorten:project.shorten});
      return {buffers,name:title(label)};
    },
    blend({a,b,dest,percent,invert,name,cc,trim=0,shorten=false}){
      if(cc!==undefined){
        valid(dest);
        for(const i of [a,b])if(i!==-1)valid(i);
        check(a!==b&&dest!==a&&dest!==b,'Choose different sources and a separate destination.');
        check(typeof name==='string'&&title(name),'Name the blend.');
        const buffers=mixPages(rows[a],rows[b],{cc,trim,invert,shorten});
        put([[dest,{name:title(name),buffers}]]);
        return;
      }
      valid(a);valid(b);valid(dest);
      check(a!==b&&dest!==a&&dest!==b,'Choose two sources and a separate destination.');
      check(Number.isInteger(percent)&&percent>=0&&percent<=100&&typeof invert==='boolean','Invalid blend.');
      check(typeof name==='string'&&title(name),'Name the blend.');
      const mix=percent/100;
      const buffers=rows[a].buffers.map((x,k)=>{
        const y=rows[b].buffers[k],out=Buffer.alloc(4096);
        let energy=0,reference=0;
        for(let p=0;p<4096;p+=4){
          const u=x.readFloatLE(p)*(1-mix),v=y.readFloatLE(p)*mix;
          const sample=u+(invert?-v:v);
          check(Number.isFinite(sample),'Invalid source tap.');
          energy+=sample*sample;reference+=u*u+v*v;
          out.writeFloatLE(sample,p);
        }
        check(energy>1e-12&&energy>reference*1e-4,'Almost complete cancellation. Change the blend or polarity.');
        return out;
      });
      put([[dest,{name:title(name),buffers}]]);
    },
    importBytes(i,files){
      valid(i);check(files?.length&&files.length<=slots.length-i,'Too many WAVs for the remaining slots.');
      put(files.map(({name,bytes},j)=>{
        check(bytes instanceof Uint8Array && bytes.length<=16777216 && /\.wav$/i.test(name),'Choose WAV files only.');
        return [i+j,{...convert(Buffer.from(bytes)),name:title(path.parse(name).name)||'IR'}];
      }));
    },
    state:()=>({version,single131:single.supports(layout),cabKnob:layout===t13Knob||!!lcd,aliases:layout===lab32?{2:0,4:1}:{},offlineLab:!!lcd&&!single.supports(layout),named:!!named||!!lcd,dirty:!!undo.length,rows:rows.map((r,i)=>({
      name:r.name,cab:slots[i].cab,mic:slots[i].mic,on:slots[i].on,rate:r.rate,frames:r.frames,...(r.local?{local:true}:{})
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
module.exports={openBank,fromFile,save,inspect,preview131};
