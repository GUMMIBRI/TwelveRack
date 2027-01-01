// Audition installed pairs only. Do not bypass, recall, save, upload, or switch rigs.
(function(){
  if(!rackMap.ir)return;
  const rows=rackMap.ir.rows,el=id=>document.getElementById(id);
  const cab=el('cab-type-select'),mic=el('mic-type-select'),axis=el('axis-btn');
  cab.previousElementSibling.textContent='Cab / IR';
  cab.style.width='260px';
  cab.title='Choose an installed IR or a regular cabinet. Tools → IR Librarian imports WAVs into a new firmware file.';
  rows.forEach((r,i)=>{
    if(i%16===0){
      const group=document.createElement('optgroup');
      group.label='IR '+String.fromCharCode(65+i/16)+' · '+(i+1)+'–'+(i+16);
      cab.append(group);
      const original=cab.querySelector('option[value="'+r.cab+'"]');
      original.hidden=true;
      original.disabled=true;
      original.textContent=group.label;
    }
    cab.lastElementChild.append(new Option('IR '+String(i+1).padStart(3,'0')+'   '+r.name,'ir:'+i));
  });
  function sync(){
    if(globalCabBypass===true||cabBypassActive===false){cab.value='off';return;}
    const row=rows.findIndex(r=>String(r.cab)===cab.dataset.value&&String(r.mic)===mic.dataset.value&&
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
