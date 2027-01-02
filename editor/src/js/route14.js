// T14 draft. No CC number is assumed to be unused on real hardware.
'use strict';
const Route14=(()=>{
  function range(v,lo,hi){
    if(!Number.isInteger(v)||v<lo||v>hi)throw Error('Invalid routing value.');
    return v;
  }
  function mode(cc){
    range(cc,0,127);
    if(cc<=5)return {series:true,label:'SER',percent:null};
    // 122 parallel values. Give both middle detents an exact center.
    const step=cc<67?cc-6:cc-7, t=step/120, p=Math.floor((100*step+60)/120);
    return {series:false,percent:p,label:(100-p)+' / '+p,
      a:step===120?0:Math.cos(t*Math.PI/2),b:step===0?0:Math.sin(t*Math.PI/2)};
  }
  function combine(a,b,{cc,trim=0,invert=false}){
    const m=mode(cc);
    range(trim,-12,6);
    if(typeof invert!=='boolean')throw Error('Invalid polarity.');
    for(const x of [a,b])if(x!==null&&(x.length!==1024||!x.every(Number.isFinite)))throw Error('Invalid impulse response.');
    // Off removes a branch. With both off the block passes the dry signal.
    if(!a||!b){
      if(!a&&!b){const h=new Float64Array(1024);h[0]=1;return h;}
      return Float64Array.from(a||b);
    }
    const h=new Float64Array(m.series?2047:1024);
    let ref=0,energy=0;
    if(m.series){
      for(let i=0;i<1024;i++)for(let j=0;j<1024;j++)h[i+j]+=a[i]*b[j];
    }else{
      const weight=m.b*(invert?-1:1)*10**(trim/20);
      for(let i=0;i<1024;i++){
        const x=a[i]*m.a,y=b[i]*weight;
        ref+=x*x+y*y;h[i]=x+y;
      }
    }
    for(const x of h)energy+=x*x;
    if(!Number.isFinite(energy)||energy<=Math.max(1e-12,ref*.0001))throw Error('Almost complete cancellation. Change the blend or polarity.');
    return h;
  }
  // Bind only after a compatible device advertises a CC and channel.
  function sync(channel,controller,draw,send){
    const status=176+range(channel,1,16)-1,number=range(controller,0,119);
    let value;
    function update(cc,local){
      const m=mode(cc);
      if(value===cc)return false;
      value=cc;draw(cc,m);
      if(local)send([status,number,cc]);
      return true;
    }
    return {turn:cc=>update(cc,true),receive:frame=>frame?.length===3&&frame[0]===status&&frame[1]===number&&
      Number.isInteger(frame[2])&&frame[2]>=0&&frame[2]<=127&&update(frame[2],false)};
  }
  return {mode,combine,sync};
})();
if(typeof module!=='undefined')module.exports=Route14;
