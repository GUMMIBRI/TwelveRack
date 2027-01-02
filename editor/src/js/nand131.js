// Match builder/nand131/verify.py. Only the per-rack label, ID and CRCs may differ.
const crypto=require('crypto');
const marker='eeeeeeeeeeee4eeeaeeeeeeeeeeeeeee';
// Distribution maps are read-only. Match both the outer download and the
// normalized controller + DSP before exposing the shared patch format.
const releases={
  '5e8cd3bb213a719fa6f08d8777fb71eb6dfbd11ea2dc6fba49178ec08cc45df6':'b67bc82d73b2915304a370bce73bc632a5c13a791e96c8ebc24986b7f8eeac32',
  '6520ba34a13a8c5c27c8ccbe72dd8e4287ab7fa0a874c68defa6c0182dce5320':'12ef50a93d1c728307a47f908c750e590b291e73dac210b787123a77856d19b4'
};
function inspect(controller,processor,crc,distribution){
  const arm=Buffer.from(controller),dsp=Buffer.from(processor);
  const rackId=dsp.toString('hex',5332808,5332824);
  function label(id){
    const uuid=id.replace(/^(.{8})(.{4})(.{4})(.{4})(.{12})$/,'$1-$2-$3-$4-$5');
    return Buffer.from(uuid.slice(0,19)+'\0'+uuid.slice(19)+'\0');
  }
  if(!/^[a-f0-9]{12}4...([89ab]).{15}$/.test(rackId)||(rackId===marker)!==!!distribution||
     !label(rackId).equals(arm.subarray(0x2f2f0,0x2f316)))throw Error('Invalid rack identity.');
  label(marker).copy(arm,0x2f2f0);
  Buffer.from(marker,'hex').copy(dsp,5332808);
  arm.writeUInt32LE(crc(arm,0,0x2f364),0x2f364);
  dsp.writeUInt32LE(crc(dsp,5326608,5332824,0),5332828);
  const digest=crypto.createHash('sha256').update(arm).update(dsp).digest('hex');
  const releaseDigest=releases[digest];
  if(distribution&&crypto.createHash('sha256').update(distribution).digest('hex')!==releaseDigest)
    throw Error('This download does not match a supported public release.');
  // Local T14 listening builds share the Six pedal layout.
  const cverb={
    '5e8cd3bb213a719fa6f08d8777fb71eb6dfbd11ea2dc6fba49178ec08cc45df6':'T14 Shoreline',
    '84b7c2ae436752d6d810858f6ba3fd63ce1afce4784bfd14d36ed92316488176':'T14 Breakwater',
    'c74802b28a7a5b9991c77f471a75a6f54742eff4d61e8ea65359d1ee353b2e04':'T14 Coast',
    '1aa1c9bed3608511929fddaa4c7fb2bfa67bfec1cb0f0732027fca943045ce32':'T14 Sky',
    '136b3cfc2b57d3142b98b4b06aa71f2200a7edd7670511f53e957b9cf21756e7':'T14 Ten',
    ca0be18c6fe604ff7690517dde6d76ec64445e8ece734983bd4d4ef278ab2691:'T14 C-Verb pilot',
    '55b2ceb3639d0ab9700d409dd8afe145ca3cb3cdf565833ca2435703c11df313':'T14 C-Verb B'
  }[digest];
  const six=!!cverb||digest==='6520ba34a13a8c5c27c8ccbe72dd8e4287ab7fa0a874c68defa6c0182dce5320';
  if(!six && digest!=='7a194ba147f20c2da6876d031a7df0271751bec22d79b023af01be37f9efbacc')
    throw Error('Unrecognized firmware. Choose the matching private T13.1 or T14 DFU.');
  const rows=Array.from({length:64},(_,i)=>({name:i>=56?'User '+(i-55):
    arm.toString('ascii',0x2c684+10*i,0x2c684+10*(i+1)).split('\0')[0].trim()}));
  const drivePreview=Array.from({length:5},(_,i)=>{
    const at=arm.readUInt32LE(0x206c4+4*(67+i))-0x48000;
    return arm.toString('ascii',at,arm.indexOf(0,at));
  });
  if(six)drivePreview.push('Ring VI');
  if(cverb==='T14 Shoreline'){
    for(let i=6;i<14;i++){
      const pos=arm.readUInt32LE(0x2ead8+4*i)-0x48000;
      const end=arm.indexOf(0,pos);
      if(end<=pos||(i<12?(pos<0x2e960||end>=0x2e980):(pos<0x2e904||end>=0x2e920)))throw Error('Invalid drive label');
      drivePreview.push(arm.toString('ascii',pos,end));
    }
  }
  return {rackId:distribution?null:rackId,distribution:!!distribution,releaseDigest,drivePreview,...(cverb?{cverb:true}:{}),ir:{rows,single131:true,nand:true,version:cverb||(six?'T13.1 NAND Six':'T13.1 NAND'),named:true,cabKnob:true}};
}
module.exports={inspect};
