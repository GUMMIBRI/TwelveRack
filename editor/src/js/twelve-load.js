const {parse}=require('./firmware');
const fs=require('fs'),path=require('path'),crypto=require('crypto');
// Slot order and short panel names only. Stock MIDI IDs and controls live in
// protocol.js and twelve-map.js. Share the verified stock DFU's bank cache.
const stockLabels=[
  'Tweed Lux','Tweed Bass','Lux Vibrato','Lux Normal','Black Vib','Black SR',
  'Black Mini','J45','AC Hi Boost','Black Duo','Plexiglas Vari','Plexiglas 50W',
  'Plexiglas','Blue Line Bass','Lead 800','M-2 Lead','SL100 Drive','SL100 Crnch',
  'SL100 Clean','Treadplate M','Treadplate V','MS-30','RB-01b Red','RB-01b Blue',
  'RB-01b Grn','DC Modern','DC Modern SOD','DC Modern 800','DC Mod Clean',
  'DC Vintage','DC Vintage OD','DC Vint Clean','DC Bass'
];
function stockMap(){
  return {filename:'Stock Eleven Rack',version:'2.0.1',builtIn:true,expanded:false,
    digest:'6aedddeb98615c3312174559c19d384252c625408461ef1ab4d8ef53f7489473',
    entries:stockLabels.map((label,profile)=>({slot:profile+1,label,profile})),
    count:stockLabels.length};
}
const versions={
  '5078a7cde692be56dcceea70f080549d01ba7f42a0013d1578d69de1d6b27cbb':'T13.1 IR test',
  '3ee7e83ba212537b58a2081dd1d60aa140556049a981c1bae9326fec606c7031':'T9',
  '383efad898db706416b5ca76a446740b3df181e0078e9837f981a38216ead747':'T8',
  '8d2aa672c46db00882cab3f93b78dd5220352ea3fc7ff5c8e76286ec185a3068':'T6',
  'fae3ae90461e956759227681057cdf465ec1cac9d201d56dec6bcd154ae58908':'T7'
};
function loadMap(file){
  const info=fs.statSync(file);
  if(!info.isFile() || ![5515026,5649186].includes(info.size)) throw Error('Choose a complete Eleven Rack 2.0.1 or T13.1 NAND DFU.');
  const data=fs.readFileSync(file), fw=parse(data);
  const digest=crypto.createHash('sha256').update(data).digest('hex');
  if(fw.ir?.nand)return {...fw,filename:path.basename(file),digest,version:fw.ir.version};
  let ir,drivePreview;
  if(fw.expanded && (fw.count===64 || fw.entries[0].label==='Fourteen') && !versions[digest]){
    try {
      const bank=require('./ir-bank').fromFile(file);
      if(bank.digest===digest){
        ir=bank.state();
        if(ir.single131){
          const {arm}=require('./ir-bank').inspect(data);
          drivePreview=Array.from({length:5},(_,j)=>{
            const at=arm.readUInt32LE(0x206c4+4*(67+j))-0x48000;
            const end=arm.indexOf(0,at);
            if(at<0||end<=at||end-at>24)throw Error('Invalid drive name');
            return arm.toString('ascii',at,end);
          });
        }
      }
    } catch {} // Different custom build. Keep the normal browser, disable IR editing.
  }
  return {...fw,filename:path.basename(file),digest,ir,...(drivePreview?{drivePreview}:{}),version:ir?.version||versions[digest]||(fw.expanded?'Custom':'2.0.1')};
}
function restoreMap(choice){
  if(!choice) return null;
  if(choice.mode==='stock') return stockMap();
  if(choice.mode==='file' && typeof choice.file==='string' && path.isAbsolute(choice.file)){
    try {
      const map=loadMap(choice.file);
      if(map.digest===choice.digest) return map;
      return {error:'Your saved DFU has changed. Choose the file again to confirm the amp list.'};
    } catch {
      return {error:'Could not reopen your saved DFU. Choose the file again or select Stock Eleven Rack.'};
    }
  }
  return null;
}
module.exports={loadMap,stockMap,restoreMap};
