// Exercise the packaged T14 or T13.1 offline picker in an isolated Electron profile.
const {app,BrowserWindow,session,dialog}=require('electron'),fs=require('fs'),os=require('os'),path=require('path');
const assert=require('node:assert/strict'),dir=fs.mkdtempSync(path.join(os.tmpdir(),'te-ir-'));
const root=path.resolve(process.argv[2]),wfile=path.join(dir,'Example V30 ambient.wav');
const nand=process.argv[3]&&require('../src/js/twelve-load').loadMap(process.argv[3]);
const installed=nand&&path.resolve(process.argv.splice(3,1)[0]);
if(nand)assert(nand.ir.nand);
const bank=nand?null:require('../src/js/ir-bank').fromFile(path.join(root,'Single IR.dfu'));
const page=Buffer.alloc(4096);
page.writeFloatLE(0.25,0);
fs.writeFileSync(wfile,nand?require('../src/js/ir-audio').wave(page):bank.wav(0));
for(const key of ['appData','userData','sessionData'])app.setPath(key,dir);
const wait=ms=>new Promise(done=>setTimeout(done,ms));
app.disableHardwareAcceleration();
BrowserWindow.prototype.show=function(){};
setTimeout(()=>app.exit(3),25000);
app.on('web-contents-created',(_,c)=>c.on('console-message',(_,n,m)=>{if(n>=2)console.log(m)}));
app.whenReady().then(async()=>{
  session.defaultSession.webRequest.onBeforeRequest((d,cb)=>cb({cancel:!d.url.startsWith('file:')&&!d.url.startsWith('data:')}));
  dialog.showMessageBoxSync=()=>1;
  dialog.showOpenDialog=async()=>({canceled:true});
  await wait(1600);
  const win=BrowserWindow.getAllWindows()[0],run=s=>win.webContents.executeJavaScript(s);
  win.webContents.setBackgroundThrottling(false);
  const ready=async s=>{for(let i=0;i<60;i++){if(await run(s))return;await wait(70);}throw Error(s);};
  if(nand){
    await ready("!!te('te-firmware') && !!patch");
    dialog.showOpenDialog=async()=>({canceled:false,filePaths:[installed]});
    await run("te('te-firmware').click()");
    await wait(600);
    const browser=BrowserWindow.getAllWindows().find(w=>w!==win);
    const view=s=>browser.webContents.executeJavaScript(s);
    await view("document.getElementById('open').click()");
    await wait(700);
    assert.equal(await view("document.getElementById('ir-open').hidden"),true);
    assert.match(await view("document.getElementById('count').textContent"),/T13\.1 NAND|T14 C-Verb|T14 Shoreline/);
    await view("document.getElementById('connect').click()");
    await wait(800);
  }
  await ready('!!window.inlineIR && !!patch');
  if(nand)assert.deepEqual(await run("Array.from(te('dist-model-select').options).filter(o=>Number(o.value)>=0x13100&&Number(o.value)<0x1310e).map(o=>o.text.split(' · ')[0])"),nand.drivePreview);
  const change=(id,v)=>run("(()=>{const s=te('"+id+"');s.value='"+v+"';s.dispatchEvent(new Event('change',{bubbles:true}));})()");
  if(nand?.ir.version==='T14 Shoreline'){
    await run("te('copen-dist').click()");
    for(let i=0;i<14;i++){
      await change('dist-model-select',0x13100+i);
      assert.equal(await run("patch.models[SLOT_DIST]"),0x13100+i);
      await run('updateDistKnob(2,'+(20+i)+');saveLocalPatch()');
    }
    await change('dist-model-select',0x13100);
    assert.equal(await run("+te('dist-w-02').dataset.value"),20);
    await run("te('copen-dist').click()");
    console.log('PASS 14 extended drives and per-voice recall');
  }
  if(nand?.cverb){
    const shoreline=nand.ir.version==='T14 Shoreline';
    await run("te('copen-reverb').click()");
    await ready("reverbPanelOpen && te('reverb-model-select').options.length==="+(shoreline?12:7));
    for(let i=0;i<(shoreline?10:5);i++){
      await change('reverb-model-select',0x14001+i);
      await wait(90);
      assert.equal(await run("patch.models[SLOT_REVERB]"),0x14001+i);
      assert.deepEqual(await run("Array.from(te('reverb-knob-row').querySelectorAll('label'),l=>l.textContent)"),['Mix','Decay','Tone','Pre-Delay',...(shoreline?['Character']:[])]);
      assert.equal(await run("+te('reverb-w-04').dataset.value"),32);
      await run("updateReverbKnob(4,"+(10+i)+");saveLocalPatch()");
    }
    await change('reverb-model-select',40);
    await wait(90);
    assert.equal(await run("patch.models[SLOT_REVERB]"),40);
    await change('reverb-model-select',0x14002);
    await wait(90);
    assert.equal(await run("+te('reverb-w-04').dataset.value"),11);
    await run("te('btn-reverb-close').click()");
    win.reload();await wait(1100);
    await ready("!!window.inlineIR && !!patch");
    await run("te('copen-reverb').click()");
    await ready("+te('reverb-w-04').dataset.value===11");
    await run("te('btn-reverb-close').click()");
    console.log('PASS C-Verbs, Mix, per-room recall, Eleven SR, reload');
  }
  const controls=()=>run("[te('mic-type-select').hidden,te('mic-type-select').options.length,te('mic-type-select').value,te('axis-btn').disabled,te('ir-current').offsetWidth>0]");
  assert.deepEqual(await controls(),[false,8,'1',false,false]);
  for(let i=0;i<15;i++){
    await change('cab-type-select',i);
    for(let j=0;j<8;j++)await change('mic-type-select',j);
    assert.deepEqual(await run('[patch.cab,patch.mic]'),[i,7]);
  }
  await run("te('axis-btn').click();saveLocalPatch()");
  assert.equal(await run('patch.axis'),false);
  await run("te('cab-type-select').value='ir';te('cab-type-select').dispatchEvent(new Event('change',{bubbles:true}));te('ir-current').click()");
  assert.deepEqual(await run("[te('ir-choices').matches(':popover-open'),document.querySelectorAll('.ir-line .ir-arrow').length,document.querySelectorAll('.ir-line').length,!!bridgeMidiReady]"),[true,8,64,false]);
  await run("document.querySelector('.ir-jump').click()");
  await wait(400);
  assert.equal(await run("te('ir-choices').matches(':popover-open')&&document.querySelectorAll('.ir-line')[63].getBoundingClientRect().bottom<=innerHeight"),true);
  if(process.env.TWELVE_SCREEN)fs.writeFileSync(process.env.TWELVE_SCREEN,(await win.webContents.capturePage()).toPNG());
  const click="document.querySelectorAll('.ir-line .ir-arrow')[7].click()";
  if(nand){
    assert.equal(await run("te('ir-export-local').hidden"),true);
    assert.deepEqual(await run("Array.from(document.querySelectorAll('.ir-line .ir-pick')).slice(56).map(x=>x.textContent)"),
      Array.from({length:8},(_,i)=>'User '+(i+1)));
    await run("document.querySelectorAll('.ir-line .ir-pick')[63].click()");
    await ready("te('ir-current').textContent==='User 8'");
    dialog.showOpenDialog=async()=>({canceled:false,filePaths:[wfile]});
  }else{
    await run(click);await ready("!te('ir-current').disabled");
    assert.equal(await run("patch.irPair.left"),'ir:0');
    dialog.showOpenDialog=async()=>({canceled:false,filePaths:[wfile]});
    await run("te('ir-current').click();"+click);
    await ready("te('ir-current').textContent==='Local · Example V30 ambient'");
    assert.equal(await run("te('ir-export-local').hidden"),false);
    const saved=path.join(dir,'User IRs.dfu');
    dialog.showSaveDialog=async()=>({canceled:false,filePath:saved});
    await run("te('ir-export-local').click()");
    await ready("te('te-note').textContent.includes('Twelve Rack Flasher')");
    const copy=require('../src/js/ir-bank').fromFile(saved);
    assert.equal(copy.state().rows[63].name,'Example V30 ambient');
    for(let i=0;i<63;i++)assert.deepEqual(copy.wav(i),bank.wav(i));
    assert.notDeepEqual(copy.wav(63),bank.wav(63));
    assert.deepEqual(await run("[patch.irPair.left,te('mic-type-select').value,document.querySelector('.ir-quick .ir-arrow').hidden]"),['ir:63','ir:63',false]);
    await change('cab-type-select','off');
    assert.equal(await run("te('mic-type-select').parentElement.offsetWidth"),0);
    await change('cab-type-select','3');
    assert.deepEqual(await controls(),[false,8,'7',false,false]);
    win.reload();await wait(1000);
    assert.deepEqual(await run('[patch.cab,patch.mic,patch.axis]'),[3,7,false]);
    await change('cab-type-select','ir');
    assert.deepEqual(await controls(),[true,64,'ir:63',true,true]);
    await run("te('te-connect').click()");await wait(900);
    const tool=BrowserWindow.getAllWindows().find(w=>w!==win);
    assert.equal(await tool.webContents.executeJavaScript("document.getElementById('ir-title').value"),'Example V30 ambient');
    tool.close();await wait(200);
    win.reload();await wait(1000);
    assert.deepEqual(await run("[patch.irPair.left,te('ir-current').textContent]"),['ir:63','Local · Example V30 ambient']);
  }
  if(nand?.distribution){
    assert.equal(await run("!!te('ir-connect')"),false);
    assert.equal(await run("document.querySelectorAll('.ir-arrow:not([hidden])').length"),0);
    assert.ok(await run("(async()=>!!(await window.electronAPI.rackIR('connect')).error)()"));
    console.log('PASS public preview with no MIDI link, no uploads, IPC guard');
    return app.exit(0);
  }
  // Mock only the Web MIDI endpoint and native dialogs. Exercise the real IPC.
  const dev=require('./test-rack-ir.cjs')();
  await run(`(()=>{
    const port=window.fakePort={state:'connected',name:'Eleven Rack Rig',id:'rig',open:async()=>{},close:async()=>{},
      send:frame=>console.info('MockRig '+JSON.stringify(frame))};
    const ports=new Map([['rig',port]]);
    Object.defineProperty(navigator,'requestMIDIAccess',{value:async()=>({inputs:ports,outputs:ports})});
    window.alert=m=>{window.lastAlert=m;console.info(m)};
  })()`);
  win.webContents.on('console-message',(_,n,msg)=>{
    if(msg.startsWith('MockRig '))dev.receive(Buffer.from(JSON.parse(msg.slice(8))),data=>run('fakePort.onmidimessage({data:'+JSON.stringify(data)+'})'));
  });
  if(nand){
    await run("te('ir-connect').click()");
    await ready("te('ir-ports').open");
    await run("te('ir-ports').querySelector('footer button:last-child').click()");
    await ready("window.lastAlert?.includes('connected rack')");
    assert.equal(dev.stores,0);
    dev.id=Buffer.from(nand.rackId,'hex');
  }
  await run("te('ir-connect').click()");
  await ready("te('ir-ports').open");
  await run("te('ir-ports').querySelector('footer button:last-child').click()");
  await ready("te('ir-current').textContent==='Rack · User 8'");
  dialog.showMessageBox=async()=>({response:0});
  await run("te('ir-current').click();"+click);
  await ready("te('te-note').textContent.includes('Canceled')");
  assert.equal(dev.stores,0);
  dialog.showMessageBox=async()=>({response:1});
  await run("te('ir-current').click();"+click);
  await ready("te('ir-current').textContent==='Rack · Example V30 ambient'");
  assert.equal(dev.stores,1);
  assert.equal(await run("te('te-note').textContent.includes('Verified User 8')"),true);
  await run("te('ir-connect').click()");
  await ready(nand?"te('ir-current').textContent==='User 8'":"te('ir-current').textContent==='Local · Example V30 ambient'");
  console.log(nand?'PASS NAND map, cab and mic controls, simulated connect, cancel, upload, verification, disconnect':'PASS local import, export, reload, stock mics, simulated rack, cancel, upload, verify and disconnect');
  app.exit(0);
}).catch(err=>{console.error(err);app.exit(1);});
require(path.join(root,'main.js'));
