// Launch with Electron and a local DFU. This test supplies simulated IPC,
// blocks network traffic and never starts a MIDI bridge or loads main.js.
const {app,BrowserWindow,ipcMain,session}=require('electron');
const path=require('path'),assert=require('assert').strict;
const {loadMap,stockMap}=require('../src/js/twelve-load');
const map=process.argv[2]?loadMap(process.argv[2]):stockMap();
let current=null;
require('fs').mkdirSync(path.resolve(__dirname,'../assets-local/test-user'),{recursive:true});
app.setPath('userData',path.resolve(__dirname,'../assets-local/test-user'));
app.disableHardwareAcceleration();
const assetDir=path.join(__dirname,'../assets');
ipcMain.handle('get-avid-dir',()=>assetDir);
ipcMain.handle('scan-avid-graphics',()=>({ok:true,families:{
  'Eleven AmpsCabs UI':{dir:assetDir,files:['amp_lead800.png']},
  'Eleven Distortion UI':{dir:assetDir,files:['GreenJVCOD.png']},
  'Eleven Reverb UI':{dir:assetDir,files:['StereoReverb.png']}
}}));
ipcMain.on('twelve-map',e=>{e.returnValue=current;});
ipcMain.handle('twelve-stock',()=>current=stockMap());
ipcMain.handle('twelve-open',()=>current=map);
ipcMain.handle('twelve-ir',()=>map.ir);
for(const topic of ['get-bank-cache','get-tone-knob-order','get-number-display-mode','get-zoom','set-zoom','get-captures-dir','check-avid-editor','start-watchdog','get-app-version','get-logs-enabled','get-midi-stack-status','get-startup-mode','get-bridge-status','get-saved-ports']) {
  ipcMain.handle(topic,()=>topic==='get-zoom'?1:topic==='get-app-version'?'TEST':null);
}
app.whenReady().then(async()=>{
  const w=new BrowserWindow({show:false,width:1130,height:740,webPreferences:{preload:path.join(__dirname,'../preload.js'),contextIsolation:true,nodeIntegration:false}});
  const run=code=>w.webContents.executeJavaScript(code);
  w.webContents.on('console-message',(event,l,m)=>{if(l>1)console.log(String(m ?? event.message).slice(0,160));});
  session.defaultSession.webRequest.onBeforeRequest((d,done)=>{
    if(/(amp_lead800|GreenJVCOD|StereoReverb)\.png$/.test(d.url))
      return done({redirectURL:require('url').pathToFileURL(path.join(assetDir,'icon.png')).href});
    done({cancel:!d.url.startsWith('file:')&&!d.url.startsWith('data:')});
  });
  await w.loadFile(path.join(__dirname,'../src/firmware.html'));
  assert.ok(await run("!document.querySelector('#welcome').hidden && document.querySelector('#connect').disabled"));
  async function pick(id){
    await run("document.getElementById('"+id+"').onclick().then(()=>true)");
    assert.ok(await run("document.querySelector('#welcome').hidden && !document.querySelector('#connect').disabled"));
  }
  await pick('start-stock');
  assert.equal(await run("document.querySelectorAll('#list button').length"),33);
  await pick('open');
  await pick('stock');
  await w.loadFile(path.join(__dirname,'../src/firmware.html'));
  assert.equal(await run("document.querySelector('#file').textContent"),'Stock Eleven Rack');
  await pick('open');
  await w.loadFile(path.join(__dirname,'../src/firmware.html'));
  if(map.version==='T7'){
    await new Promise(r=>setTimeout(r,300));
    assert.equal(await run("Array.from(document.querySelectorAll('#pictures img')).filter(i=>i.naturalWidth>0).length"),3);
    await run("document.querySelectorAll('#list button')[3].click()");
    assert.ok(await run("document.getElementById('rigs').textContent.includes('e4  ·  20')"));
  }
  await run("document.querySelector('#list button').click()");
  assert.equal(await run("document.querySelectorAll('#list button').length"),map.count);
  assert.equal(await run("document.querySelector('#name').textContent"),map.entries[0].label);
  await run("document.querySelector('#list button:last-child').click()");
  assert.equal(await run("document.querySelector('#name').textContent"),map.entries.at(-1).label);
  if(map.ir){
    if(map.version==='T11'||['T12','T13'].includes(map.version)){
      const first=['T12','T13'].includes(map.version)?41:1;
      const note=slot=>run("document.querySelectorAll('#list button')["+(slot-1)+"].click();document.querySelector('#rigs').textContent");
      if(first===41)assert.equal(await note(1),'');
      assert.match(await note(first),/Factory c1.*Factory c2.*Factory c4/s);
      assert.match(await note(first+3),/Factory c3/);
      assert.match(await note(37),/Factory e1/);
    }
    await run("document.getElementById('ir-open').onclick()");
    assert.equal(await run("document.getElementById('ir-count').textContent"),map.version+' · '+map.ir.rows.length+' IRs');
    assert.deepEqual(await run("[document.querySelectorAll('#ir-banks button').length,document.querySelectorAll('#ir-grid button').length]"),[map.ir.rows.length/16,16]);
    await run("document.querySelector('#ir-banks button:last-child').click();document.querySelector('#ir-grid button:last-child').click()");
    assert.equal(await run("document.querySelector('#ir-title').value"),map.ir.rows.at(-1).name);
    await run("document.querySelector('#ir-close').click()");
  }
  await w.loadFile(path.join(__dirname,'../src/index.html'));
  await run("initMIDI=async()=>{}; startAvidGraphicsAutoScan=()=>{};void 0");
  const pairTests=await run(`(()=>{
    const input={index:0,name:'Eleven Rack Rig',desc:'',canIn:true};
    const output={index:1,name:'Eleven Rack Rig',desc:'',canOut:true};
    const din={...output,name:'Eleven Rack External',index:2};
    return [macRigPair([input,output,din]),macRigPair([input,din]),macRigPair([]),
      macRigPair([input,output,{...input,index:3}]),macRigPair([{...input,canOut:true}])];
  })()`);
  assert.deepEqual(pairTests,[[0,1],null,null,null,null]);
  await new Promise(r=>setTimeout(r,1200));
  const status=await run(`(()=>{
    const sel=document.getElementById('amp-select');
    const result=[];
    for(const entry of AMP_SELECT_LIST){
      setCurrentAmp(AMP_SELECT_BY_V0[entry.v0].key);
      result.push([sel.value===entry.key,document.getElementById('amp-name-display').textContent]);
    }
    return [sel.options.length, result, document.body.innerText.match(/(?:ERROR|PROMISE):.*/g)];
  })()`);
  assert.equal(status[0],map.count+1);
  assert.deepEqual(status[1],map.entries.map(e=>[true,e.label]));
  assert.equal(status[2],null);
  const cabTest=await run(`(async()=>{
    const cab=document.getElementById('cab-type-select'),mic=document.getElementById('mic-type-select');
    const sent=[],pick=(sel,value)=>{sel.value=value;sel.dispatchEvent(new Event('change'));};
    const wait=()=>new Promise(r=>setTimeout(r,120));
    sendPatchWrite=hex=>{sent.push(hex.split(' ').slice(6,9).join(' '));return true;};
    bridgeMidiReady=true;
    currentParamHi=7;currentChain=[{slotId:SLOT_AMP,handle:7}];
    globalCabBypass=false;cabBypassActive=true;
    updateCabTypeDisplay(10);updateMicTypeDisplay(1);
    const checks=[];
    for(const selector of [cab,mic]){
      pick(selector,'off');
      checks.push(sent.shift()==='07 14 3F');
      routeBypassMessage([0xf0,19,11,15,0,17,7,20,63,0,0,0,0,247]);
      checks.push(cab.value==='off' && mic.value==='off');
      updateCabTypeDisplay(10);updateMicTypeDisplay(1);
      checks.push(cab.value==='off' && mic.value==='off' && readSelectValue(cab.id)===10 && readSelectValue(mic.id)===1);
      pick(selector,selector===cab?'10':'1');
      await wait();
      checks.push(sent.shift()?.startsWith(selector===cab?'07 15 ':'07 16 '),sent.shift()==='07 14 40');
      routeBypassMessage([0xf0,19,11,15,0,17,7,20,64,0,0,0,0,247]);
      checks.push(cab.value==='10' && mic.value==='1');
    }
    pick(mic,'2');pick(cab,'off');await wait();
    checks.push(sent.length===1 && sent.pop()==='07 14 3F');
    globalCabBypass=true;updateCabBypassDisplay(true);pick(mic,'2');await wait();
    checks.push(sent.length===0 && cab.value==='off' && mic.value==='off' && document.getElementById('cab-bypass-modal').classList.contains('open'));
    closeCabBypassModal();globalCabBypass=false;updateCabBypassDisplay(true);
    pick(mic,'4');currentSlot++;await wait();
    checks.push(sent.length===0);
    return checks;
  })()`);
  assert.ok(cabTest.every(Boolean),JSON.stringify(cabTest));
  if(map.ir){
    const ir=await run(`(async()=>{
      const sent=[],s=document.getElementById('cab-type-select');
      sendPatchWrite=hex=>{sent.push(hex.split(' ').slice(6,9).join(' '));return true;};
      globalCabBypass=true;s.value='ir:9';await s.onchange();
      if(sent.length)throw Error('global bypass');
      globalCabBypass=false;cabBypassActive=false;s.value='ir:2';await s.onchange();
      if(sent.length)throw Error('rig bypass');
      cabBypassActive=true;
      const timer=window.setTimeout;
      try{
        window.setTimeout=(f,ms,...args)=>ms===75?queueMicrotask(f):timer(f,ms,...args);
        for(let i=0;i<${map.ir.rows.length};i++){
          s.value='ir:'+i;await s.onchange();
          const [cab,mic,axis]=sent.slice(-3).map(h=>parseInt(h.split(' ')[2],16));
          updateCabTypeDisplay(CAB_V0_TO_INDEX[cab]);updateMicTypeDisplay(MIC_V0_TO_INDEX[mic]);
          updateAxisDisplay(axis===63);await Promise.resolve();
          if(s.value!=='ir:'+i)throw Error('wrong IR readback '+i);
        }
        if(sent.length!==3*${map.ir.rows.length})throw Error('wrong number of sends');
        const out=[s.querySelectorAll('optgroup option').length,[...sent.slice(0,3),...sent.slice(-3)]];
        sent.length=0;s.value='ir:1';const pending=s.onchange();currentSlot++;await pending;
        if(sent.length!==1)throw Error('cross-rig MIDI send');
        return out;
      }finally{window.setTimeout=timer;}
    })()`);
    assert.deepEqual(ir,[map.ir.rows.length,['07 15 40','07 16 40','07 17 3F',map.ir.rows.length===64?'07 15 64':'07 15 09','07 16 3F','07 17 40']]);
    console.log('PASS all '+map.ir.rows.length+' '+map.version+' IR selections with simulated readback, bypass and interrupted rig guards');
  }
  console.log('PASS per-rig cab and mic selectors, readback, global guard, rig change');
  console.log('PASS browser + live renderer (simulated) '+map.version+' '+map.count);
  app.exit(0);
}).catch(e=>{console.error(e);app.exit(1);});
