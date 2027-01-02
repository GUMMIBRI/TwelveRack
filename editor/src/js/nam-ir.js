// Small-signal linearization of the supported mono NAM at settled zero input.
// The response is a fixed filter. Nonlinear distortion, gating and compression
// cannot be retained. All calculations use the model's own serialized weights.
'use strict';
const {nam,kernels,dilations}=require('./nam-route');
const {convert,wave}=require('./ir-audio');
function response(bytes){return fromPacked(nam(bytes));}
function fromPacked(packed){
  const data=Buffer.from(packed.f32le,'base64');
  const w=Float64Array.from({length:1871},(_,i)=>data.readFloatLE(i*4));
  const length=16+kernels.reduce((n,k,i)=>n+(k-1)*dilations[i],0);
  const plane=()=>new Float64Array(3*length);
  let signal=plane(),dc=new Float64Array(3),count=1,p=3;
  const skip=plane();
  signal.set(w.subarray(0,3));
  for(let layer=0;layer<kernels.length;layer++){
    const k=kernels[layer],d=dilations[layer],par=p+9*k;
    const f=plane(),bias=w.slice(par,par+3);
    for(let tap=0;tap<k;tap++){
      const lag=3*(k-1-tap)*d;
      for(let src=0;src<3;src++){
        for(let dest=0;dest<3;dest++){
          const coef=w[p++];
          bias[dest]+=dc[src]*coef;
          for(let i=0;i<3*count;i+=3)f[i+lag+dest]+=signal[i+src]*coef;
        }
      }
    }
    count+=(k-1)*d;
    const next=dc.slice();
    for(let dest=0;dest<3;dest++)next[dest]+=w[par+15+dest];
    for(let j=0;j<3;j++){
      // At an exact activation kink use the symmetric derivative.
      const slope=bias[j]<0?.01:bias[j]>0?1:.505;
      f[j]+=w[par+3+j];
      for(let i=0;i<3*count;i+=3){
        f[i+j]*=slope;
        skip[i+j]+=f[i+j];
      }
      for(let dest=0;dest<3;dest++){
        const coef=w[par+6+j*3+dest];
        next[dest]+=coef*bias[j]*slope;
        for(let i=0;i<3*count;i+=3)signal[i+dest]+=coef*f[i+j];
      }
    }
    dc=next;p=par+18;
  }
  if(p+50!==w.length)throw Error('Incompatible NAM layout.');
  const taps=new Float64Array(length);
  for(let t=0;t<16;t++)for(let j=0;j<3;j++){
    const coef=w[p++]*w.at(-1);
    for(let i=0;i<count;i++)taps[i+15-t]+=skip[i*3+j]*coef;
  }
  const energy=taps.reduce((a,x)=>a+x*x,0);
  if(!Number.isFinite(energy)||energy<1e-14)throw Error('No usable linear response at rest.');
  const retained=taps.subarray(0,1024).reduce((a,x)=>a+x*x,0)/energy;
  return {name:packed.name,taps,retained};
}
function convertNAM(bytes){return convertedSlot(nam(bytes));}
function convertedSlot(packed){
  const {name,taps,retained}=fromPacked(packed);
  // Supply the full response to the existing dual-rate cab converter.
  const peak=taps.reduce((a,x)=>Math.max(a,Math.abs(x)),0);
  const samples=Buffer.alloc(taps.length*4);
  taps.forEach((v,i)=>samples.writeFloatLE(v/peak,4*i));
  const source=wave(samples.subarray(0,4096)).subarray(0,44);
  source.writeUInt32LE(samples.length+36,4);source.writeUInt32LE(samples.length,40);
  const result=convert(Buffer.concat([source,samples]));
  return {name:('NAM IR · '+name).slice(0,64),retained,buffers:result.buffers,rate:48000,frames:1024};
}
module.exports={response,convertNAM,convertedSlot};
