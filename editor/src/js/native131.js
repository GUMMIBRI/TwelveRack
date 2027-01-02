// Offline T13.1 control codec. No MIDI sender, firmware writer or connection.
// Live CAB parameter 21 and saved rig sldK use different representations.
(function(root, build) {
  const codec=build();
  if(typeof module==='object' && module.exports)module.exports=codec;
  else root.Native131=codec;
})(globalThis, function() {
  // Factory response index = mic * 2 + off-axis. One measured choice per cabinet.
  const fixed=Object.freeze([10,1,0,10,12,0,0,3,8,12,3,1,0,13,10]);
  const uint=(n,max=0xffffffff)=>Number.isInteger(n)&&n>=0&&n<=max;
  const word=n=>{if(!uint(n))throw RangeError('Expected an unsigned word');return n;};
  function value(v) {
    if(!uint(v,127))throw RangeError('Expected a control value from 0 to 127');
    return v===127?0x7fffffff:((v^64)*0x2000000)>>>0;
  }
  const knob=n=>(word(n)>>>25)^64;
  function packed(n) {
    word(n);
    return [n>>>25,n>>>18&127,n>>>11&127,n>>>4&127,n&15];
  }
  function unpack(bytes) {
    if(!bytes || bytes.length!==5)throw RangeError('Expected five data bytes');
    let n=0;
    for(let i=0;i<5;i++){
      if(!uint(bytes[i],i===4?15:127))throw RangeError('Invalid parameter data');
      n=n*(i===4?16:128)+bytes[i];
    }
    return n;
  }
  function side(v,first) {
    if(v==='off')return 0;
    if(typeof v!=='string'||!/^ir:(0|[1-9]\d?)$/.test(v)||+v.slice(3)>55)
      throw RangeError('Choose a named IR or Off on each side.');
    return first+Number(v.slice(3));
  }
  function pair(p) {
    if(!p||!uint(p.cc,127))throw RangeError('Invalid routing control');
    if(uint(p.left,14)&&(uint(p.right,7)||p.right==='off'))return null; // factory ID with its fixed voice
    const a=uint(p.left,14)?p.left+1:side(p.left,16), b=side(p.right,9);
    if(a && b && p.cc>5 && (p.invert || (p.trim??0)!==0))
      throw RangeError('Phase and trim currently apply to WAV export only.');
    return (0x82a00000|(a<<14)|(p.cc<<7)|b)>>>0;
  }
  function readPair(n) {
    if(word(n)>>>21!==0x415)return null;
    const a=(n>>>14)&127,b=n&127;
    if(a>71||(b&&(b<9||b>64)))return null;
    return {left:!a?'off':a<16?a-1:'ir:'+(a-16),right:b?'ir:'+(b-9):'off',cc:(n>>>7)&127,trim:0,invert:false};
  }
  // These exact carrier words are private to the local DSP rehearsal.
  // Never send the editor's draft ID to a rack as an effect ID.
  function drive(mid,params={},enabled=true) {
    const index=mid-0x13100;
    if(!Number.isInteger(mid)||!uint(index,4))return null;
    const get=i=>value(params[i]??64);
    let flags=0;
    if(index===2)for(const i of [5,6]){
      const v=params[i]??0;
      if(!uint(v,127))throw RangeError('Invalid drive switch');
      if(v>=64)flags|=1<<(i-5);
    }
    return {bypa:enabled?0:1,Driv:get(2),Treb:get(3),Bass:0x130000|(index<<8)|(flags<<11),Levl:get(4)};
  }
  function readDrive(savedId,fields) {
    if(savedId!==87||!fields||!uint(fields.Bass)||!uint(fields.bypa,1))return null;
    const v=fields.Bass,index=v>>>8&7,flags=v>>>11&3;
    if((v&0xffffe0ff)!==0x130000||index>4||(index!==2&&flags))return null;
    const params={2:knob(fields.Driv),3:knob(fields.Treb),4:knob(fields.Levl)};
    if(index===2){params[5]=flags&1?127:0;params[6]=flags&2?127:0;}
    return {mid:0x13100+index,params,enabled:!fields.bypa};
  }
  return Object.freeze({fixed,packed,unpack,pair,readPair,drive,readDrive});
});
