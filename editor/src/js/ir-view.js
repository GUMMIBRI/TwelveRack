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
    el('route').textContent=bank.cabKnob?'CAB knob   ·   IR'+String(at+1).padStart(2,'0'):'IR '+num(at+1)+'   ·   Rack controls   '+letter(b)+'   /   '+MIC_TYPE_NAMES[row.mic]+'   /   '+(row.on?'On':'Off')+' axis';
    el('source').textContent=row.frames?row.rate+' Hz · '+row.frames+' samples':'Predicted selectors only. The IR name identifies the recording.';
    el('title').value=row.name;
    el('undo').disabled=!bank.dirty;
    el('banks').replaceChildren(...Array.from({length:bank.rows.length/16},(_,j)=>{
      const btn=document.createElement('button');
      btn.textContent=letter(j)+'  '+num(j*16+1)+'–'+num(j*16+16);
      btn.setAttribute('aria-pressed',String(b===j&&!query));
      btn.onclick=()=>pick(j*16);
      return btn;
    }));
    const grid=el('grid');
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
        say('Export verified. The new file is open offline. Flash separately before using this map live.');return;
      }
      bank=result;draw();
      say(!bank.named?'Matching label file missing. Generic slot numbers shown.':bank.dirty?'Unsaved draft. Export a new DFU to keep your edits.':'Choose a slot to load or export. Select installed IRs live in Cab / IR. A new WAV requires a new firmware write.',!bank.named);
    }catch(e){say(e.message,true);}
    finally{busy=false;for(const node of panel.children)node.inert=false;}
  }
  async function close(){
    if(busy)return;
    if(bank?.dirty){
      if(!window.confirm('Discard this draft? To keep it, cancel and choose Export DFU.'))return;
      await api.irBank('discard');
    }
    panel.close();
  }
  panel.oncancel=e=>{e.preventDefault();close();};
  panel.ondragover=panel.ondrop=e=>e.preventDefault();
  el('close').onclick=close;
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
