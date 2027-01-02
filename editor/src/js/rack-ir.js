// Koen de Boevé, elevenrack-community, docs/user-ir-editor-integration.md.
// One transaction on a user-selected Rig MIDI pair. No erase or DFU commands.
'use strict';
const wire=require('./user-ir-lab');
const wait=ms=>new Promise(resolve=>setTimeout(resolve,ms));
function check(ok,msg='Malformed User IR reply'){if(!ok)throw Error(msg);}
function number(b,at,n=2){
  check(at+n<=b.length);
  let x=0;for(let i=0;i<n;i++)x=x*128+b[at+i];return x;
}
function readName(b,at){
  check(b[at]<=31&&b.length>=at+1+b[at]);
  const s=b.toString('ascii',at+1,at+1+b[at]);
  check(!/[^ -~]/.test(s));return s;
}
class RackIR {
  constructor(send,timeout=3000){
    this.send=send;this.timeout=timeout;this.frame=null;this.closed=false;
  }
  close(){
    this.closed=true;
    this.pending?.fail(Error('Rig MIDI disconnected. Reconnect and check the slot.'));
  }
  receive(bytes){
    if(this.closed)return;
    for(const x of bytes){
      if(x>=248)continue;
      if(x===240){this.frame=[];continue;}
      if(!this.frame)continue;
      if(x===247){
        const f=Buffer.from(this.frame);this.frame=null;
        if(f.length<6||f[0]!==19||f[1]!==11||f[4]!==121)continue;
        if(f[3]===2&&f[5]===106&&this.storing===f[6])this.event=f.subarray(6);
        if(f[2]===0&&f[3]===18&&this.pending?.cmd===f[5]&&f.length>=7)
          this.pending.ok(f.subarray(6));
      }else if(x>127||this.frame.length>=256)this.frame=null;
      else this.frame.push(x);
    }
  }
  async request(cmd,data=[],allowBusy=false){
    check(!this.pending&&!this.closed,'IR session unavailable.');
    const frame=Buffer.concat([Buffer.from([240,19,11,0,1,121,cmd]),wire.pack(data),Buffer.from([247])]);
    const reply=await new Promise((resolve,reject)=>{
      const finish=fn=>x=>{clearTimeout(timer);this.pending=null;fn(x);};
      const timer=setTimeout(()=>this.pending?.fail(Error(cmd===96?
        'No User IR reply. Check the Rig MIDI ports. T13.1 Drives and Mics need the NAND firmware.':
        'No response during IR transfer. Reconnect and read the rack before retrying.')),this.timeout);
      this.pending={cmd,ok:finish(resolve),fail:finish(reject)};
      try{this.send(frame);}catch(e){this.pending?.fail(e);}
    });
    if(reply[0]===1&&allowBusy)return null;
    check(reply[0]===0,'Rack '+(['','busy','starting','rejected request','refused operation','operation failed','unsupported'][reply[0]]||'reply error'));
    return reply.subarray(1);
  }
  async info(){
    const b=await this.request(96);
    check(b.length>=7&&b[0]===1&&number(b,1)>=150,'Unsupported User IR protocol.');
    check(![5,6,7].includes(b[3]),'NAND initialization failed or was refused. No writes allowed.');
    check(b[4]===1&&[3,4].includes(b[3]),'User IR storage is starting. Wait about 30 seconds after boot and reconnect.');
    const uuid=wire.unpack(b.subarray(7));
    check(uuid.length===16&&uuid.some(x=>x)&&uuid.toString('hex')!=='eeeeeeeeeeee4eeeaeeeeeeeeeeeeeee',
      'No unique rack ID. Writes disabled.');
    const mask=number(b,5);check(mask<256);
    return {id:uuid.toString('hex'),build:number(b,1),mask};
  }
  async entry(slot){
    const b=await this.request(97,[slot]);
    check(b.length>=6&&b[0]===slot&&b[1]<=1);
    return {slot,filled:!!b[1],generation:number(b,2,4),name:b[1]?readName(b,6):''};
  }
  async list(){
    const info=await this.info(),slots=[];
    for(let slot=1;slot<=8;slot++){
      const item=await this.entry(slot);
      check(item.filled===!!(info.mask&(1<<(slot-1))),'Rack directory changed. Refresh the slots.');
      slots.push(item);
    }
    return {...info,slots};
  }
  async read(slot){
    const chunks=[],until=Date.now()+6000;
    for(let i=0;i<83;i++){
      let b=await this.request(102,[slot,0,i],i===0);
      while(!b&&Date.now()<until){await wait(150);b=await this.request(102,[slot,0,i],true);}
      check(b,'Rack remained busy reading the IR.');
      chunks.push(b);
    }
    return wire.joinReads(slot,chunks);
  }
  async store(snapshot,slot,record,backup,progress=()=>{}){
    check(Number.isInteger(slot)&&slot>=1&&slot<=8,'Only User 1–8 can be written.');
    const expected=wire.inspect(slot,record);
    const info=await this.info(),before=await this.entry(slot);
    check(info.id===snapshot.id&&info.build===snapshot.build&&
      JSON.stringify(before)===JSON.stringify(snapshot.slots[slot-1]),'Rack or slot changed. Refresh before writing.');
    if(before.filled){
      const old=await this.read(slot),meta=wire.inspect(slot,old);
      check(meta.name===before.name&&Number(meta.generation&0xfffffffn)===before.generation,'Slot changed during backup.');
      await backup(old);
    }
    const parts=wire.split(slot,record);
    check(number(await this.request(98),0)===0,'Upload buffer busy.');
    for(let i=0;i<parts.length;i++){
      const cursor=number(await this.request(99,wire.unpack(parts[i])),0);
      check(cursor===Math.min((i+1)*112,9216),'Wrong upload offset. Stopped before storing.');
      if(i%10===0)progress('Sending User '+slot+' · '+Math.round(100*(i+1)/83)+'%');
    }
    this.event=null;this.storing=slot;
    try{
      progress('Saving User '+slot+' on the rack…');
      await this.request(100,[slot]);
      const start=Date.now();
      while(!this.event){
        check(!this.closed&&Date.now()-start<60000,'Store outcome unknown. Read the slot before retrying.');
        await wait(100);
        if(!this.event&&Date.now()-start>3000){
          const status=await this.request(101,[],true);
          if(!status||status[0]===1)continue;
          check(status[2]===slot&&status[0]===2,'Could not confirm the NAND write.');
          break;
        }
      }
      const e=this.event;
      if(e)check(e[1]===0&&(number(e,3)&(1<<(slot-1)))&&readName(e,9)===expected.name,
        'Rack did not confirm the new IR. Detail '+e[2]);
      progress('Verifying both sample rates…');
      const result=await this.entry(slot),raw=await this.read(slot),actual=wire.inspect(slot,raw);
      check(result.filled&&result.name===expected.name&&actual.name===expected.name&&
        (!before.filled||result.generation!==before.generation)&&
        result.generation===Number(actual.generation&0xfffffffn)&&
        raw.subarray(512,8704).equals(record.subarray(512,8704)),'IR readback differs. Check the slot before retrying.');
      return await this.list();
    }finally{this.storing=null;}
  }
}
module.exports=RackIR;
