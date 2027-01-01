const {parse}=require('./firmware');
const fs=require('fs'),path=require('path'),crypto=require('crypto');
const versions={
  '383efad898db706416b5ca76a446740b3df181e0078e9837f981a38216ead747':'T8',
  '8d2aa672c46db00882cab3f93b78dd5220352ea3fc7ff5c8e76286ec185a3068':'T6',
  'fae3ae90461e956759227681057cdf465ec1cac9d201d56dec6bcd154ae58908':'T7'
};
function loadMap(file){
  const info=fs.statSync(file);
  if(!info.isFile() || info.size!==5515026) throw Error('Choose a complete Eleven Rack 2.0.1 DFU.');
  const data=fs.readFileSync(file), fw=parse(data);
  const digest=crypto.createHash('sha256').update(data).digest('hex');
  return {...fw,filename:path.basename(file),digest,version:versions[digest]||'2.0.1'};
}
module.exports={loadMap};
