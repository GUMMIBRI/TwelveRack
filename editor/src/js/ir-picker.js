// T13.1 only. Keep the native select as the patch state and change event source.
window.installUserPicker=function(select,rows,revision){
  const node=(tag,cls,text)=>{
    const el=document.createElement(tag);el.className=cls;
    if(text)el.textContent=text;
    return el;
  };
  const group=select.parentElement,bar=node('div','ir-quick'),trigger=node('button','ir-current');
  const popup=node('div','ir-choices'),list=node('div','ir-list');
  popup.id='ir-choices';popup.popover='auto';popup.setAttribute('role','group');
  popup.setAttribute('aria-label','Choose an impulse response');
  trigger.id='ir-current';trigger.setAttribute('aria-controls',popup.id);
  trigger.setAttribute('aria-expanded','false');
  group.querySelector('label').htmlFor=trigger.id;
  select.hidden=true;
  group.append(bar);bar.append(trigger);document.body.append(popup);
  const jump=node('button','ir-jump','User 1–8 ↓');
  const head=node('div','ir-picker-head');
  head.append(node('b','','IR name'),jump);
  const footer=node('div','ir-picker-footer','Local imports only. Choose Rack IRs above to upload to a compatible rack.');
  const exportButton=node('button','','Local IRs · Export DFU…');
  exportButton.id='ir-export-local';
  exportButton.title='Save a firmware copy with your IRs. Use Twelve Rack Flasher separately to update the rack.';
  document.getElementById('te-connect').before(exportButton);
  function note(message){
    const n=document.getElementById('te-note');
    n.textContent=n.title=message;
    setStatus(message);
  }
  exportButton.onclick=async()=>{
    if(busy)return;
    busy=true;exportButton.disabled=true;
    try{
      const result=await window.electronAPI.exportUserIRs(revision);
      if(result.error)throw Error(result.error);
      if(!result.canceled)note('Saved '+result.name+' ('+result.hash+'). Rack unchanged. Install separately with Twelve Rack Flasher.');
    }catch(err){window.alert(err.message);}
    finally{busy=false;exportButton.disabled=false;}
  };
  popup.append(head,list,footer);
  let busy=false,active=-1;
  const nand=!!rackMap.ir.nand;
  if(nand)footer.textContent='Choose Rack IRs to read names and upload WAVs to User 1–8.';
  if(rackMap.distribution)footer.textContent='Offline preview. Open your private DFU from My firmware for User IR uploads.';
  const localText=footer.textContent;
  const rack=rackMap.distribution?{bank:null}:window.installIRLink(exportButton,()=>sync(bar.style.display!=='none'),note);
  const actions=[],labels=[],items=[];
  function name(i){
    if(i>=56&&rack.bank)return rack.bank.slots[i-56].name||'User '+(i-55);
    const text=String(rows[i]?.name||'').trim();
    if(i<56||rows[i].local)return text;
    const clean=text.replace(new RegExp('^U'+(i-55)+'(?: +|$)','i'),'').trim();
    if(!clean||/^(empty|blank|unused|user ?[1-8]|[-—]+)$/i.test(clean))return 'User '+(i-55);
    if(/^U[1-8] (12|87) (Bal|Drk|Brt|Rm)$/.test(text)){
      const [mic,tone]=clean.split(' ');
      return '60S '+mic+' '+({Bal:'Balanced',Drk:'Dark',Brt:'Bright',Rm:'Room'})[tone];
    }
    return clean;
  }
  function choose(i){
    select.value='ir:'+i;
    select.dispatchEvent(new Event('change',{bubbles:true}));
    popup.hidePopover();trigger.focus();
  }
  function arrow(i){
    const b=node('button','ir-arrow');
    b.innerHTML='<svg width="14" height="14" viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M8 11V2M4 6l4-4 4 4M2 10v4h12v-4"/></svg>';
    b.onclick=()=>edit(i??active,false);
    return b;
  }
  const quick=arrow();bar.append(quick);
  function tooltip(button,i){
    button.title=rack.bank?'Upload WAV to rack User '+(i-55):nand?'Connect Rack IRs to upload to User '+(i-55):'Import User '+(i-55)+' on this PC. Use Rack IRs to connect for uploads.';
    button.setAttribute('aria-label',button.title);
  }
  for(let i=0;i<64;i++){
    if(i===0||i===56)list.append(node('div','ir-heading',i?'User IRs · PC only':'Built-in IRs'));
    const row=node('div','ir-line'),label=node('button','ir-pick');
    label.onclick=()=>choose(i);
    row.append(label);labels.push(label);items.push(row);
    if(i>=56){
      const undo=node('button','ir-reset','↶'),upload=arrow(i);
      undo.title='Restore User '+(i-55)+' from the original firmware';
      undo.setAttribute('aria-label',undo.title);
      undo.onclick=()=>edit(i,true);
      tooltip(upload,i);actions[i]=undo;
      upload.hidden=!!rackMap.distribution;
      row.append(undo,upload);
    }
    list.append(row);
  }
  function sync(visible=true){
    popup.classList.toggle('ir-connected',!!rack.bank);
    bar.classList.toggle('ir-connected',!!rack.bank);
    list.querySelectorAll('.ir-heading')[1].textContent=rack.bank?'User IRs · On rack':nand?'User IRs · Disconnected':'User IRs · PC only';
    exportButton.hidden=!!rack.bank||!rows.some(row=>row.local);
    footer.textContent=rack.bank?'Green arrows write to the rack after confirmation. Picking a name edits the local patch.':localText;
    bar.style.display=visible?'':'none';
    if(!visible){
      active=-1;
      if(popup.matches(':popover-open'))popup.hidePopover();
      return;
    }
    active=select.disabled?-1:select.selectedIndex;
    trigger.disabled=busy||active<0;
    quick.hidden=!!rackMap.distribution||active<56;quick.disabled=busy;
    if(active>=56)tooltip(quick,active);
    trigger.textContent=active<0?'Choose IR on the left':(rack.bank&&active>=56?'Rack · ':rows[active].local?'Local · ':'')+name(active);
    trigger.title=active<0?trigger.textContent:(active>=56?'User '+(active-55)+' · ':'')+name(active);
    trigger.setAttribute('aria-label','IR name · '+trigger.title);
    labels.forEach((btn,i)=>{
      if(i>=56){
        actions[i].hidden=!!rack.bank||!rows[i].local;
        tooltip(actions[i].nextElementSibling,i);
        const n=i-55;
        btn.textContent=name(i)==='User '+n?name(i):'U'+n+'  ·  '+name(i);
        btn.title='User '+n+' · '+name(i)+(rack.bank?' · Rack':rows[i].local?' · Saved locally':'');
        select.options[i].textContent=name(i);
      }else btn.textContent=name(i);
      btn.setAttribute('aria-pressed',String(active===i));
      items[i].classList.toggle('chosen',active===i);
    });
  }
  async function edit(i,reset){
    if(rackMap.distribution||busy||rack.working||i<56||i>=64)return;
    if(nand&&!rack.bank){
      popup.hidePopover();
      document.getElementById('ir-connect').click();
      return;
    }
    if(rack.bank){
      if(reset)return;
      popup.hidePopover();
      if(await rack.upload(i-55))choose(i);
      return;
    }
    if(reset&&!confirm('Restore User '+(i-55)+' from the firmware? This removes your local replacement for every patch using this slot.'))return;
    if(!reset&&rows[i].local&&!confirm('Replace '+name(i)+' in User '+(i-55)+' for all local patches using this slot?'))return;
    busy=true;popup.hidePopover();sync();
    try{
      const result=await window.electronAPI.userSlot(i,revision,reset);
      if(result.canceled)return;
      if(result.error)throw Error(result.error);
      revision=result.revision;
      rows.splice(56,8,...result.rows.slice(56));
      choose(i);
      note('User '+(i-55)+' · '+name(i)+(reset?' restored locally. Rack unchanged.':' saved on PC. Choose Rack IRs to upload.'));
    }catch(err){setStatus(err.message);window.alert(err.message);}
    finally{busy=false;sync();trigger.focus();}
  }
  function focus(i){
    const b=labels[Math.max(0,Math.min(63,i))];b.focus({preventScroll:true});
    b.scrollIntoView({block:'nearest'});
  }
  function open(){
    if(active<0||busy)return;
    if(popup.matches(':popover-open'))return popup.hidePopover();
    const r=bar.getBoundingClientRect();
    popup.style.left=Math.max(6,Math.min(innerWidth-300,r.left))+'px';
    const below=innerHeight-r.bottom,up=below<310&&r.top>below;
    popup.style.maxHeight=Math.max(128,(up?r.top:below)-12)+'px';
    popup.style.top=up?'auto':r.bottom+4+'px';
    popup.style.bottom=up?innerHeight-r.top+4+'px':'auto';
    popup.showPopover();focus(active);
    if(active<5)list.scrollTop=0;
  }
  popup.ontoggle=()=>trigger.setAttribute('aria-expanded',String(popup.matches(':popover-open')));
  trigger.popoverTargetElement=popup;
  trigger.onclick=e=>{e.preventDefault();open();};
  trigger.onkeydown=e=>{if(['ArrowUp','ArrowDown'].includes(e.key)){e.preventDefault();open();}};
  jump.onclick=()=>{list.scrollTop=list.scrollHeight;focus(56);};
  popup.onkeydown=e=>{
    const i=items.indexOf(e.target.closest('.ir-line'));
    const next={ArrowDown:i+1,ArrowUp:i-1,Home:0,End:63,PageUp:i-8,PageDown:i+8}[e.key];
    if(Number.isInteger(next)){e.preventDefault();focus(next);}
    if(e.key==='Escape'){popup.hidePopover();trigger.focus();}
  };
  window.addEventListener('resize',()=>popup.hidePopover());
  return {sync};
};
