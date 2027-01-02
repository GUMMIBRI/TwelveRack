(()=>{
  const el=id=>document.getElementById(id), api=window.electronAPI;
  // Reference rig numbers for the exact T7 image. These are independent of amp slot numbers.
  const examples={
    1:['01   Dry','09   Green JRC + Large Plate'],
    2:['02   Dry','10   White Boost + Rich Hall'],
    3:['03   Dry','11   Green JRC + Studio'],
    4:['04   Dry','12   Green JRC + Large Plate','17   White Boost','20   Supa Long'],
    5:['05   Dry','13   Green JRC + Rich Hall','18   Tri Fuzz + Large Plate','19   BlackOp + Large Plate'],
    6:['06   Dry','14   Green JRC + Studio'],
    7:['07   Dry','15   Green JRC + Medium Plate'],
    23:['08   Dry','16   Green JRC + Concert']
  };
  let fw,rows=[],selected;
  const params=new URLSearchParams(location.search);
  const embedded=params.has('tool'), browsingLive=params.get('session')==='live';
  let wantIR=params.get('tool')==='ir';
  if(embedded){
    el('connect').textContent=browsingLive?'Back to editor':'Use in editor';
    document.getElementById('hash').parentElement.firstChild.textContent=browsingLive?
      'Browsing only. Switch to offline editing to change the active map.':
      'Use in editor sets the amp names and controls. No firmware is installed.';
  }
  function artwork(){
    const box=el('pictures');box.replaceChildren();
    if(!selected || !avidGraphicsManifest) return;
    function add(url,caption){
      if(!url)return;
      const figure=document.createElement('figure'),img=document.createElement('img');
      img.alt=caption;img.onerror=()=>figure.remove();img.src=url;
      figure.append(img,caption);box.append(figure);
    }
    add(getAmpThumbSrc(selected.profileKey),'Layout reference');
    if(fw.version!=='T7' || !examples[selected.slot])return;
    const effects=examples[selected.slot].join(' ');
    for(const [label,id] of [['Green JRC',0x19],['White Boost',0x1a],['BlackOp',0x18],['Tri Fuzz',0x17]])
      if(effects.includes(label))add(getChainThumbSrc(id),label);
    add(getChainThumbSrc(0x28),'Eleven SR');
  }
  async function scan(pick){
    if(pick && !(await api.browseAvidDir()).ok) return;
    if(!await api.getAvidDir()){
      if(pick) el('artnote').textContent='Choose your Eleven Rack Editor folder.';
      return;
    }
    const result=await api.scanAvidGraphics();
    setAvidGraphicsManifest(result);
    el('art').textContent=result.ok?'Avid graphics ✓':'Avid graphics…';
    el('artnote').textContent=!result.ok?result.error:pick?'Using local Avid artwork.':'';
    artwork();
  }
  el('art').onclick=()=>scan(true);
  function show(row) {
    selected=row;artwork();
    for(const b of el('list').children) b.setAttribute('aria-current',String(b.dataset.key===row.key));
    el('position').textContent='Amp '+String(row.slot).padStart(2,'0')+' / '+fw.count;
    el('name').textContent=row.name;
    el('profile').textContent='Control layout  ·  '+row.profileName;
    el('controls').replaceChildren(...AMP_TONE_PARAMS[row.profileKey].knobs.map(k=>{
      const d=document.createElement('div');
      d.className='control '+k.type;d.textContent=k.label;return d;
    }));
    const rigs=fw.version==='T7' && examples[row.slot];
    el('rigs').textContent=rigs?'Factory rigs\n'+rigs.map(line=>{const n=Number(line.slice(0,2))-1;return String.fromCharCode(97+(n>>2))+(n%4+1)+'  ·  '+line;}).join('\n'):'';
    if(fw.version==='T10' && row.slot===1)el('rigs').textContent='Factory c1 · Grind style\nFactory c2 · 33 style\nBoth use White Boost into Fourteen.';
    if(['T11','T12','T13','T13.1 lab'].includes(fw.version)){
      // T12 restores the original 33 positions and moves the first five T11 models.
      const first=fw.count===64?41:1;
      const notes={
        [first]:'Factory c1 · Grind style\nFactory c2 · 33 style\nWhite Boost and graphic EQ before Fourteen.\nFactory c4 · Fourteen reference',
        [first+1]:'Softer input and second stage compared with T9',
        [first+2]:'Softer input and second stage compared with T9',
        [first+3]:'Factory c3 · Boosted with a post-amp bass lift. The amp alone adds 1 dB at the first stage.',
        [first+4]:'B-52 ATX100 Gain 2 · native approximation based on the unboosted capture',
        35:'Four live stages. The last stage combines donor curves 4 to 6.',
        37:'Factory e1 · 5150 II Plunk. White Boost and graphic EQ before the amp. Four live stages.'
      };
      if(fw.entries[59]?.label==='G10 X'){
        notes[44]='Factory c3 · Boosted. First stage 1.5 dB below Fourteen, second stage 0.8 dB above. The factory rig also adds a post-amp bass lift.';
        notes[60]='G10 X · Native practice amp experiment. Compare Cab Off with IR 051 on the original Club bank. This is an approximation.';
      }
      if(fw.version==='T13'||fw.version==='T13.1 lab'){
        notes[35]='Powerball X · earlier final stage restored.';
        notes[41]+='\nPRE controls gain. PRES controls presence.';
        if([34,38,44,45,49,51,56,62,64].includes(row.slot)){
          const help=fw.ir?.cabKnob?'GAIN controls preamp drive.':'PRE controls gain. PRES controls presence.';
          notes[row.slot]=[notes[row.slot],help].filter(Boolean).join('\n');
        }
      }
      if(fw.version==='T13.1 lab'&&row.slot===44)notes[44]='Boosted 5153 · Based on Fourteen with extra gain. Offline test only.';
      if(notes[row.slot])el('rigs').textContent=notes[row.slot];
    }
    el('hint').textContent=wantIR?'Open an IR-compatible DFU to browse its cabinet responses.':browsingLive?'Browsing only. Work offline to change the active map.':'Use in editor changes the amp list. Choose your amp in the rig editor.';
  }
  function render(){
    const query=el('filter').value.trim().toLowerCase();
    const visible=rows.filter(r=>r.label.toLowerCase().includes(query));
    el('list').replaceChildren(...visible.map(row=>{
      const b=document.createElement('button'),num=document.createElement('small'),family=document.createElement('small');
      num.textContent=String(row.slot).padStart(2,'0');family.textContent=row.profileName;
      b.append(num,row.name,family);b.dataset.key=row.key;
      b.onclick=()=>show(row);return b;
    }));
    if(visible.length) show(visible.includes(selected)?selected:visible[0]);
    else el('list').textContent='No matching amps. Clear the search to see every slot.';
  }
  function openMap(map){
    if(map?.error && fw?.entries){window.alert(map.error);return;}
    fw=map; selected=null;rows=[];artwork();
    const ready=!!fw?.entries;
    el('ir-open').hidden=!fw?.ir||!!fw.ir.nand;
    el('ir-open').onclick=()=>showIRLibrary(openMap);
    el('welcome').hidden=ready;
    for(const id of ['browser','stock','open','art','connect']) el(id).hidden=!ready;
    el('problem').textContent=fw?.error||'';
    el('filter').value='';el('filter').disabled=el('connect').disabled=true;
    el('list').scrollTop=0;
    if(!ready){
      el('list').replaceChildren();el('controls').replaceChildren();
      return;
    }
    rows=twelveRows(fw);
    el('stock').setAttribute('aria-pressed',String(!!fw.builtIn));
    el('open').setAttribute('aria-pressed',String(!fw.builtIn));
    el('file').textContent=fw.filename; el('count').textContent=fw.version+'   /   '+fw.count+' amps'+(fw.ir?'  ·  '+fw.ir.rows.length+' IRs':'');
    el('hash').textContent=fw.builtIn?'Built-in':fw.digest.slice(0,10);el('hash').title=fw.builtIn?'No DFU required':fw.digest;
    el('filter').disabled=el('connect').disabled=false;render();
    if(fw.ir?.nand){
      wantIR=false;
      el('open').textContent='Open DFU…';
      el('hint').textContent=fw.distribution?'Offline preview · Use in editor to draft patches. For User IR uploads, open the private DFU from My firmware in the Windows flasher.':fw.cverb?'Local C-Verb drafts · Choose REVERB in the editor. On the rack use Eleven SR, knob 6.':'Select Use in Editor, then Rack IRs to read or upload User 1–8.';
    }else if(wantIR && fw.ir){wantIR=false;el('open').textContent='Open DFU…';showIRLibrary(openMap);}
    else if(wantIR){
      el('open').textContent='Open IR firmware…';
      el('hint').textContent='Choose a T10, T11, T12 or T13 DFU to manage its IR slots. Stock and T8 have no user IR banks.';
    }
  }
  el('start-stock').onclick=el('stock').onclick=async()=>{const map=await api.useStock(); if(map) openMap(map);};
  el('start-file').onclick=el('open').onclick=async()=>{const map=await api.openFirmware(); if(map) openMap(map);};
  el('filter').oninput=render;
  el('connect').onclick=async()=>{
    if(embedded){
      if(browsingLive)return api.closeTools();
      const result=await api.applyMap();
      if(result?.error)window.alert(result.error);
      return;
    }
    if(fw?.ir&&!window.confirm('Is '+fw.filename+' installed on the rack? The USB version cannot confirm the IR bank. Keep output low while testing.'))return;
    el('connect').disabled=true;api.connectEditor();
  };
  const initial=api.getTwelveMap();
  openMap(initial);
  if(initial?.preview){
    el('connect').textContent='Back to editor';
    for(const id of ['stock','open','start-stock','start-file'])el(id).hidden=true;
    el('connect').onclick=()=>api.closeTools();
    el('hash').parentElement.firstChild.textContent='Offline preview · Changes stay on this computer. ';
  }else scan(false);
})();
