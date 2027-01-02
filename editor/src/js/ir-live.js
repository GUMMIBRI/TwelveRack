// Audition installed pairs only. Do not bypass, recall, save, upload, or switch rigs.
(function(){
  if(!rackMap.ir)return;
  if(rackMap.ir.single131){
    if(!localEditor)return;
    const cab=document.getElementById('cab-type-select'),mic=document.getElementById('mic-type-select');
    const rows=rackMap.ir.rows.slice();
    cab.previousElementSibling.textContent='Cab / IR';
    const label=mic.previousElementSibling,axis=document.getElementById('axis-btn');
    const mics=Array.from(mic.options||[]).filter(o=>/^[0-7]$/.test(o.value));
    cab.replaceChildren(new Option('Off','off'),...CAB_TYPE_LIST.slice(0,15).map((c,i)=>new Option(c.name,i)),new Option('IR','ir'));
    mic.replaceChildren();
    for(const [label,start,end] of [['Built-in IRs',0,56],['User IRs · firmware bank',56,64]]){
      const g=document.createElement('optgroup');g.label=label;
      for(let i=start;i<end;i++)g.append(new Option(rows[i].name,'ir:'+i));
      mic.append(g);
    }
    const irGroups=Array.from(mic.children||[]);
    const stock=x=>Number.isInteger(x)&&x>=0&&x<15;
    const ir=x=>typeof x==='string'&&/^ir:(0|[1-9][0-9]?)$/.test(x)&&Number(x.slice(3))<64;
    let left='off',last='ir:0',showingIR=true;
    const picker=window.installUserPicker?.(mic,rows,rackMap.ir.revision);
    function sync(){
      const isIR=ir(left),isCab=stock(left);
      if(showingIR!==isIR){
        mic.replaceChildren(...(isIR?irGroups:mics));
        showingIR=isIR;
      }
      label.textContent=isIR?'IR name':'Mic';
      label.htmlFor=isIR&&picker?'ir-current':mic.id;
      cab.value=isIR?'ir':String(left);
      mic.disabled=!isIR&&!isCab;
      mic.hidden=isIR&&!!picker;
      mic.value=isIR?left:isCab?(mic.dataset?.value??'1'):'';
      mic.title=isIR?rows[+left.slice(3)].name:(rackMap.version==='T13.1 Mics'||rackMap.ir?.nand)?'Microphone for this cabinet':'Local patch only. This firmware uses a fixed mic.';
      axis.title=isCab?mic.title:'';
      mic.parentElement.style.display=isCab||isIR?'':'none';
      axis.parentElement.style.display=isCab?'':'none';
      axis.disabled=!isCab;
      picker?.sync(isIR);
    }
    window.inlineIR={
      valid:p=>!!p&&(p.left==='off'||ir(p.left)||stock(p.left))&&p.right==='off'&&p.cc===0,
      read:()=>({left,right:'off',cc:0,trim:0,invert:false,lastIR:last}),
      restore(p){
        left=p.irPair?.left??p.cab;
        last=ir(left)?left:ir(p.irPair?.lastIR)?p.irPair.lastIR:'ir:0';
        sync();
      },
      choose(id,v){
        if(id===cab.id)left=v==='ir'?last:v==='off'?v:Number(v);
        else if(ir(v)&&ir(left))left=last=v;
        else if(stock(left)&&/^[0-7]$/.test(v))updateMicTypeDisplay(+v);
        else return;
        if(stock(left))updateCabTypeDisplay(left);
        cabBypassActive=left!=='off';
        updateCabBypassDisplay(cabBypassActive);sync();
      }
    };
    window.syncInstalledIR=sync;
    sync();return;
  }
  if(localEditor&&rackMap.preview&&rackMap.stock15){installInlinePair();return;}
  const rows=rackMap.ir.rows,el=id=>document.getElementById(id);
  const cab=el('cab-type-select'),mic=el('mic-type-select'),axis=el('axis-btn');
  cab.previousElementSibling.textContent='Cab / IR';
  cab.style.width='260px';
  cab.title='Choose an installed IR or a regular cabinet. Tools → IR Librarian imports WAVs into a new firmware file.';
  rows.forEach((r,i)=>{
    if(i%16===0){
      const group=document.createElement('optgroup');
      group.label='IR '+String.fromCharCode(65+i/16)+' · '+(i+1)+'–'+Math.min(rows.length,i+16);
      cab.append(group);
      const original=cab.querySelector('option[value="'+r.cab+'"]');
      original.hidden=true;
      original.disabled=true;
      original.textContent=group.label;
    }
    cab.lastElementChild.append(new Option('IR '+String(i+1).padStart(3,'0')+'   '+r.name,'ir:'+i));
  });
  const aliases=rackMap.ir.aliases||{};
  for(const key of Object.keys(aliases)){
    const o=cab.querySelector('option[value="'+key+'"]');
    if(o)o.disabled=o.hidden=true;
  }
  function sync(){
    if(globalCabBypass===true||cabBypassActive===false){cab.value='off';return;}
    // Old D positions 57–64 point to the first eight responses in T13.1.
    if(rows.length===56&&cab.dataset.value==='4'&&Number(mic.dataset.value)>=4&&Number(mic.dataset.value)<8&&/^[01]$/.test(axis.dataset.value)){
      cab.value='ir:'+((Number(mic.dataset.value)-4)*2+1-Number(axis.dataset.value));
      return;
    }
    const row=rows.findIndex(r=>String(r.cab)===String(aliases[cab.dataset.value]??cab.dataset.value)&&String(r.mic)===mic.dataset.value&&
      String(Number(r.on))===axis.dataset.value);
    cab.value=row<0?(cab.dataset.value??'-1'):'ir:'+row;
  }
  window.syncInstalledIR=sync;
  const watch=new MutationObserver(sync);
  for(const control of [cab,mic,axis])watch.observe(control,{attributes:true,attributeFilter:['data-value']});
  sync();
  cab.onchange=async()=>{
    if(!cab.value.startsWith('ir:'))return;
    const ix=Number(cab.value.slice(3)),r=rows[ix],slot=currentSlot,handle=currentParamHi;
    if(localEditor&&r){
      cabBypassActive=true;
      updateCabTypeDisplay(r.cab);updateMicTypeDisplay(r.mic);updateAxisDisplay(r.on);
      updateCabBypassDisplay(true);sync();saveLocalPatch();return;
    }
    const ready=()=>bridgeMidiReady&&!navPaintDeferred&&slot===currentSlot&&handle>=0&&currentParamHi===handle&&
      ampBlockHandle()===handle&&cabBypassActive===true&&globalCabBypass===false;
    if(!r||!ready()){sync();if(globalCabBypass===true)openCabBypassModal();setStatus('Wait for rig readback and enable the cabinet on the rack first.');return;}
    cab.disabled=mic.disabled=axis.disabled=true;
    const epoch=++cabChoiceEpoch;
    try{
      for(const [id,value] of [[0x15,r.cab],[0x16,r.mic],[0x17,r.on?127:0]]){
        if(!ready()||epoch!==cabChoiceEpoch||!sendCabParamWrite(id,value)){
          setStatus('IR selection interrupted. Check Cab, Mic and Axis.');return;
        }
        await new Promise(done=>setTimeout(done,75));
      }
      if(!ready()||epoch!==cabChoiceEpoch)return;
      setStatus('Sent IR '+(ix+1)+' · '+r.name+' · Check the rack. Rig unsaved.');
    }finally{cab.disabled=mic.disabled=axis.disabled=false;sync();}
  };
})();
