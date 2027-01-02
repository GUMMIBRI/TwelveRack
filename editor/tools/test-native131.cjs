const assert=require('node:assert/strict');
const lib=require('../src/js/native131.js');
const bodies=[];
for(let i=0;i<=56;i++)for(let j=0;j<=56;j++)for(let cc=0;cc<128;cc++){
  const p={left:i?'ir:'+(i-1):'off',right:j?'ir:'+(j-1):'off',cc,trim:0,invert:false};
  const n=lib.pair(p);
  assert.deepEqual(lib.readPair(lib.unpack(lib.packed(n))),p);
}
for(let i=0;i<15;i++){
  assert.equal(lib.pair({left:i,right:'off',cc:0}),null);
  for(let j=0;j<56;j++)for(let cc=0;cc<128;cc++){
    const p={left:i,right:'ir:'+j,cc,trim:0,invert:false};
    assert.deepEqual(lib.readPair(lib.unpack(lib.packed(lib.pair(p)))),p);
  }
}
for(let i=0;i<5;i++)for(let flag=0;flag<(i===2?4:1);flag++)for(let v=0;v<=127;v++){
  const mid=0x13100+i,params={2:v,3:127-v,4:v};
  if(i===2){params[5]=(flag&1)?127:0;params[6]=(flag&2)?127:0;}
  const enabled=v%2===0,d=lib.drive(mid,params,enabled);
  assert.deepEqual(lib.readDrive(87,d),{mid,params,enabled});
  assert.equal(lib.readDrive(31,d),null);
  if(v===64)bodies.push(d);
}
for(const n of [0x82a00001,0x82a00041,0x82a0007f,0x82b20000,0xffffffff,0])assert.equal(lib.readPair(n),null);
for(const n of [[1,1,1,1,16],[1,128,1,2,0],[0,0,1]])assert.throws(()=>lib.unpack(n));
for(const [left,right] of [[15,'ir:1'],['ir:56','off'],['ir:0',0]])assert.throws(()=>lib.pair({left,right,cc:0}));
assert.equal(lib.pair({left:14,right:7,cc:0}),null);
assert.throws(()=>lib.pair({left:'ir:0',right:'ir:3',cc:90,invert:true}));
assert.equal(lib.drive(26),null);
assert.equal(lib.readDrive(87,{bypa:0,Bass:0x130800}),null);
if(process.argv.includes('--fixtures'))process.stdout.write(JSON.stringify(bodies));
else console.log('PASS 523392 selector combinations and 1024 drive settings');
