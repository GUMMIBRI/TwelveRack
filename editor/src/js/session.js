// One rig surface. Only a deliberate connection launches the hardware bridge.
const te = id => document.getElementById(id);
const sessionAPI=window.electronAPI;
const toolsMenu=te('te-tools');
const isPreview131=localEditor&&rackMap.preview===true;
const singlePicker=localEditor&&rackMap.ir?.single131;
if(localEditor&&rackMap.cverb){
  // Local draft IDs only. The device uses knob 6 on Eleven SR.
  const picker=te('reverb-model-select');
  const group=document.createElement('optgroup');
  group.label='C-Verb · Eleven SR knob 6';
  picker.append(group);
  const spaces=['Room','Plate','Hall','Cave','Cathedral'];
  const character=['T14 Breakwater','T14 Shoreline'].includes(rackMap.ir?.version);
  if(character||rackMap.ir?.version==='T14 Coast') spaces[4]='Studio 111';
  if(character||['T14 Ten','T14 Sky','T14 Coast'].includes(rackMap.ir?.version)) spaces.push('Bright','Dark','Silo','Surf','Cloud');
  const edge=k=>Math.ceil(k*128/(spaces.length+1));
  const ranges=spaces.map((_,i)=>edge(i+1)+'–'+(edge(i+2)-1));
  spaces.forEach((space,i)=>{
    const mid=0x14001+i,name='C-Verb '+space;
    const model={mid,mids:[mid],name,paramLos:[4,2,3,6],typeControl:null,
      rows:[[{label:'Mix',lo:4},{label:'Decay',lo:2},{label:'Tone',lo:3},
             {label:'Pre-Delay',lo:6,unit:'ms',max:254/12}]],cverb:true};
    if(character){
      model.characters=['Off','Warm','Vintage','Lush','Air'];
      model.paramLos.push(5);
      model.rows[0].push({label:'Character',lo:5});
    }
    REVERB_MODELS.push(model);
    REVERB_MODEL_BY_MID[mid]=model;
    MODEL_NAMES[mid]=name;
    MODEL_OUT_STEREO[mid]=true;
    group.append(new Option(name+'  ·  '+ranges[i],String(mid)));
  });
  picker.title='Local draft only. On the rack, select Eleven SR and turn knob 6. Zero returns to Eleven SR. On Breakwater and Shoreline, use the second knob on page 2 for Character.';
}
if(singlePicker)te('te-connect').textContent='IR Librarian';
if(isPreview131||(singlePicker&&[5,6,14].includes(rackMap.drivePreview?.length))){
  // Private draft keys stay outside the rack's MIDI and saved-rig namespaces.
  (singlePicker?rackMap.drivePreview:rackMap.models).forEach((name,i)=>{
    const mid=0x13100+i;
    const six=singlePicker&&rackMap.drivePreview.length>=6;
    const rows=six?[[{label:i===5?'Rate':'Drive',lo:2},{label:'Treble',lo:3},{label:'Bass',lo:5},{label:'Level',lo:4}]]:[[{label:i===3?'Gain':'Drive',lo:2},{label:'Tone',lo:3},{label:'Level',lo:4}]];
    if(!six&&i===2)rows.push([{label:'High gain',lo:5},{label:'High cut',lo:6}]);
    const model={mid,name,rows,paramLos:rows.flat().map(x=>x.lo)};
    DIST_MODELS.push(model);DIST_MODEL_BY_MID[mid]=model;
    MODEL_NAMES[mid]=name;MODEL_OUT_STEREO[mid]=false;
    te('dist-model-select').add(new Option(name+(rackMap.drivePreview?.length===14?' · Knob 6 · '+Math.ceil((i+1)*128/15)+'–'+(Math.ceil((i+2)*128/15)-1):' · Preview'),String(mid)));
  });
  const button=te('te-connect');
  button.textContent='IR Librarian';
  button.title=singlePicker?'Browse 56 built-in responses and eight user positions':'Browse 56 responses and prepare a dual IR project';
}
te('te-map').textContent=(rackMap.builtIn?'Stock':rackMap.version==='T13'?(rackMap.ir?.cabKnob?'T13 Fourteen':'T13 Gain Only'):rackMap.version==='T12'&&rackMap.entries[59]?.label==='G10 X'?'T12 Club':rackMap.version)+' · '+rackMap.count+' amps'+(rackMap.ir?' · '+rackMap.ir.rows.length+' IRs':'')+' ▾';
te('te-map').title=rackMap.filename;
te('te-note').textContent=rackMap.warning||(rackMap.distribution?'Preview · Open your private DFU for Rack IRs':rackMap.filename);
te('te-note').title=te('te-note').textContent;
for(const id of ['te-firmware','te-map','te-ir'])te(id).onclick=()=>{
  toolsMenu.hidePopover();
  if(localEditor)saveLocalPatch();
  sessionAPI.openTools(id==='te-ir'?'ir':'browser');
};
if(localEditor)te('te-connect').disabled=true;
if(!localEditor){
  te('te-connect').textContent='Work offline';
  te('te-note').textContent='Names from '+rackMap.filename;
  const status=()=>{
    const connected=te('midi-dot').classList.contains('connected');
    te('te-state').classList.toggle('ready',connected);
    te('te-state').textContent=connected?'Connected':'Disconnected';
  };
  new MutationObserver(status).observe(te('midi-dot'),{attributes:true,attributeFilter:['class']});
  status();
}
te('te-connect').onclick=async()=>{
  if(isPreview131||singlePicker)return te('te-ir').click();
  if(!localEditor){
    if(window.confirm('Leave the rack session? Save any live edits first. Your local patches will reopen.'))await sessionAPI.workOffline();
    return;
  }
  if(!saveLocalPatch())return;
  if(rackMap.warning)return sessionAPI.openTools('browser');
  // Connecting is a read. No patch changes or map detection are implied.
  const result=await sessionAPI.connectEditor();
  if(result?.error)window.alert(result.error);
};

