// Local draft only. Keep the original rack indices separate from the two
// independently selected sources. Never encode the second source as a mic ID.
function installInlinePair(){
  const el=id=>document.getElementById(id),cab=el('cab-type-select'),mic=el('mic-type-select'),axis=el('axis-btn');
  const rows=rackMap.ir.rows;
  const ir=v=>typeof v==='string'&&/^ir:(0|[1-9]\d?)$/.test(v)&&+v.slice(3)<rows.length;
  const allowed=(v,n)=>v==='off'||ir(v)||(Number.isInteger(v)&&v>=0&&v<n);
  const valid=p=>allowed(p.left,15)&&allowed(p.right,8)&&Number.isInteger(p.cc)&&p.cc>=0&&p.cc<=127&&
    Number.isInteger(p.trim)&&p.trim>=-12&&p.trim<=6&&typeof p.invert==='boolean';
  const group=(title,opts)=>{const g=document.createElement('optgroup');g.label=title;g.append(...opts);return g;};
  for(const s of [cab,mic]){
    const first=s===cab;
    s.previousElementSibling.textContent=first?'Cab / IR 1':'IR 2';
    s.previousElementSibling.htmlFor=s.id;
    s.replaceChildren(new Option('Off','off'));
    if(first)s.append(group('Original cabinets',CAB_TYPE_LIST.map((c,i)=>new Option(c.name,String(i)))));
    s.append(group('Impulse responses',rows.map((r,i)=>new Option(r.name,'ir:'+i))));
    s.style.cssText='min-width:0;width:100%;text-overflow:ellipsis';
  }
  const box=document.createElement('div');box.className='inline-pair';
  cab.parentNode.before(box);
  box.append(cab.parentNode);
  const dial=document.createElement('div');dial.className='ir-dial';
  dial.innerHTML='<div tabindex="0" role="slider" aria-label="Series or parallel IR blend" aria-valuemin="0" aria-valuemax="127" id="pair-knob"><i></i></div><div><button type="button" id="pair-mode"></button><output id="pair-read"></output></div>';
  box.append(dial,mic.parentNode);
  const bar=document.createElement('div');bar.className='pair-extra';
  bar.innerHTML='<button type="button" id="pair-wav">Export WAV…</button><label id="pair-db">IR 2 <input type="range" min="-12" max="6" value="0" aria-label="IR 2 trim"><output>0 dB</output></label><button type="button" id="pair-polarity">Invert IR 2</button><span id="pair-info"></span>';
  box.parentNode.append(bar);
  const knob=el('pair-knob'),mode=el('pair-mode'),db=el('pair-db'),trim=db.querySelector('input'),flip=el('pair-polarity'),wav=el('pair-wav');
  let pair={left:'off',right:'off',cc:0,trim:0,invert:false};
  function paint(){
    cab.value=String(pair.left);mic.value=String(pair.right);
    for(const s of [cab,mic])s.title=s.selectedOptions[0]?.text||'Off';
    const both=pair.left!=='off'&&ir(pair.right);
    const stock=Number.isInteger(pair.left);
    const voice=stock?Native131.fixed[pair.left]:null;
    const micText=stock?MIC_TYPE_NAMES[voice>>1]+(voice%2?' · Off axis':' · On axis'):'';
    const solo=(ir(pair.left)&&pair.right==='off')||(ir(pair.right)&&pair.left==='off');
    const r=Route14.mode(pair.cc),parallel=both&&!r.series;
    const label=parallel?(100-r.percent)+'% L / '+r.percent+'% R':both?'1 → 2':stock?'Fixed mic':solo?'Single IR':'—';
    knob.style.setProperty('--angle',(-135+270*pair.cc/127)+'deg');
    knob.setAttribute('aria-valuenow',pair.cc);knob.setAttribute('aria-valuetext',label);
    knob.setAttribute('aria-disabled',String(!both));knob.tabIndex=both?0:-1;
    mode.disabled=!both;
    mode.textContent=parallel?'Blend':both?'SER':'Normal';
    mode.title=parallel?'Switch to series':'Switch to a 50/50 blend';
    el('pair-read').textContent=label;
    knob.title=both?'Drag up or scroll to blend. Double-click for 50/50. Home selects series.':'Select a cab or IR on the left and an IR on the right.';
    db.hidden=flip.hidden=!parallel;
    trim.value=String(pair.trim);db.querySelector('output').textContent=pair.trim+' dB';
    flip.setAttribute('aria-pressed',String(pair.invert));
    axis.disabled=true;
    axis.parentElement.style.display='none';
    wav.disabled=!(both||solo||stock);
    el('pair-info').textContent=(stock?micText+'  ·  ':'')+(both?(parallel?'Equal-power mono blend':'Series · 1 → 2 · 1,024 samples'):stock||solo?'Select a second response to blend.':'Both slots are off.');
    if(parallel&&(pair.invert||pair.trim))el('pair-info').textContent='Phase and trim apply to WAV export only.';
    if(cabBypassActive===false)el('pair-info').textContent='CAB bypassed · '+el('pair-info').textContent;
  }
  function persist(){paint();saveLocalPatch();}
  function set(v){
    if(pair.left==='off'||!ir(pair.right))return;
    pair.cc=Math.max(0,Math.min(127,Math.round(v)));persist();
  }
  let drag;
  knob.onpointerdown=e=>{if(e.button!==0||knob.tabIndex<0)return;drag=[e.clientY,pair.cc];knob.setPointerCapture(e.pointerId);};
  knob.onpointermove=e=>{if(drag&&knob.hasPointerCapture(e.pointerId))set(drag[1]+drag[0]-e.clientY);};
  knob.onlostpointercapture=()=>{drag=null;};
  knob.onwheel=e=>{if(knob.tabIndex>=0){e.preventDefault();set(pair.cc-Math.sign(e.deltaY));}};
  knob.ondblclick=()=>set(66);
  knob.onkeydown=e=>{
    const d={ArrowLeft:-1,ArrowRight:1,ArrowUp:1,ArrowDown:-1,PageUp:10,PageDown:-10,Home:-128,End:128}[e.key];
    if(d!==undefined){e.preventDefault();set(pair.cc+d);}
  };
  mode.onclick=()=>set(pair.cc<=5?66:0);
  flip.onclick=()=>{pair.invert=!pair.invert;persist();};
  trim.oninput=()=>{pair.trim=trim.valueAsNumber;persist();};
  wav.onclick=async()=>{
    const result=await window.electronAPI.previewPairWav({...pair,axis:axis.dataset.value==='1'});
    if(result)el('pair-info').textContent=result.error||'Saved '+result.name;
  };
  window.inlineIR={valid,read:()=>({...pair}),restore(p){
    // Migrate the single T13 encoding once, before normal stock IDs are used.
    const legacy=[0,1,2,4].indexOf(p.cab);
    const n=(legacy*16+2*p.mic+Number(!p.axis))%rows.length;
    pair=p.irPair?{...p.irPair}:{left:legacy<0?p.cab:'ir:'+n,right:legacy<0?p.mic:'off',cc:0,trim:0,invert:false};
    // Old drafts kept the original mic number. Never reinterpret it as an IR.
    if(Number.isInteger(pair.right)){pair.right='off';pair.cc=0;}
    paint();
  },choose(id,v){
    const left=id===cab.id;
    const next=ir(v)||v==='off'?v:Number(v);
    if(!allowed(next,left?15:0))return;
    pair[left?'left':'right']=next;
    if(pair.left==='off'||pair.right==='off')pair.cc=0;
    if(Number.isInteger(pair.left))updateCabTypeDisplay(pair.left);
    cabBypassActive=pair.left!=='off'||pair.right!=='off';
    updateCabBypassDisplay(cabBypassActive);paint();
  }};
  window.syncInstalledIR=paint;
  paint();
}
