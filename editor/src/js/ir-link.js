// Optional, explicit User IR session. Patch editing stays offline.
window.installIRLink=function(anchor,refresh,note){
  const api=window.electronAPI;
  const button=document.createElement('button');
  button.id='ir-connect';button.textContent='Rack IRs…';anchor.before(button);
  const dialog=document.createElement('dialog');
  dialog.id='ir-ports';
  dialog.innerHTML='<h3>Connect User IRs</h3><p>Select the Eleven Rack Rig ports. Close other MIDI apps first.</p>'+
    '<label>Input<select></select></label><label>Output<select></select></label>'+
    '<p>Reads the eight slots. Patches stay local. The green arrow asks before writing.</p>'+
    '<footer><button>Cancel</button><button>Read rack</button></footer>';
  document.body.append(dialog);
  const [input,output]=dialog.querySelectorAll('select');
  const [cancel,read]=dialog.querySelectorAll('button');
  const state=document.getElementById('te-state');
  const localTools=['te-map','te-menu','te-connect'].map(id=>document.getElementById(id));
  let midi,rx,tx,bank=null,working=false,generation=0,oldState;
  const lock=on=>{
    working=on;button.disabled=on;
    for(const item of localTools)item.disabled=on;
  };
  function disconnect(reason){
    ++generation;
    api.rackIR('disconnect');
    if(rx)rx.onmidimessage=null;
    for(const p of [rx,tx])if(p){p.onstatechange=null;p.close().catch(()=>{});}
    rx=tx=null;bank=null;lock(false);
    if(oldState!==undefined){state.textContent=oldState;oldState=undefined;}
    state.classList.remove('ready');
    button.textContent='Rack IRs…';button.title='';
    refresh();note(reason);
  }
  api.onRackIR(({frame,status})=>{
    if(status)note(status);
    if(frame&&tx){
      try{tx.send(frame);}catch{disconnect('Rig MIDI unavailable. Reconnect to check the slots.');}
    }
  });
  async function request(op,slot){
    const current=generation;
    lock(true);
    try{
      const result=await api.rackIR(op,slot);
      if(current!==generation)return;
      if(result.error)throw Error(result.error);
      if(result.canceled){note('Canceled. Rack unchanged.');return;}
      bank=result;
      if(oldState===undefined)oldState=state.textContent;
      state.textContent='IRs connected · Patches local';state.classList.add('ready');
      button.textContent='Disconnect IRs';button.title='Rack '+bank.id+' · b'+bank.build;
      refresh();
      note(op==='connect'?'8 User IR slots read. Green arrows write to this rack.':
        'Verified User '+slot+' · '+bank.slots[slot-1].name+' at 44.1 and 48 kHz.');
      return true;
    }catch(e){disconnect(e.message);window.alert(e.message);}
    finally{if(current===generation)lock(false);}
  }
  cancel.onclick=()=>dialog.close();
  button.onclick=async()=>{
    if(working)return;
    if(bank)return disconnect('IRs disconnected. Patches stay local.');
    lock(true);
    try{
      midi=await navigator.requestMIDIAccess({sysex:true});
      for(const [select,ports] of [[input,midi.inputs],[output,midi.outputs]]){
        select.replaceChildren(new Option('Choose a Rig MIDI port',''));
        for(const p of ports.values())if(p.state==='connected')select.add(new Option(p.name,p.id));
        const matches=[...select.options].filter(o=>/eleven|11r/i.test(o.text)&&!/(din|external)/i.test(o.text));
        if(matches.length===1)select.value=matches[0].value;
      }
      dialog.showModal();
    }catch(e){window.alert('MIDI access unavailable. '+e.message);}
    finally{lock(false);}
  };
  read.onclick=async()=>{
    if(!input.value||!output.value)return window.alert('Select both Rig MIDI ports.');
    dialog.close();lock(true);
    const current=++generation;
    try{
      rx=midi.inputs.get(input.value);tx=midi.outputs.get(output.value);
      for(const port of [rx,tx]){
        port.onstatechange=()=>{if(port.state==='disconnected')disconnect('Rig MIDI disconnected. Check the rack before retrying.');};
        await port.open();
        if(generation!==current)return;
      }
      rx.onmidimessage=e=>{if(e.data[0]===240||e.data[0]<128)api.rackReply(e.data);};
      note('Reading User IRs…');
      await request('connect');
    }catch(e){disconnect('Could not open Rig MIDI. '+e.message);}
  };
  return {get bank(){return bank;},get working(){return working;},
    upload:slot=>!working&&bank&&request('upload',slot)};
};