// Offline patches use stable model keys / parameter numbers, never MIDI handles.
const patchPrefix='twelve.drafts.v1.'+rackMap.digest+'.';
const chainTemplate=[SLOT_VOL,SLOT_WAH,SLOT_FX1,SLOT_DIST,SLOT_AMP,SLOT_LOOP,SLOT_MOD,SLOT_FX2,SLOT_DELAY,SLOT_REVERB];
const effects={
  [SLOT_DIST]:[DIST_MODELS,openDistPanel,updateDistKnob],
  [SLOT_VOL]:[VOL_MODELS,openVolPanel,updateVolKnob],
  [SLOT_WAH]:[WAH_MODELS,openWahPanel,updateWahKnob],
  [SLOT_LOOP]:[FXLOOP_MODELS,openFxLoopPanel,updateFxLoopKnob],
  [SLOT_REVERB]:[REVERB_MODELS,openReverbPanel,updateReverbKnob],
  [SLOT_DELAY]:[DELAY_MODELS,openDelayPanel,updateDelayKnob]
};
for(const id of [SLOT_MOD,SLOT_FX1,SLOT_FX2]){
  effects[id]=[FX1_MODELS.filter(m=>!FX_HOST_ALLOWED_MIDS[id]||FX_HOST_ALLOWED_MIDS[id].includes(m.mid)),()=>openFxHostPanel(id),updateFxHostKnob];
}
let patch=null,localSlot=0,painting=false;
const localBlock=id=>currentChain.find(b=>b.slotId===id);
function blankPatch(){
  const models=[0,FXLOOP_MODELS[0].mid,VOL_MODELS[0].mid,WAH_MODELS[0].mid,1,REVERB_MODELS[0].mid,28,25,22,17];
  return {format:'Twelve Edit patch 1',map:rackMap.digest,name:'New patch',amp:AMP_SELECT_LIST[0].key,
    amps:{},fx:{},order:chainTemplate.slice(),models,enabled:models.map((_,i)=>i===0),
    cabOn:true,cab:10,mic:1,axis:true,breakup:0,rig:64};
}
function validatePatch(p){
  if(!p||p.format!=='Twelve Edit patch 1'||(p.map!==rackMap.digest&&(!rackMap.releaseDigest||p.map!==rackMap.releaseDigest)))throw Error('Open a Twelve Edit patch for this firmware map.');
  const byte=v=>Number.isInteger(v)&&v>=0&&v<=127;
  if(window.inlineIR&&p.irPair&&!inlineIR.valid(p.irPair))throw Error('Invalid dual IR settings.');
  const valid=p.order?.length===10&&Array.isArray(p.order)&&chainTemplate.every(i=>p.order.includes(i))&&
    typeof p.name==='string'&&p.name.length<=48&&AMP_SELECT_LIST.some(a=>a.key===p.amp)&&
    Array.isArray(p.models)&&p.models.length===10&&p.models[0]===0&&p.models.slice(1).every((m,i)=>effects[i+1][0].some(x=>x.mid===m))&&
    Array.isArray(p.enabled)&&p.enabled.length===10&&[...p.enabled,p.cabOn,p.axis].every(v=>typeof v==='boolean')&&
    byte(p.rig)&&byte(p.breakup)&&byte(p.cab)&&p.cab<CAB_TYPE_LIST.length&&byte(p.mic)&&p.mic<MIC_TYPE_NAMES.length&&
    [p.amps,p.fx].every(bank=>bank&&typeof bank==='object'&&!Array.isArray(bank)&&Object.values(bank).every(params=>
      params&&typeof params==='object'&&Object.values(params).every(byte)));
  if(!valid)throw Error('Invalid patch data. Your current patch is unchanged.');
  return {...p,map:rackMap.digest};
}
function rememberAmp(){
  const fields=patch.amps[currentAmpKey]={};
  for(const cell of ampCacheCells(currentAmpKey)){
    const v=ampCacheCellReadValue(currentAmpKey,cell);
    if(Number.isInteger(v)&&v>=0&&v<=127&&cell.lo<0x15)fields[cell.lo]=v;
  }
}
function paintAmp(key){
  const params=patch.amps[key]||{};
  patch.amp=key;
  setCurrentAmp(key);
  for(const cell of ampCacheCells(key)){
    if(cell.lo>=0x15)continue;
    const zero=[4,14,18,19].includes(cell.lo);
    ampCacheApplyValue(key,cell.lo,params[cell.lo]??(zero?0:64));
  }
  te('amp-out-knob').classList.remove('knob-disabled');
}
function activeFX(){
  if(openFxHostSlot!=null)return openFxHostSlot;
  return distPanelOpen?SLOT_DIST:reverbPanelOpen?SLOT_REVERB:wahPanelOpen?SLOT_WAH:volPanelOpen?SLOT_VOL:fxLoopPanelOpen?SLOT_LOOP:delayPanelOpen?SLOT_DELAY:null;
}
function rememberFX(){
  const id=activeFX();
  if(id==null||!localBlock(id))return;
  const panel=te('panel-'+(openFxHostSlot!=null?'fxhost':SLOT_ID_TO_DOM[id]));
  const vals=patch.fx[id+'-'+localBlock(id).modelId]||={};
  for(const c of panel.querySelectorAll('[data-value]')){
    const match=c.id.match(/-(?:w|tgl)-([0-9a-f]{2})$/i);
    if(match&&Number.isInteger(+c.dataset.value))vals[parseInt(match[1],16)]=+c.dataset.value;
  }
  if(id===SLOT_DELAY&&te('delay-sync-select'))vals[5]=syncV127FromIndex(+te('delay-sync-select').value);
  if(openFxHostSlot!=null){
    const model=currentFxHostModel();
    if(model)for(const cell of fxHostAllCells(model)){
      const v=fxHostCellReadValue(cell);
      if(Number.isInteger(v))vals[cell.lo]=v;
    }
  }
}
function localEffect(id){
  const [models,,update]=effects[id],mid=localBlock(id).modelId;
  const m=models.find(x=>x.mid===mid),saved=patch.fx[id+'-'+mid]||{};
  for(const lo of m.paramLos||[])update(lo,saved[lo]??(m.characters&&lo===5?0:m.cverb&&lo===4?32:(lo===5&&id===SLOT_DELAY)||(mid===0x13102&&lo>=5&&!singlePicker)?0:64));
  if(id===SLOT_DELAY&&delayPaintDeferred)flushDelayPaint();
  if(openFxHostSlot!=null&&fxHostPaintDeferred)flushFxHostPaint();
}
function localOrder(order){
  currentChain=order.map((b,position)=>({...b,position}));
  patch.order=currentChain.map(b=>b.slotId);
  requestAnimationFrame(renderChainRow);saveLocalPatch();return true;
}
function saveLocalPatch(){
  if(!localEditor||!patch||painting)return false;
  rememberAmp();rememberFX();
  if(window.inlineIR)patch.irPair=inlineIR.read();
  Object.assign(patch,{name:te('local-name').value,cabOn:cabBypassActive,cab:+te('cab-type-select').dataset.value,
    mic:+te('mic-type-select').dataset.value,axis:te('axis-btn').dataset.value==='1',breakup:+te('breakup-slider').value,rig:+te('rig-vol-wrap').dataset.value});
  try{
    const text=JSON.stringify(validatePatch(patch));
    if(localStorage.getItem(patchPrefix+localSlot)!==text)localStorage.setItem(patchPrefix+localSlot,text);
    te('local-slots').options[localSlot].textContent=slotLabel(localSlot)+'   '+(patch.name||'Untitled');
    te('local-saved').textContent='Saved on this computer';
    return true;
  }catch(e){te('local-saved').textContent='Could not save · '+e.message;return false;}
}
// Pack from the draft on demand. This path never sends to a rack.
function preview131Controls(){
  if(!isPreview131||!patch||!window.inlineIR)throw Error('Open a T13.1 draft.');
  rememberFX();
  const mid=patch.models[SLOT_DIST],settings=patch.fx[SLOT_DIST+'-'+mid];
  const cab=Native131.pair(inlineIR.read());
  const drive=Native131.drive(mid,settings,!!patch.enabled[SLOT_DIST]);
  return {cab,drive};
}
function loadLocal(slot, imported){
  let next;
  try{
    const raw=localStorage.getItem(patchPrefix+slot);
    next=validatePatch(imported||(raw?JSON.parse(raw):blankPatch()));
    if(isPreview131&&!imported&&!raw&&slot===0){
      next.name='Boosted 5153';next.amp=AMP_SELECT_LIST.find(m=>m.slot===44).key;
      next.models[SLOT_DIST]=0x13100;next.enabled[SLOT_DIST]=true;
      next.cab=1;next.mic=7;next.axis=true;
    }
  }catch(err){window.alert(err.message);return;}
  painting=true;
  try{
    document.querySelector('.chain-open.panel-open')?.click();
    localSlot=slot;patch=next;
    if(window.inlineIR)inlineIR.restore(next);
    te('chain-input-wrap').textContent='GUITAR';
    localStorage.setItem(patchPrefix+'last',String(slot));
    te('local-slots').value=String(slot);
    te('local-name').value=patch.name;
    updateDisplay(slot);
    te('nav-bank-slot').textContent=slotLabel(slot)[0];
    te('nav-patch-slot').textContent=slotLabel(slot)[1];
    blockModelCache={};fxBaseline={};
    currentChain=patch.order.map((slotId,position)=>({slotId,position,name:SLOT_ID_TO_NAME[slotId],handle:slotId+1,modelId:patch.models[slotId]}));
    currentParamHi=ampBlockHandle();
    currentChainInput={slotId:SLOT_INPUT,handle:12,modelId:0};
    globalCabBypass=false;
    blockBypass=Object.assign({},patch.enabled);
    cabBypassActive=patch.cabOn;
    paintAmp(patch.amp);
    updateCabTypeDisplay(patch.cab);updateMicTypeDisplay(patch.mic);updateAxisDisplay(patch.axis);
    updateBreakupDisplay(patch.breakup);
    te('rig-vol-knob').classList.remove('knob-disabled');
    te('rig-vol-wrap').dataset.value=patch.rig;
    drawKnob(te('rig-vol-wrap').querySelector('canvas'),patch.rig);
    te('rig-vol-val').textContent=valRigVol(patch.rig);
    renderChainRow();updateAmpBypassDisplay(patch.enabled[0]);updateCabBypassDisplay(patch.cabOn);
    setStatus(singlePicker?((rackMap.version==='T13.1 Mics'||rackMap.ir?.nand)?'Offline · Cab uses Mic and Axis. IR uses the named response.':'Offline · Mic and Axis save locally. This firmware uses a fixed mic per cab.'):isPreview131?'Offline preview · Edit drafts here. Drive audio and rack control are unavailable.':'Local patch · Connect reads your rack. It never sends this draft.');
  }finally{painting=false;}
  saveLocalPatch();
}
function startLocalEditor(){
  const title=document.createElement('div');
  title.className='local-title';
  title.innerHTML='<input id="local-name" maxlength="48" aria-label="Local patch name" placeholder="Name this patch">';
  te('patch-name-box').after(title);
  const bar=document.createElement('div');
  bar.id='local-actions';
  bar.innerHTML='<label for="local-slots">Local patches</label><select id="local-slots"></select>'+
    '<button id="local-open">Open patch…</button><button id="local-export">Save a copy…</button>'+
    '<input hidden type="file" id="local-file" accept=".json"><span id="local-saved" role="status"></span>';
  te('btoolbar').before(bar);
  for(let i=0;i<104;i++){
    let name;
    try{name=JSON.parse(localStorage.getItem(patchPrefix+i))?.name;}catch{}
    te('local-slots').append(new Option(slotLabel(i)+'   '+(name||'Empty'),i));
  }
  for(const id of ['toamp1-src','toamp2-src','cab-off-tog','reso-tog','truez-ctrl','btn-input-guitar','btn-input-mic','btn-input-line','btn-input-dig','mono-indicator','tempo-wrap','globals-group']){
    const c=te(id);if(c)c.inert=true;
  }
  te('te-connect').disabled=false;
  if(rackMap.ir?.nand)for(const id of ['te-connect','te-ir'])te(id).style.display='none';
  te('local-name').onfocus=e=>e.target.select();
  te('local-open').onclick=()=>te('local-file').click();
  te('local-file').onchange=async e=>{
    const file=e.target.files[0];e.target.value='';if(!file)return;
    try{
      if(file.size>262144)throw Error('Choose a Twelve Edit patch file.');
      const obj=validatePatch(JSON.parse(await file.text()));
      if(confirm('Replace the local draft at '+slotLabel(localSlot)+' with '+obj.name+'?'))loadLocal(localSlot,obj);
    }catch(err){window.alert(err.message);}
  };
  te('local-export').onclick=()=>{
    if(!saveLocalPatch())return;
    const link=document.createElement('a');
    link.href=URL.createObjectURL(new Blob([JSON.stringify({...patch,map:rackMap.releaseDigest||rackMap.digest},null,2)],{type:'application/json'}));
    link.download=(patch.name||'Rig').replace(/[^a-z0-9 _.-]/gi,'_')+'.twelve.json';
    link.click();setTimeout(()=>URL.revokeObjectURL(link.href),1500);
  };
  const jump=slot=>{if(saveLocalPatch())loadLocal((slot+104)%104);};
  te('local-slots').onchange=e=>jump(+e.target.value);
  const steps={'btn-prev':-1,'btn-next':1,'btn-prev-bank':-4,'btn-next-bank':4};
  document.addEventListener('click',e=>{
    const id=e.target.id;
    if(id in steps){e.stopImmediatePropagation();jump(localSlot+steps[id]);return;}
    if(e.target.closest('#chainstrip'))rememberFX();
    const lbl=e.target.closest('.chain-name,.chain-half');
    if(!lbl||chainDragActive)return;
    if(lbl.id==='chain-cab'){
      cabBypassActive=!cabBypassActive;updateCabBypassDisplay(cabBypassActive);
    }else{
      const b=currentChain.find(c=>lbl.id==='chain-'+(SLOT_ID_TO_DOM[c.slotId]||'amp'));
      if(!b)return;
      patch.enabled[b.slotId]=blockBypass[b.slotId]=!blockBypass[b.slotId];
      refreshBlockBypassDisplays();updateAmpBypassDisplay(blockBypass[0]);
    }
    saveLocalPatch();
  },true);
  document.addEventListener('change',e=>{
    const id=e.target.id,v=e.target.value;
    if(id==='amp-select'){
      e.stopImmediatePropagation();rememberAmp();paintAmp(v);renderChainRow();
    }else if(id==='cab-type-select'||id==='mic-type-select'){
      if(window.inlineIR){
        e.stopImmediatePropagation();inlineIR.choose(id,v);saveLocalPatch();return;
      }
      if(v.startsWith('ir:'))return;
      cabBypassActive=v!=='off';
      if(cabBypassActive)(id==='cab-type-select'?updateCabTypeDisplay:updateMicTypeDisplay)(+v);
      updateCabBypassDisplay(cabBypassActive);
    }else if(id.endsWith('-model-select')){
      const slot=activeFX();
      if(slot==null||!effects[slot][0].some(m=>m.mid===+v))return;
      e.stopImmediatePropagation();rememberFX();
      patch.models[slot]=localBlock(slot).modelId=+v;
      effects[slot][1]();renderChainRow();
    }
    queueMicrotask(saveLocalPatch);
  },true);
  for(const type of ['mouseup','input','click','wheel','dblclick']){
    document.addEventListener(type,()=>queueMicrotask(saveLocalPatch),{passive:true});
  }
  window.addEventListener('beforeunload',()=>{saveLocalPatch();});
  const index=Number(localStorage.getItem(patchPrefix+'last'));
  loadLocal(Number.isInteger(index)&&index>=0&&index<104?index:0);
}
