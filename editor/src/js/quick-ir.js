// A compact, reversible working bank. The original DFU and sidecar are read only.
'use strict';
const fs=require('fs'),path=require('path'),crypto=require('crypto');
const {convert}=require('./ir-audio');
const {fromFile}=require('./ir-bank');
const hash=x=>crypto.createHash('sha256').update(x).digest('hex');
function workingBank(dir,source){
  const bank=fromFile(source.file);
  if(!bank.state().single131||bank.digest!==source.digest)throw Error('Reopen the matching T13.1 firmware.');
  const file=path.join(dir,'ir-slots-'+bank.digest+'.json');
  const revision=()=>fs.existsSync(file)?hash(fs.readFileSync(file)):null;
  const slots=Array(8).fill(null);
  const restore=(j,item)=>{
    if(!item)return;
    const pair=Buffer.from(item.data,'base64');
    if(pair.length!==8192||hash(pair)!==item.sha256)throw Error('Corrupt user IR '+(j+1));
    bank.restoreUser(56+j,item.name,[pair.subarray(0,4096),pair.subarray(4096)]);
  };
  if(fs.existsSync(file)&&fs.statSync(file).size>98304)throw Error('Unexpected user IR bank size.');
  const before=revision();
  if(before){
    const saved=JSON.parse(fs.readFileSync(file,'utf8'));
    if(saved.source!==bank.digest||!Array.isArray(saved.slots)||saved.slots.length!==8)throw Error('Invalid user IR bank.');
    saved.slots.forEach((v,i)=>{restore(i,v);slots[i]=v;});
  }
  const state=()=>({...bank.state(),revision:before});
  function edit(i,wav,expected){
    if(!Number.isInteger(i)||i<56||i>63)throw Error('Choose User 1–8.');
    if(expected!==before)throw Error('The IR bank changed. Reopen the editor first.');
    if(wav===null)slots[i-56]=null;
    else{
      if(path.extname(wav).toLowerCase()!=='.wav'||!fs.statSync(wav).isFile()||fs.statSync(wav).size>16777216)
        throw Error('Choose a mono WAV up to 16 MB.');
      const name=path.parse(wav).name.replace(/[\x00-\x1f\x7f]/g,' ').trim().slice(0,64)||'User '+(i-55);
      const pair=Buffer.concat(convert(fs.readFileSync(wav)).buffers);
      slots[i-56]={name,data:pair.toString('base64'),sha256:hash(pair)};
      restore(i-56,slots[i-56]);
      bank.render(); // Verify both pages and the LCD label before accepting this edit.
    }
    const temp=file+'.'+crypto.randomUUID()+'.tmp';
    try{
      fs.writeFileSync(temp,JSON.stringify({source:bank.digest,slots}),{flag:'wx',flush:true});
      if(revision()!==before)throw Error('User slots changed. Reopen Twelve Edit.');
      fs.renameSync(temp,file);
    }finally{if(fs.existsSync(temp))fs.unlinkSync(temp);}
    return workingBank(dir,source).state();
  }
  return {bank,state,edit};
}
module.exports={workingBank};
