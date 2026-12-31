// Firmware order is the panel order. The upstream menu sorts a few amps by year.
const twelveStock = AMP_SELECT_LIST.slice().sort((a,b)=>((a.v0+64)&127)-((b.v0+64)&127));
const twelveStockIds = {...AMP_ID_TO_KEY};

function twelveRows(fw) {
  if (!fw || fw.entries.length !== fw.count) throw Error('Choose a matching firmware first.');
  return fw.entries.map(e=>{
    const family=twelveStock[e.profile];
    if (!family || !AMP_TONE_PARAMS[family.key]?.knobs.length) throw Error('Unsupported control layout.');
    const key=fw.expanded ? 'rack_'+e.slot+'_'+family.key : family.key;
    return {slot:e.slot, key, profileKey:family.key, profileName:family.label,
      name:e.label, label:String(e.slot).padStart(2,'0')+'  '+e.label,
      v0:e.v0??family.v0, id:e.id};
  });
}

function applyTwelve(fw) {
  const rows=twelveRows(fw);
  for(const table of [AMP_ID_TO_KEY,AMP_SELECT_BY_KEY,AMP_SELECT_BY_V0])
    for(const k of Object.keys(table)) delete table[k];
  if(!fw.expanded) Object.assign(AMP_ID_TO_KEY,twelveStockIds);
  AMP_SELECT_LIST.splice(0,AMP_SELECT_LIST.length,...rows);
  for(const row of rows) {
    if(fw.expanded) AMP_ID_TO_KEY[row.id]=row.key;
    AMP_SELECT_BY_KEY[row.key]=AMP_SELECT_BY_V0[row.v0]=row;
    AMP_NAME_MAP[row.key]=row.name;
    AMP_TONE_PARAMS[row.key]=AMP_TONE_PARAMS[row.profileKey];
  }
  return rows;
}
