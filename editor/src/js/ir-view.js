// Offline draft. Main process holds the actual audio and firmware.
function showIRLibrary(openMap){
  const el=id=>document.getElementById('ir-'+id),panel=el('dialog'),api=window.electronAPI;
  const num=n=>String(n).padStart(3,'0'),letter=b=>String.fromCharCode(65+b);
  let bank,at=0,busy=false,swapFrom=null;
  function say(s,error=false){el('msg').textContent=s;el('msg').style.color=error?'#ffae87':'';}
  function pick(i){at=i;el('search').value='';draw();}
  function draw(){
    const query=el('search').value.toLowerCase().trim(),row=bank.rows[at],b=at>>4;
    el('count').textContent=bank.version+' · '+bank.rows.length+' IRs'+(bank.dirty?' · Draft':'');
    el('save').disabled=!!bank.offlineLab;
    el('route').textContent=bank.offlineLab?'IR '+num(at+1)+'   ·   '+row.name:bank.cabKnob?'CAB knob   ·   IR'+String(at+1).padStart(2,'0'):'IR '+num(at+1)+'   ·   Rack controls   '+letter(b)+'   /   '+MIC_TYPE_NAMES[row.mic]+'   /   '+(row.on?'On':'Off')+' axis';
    el('source').textContent=row.frames?row.rate+' Hz · '+row.frames+' samples':'Predicted selectors only. The IR name identifies the recording.';
    el('title').value=row.name;
    for(const id of ['rename','title','add','swap'])el(id).disabled=!!bank.single131&&at<56;
    if(bank.single131){
      el('route').textContent=at<56?'Built-in IR · '+row.name:'User '+(at-55)+' · '+row.name;
      el('source').textContent=at<56?'Choose 57–64 to replace a user response.':'Saved in a new firmware file. The rack shows U'+(at-55)+' and six characters.';
    }
    el('undo').disabled=!bank.dirty;
    el('banks').replaceChildren(...Array.from({length:Math.ceil(bank.rows.length/16)},(_,j)=>{
      const btn=document.createElement('button');
      btn.textContent=letter(j)+'  '+num(j*16+1)+'–'+num(Math.min(bank.rows.length,j*16+16));
      btn.setAttribute('aria-pressed',String(b===j&&!query));
      btn.onclick=()=>pick(j*16);
      return btn;
    }));
    const grid=el('grid');
    if(bank.single131){
      const user=document.createElement('button');
      user.textContent='User 1–8';
      user.onclick=()=>pick(56);
      el('banks').append(user);
    }
    grid.replaceChildren();
    bank.rows.forEach((r,i)=>{
      if(query?!((num(i+1)+' '+r.name).toLowerCase().includes(query)):(i>>4)!==b)return;
      const btn=document.createElement('button'),s=document.createElement('span'),n=document.createElement('b');
      s.textContent=num(i+1);n.textContent=r.name.replaceAll('_','  ·  ');btn.title=r.name;
      btn.append(s,n);btn.setAttribute('aria-pressed',String(i===at));btn.draggable=true;
      btn.onclick=()=>{
        at=i;
        if(swapFrom!==null)return run('swap',{i,j:swapFrom});
        draw();
      };
      btn.ondragstart=e=>e.dataTransfer.setData('application/x-twelve-slot',String(i));
      btn.ondragover=e=>e.preventDefault();
      btn.ondrop=async e=>{
        e.preventDefault();
        if(busy)return;
        const from=e.dataTransfer.getData('application/x-twelve-slot');
        if(from!==''){pick(i);return run('swap',{i,j:Number(from)});}
        const list=Array.from(e.dataTransfer.files);
        if(!list.length||list.length>bank.rows.length-i||list.some(f=>f.size>16777216)||list.reduce((t,f)=>t+f.size,0)>67108864)
          return say('Use mono WAVs up to 16 MB each and 64 MB total, within the remaining slots.',true);
        pick(i);
        await run('drop',{i},list);
      };
      grid.append(btn);
    });
    if(!grid.children.length)grid.textContent='No matching IRs';
  }
  async function run(op,args={},list){
    if(busy)return;
    swapFrom=null;el('swap').textContent='Swap…';
    busy=true;
    for(const node of panel.children)node.inert=true;
    try{
      if(list)args.files=await Promise.all(list.map(async f=>({name:f.name,bytes:new Uint8Array(await f.arrayBuffer())})));
      const result=await api.irBank(op,args);
      if(result?.error)throw Error(result.error);
      if(result.saved){
        if(!result.saved.ir)throw Error('Reopen the exported DFU before connecting.');
        bank=result.saved.ir;openMap(result.saved);draw();
        say(bank.single131?'Verified offline export. This experimental bank has no live transfer.':'Export verified. The new file is open offline. Flash separately before using this map live.');return;
      }
      bank=result;
      if(op==='blend'){
        pick(args.blend.dest);
        if(bank.offlineLab){say('Blend ready. Export a WAV to keep it.');return;}
        say('Blend placed in IR '+num(at+1)+'. Both originals are unchanged. Export WAV or save a new DFU.');
        return;
      }
      draw();
      if(bank.single131){
        if(!bank.dirty&&bank.rows.some(r=>r.local)){
          if(op==='read')pick(bank.rows.findIndex(r=>r.local));
          say('Local User IRs included. Export DFU to save a separate firmware file. The rack stays unchanged.');
        }else say('Choose User 1–8 to load WAVs. Export a new DFU to keep your bank. No live writes.');
        return;
      }
      if(bank.offlineLab){say('Offline T13.1 preview. Export WAV or save a routing project. Firmware export is disabled.');return;}
      say(!bank.named?'Matching label file missing. Generic slot numbers shown.':bank.dirty?'Unsaved draft. Export a new DFU to keep your edits.':'Choose a slot to load or export. Select installed IRs live in Cab / IR. A new WAV requires a new firmware write.',!bank.named);
    }catch(e){say(e.message,true);}
    finally{busy=false;for(const node of panel.children)node.inert=false;}
  }
  async function close(){
    if(busy)return;
    if(bank?.dirty){
      if(!window.confirm(bank.offlineLab?'Discard the offline draft? Export any WAVs you want to keep first.':'Discard this draft? To keep it, cancel and choose Export DFU.'))return;
      await api.irBank('discard');
    }
    panel.close();
  }
  panel.oncancel=e=>{e.preventDefault();close();};
  panel.ondragover=panel.ondrop=e=>e.preventDefault();
  el('close').onclick=close;
  const mix=el('blend');
  const showPair=pairView(api,(result,i)=>{
    bank=result;pick(i);say(bank.offlineLab?'Fixed IR added to draft. Export a WAV to keep it.':'Fixed IR added to draft. Undo restores the original. Export WAV or use Export DFU to save a separate build.');
  });
  el('pair').onclick=()=>{if(bank&&!busy)showPair(bank,at);};
  function validateMix(){
    const a=el('a').value,b=el('b').value,d=el('dest'),n=el('percent').valueAsNumber;
    const route=Route14.mode(n),solo=a==='-1'||b==='-1',short=route.series&&!solo;
    el('percent').disabled=solo;
    el('ratio').textContent=solo?(a===b?'Off':a==='-1'?'IR 2 only':'IR 1 only'):route.series?'SER · 1 → 2':route.label;
    el('route-options').hidden=route.series||solo;
    el('db').textContent=el('trim').value+' dB';
    el('shorten-row').hidden=!short;
    if(!short)el('shorten').checked=false;
    el('route-info').textContent=solo?'Off removes that branch.':('Wheel '+n+' / 127 · '+(route.series?
      'Series runs IR 1 into IR 2.':'Equal power · Turn fully left for series. Check phase and level before listening.'));
    for(const option of d.options)option.disabled=option.value===a||option.value===b||!!(bank.single131&&option.value!==''&&+option.value<56);
    if(d.value===a||d.value===b)d.value='';
    el('warning').textContent=a===b?'Choose two different sources.':
      d.value===''?'Choose a separate destination. Both sources will stay intact.':
      'Replaces '+d.selectedOptions[0].text+' in the draft. Undo restores it.';
    el('apply').disabled=a===b||!d.value||!el('mixname').value.trim()||(short&&!el('shorten').checked);
  }
  el('dual').onclick=()=>{
    if(!bank||busy)return;
    swapFrom=null;el('swap').textContent='Swap…';
    for(const key of ['a','b','dest']){
      const choices=bank.rows.map((r,i)=>new Option(num(i+1)+'   '+r.name,String(i)));
      if(key==='dest')choices.unshift(new Option('Choose a slot…',''));
      else choices.unshift(new Option('Off','-1'));
      el(key).replaceChildren(...choices);
    }
    el('a').value=String(at);
    el('b').value=String((at+1)%bank.rows.length);
    el('mixname').value='Dual IR '+num(at+1);
    el('percent').value='66';el('invert').checked=el('shorten').checked=false;el('trim').value='0';
    validateMix();mix.showModal();
  };
  el('cancel').onclick=()=>mix.close();
  el('mix-form').oninput=validateMix;
  el('mix-form').onsubmit=e=>{
    e.preventDefault();validateMix();
    if(el('apply').disabled||busy)return;
    const blend={a:+el('a').value,b:+el('b').value,dest:+el('dest').value,
      cc:el('percent').valueAsNumber,trim:el('trim').valueAsNumber,shorten:el('shorten').checked,
      invert:el('invert').checked,name:el('mixname').value.trim()};
    mix.close();run('blend',{blend});
  };
  el('swap').onclick=()=>{
    swapFrom=swapFrom===null?at:null;
    el('swap').textContent=swapFrom===null?'Swap…':'Cancel';
    say(swapFrom===null?'Swap canceled.':'Choose a destination in any bank to swap with IR '+num(at+1)+'.');
  };
  el('search').value='';el('search').oninput=()=>{if(bank){draw();el('grid').scrollTop=0;}};
  el('rename').onclick=()=>run('name',{i:at,name:el('title').value});
  el('title').onkeydown=e=>{if(e.key==='Enter')el('rename').click();};
  for(const op of ['save','undo','add','wav'])el(op).onclick=()=>run(op,{i:at});
  panel.showModal();
  return run('read');
}
