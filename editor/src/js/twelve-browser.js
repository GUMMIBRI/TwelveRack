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
    el('hint').textContent='Preview only. Connect to read the current values and edit the rig. Keep output low when changing amps.';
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
    fw=map; selected=null;artwork();
    el('filter').value='';el('filter').disabled=el('connect').disabled=true;
    el('list').scrollTop=0;
    if(!fw?.entries){
      el('list').replaceChildren();el('controls').replaceChildren();
      el('name').textContent=fw?'Unable to open this file':'Choose your firmware';
      el('profile').textContent=fw?.error||'Select the .dfu installed on your Eleven Rack to view every amp and its controls.';
      el('position').textContent='Getting started';el('file').textContent='Eleven Rack';
      for(const id of ['count','hash','rigs','hint']) el(id).textContent='';
      const p=document.createElement('p');p.id='help';p.textContent='Stock 2.0.1 has 33 amps. T6–T8 have 40. T8 restores the stock order and adds amps at 34–40.';el('list').append(p);
      return;
    }
    rows=twelveRows(fw);
    el('file').textContent=fw.filename; el('count').textContent=fw.version+'   /   '+fw.count+' amps';
    el('hash').textContent=fw.digest.slice(0,10);el('hash').title=fw.digest;
    el('filter').disabled=el('connect').disabled=false;render();
  }
  el('open').onclick=async()=>{ const map=await api.openFirmware(); if(map) openMap(map); };
  el('filter').oninput=render;
  el('connect').onclick=()=>{el('connect').disabled=true;api.connectEditor();};
  openMap(api.getTwelveMap());scan(false);
})();
