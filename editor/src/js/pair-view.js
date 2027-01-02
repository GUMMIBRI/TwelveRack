// Isolated offline project. The hardware cab, mic and axis values stay untouched.
function pairView(api,placed){
  const panel=document.getElementById('pair'),el=id=>document.getElementById('pair-'+id);
  const selects=[el(0),el(1)],files=new Map(),status=el('status');
  let bank,cc=0,initialized=false,dirty=false,busy=false,users=[];
  function dial(elem,max,get,set){
    function apply(x){if(!busy){set(Math.min(max(),Math.max(0,Math.round(x))));dirty=true;draw();}}
    let start;
    elem.onpointerdown=e=>{
      if(e.button!==0||busy)return;
      elem.setPointerCapture(e.pointerId);start=[e.clientY,get()];
    };
    elem.onpointermove=e=>{if(start&&elem.hasPointerCapture(e.pointerId))apply(start[1]+(start[0]-e.clientY)/2);};
    elem.onlostpointercapture=()=>{start=null;};
    elem.onwheel=e=>{e.preventDefault();apply(get()-Math.sign(e.deltaY));};
    elem.onkeydown=e=>{
      const k={ArrowLeft:-1,ArrowDown:-1,ArrowRight:1,ArrowUp:1,PageUp:10,PageDown:-10,Home:-128,End:128}[e.key];
      if(k!==undefined){e.preventDefault();apply(get()+k);}
    };
    return text=>{
      elem.style.setProperty('--arc',270*get()/Math.max(1,max())+'deg');
      for(const [key,val] of Object.entries({min:0,max:max(),now:get(),text}))elem.setAttribute('aria-value'+key,val);
    };
  }
  const middle=dial(el('wheel'),()=>127,()=>cc,x=>cc=x);
  const ends=selects.map((s,i)=>dial(el(i?'right':'left'),()=>s.length-1,()=>s.selectedIndex,x=>s.selectedIndex=x));
  function choices(values){
    const used=new Set(bank.stock15?[]:[...bank.rows.map(x=>x.cab),...Object.keys(bank.aliases||{}).map(Number)]);
    selects.forEach((s,i)=>{
      const opts=[new Option('Off','off')];
      (i?(bank.stock15?[]:MIC_TYPE_NAMES):CAB_TYPE_LIST.map(c=>c.name)).forEach((name,n)=>{
        if(i||!used.has(n))opts.push(new Option(name,'stock-'+n));
      });
      bank.rows.forEach((r,n)=>opts.push(new Option(r.name,'ir-'+n)));
      users.forEach((v,n)=>{if(v)opts.push(new Option('User '+(n+1)+' · '+v.name,'user-'+n));});
      for(const [key,v] of files)opts.push(new Option((v.kind==='nam'?'NAM · ':'IR · ')+v.name,key));
      s.replaceChildren(...opts);s.value=values[i];
      if(s.selectedIndex<0)s.value='off';
    });
  }
  function draw(){
    const r=Route14.mode(cc),solo=selects.some(s=>s.value==='off');
    const text=r.series?'Normal · 1 → 2':(100-r.percent)+'% L / '+r.percent+'% R';
    el('label').textContent=text;middle(text);
    el('mode').textContent=solo?'Off skips a slot':r.series?'Series':'Parallel blend';
    el('options').hidden=r.series||solo;
    el('db').textContent=el('trim').value+' dB';
    ends.forEach((fn,i)=>{const s=selects[i];s.title=s.selectedOptions[0].text;fn(s.title);});
    const stock=selects.some(s=>s.value.startsWith('stock-'));
    const nam=selects.some(s=>files.get(s.value)?.kind==='nam');
    status.textContent=stock&&bank.stock15?'Each factory cabinet includes its fixed mic. Use the main editor to export the blend.':stock?'Stock cab and mic selections are saved as references. Their combined response still needs the rack.':
      solo?'Off removes that slot from the signal path. Two Off slots pass the input through.':
      r.series?'Normal runs the left sound into the right. '+(nam?'Put an amp-only NAM before a cab IR.':'Turn the middle knob clockwise to blend.'):
      'Left and right are shares of a mono mix. Invert and trim affect the right slot only.';
    if(!bank.named)status.textContent+=' Place the matching label file alongside the DFU to see IR names.';
    el('place').hidden=stock;
    el('print').hidden=stock;
    for(const option of el('dest').options)option.disabled=current().includes(option.value.startsWith('user-')?option.value:'ir-'+option.value);
    if(el('dest').selectedOptions[0]?.disabled)el('dest').value='';
    el('print').textContent=el('dest').value.startsWith('user-')?'Save user IR on PC':'Place IR in draft';
    el('print').disabled=el('dest').value===''||!el('title').value.trim()||current().every(s=>s==='off');
  }
  function add(slot){const key=slot.kind+'-'+slot.sha256;files.set(key,slot);return key;}
  async function run(fn){
    if(busy)return;
    busy=true;panel.inert=true;
    try{await fn();}catch(e){status.textContent=e.message;}finally{busy=false;panel.inert=false;}
  }
  async function call(op,args){
    const result=await api.irBank(op,args);if(result.error)throw Error(result.error);return result;
  }
  const current=()=>selects.map(s=>s.value);
  async function source(v,i){
    if(v==='off')return {kind:'off'};
    if(files.has(v))return files.get(v);
    const index=Number(v.split('-')[1]);
    if(v.startsWith('user-'))return users[index];
    return v.startsWith('stock-')?{kind:i?'mic':'cab',index}:(await call('route-bank',{i:index})).slot;
  }
  for(const node of [...selects,el('trim'),el('invert')])node.oninput=()=>{dirty=true;draw();};
  el('dest').onchange=el('title').oninput=draw;
  for(const i of [0,1])el('file'+i).onclick=()=>run(async()=>{
    const {slot}=await call('route-pick');if(!slot)return;
    const vals=current();vals[i]=add(slot);choices(vals);dirty=true;draw();
  });
  el('reset').onclick=()=>{cc=0;dirty=true;draw();};
  el('swap').onclick=()=>{
    if(current().some(k=>k.startsWith('stock-'))){status.textContent=bank.stock15?'The cabinet stays on the left.':'Stock cabs belong on the left and stock mics on the right.';return;}
    choices(current().reverse());dirty=true;draw();
  };
  el('open').onclick=()=>run(async()=>{
    if(dirty&&!confirm('Replace this unsaved route?'))return;
    const {project:p}=await call('route-open');if(!p)return;
    if(!bank.stock15&&p.slots[0].kind==='cab'&&(bank.rows.some(x=>x.cab===p.slots[0].index)||bank.aliases?.[p.slots[0].index]!=null))throw Error('That stock cabinet is unavailable in this bank.');
    if(bank.stock15&&p.slots[1].kind==='mic'&&!confirm('This build uses a fixed mic for each cabinet. Open this project with IR 2 off?'))return;
    choices(p.slots.map(s=>s.kind==='off'?'off':['cab','mic'].includes(s.kind)?'stock-'+s.index:add(s)));
    cc=p.cc;el('trim').value=p.trim;el('invert').checked=p.invert;dirty=false;draw();
  });
  el('save').onclick=()=>run(async()=>{
    const slots=await Promise.all(current().map(source));
    const {name}=await call('route-save',{project:{slots,cc,trim:el('trim').valueAsNumber,invert:el('invert').checked}});
    if(name){dirty=false;status.textContent='Saved '+name+' offline.';}
  });
  el('print').onclick=()=>run(async()=>{
    const dest=el('dest').value;
    if(!dest||el('print').disabled||el('print').hidden)return;
    const slots=await Promise.all(current().map(source));
    const project={slots,cc,trim:el('trim').valueAsNumber,invert:el('invert').checked,shorten:true};
    if(dest.startsWith('user-')){
      const i=Number(dest.slice(5)),old=users[i];
      if(old&&!confirm('Replace User '+(i+1)+' · '+old.name+' on this computer?'))return;
      project.previous=old?.sha256??null;
      users=(await call('route-store',{i,project,name:el('title').value.trim()})).users;
      choices(current());destinations();draw();
      status.textContent='Saved '+users[i].name+' in User '+(i+1)+' on this PC. Select it on either side. The firmware draft is unchanged.';
      return;
    }
    const next=await call('route-place',{i:Number(dest),project,name:el('title').value.trim()});
    placed(next,Number(dest));panel.close();
  });
  panel.oncancel=e=>{if(busy)e.preventDefault();};
  el('close').onclick=()=>panel.close();
  function destinations(){
    const group=(label,opts)=>{const g=document.createElement('optgroup');g.label=label;g.append(...opts);return g;};
    el('dest').replaceChildren(new Option('Save to…',''),
      group('User IRs · on this PC',users.map((s,i)=>new Option('User '+(i+1)+' · '+(s?.name||'Empty'),'user-'+i))),
      group('Replace in firmware draft',bank.rows.map((r,i)=>new Option(r.name,i))));
    el('title').value='';
  }
  return (b,at)=>run(async()=>{
    if(bank?.digest!==b.digest){initialized=false;cc=0;dirty=false;files.clear();el('trim').value='0';el('invert').checked=false;}
    bank=b;
    selects[1].closest('fieldset').querySelector('legend').textContent=b.stock15?'2 · IR 2':'2 · MIC';
    el('right').setAttribute('aria-label',b.stock15?'Second IR':'Mic or IR');
    let issue='';
    try{users=(await call('route-users')).users;}catch(e){issue=e.message;users=[];}
    choices(initialized?current():['ir-'+at,'off']);initialized=true;
    destinations();draw();panel.showModal();
    if(issue)status.textContent='User IRs unavailable. '+issue;
  });
}
