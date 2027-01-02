// Local shelf for eight user responses. Independent of the selected rack firmware.
'use strict';
const fs=require('fs'),path=require('path'),{randomUUID}=require('crypto'),{slot}=require('./nam-route');
const count=8;
function verify(item){
  if(item===null)return null;
  if(item?.kind!=='ir'||typeof item.f32le!=='string'||item.f32le.length!==5464)throw Error('Invalid user IR.');
  const s=slot('ir',item.name,Buffer.from(item.f32le,'base64'));
  if(item.sha256!==s.sha256)throw Error('User IR failed verification.');
  return s;
}
function library(dir){
  const file=path.join(dir,'user-irs-48k.json');
  function read(){
    if(!fs.existsSync(file))return Array(count).fill(null);
    if(fs.statSync(file).size>65536)throw Error('Invalid user bank size.');
    const bank=JSON.parse(fs.readFileSync(file,'utf8'));
    if(bank.format!=='TwelveUserIR1'||bank.rate!==48000||bank.rows?.length!==count||!Array.isArray(bank.rows))throw Error('Invalid user IR library.');
    return bank.rows.map(verify);
  }
  function store(index,item,previous){
    if(!Number.isInteger(index)||index<0||index>=count)throw Error('Invalid user slot.');
    const rows=read();
    if((rows[index]?.sha256??null)!==previous)throw Error('The user slot changed. Reopen NAM + IR.');
    rows[index]=verify(item);
    const tmp=file+'.'+randomUUID()+'.tmp';
    try{
      fs.writeFileSync(tmp,JSON.stringify({format:'TwelveUserIR1',rate:48000,rows}),{flag:'wx',flush:true});
      fs.renameSync(tmp,file);
    }finally{if(fs.existsSync(tmp))fs.unlinkSync(tmp);}
    return read();
  }
  return {read,store};
}
module.exports={library};
