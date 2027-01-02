// Match builder/nand131/verify.py. Only the per-rack label, ID and CRCs may differ.
const crypto=require('crypto');
const marker='eeeeeeeeeeee4eeeaeeeeeeeeeeeeeee';
function inspect(controller,processor,crc){
  const arm=Buffer.from(controller),dsp=Buffer.from(processor);
  const rackId=dsp.toString('hex',5332808,5332824);
  function label(id){
    const uuid=id.replace(/^(.{8})(.{4})(.{4})(.{4})(.{12})$/,'$1-$2-$3-$4-$5');
    return Buffer.from(uuid.slice(0,19)+'\0'+uuid.slice(19)+'\0');
  }
  if(!/^[a-f0-9]{12}4...([89ab]).{15}$/.test(rackId)||rackId===marker||
     !label(rackId).equals(arm.subarray(0x2f2f0,0x2f316)))throw Error('Invalid T13.1 rack identity.');
  label(marker).copy(arm,0x2f2f0);
  Buffer.from(marker,'hex').copy(dsp,5332808);
  arm.writeUInt32LE(crc(arm,0,0x2f364),0x2f364);
  dsp.writeUInt32LE(crc(dsp,5326608,5332824,0),5332828);
  const digest=crypto.createHash('sha256').update(arm).update(dsp).digest('hex');
  const six=digest==='6520ba34a13a8c5c27c8ccbe72dd8e4287ab7fa0a874c68defa6c0182dce5320';
  if(!six && digest!=='7a194ba147f20c2da6876d031a7df0271751bec22d79b023af01be37f9efbacc')
    throw Error('Unsupported NAND firmware. Choose your T13.1 NAND builder output.');
  const rows=Array.from({length:64},(_,i)=>({name:i>=56?'User '+(i-55):
    arm.toString('ascii',0x2c684+10*i,0x2c684+10*(i+1)).split('\0')[0].trim()}));
  const drivePreview=Array.from({length:5},(_,i)=>{
    const at=arm.readUInt32LE(0x206c4+4*(67+i))-0x48000;
    return arm.toString('ascii',at,arm.indexOf(0,at));
  });
  if(six)drivePreview.push('Ring VI');
  return {rackId,drivePreview,ir:{rows,single131:true,nand:true,version:six?'T13.1 NAND Six':'T13.1 NAND',named:true,cabKnob:true}};
}
module.exports={inspect};
