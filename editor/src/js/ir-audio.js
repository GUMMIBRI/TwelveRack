// Pure offline conversion. Mono PCM / IEEE float, first 1,024 taps at each clock.
'use strict';
const check=(ok,msg)=>{if(!ok) throw Error(msg)};
function decode(b){
  check(b.length>=44 && b.length<=16777216 && b.toString('ascii',0,4)==='RIFF' &&
    b.toString('ascii',8,12)==='WAVE','Choose a mono WAV up to 16 MB.');
  const end=b.readUInt32LE(4)+8;
  check(end<=b.length,'Truncated WAV');
  let fmt,data;
  for(let i=12;i+8<=end;){
    const key=b.toString('ascii',i,i+4),size=b.readUInt32LE(i+4);
    i+=8; check(i+size<=end,'Invalid WAV chunk');
    if(key==='fmt ')fmt=b.subarray(i,i+size);
    if(key==='data')data=b.subarray(i,i+size);
    i+=size+(size&1);
  }
  check(fmt?.length>=16 && data?.length>0,'Missing WAV audio');
  let type=fmt.readUInt16LE();
  if(type===65534 && fmt.length>=40)type=fmt.readUInt16LE(24);
  const rate=fmt.readUInt32LE(4),w=fmt.readUInt16LE(14)/8;
  check(fmt.readUInt16LE(2)===1,'Use a mono cabinet IR. Split stereo channels first.');
  check(rate>=8000&&rate<=192000&&fmt.readUInt16LE(12)===w&&data.length%w===0 &&
    ((type===1&&[2,3,4].includes(w))||(type===3&&w===4)),'Use PCM 16/24/32 or float32 WAV, 8–192 kHz.');
  const frames=data.length/w;
  const samples=Float64Array.from({length:Math.min(frames,Math.ceil(rate*1024/44100)+120)},(_,i)=>{
    const v=type===3?data.readFloatLE(i*w):data.readIntLE(i*w,w)/2**(w*8-1);
    check(Number.isFinite(v)&&Math.abs(v)<=16,'Invalid sample in WAV');
    return v;
  });
  return {rate,samples,frames};
}
function convert(bytes){
  const {rate,samples,frames}=decode(bytes);
  const power=x=>x.reduce((p,v)=>p+v*v,0);
  const pair=[48000,44100].map(to=>{
    const ratio=rate/to,cut=Math.min(1,1/ratio),span=Math.ceil(24/cut);
    return Float64Array.from({length:1024},(_,i)=>{
      const p=i*ratio;
      let sum=0;
      if(to===rate)sum=samples[i]||0;
      else for(let j=Math.max(0,Math.ceil(p-span));j<=Math.min(samples.length-1,Math.floor(p+span));j++){
        const x=Math.PI*(p-j)*cut;
        sum+=samples[j]*cut*(x===0?1:Math.sin(x)/x)*(.5+.5*Math.cos(Math.PI*(p-j)/span));
      }
      return sum*ratio*(i<960?1:.5+.5*Math.cos(Math.PI*(i-959)/64));
    });
  });
  const energies=pair.map(power);
  check(Math.min(...energies)>1e-12,'Silent response or too much leading silence. Trim the WAV first.');
  // Keep the same gain for both clocks. Limit energy to the stock Classic 30 range.
  const factor=Math.min(.36/Math.sqrt(Math.max(...energies)),.25/Math.max(...pair.flatMap(a=>Array.from(a,Math.abs))));
  const buffers=pair.map(a=>{
    const b=Buffer.alloc(4096);
    a.forEach((v,i)=>b.writeFloatLE(v*factor,4*i));
    return b;
  });
  return {buffers,rate,frames};
}
function wave(page){
  const b=Buffer.alloc(44+4096);
  b.write('RIFF');b.writeUInt32LE(b.length-8,4);b.write('WAVEfmt ',8);b.writeUInt32LE(16,16);
  b.writeUInt16LE(3,20);b.writeUInt16LE(1,22);b.writeUInt32LE(48000,24);b.writeUInt32LE(192000,28);
  b.writeUInt16LE(4,32);b.writeUInt16LE(32,34);b.write('data',36);b.writeUInt32LE(4096,40);
  page.copy(b,44);return b;
}
module.exports={convert,decode,wave};
