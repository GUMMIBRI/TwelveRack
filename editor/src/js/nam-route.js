// Twelve Edit offline two-slot interchange. No firmware writes or device IDs.
'use strict';
const crypto=require('crypto'),{mode}=require('./route14');
const sha=b=>crypto.createHash('sha256').update(b).digest('hex');
const kernels=[...Array(14).fill(6),15,15,...Array(7).fill(6)];
const cycle=[1,3,7,17,41,101,239],dilations=[...cycle,...cycle,1,13,...cycle];
const check=(x,message='Unsupported NAM. Choose a 48 kHz A2 Lite capture with 3 channels and 23 layers.')=>{if(!x)throw Error(message)};
const same=(a,b)=>Array.isArray(a)&&a.length===b.length&&a.every((v,i)=>v===b[i]);
function slot(kind,name,data){
  check(['nam','ir','off'].includes(kind)&&typeof name==='string'&&name.trim()&&name.length<=128,'Invalid slot');
  check(data.length===({nam:7484,ir:4096,off:0})[kind],'Wrong slot size');
  let peak=0;
  for(let i=0;i<data.length;i+=4)peak=Math.max(peak,Math.abs(data.readFloatLE(i)));
  check(kind==='off'||(peak>0&&Number.isFinite(peak)),'Empty or invalid model or IR');
  return {kind,name,sha256:sha(data),f32le:data.toString('base64')};
}
function nam(bytes){
  check(bytes.length>0&&bytes.length<=16777216,'Choose a NAM file up to 16 MB.');
  let a;try{a=JSON.parse(bytes.toString('utf8'))}catch{throw Error('Cannot read this NAM file.')}
  const found=a?.architecture==='SlimmableContainer'?a.config?.submodels?.filter(x=>x.max_value===.5):null;
  if(found)check(found.length===1);
  const m=found?found[0].model:a,l=m?.config?.layers?.[0],w=m?.weights;
  check(a.sample_rate===48000&&m.sample_rate===48000&&m.architecture==='WaveNet'&&
    m.config.layers?.length===1&&m.config.head===null&&l?.input_size===1&&l.condition_size===1&&
    l.channels===3&&l.bottleneck===3&&l.groups_input===1&&l.groups_input_mixin===1&&
    l.head?.kernel_size===16&&l.head.out_channels===1&&l.head.bias===true&&
    l.layer1x1?.active===true&&l.layer1x1.groups===1&&l.head1x1?.active===false&&
    !l.slimmable&&same(l.kernel_sizes,kernels)&&same(l.dilations,dilations)&&
    l.activation?.length===23&&l.activation.every(x=>x.type==='LeakyReLU'&&x.negative_slope===.01)&&
    same(l.gating_mode,Array(23).fill('none'))&&same(l.secondary_activation,Array(23).fill(null))&&
    Object.keys(l).every(k=>!k.endsWith('_film')||l[k]?.active===false)&&
    Array.isArray(w)&&w.length===1871&&w.every(Number.isFinite)&&
    Number.isFinite(m.config.head_scale)&&Math.abs(m.config.head_scale-w.at(-1))<=1e-6*Math.abs(w.at(-1)));
  const out=Buffer.alloc(7484);let p=0,n=0;
  function block(cols,rows=1){
    for(let i=0;i<cols;i++)for(let j=0;j<rows;j++)out.writeFloatLE(w[p+i+j*cols],4*n++);
    p+=cols*rows;
  }
  block(3);
  for(const k of kernels){
    for(let t=0;t<k;t++)for(let i=0;i<3;i++)for(let j=0;j<3;j++)
      out.writeFloatLE(w[p+(j*3+i)*k+t],4*n++);
    p+=9*k;block(6);block(3,3);block(3);
  }
  block(16,3);block(2);
  check(p===1871&&n===1871);
  const gear=a.metadata?.gear_type||m.metadata?.gear_type||'unknown';
  const name=String(a.metadata?.name||m.metadata?.name||'Imported NAM').trim().slice(0,96);
  return slot('nam',name+(gear==='amp'?'':gear==='amp_cab'?' (includes cab)':' (check cab)'),out);
}
function route(slots,cc,trim,invert){
  const r=mode(cc);
  check(Array.isArray(slots)&&slots.length===2&&Number.isInteger(trim)&&trim>=-12&&trim<=6&&typeof invert==='boolean','Invalid routing');
  const verified=slots.map((s,i)=>{
    if(s?.kind==='off')return {kind:'off',name:'Off'};
    if(s?.kind==='cab'||s?.kind==='mic'){
      check(s.kind===(i?'mic':'cab')&&Number.isInteger(s.index)&&s.index>=0&&s.index<(i?8:15),
        'Invalid stock selection');
      return {kind:s.kind,index:s.index};
    }
    check(typeof s?.f32le==='string'&&s.f32le.length<=10000,'Invalid slot data');
    const v=slot(s.kind,s.name,Buffer.from(s.f32le,'base64'));
    check(v.sha256===s.sha256,'Slot data changed');return v;
  });
  const parallel=!r.series&&verified.every(s=>s.kind!=='off');
  return {format:'TwelveRoute1',rate:48000,cc,trim,invert,
    gains:parallel?[r.a,r.b*(invert?-1:1)*10**(trim/20)]:[1,1],slots:verified};
}
function read(bytes){
  check(bytes.length<=32768,'Invalid project size');
  const r=JSON.parse(bytes.toString('utf8'));
  check(r?.format==='TwelveRoute1'&&r.rate===48000,'Open a TwelveRoute1 project.');
  return route(r.slots,r.cc,r.trim,r.invert);
}
module.exports={slot,nam,route,read,kernels,dilations};
