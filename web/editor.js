import { readProject, writeProject, serialize, ranges, preset, supportsFinish, validateParts, aspectRatio, editNumber } from './project.js';
import { fonts, familyCSS, register, installedFaces, fontIssue, captureLettering } from './text.js';
import { installTools, topSpot, placeLayer } from './tools.js';
import { Renderer, mesh } from './render.js';
let parts = [],
  catalog = [],
  models = new Map(),
  partErrors = new Map(),
  history = [],
  future = [];
const $ = id => document.getElementById(id),
  token = document.querySelector('meta[name=vinyl-token]').content;
let layers = [],
  selected = -1,
  all = [],
  state = null,
  code = '',
  loading = false,
  dirty = false,
  ownedId = '',
  fileMode = 'image',
  r;
const say = s => {
  $('log').textContent = s;
  $('log').title = s;
};
const api = async (path, opt = {}) => {
  let res = await fetch('/api/' + path, {
    ...opt,
    headers: {
      'X-Vinyl-Token': token,
      ...opt.headers
    }
  });
  if (!res.ok) {
    let j = await res.json();
    throw Error(j.error || res.statusText);
  }
  return res;
};
const json = async (path, opt) => (await api(path, opt)).json();
function names() {
  const val = $('search').value.toLowerCase(),
    list = all.filter(x => x.code === code || [x.code, x.name].join(' ').toLowerCase().includes(val));
  $('car').replaceChildren(...list.map(x => new Option(x.name + ' · ' + x.code, x.code)));
  $('car').value = code || list[0]?.code || '';
}
async function loadCar(c, choices = []) {
  if (loading || !c) return false;
  loading = true;
  $('car').disabled = true;
  $('notice').textContent = 'Loading ' + c + '…';
  try {
    let data = await (await api('mesh?code=' + encodeURIComponent(c))).arrayBuffer();
    const body = mesh(data);
    const cache = new Map(), errors = new Map();
    let items = [];
    if (choices.length) {
      try {
        items = await json('parts?code=' + c);
      } catch {
        for (const p of choices) errors.set(p, 'Cannot read local part catalogue');
      }
      for (const p of choices) {
        if (errors.has(p)) continue;
        try {
          await fetchPart(c, p, items, cache);
        } catch (e) {
          // Keep the choice in the project and undo stack even without geometry.
          errors.set(p, e.message);
        }
      }
    }
    r.setMesh(body);
    code = c;
    catalog = items;
    models = cache;
    partErrors = errors;
    parts = choices;
    syncParts();
    history = [];
    future = [];
    names();
    $('notice').textContent = all.find(x => x.code === c)?.name || c;
    ownedId = '';
    updateStatus();
    refresh();
    dirty = dirty || layers.length > 0;
    return true;
  } catch (e) {
    say(e.message);
    $('notice').textContent = 'Vehicle could not be loaded';
    return false;
  } finally {
    loading = false;
    $('car').disabled = false;
    updateStatus();
  }
}
function updateStatus() {
  if (!state) return;
  $('state').textContent = state.ready ? 'Ready' : 'Preview mode';
  $('vehicleInfo').textContent = (state.supported.includes(code) ? 'Shop publication supported' : 'PNG export only') + ' · ' + all.length + ' vehicles';
  $('libraryChoice').hidden = $('libraryHint').hidden = !!state.preview;
  $('integration').textContent = state.preview ? 'Preview only. Save projects and export PNGs here. Your game library stays unchanged.' : state.native ? state.mounted ? 'Native overlay ready · ' + state.works.length + ' wraps' : state.ready ? 'Ready to publish your first livery' : 'Archive view not mounted' : 'Native integration not installed. Install via the PengVIn Mod Browser.';
  $('replace').replaceChildren(new Option('Add new wrap', ''), ...state.works.filter(w => w.code === code).map(w => new Option('Replace ' + w.name, w.id)));
  $('replace').value = ownedId;
  $('publish').disabled = !!state.preview || !!r?.partError || !state.native || !state.ready || !state.supported.includes(code) || loading;
}
// DOM inputs strip line breaks and textareas normalize CRLF. Untouched
// fields must survive a Windows save, even across undo and redo.
function setMetadata(name, description) {
  for (const [id, value] of [['name',name], ['description',description]]) {
    const field = $(id);
    field.value = value;
    field.original = {value, displayed: field.value};
  }
}
function metadata(id) {
  const field = $(id);
  return field.original?.displayed === field.value ? field.original.value : field.value;
}
function serialized() {
  return serialize({
    code,
    name: metadata('name'),
    paint: r.paintColor,
    id: ownedId,
    layers,
    parts,
    description: metadata('description')
  });
}
function snapshot() {
  return {
    layers: layers.map(l => ({
      ...l
    })),
    name: metadata('name'),
    description: metadata('description'),
    selected,
    paint: r.paintColor,
    parts: [...parts]
  };
}
function remember() {
  history.push(snapshot());
  if (history.length > 45) history.shift();
  future = [];
  dirty = true;
}
function restore(from, to) {
  if (!from.length) return;
  to.push(snapshot());
  const prev = from.pop();
  setMetadata(prev.name, prev.description);
  dirty = true;
  layers = prev.layers;
  selected = prev.selected;
  parts = prev.parts;
  $('paint').value = r.paintColor = prev.paint;
  syncParts();
  refresh();
}
$('undo').onclick = () => restore(history, future);
$('redo').onclick = () => restore(future, history);
$('new').onclick = () => {
  if (dirty && !confirm('Discard unsaved changes?')) return;
  layers = [];
  parts = [];
  ownedId = '';
  selected = -1;
  history = [];
  future = [];
  setMetadata('Untitled wrap', '');
  $('paint').value = r.paintColor = '#788c97';
  syncParts();
  updateStatus();
  refresh();
  dirty = false;
};
for (const id of ['name', 'description']) {
  $(id).onfocus = () => {
    $(id).onbeforeinput = () => {
      remember();
      $(id).onbeforeinput = null;
    };
  };
  $(id).oninput = () => dirty = true;
}
window.addEventListener('beforeunload', event => {
  if (dirty) {
    event.preventDefault();
    event.returnValue = true;
  }
});
$('center').onclick = () => {
  remember();
  Object.assign(layers[selected], {
    x: 50,
    y: 50
  });
  refresh();
};
$('help').onclick = () => alert('W move · Drag a corner grip to scale. Drag just outside a corner or on the round handle to rotate.\nQ pick · R rotate · T scale · Shift snaps to 15°\nArrows nudge · Shift for larger steps · Esc cancels a drag\nRight drag orbits · Middle drag pans · Wheel zooms · F resets\nCtrl + N/O/S/E new, open, save, export · Ctrl + D duplicate · Delete remove · Ctrl + Z/Y undo and redo\nUse the UV view for atlas edits. Click the typeface under Text to browse fonts. Local lettering appears as an image on Windows. Use Follow surface to drag onto paintable panels, or choose Hood, Roof or Trunk.');
function saveFile(data, name) {
  const a = document.createElement('a');
  a.href = data;
  a.download = name;
  a.click();
}
function add(type, extra = {}) {
  if (layers.length >= 80) return say('Maximum 80 layers');
  remember();
  let item = {
    type,
    name: {
      rect: 'Rectangle',
      slash: 'Stripe',
      chevron: 'Chevron',
      star: 'Star',
      ring: 'Ring',
      oval: 'Circle',
      image: 'Artwork',
      text: 'Text'
    }[type],
    plane: 'sides',
    x: 50,
    y: 50,
    w: 35,
    h: 35,
    angle: 0,
    opacity: 100,
    color: '#ffffff',
    visible: true,
    flip: false,
    readable: true,
    text: '73',
    ...preset(type, r.view==='3d' && r.basis?.eye[2]>.75?'top':r.view, r.m?.size || [1, 1, 1], extra._image?.width / extra._image?.height),
    ...extra
  };
  if (item.plane==='top' && r.m?.paint?.length) {
    // The center may be canvas or glass. Start on a usable top panel.
    const spot=topSpot(r,'roof')||topSpot(r,'hood')||topSpot(r,'trunk');
    if(spot)Object.assign(item,spot);
    else say('No clear top panel found. Choose another projection or check the UV atlas.');
  }
  layers.push(item);
  selected = layers.length - 1;
  refresh();
}
function refresh(dragging=false) {
  if(dragging===true && layers[selected]){
    const l=layers[selected];
    syncRanges(l);
    schedule();
    return;
  }
  $('paintHex').value = r.paintColor;
  $('layers').replaceChildren();
  $('count').textContent = layers.length;
  [...layers].reverse().forEach((l, i) => {
    let ix = layers.length - 1 - i,
      el = document.createElement('div');
    el.dataset.index=ix;
    el.className = 'layer' + (ix === selected ? ' active' : '');
    let sw = document.createElement('span');
    sw.className = 'swatch '+l.type;
    sw.style.setProperty('--ink', l.color);
    if(l.type==='image' && l._image)sw.append(l._image.cloneNode());
    if(l.type==='text')sw.textContent='Aa';
    let info = document.createElement('div');
    info.textContent = l.name || (l.type === 'text' ? l.text : l.type);
    let small = document.createElement('small');
    small.textContent = l.plane + ' · ' + l.opacity + '%';
    small.dataset.summary=small.textContent;
    info.append(small);
    let b = document.createElement('button');
    b.textContent = l.visible ? '●' : '○';
    b.title = 'Toggle visibility';
    b.onclick = e => {
      e.stopPropagation();
      remember();
      l.visible = !l.visible;
      refresh();
    };
    el.append(sw, info, b);
    el.onclick = () => {
      selected = ix;
      refresh();
    };
    $('layers').append(el);
  });
  const l = layers[selected];
  $('props').hidden = !l;
  $('empty').hidden = !!l;
  if (l) {
    $('fit').hidden = l.type !== 'image';
    $('placement').hidden=l.plane==='atlas';
    $('follow').disabled=l.plane==='wrap';
    $('surfaceNote').textContent='';
    $('importedFont').hidden=l.font===undefined;
    $('fontName').textContent = fonts[l.font] || l.family || 'System sans';
    $('italic').checked = !!l.italic;
    $('fontInfo').textContent = l.family && l.mask && !localFamilies.includes(l.family)
      ? 'Saved appearance · Choose an installed font to edit'
      : l.font===undefined || l.mask
      ? 'Editable here · Image in Windows' : 'Editable in Windows · Requires the matching font';
    $('layerName').value = l.name;
    $('plane').value = l.plane;
    $('content').value = l.text || '';
    $('textField').hidden = l.type !== 'text';
    $('layerHex').value = $('color').value = l.color;
    $('flip').checked = l.flip;
    $('readable').checked = l.readable;
    syncRanges(l);
  }
  schedule();
}
let scheduled = false;
function schedule() {
  if (scheduled) return;
  scheduled = true;
  requestAnimationFrame(() => {
    scheduled = false;
    try {
      r?.update(layers);
      for(const row of $('layers').children){
        const index=Number(row.dataset.index), item=layers[index];
        const missing=fontIssue(item), issue=missing||r?.textIssues?.get(index);
        const info=row.querySelector('small');
        const label=issue?(missing?'Missing · '+fonts[item.font]:'Text error'):info.dataset.summary;
        if(info.textContent!==label)info.textContent=label;
        info.title=issue||'';
        info.classList.toggle('invalid',!!issue);
      }
      const l=layers[selected];
      const issue=fontIssue(l)||r?.textIssues?.get(selected);
      $('fontError').hidden=!issue;
      $('fontError').textContent=issue||'';
      $('keepText').disabled=l?.type!=='text'||!!issue||!l.text.trim()||l.font===undefined||!!l.mask;
      $('missing').hidden = !r?.missing;
      $('missing').textContent = r?.missing ? 'Incomplete preview · '+r.missing+' · Save is available. Artwork export is blocked.' : '';
    } catch (e) {
      $('missing').textContent = 'Incomplete preview · ' + e.message;
      $('missing').hidden = false;
      say(e.message);
    }
  });
}
function syncRanges(l,editing) {
  for(const [key,,min,max] of ranges){
    const slider=$('r-'+key), number=$('n-'+key);
    if(slider!==editing)slider.value=l[key];
    if(number!==editing)number.value=Number(l[key].toFixed(2));
    slider.style.setProperty('--fill',100*(slider.value-min)/(max-min)+'%');
  }
}
for (const [k, label, min, max] of ranges) {
  const row = document.createElement('div'),
    t = document.createElement('span');
  row.className = 'range';
  t.textContent = label;
  const slider = document.createElement('input'),
    num = document.createElement('input');
  slider.type = 'range';
  num.type = 'number';
  slider.id = 'r-' + k;
  num.id = 'n-' + k;
  for (const el of [slider, num]) {
    el.min = min;
    el.max = max;
    el.step = '.1';
    el.setAttribute('aria-label', label);
    let editing = false;
    el.oninput = () => {
      const l = layers[selected];
      if (!l || el.value === '') return;
      if (!editing) {
        remember();
        editing = true;
      }
      const value = Math.round(10 * Math.min(max, Math.max(min, Number(el.value)))) / 10;
      editNumber(l, k, value, $('lock').checked);
      syncRanges(l,el);
      schedule();
    };
    el.onchange = () => {
      editing = false;
      refresh();
    };
    el.onblur = () => {
      editing = false;
    };
  }
  const unit=document.createElement('span');
  unit.className='value';
  unit.append(num,k==='angle'?'°':'%');
  row.append(t, slider, unit);
  $('ranges').append(row);
}
for (let [id, key] of [['layerName', 'name'], ['plane', 'plane'], ['content', 'text'], ['italic', 'italic'], ['color', 'color'], ['flip', 'flip'], ['readable', 'readable']]) $(id).onchange = () => {
  let l = layers[selected];
  if (!l) return;
  if(l.mask && ['text','italic'].includes(key) && l.family && !localFamilies.includes(l.family)){
    say('Choose an installed typeface before editing this lettering.');
    refresh();
    return;
  }
  if (l.mask && ['text','italic'].includes(key) && l.font!==undefined && !confirm('Changing these words or style will require the matching Windows font. Continue?')) {
    refresh();
    return;
  }
  remember();
  if (['text', 'italic'].includes(key)) {
    if(l.font===undefined){l.family??='';l.italic??=false;}
    delete l._mask;
    delete l.mask;
  }
  if (key === 'plane' && r.m) {
    const ratio = plane => aspectRatio(plane, r.m.size);
    l.h = Math.min(500, Math.max(.1, l.h * ratio($(id).value) / ratio(l.plane)));
  }
  l[key] = $(id).type === 'checkbox' ? $(id).checked : $(id).value;
  refresh();
};
function img(src) {
  return new Promise((ok, fail) => {
    let i = new Image();
    i.onload = () => {
      if (i.width * i.height > 67_108_864 || i.width > 8192 || i.height > 8192) return fail(Error('Image too large'));
      ok(i);
    };
    i.onerror = () => fail(Error('Could not decode image'));
    i.src = src;
  });
}
function read(f) {
  return new Promise((ok, fail) => {
    let reader = new FileReader();
    reader.onload = () => ok(reader.result);
    reader.onerror = () => fail(Error('Could not read file'));
    reader.readAsDataURL(f);
  });
}
$('image').onclick = () => {
  fileMode = 'image';
  $('file').click();
};
$('atlas').onclick = () => {
  fileMode = 'atlas';
  $('file').click();
};
let localFamilies=[];
async function loadFamilies(){
  if(!localFamilies.length){
    try { localFamilies=await json('fonts'); }
    catch { localFamilies=[]; }
  }
}
function listFonts(){
  const l=layers[selected], query=$('fontSearch').value.trim().toLowerCase();
  const list=$('fontList');
  list.replaceChildren();
  if(l?.type!=='text')return;
  function group(title,options,windows){
    const matches=options.filter(name=>(name||'System sans').toLowerCase().includes(query));
    if(!matches.length)return;
    const heading=document.createElement('h2');
    heading.textContent=title;
    list.append(heading);
    for(const name of matches){
      const option=document.createElement('button'), sample=document.createElement('span');
      option.type='button';
      const face=windows?fonts.indexOf(name):undefined;
      const active=windows?l.font===face:l.font===undefined && (l.family||'')===name;
      option.setAttribute('aria-pressed',String(active));
      sample.textContent=l.text.trim()||'RACING 73';
      sample.style.fontFamily=familyCSS(name);
      sample.style.fontStyle=l.italic?'italic':'normal';
      if(windows && fontIssue({type:'text',font:face,italic:l.italic,text:'Aa'})){
        sample.className='unavailable';
        sample.textContent='Load matching face';
        sample.style.fontFamily='';
      }
      option.append(name||'System sans',sample);
      option.onclick=()=>{
        $('fontBrowser').close();
        if(l!==layers[selected] || (active && !(windows && l.mask)))return;
        remember();
        delete l._mask;
        delete l.mask;
        delete l.family;
        delete l.font;
        if(windows)l.font=face;
        else l.family=name;
        l.italic??=false;
        refresh();
      };
      list.append(option);
    }
  }
  if($('allFonts').getAttribute('aria-pressed')==='true')group('Local · image in Windows',['',...localFamilies],false);
  group('Windows · editable with matching font',fonts,true);
  $('fontStatus').textContent=!list.children.length?'No matching fonts.':localFamilies.length?
    localFamilies.length+' installed families · Previews use browser fonts.':'Install Fontconfig to list local families.';
  list.scrollTop=0;
}
$('browseFonts').onclick=async()=>{
  $('fontSearch').value='';
  $('fontBrowser').showModal();
  listFonts();
  await loadFamilies();
  if($('fontBrowser').open)listFonts();
};
for(const id of ['allFonts','windowsFonts']){
  $(id).onclick=()=>{
    for(const tab of ['allFonts','windowsFonts'])$(tab).setAttribute('aria-pressed',String(tab===id));
    listFonts();
  };
}
$('fontSearch').oninput=listFonts;
$('closeFonts').onclick=()=>$('fontBrowser').close();
$('shapes').onclick=()=>{
  $('shapeList').hidden=!$('shapeList').hidden;
  $('shapes').setAttribute('aria-expanded',String(!$('shapeList').hidden));
};
$('installedFonts').hidden = typeof window.queryLocalFonts !== 'function';
$('installedFonts').onclick = async () => {
  try {
    say('Loaded '+await installedFaces(layers, ()=>window.queryLocalFonts()));
    schedule();
  } catch (e) { say(e.message) }
};
$('keepText').onclick=()=>{
  const l=layers[selected];
  if(l?.type!=='text'||l.mask||l.font===undefined)return;
  try{
    const lettering=captureLettering(l);
    remember();
    Object.assign(l,lettering);
    refresh();
    say('Appearance captured. Windows will see an image. Choose the Windows face again to restore native text.');
  }catch(e){say(e.message);}
};
$('loadFont').onclick = () => $('fontFiles').click();
$('fontFiles').onchange = async () => {
  const results=[];
  for (const file of $('fontFiles').files) {
    try {
      results.push('Loaded ' + (await register(file)));
      schedule();
    } catch (e) {
      results.push(file.name+' · '+e.message);
    }
  }
  say(results.join(' · '));
  $('fontFiles').value = '';
};
async function importImages(files, atlas = false) {
  for (const file of files) {
    if (layers.length >= 80) return say('Maximum 80 layers');
    try {
      if (file.size > 35 * 1024 * 1024 || !/^image\/(png|jpeg|webp)$/.test(file.type)) throw Error('Choose a PNG, JPEG or WebP under 35 MB');
      const src = await read(file),
        im = await img(src);
      if (atlas && im.width !== im.height) throw Error('Atlas must be square');
      add('image', {
        name: file.name.replace(/\.[^.]*$/, '').slice(0, 72),
        src,
        _image: im,
        ...(atlas ? {
          plane: 'atlas',
          w: 100,
          h: 100,
          x: 50,
          y: 50,
          readable: false
        } : {})
      });
    } catch (e) {
      say(e.message);
    }
  }
}
$('file').onchange = async () => {
  await importImages($('file').files, fileMode === 'atlas');
  $('file').value = '';
};
$('fit').onclick = () => {
  remember();
  Object.assign(layers[selected], {
    plane: 'atlas',
    x: 50,
    y: 50,
    w: 100,
    h: 100,
    angle: 0,
    flip: false
  });
  refresh();
};
for (const type of ['text', 'rect', 'slash', 'star', 'oval', 'chevron', 'ring']) $(type).onclick = () => add(type);
$('base').onclick = () => add('rect', {
  name: 'Body color',
  plane: 'atlas',
  x: 50,
  y: 50,
  w: 100,
  h: 100,
  color: r.paintColor
});
$('up').onclick = () => {
  if (selected < layers.length - 1 && selected >= 0) {
    remember();
    [layers[selected], layers[selected + 1]] = [layers[selected + 1], layers[selected]];
    selected++;
    refresh();
  }
};
$('down').onclick = () => {
  if (selected > 0) {
    remember();
    [layers[selected], layers[selected - 1]] = [layers[selected - 1], layers[selected]];
    selected--;
    refresh();
  }
};
$('duplicate').onclick = () => {
  if (selected >= 0 && layers.length < 80) {
    remember();
    let l = {
      ...layers[selected]
    };
    l.x = Math.min(300, l.x + 2);
    l.y = Math.min(300, l.y + 2);
    layers.splice(selected + 1, 0, l);
    selected++;
    refresh();
  }
};
$('remove').onclick = () => {
  if (selected >= 0) {
    remember();
    layers.splice(selected, 1);
    selected = Math.min(selected, layers.length - 1);
    refresh();
  }
};
$('paint').onfocus = remember;
$('paint').oninput = e => {
  $('paintHex').value = r.paintColor = e.target.value;
  r.draw();
};
function chooseView(view) {
  r.view = view;
  r.pan = [0,0];
  if(view==='top')r.zoom=1.75;
  for (const b of $('views').children) b.classList.toggle('chosen', b.dataset.view===view);
  r.draw();
  const l=layers[selected];
  $('surfaceNote').textContent=view==='top' && l && !['top','atlas'].includes(l.plane)
    ? 'Drag on a painted panel with Follow surface, or choose a panel above.' : '';
}
$('views').onclick=e=>{
  if(e.target.dataset.view)chooseView(e.target.dataset.view);
};
$('placement').onclick=e=>{
  const zone=e.target.dataset.zone, l=layers[selected];
  if(!zone || !l || !r?.m || l.plane==='atlas')return;
  const spot=topSpot(r,zone);
  if(!spot){
    const reason='No clear paintable area at the '+zone+' center on this vehicle. Layer unchanged.';
    $('surfaceNote').textContent=reason;
    say(reason);
    return;
  }
  remember();
  Object.assign(l,placeLayer(l,'top',spot,r.m.size));
  chooseView('top');
  refresh();
  say('Moved to '+zone+'. Drag to adjust placement.');
};
$('reset').onclick = () => {
  r.az = .9;
  r.el = .28;
  r.zoom = 2;
  r.pan = [0, 0];
  r.draw();
};
$('samplePart').onclick = () => {
  r.sampling = true;
  updateFrame();
  say('Click a painted surface · Escape to cancel');
};
$('partColor').oninput = e => $('partHex').value = e.target.value;
for (const [field, picker] of [['layerHex', 'color'], ['paintHex', 'paint'], ['partHex', 'partColor']]) {
  $(field).onchange = () => {
    const hex = $(field).value;
    if (!/^#[a-f0-9]{6}$/i.test(hex)) {
      $(field).value = $(picker).value;
      return say('Use #RRGGBB');
    }
    if (picker === 'paint') remember();
    $(picker).value = hex;
    $(picker).dispatchEvent(new Event(picker === 'color' ? 'change' : 'input'));
  };
}
const redrawFrame=installTools($, () => r, () => layers[selected], remember, refresh, say, i => {
  selected = i;
  refresh();
});
function updateFrame(){
  $('zoom').textContent=Math.round(r.zoom*50)+'%';
  redrawFrame();
}
for(const [id,factor] of [['zoomIn',1.15],['zoomOut',1/1.15]]){
  $(id).onclick=()=>{r.zoom=Math.max(.6,Math.min(6,r.zoom*factor));r.draw();};
}
for(const hex of ['#e7e8de','#abb3bb','#30363d','#c03936','#12685b','#496898','#f5ae32']){
  const swatch=document.createElement('button');
  swatch.style.backgroundColor=hex;
  swatch.title='Preview '+hex;
  swatch.setAttribute('aria-label',swatch.title);
  swatch.onclick=()=>{
    if(!r || r.paintColor===hex)return;
    remember();
    $('paint').value=hex;
    $('paint').dispatchEvent(new Event('input'));
  };
  $('palette').append(swatch);
}
$('search').oninput = names;
$('car').onchange = async () => {
  if (parts.length && !confirm('Changing vehicle clears the selected body parts. Continue?') || !(await loadCar($('car').value))) names();
};
$('replace').onchange = () => {
  ownedId = $('replace').value;
  if (ownedId) {
    let w = state.works.find(w => w.id === ownedId);
    if (w) setMetadata(w.name, metadata('description'));
  }
};
function exportPNG(template) {
  if (!r?.m) return say('Load a car first');
  try {
    r.update(layers);
    saveFile(r.export(template), code + (template ? '-uv-template.png' : '-livery.png'));
    say('PNG exported');
  } catch (e) {
    say(e.message);
  }
}
$('template').onclick = () => exportPNG(true);
$('export').onclick = () => exportPNG(false);
const progress = $('progress');
progress.oncancel = e=>e.preventDefault();
async function projectAction(message, action) {
  if (loading || progress.open) return;
  progress.textContent = message;
  progress.showModal();
  try {
    await action();
  } catch (e) {
    say(e.message);
    alert(e.message);
  } finally {
    progress.close();
  }
}
$('save').onclick = () => projectAction('Preparing project…', async () => {
  if (!code || !metadata('name').trim()) throw Error('Choose a vehicle and enter a project name');
  const doc = serialized();
  const result = await writeProject(doc, api, text=>confirm(text));
  if (!result) return;
  const url = URL.createObjectURL(result.blob);
  const title = doc.name.replace(/[\\/:*?"<>|\x00-\x1f]/g, '_').trim() || 'wrap';
  saveFile(url, title+'.'+result.format);
  setTimeout(()=>URL.revokeObjectURL(url), 30000);
  dirty = false;
  say('Downloaded .vinyl · '+title+' '+result.warning);
});
$('open').onclick = () => $('projectFile').click();
async function openFile(f) {
  if (!f || loading || progress.open || dirty && !confirm('Replace the current project?')) return;
  await projectAction('Checking project and loading vehicle…', async () => {
    const {design:d,format,warning} = await readProject(f, api, all, img);
    if (!(await loadCar(d.code, d.parts))) throw Error($('log').textContent);
    if(d.layers.some(l=>l.family))await loadFamilies();
    layers = d.layers;
    selected = layers.length - 1;
    setMetadata(d.name, d.description);
    $('paint').value = r.paintColor = d.paint;
    const linked = state.works.some(w => w.id === d.id && w.code === code);
    // Only the active session can retain a legacy library binding.
    ownedId = state.preview || linked ? d.id || '' : '';
    updateStatus();
    refresh();
    dirty = false;
    const detached = d.id && !ownedId ? 'No matching library entry. This copy is detached. ' : '';
    say('Opened .'+format+'. '+detached+warning);
  });
}
$('projectFile').onchange = async () => {
  await openFile($('projectFile').files[0]);
  $('projectFile').value = '';
};
window.ondragover = e => e.preventDefault();
window.ondrop = e => {
  e.preventDefault();
  const files = [...e.dataTransfer.files];
  if (progress.open || loading) return;
  if (files.length === 1 && /\.(vinyl|vinyl-linux|json)$/i.test(files[0].name)) openFile(files[0]);else importImages(files);
};
async function fetchPart(c, p, items, cache) {
  const item = items.find(a => a.id === p.id && a.group === p.group);
  if (!supportsFinish(item, p.finish)) throw Error(item ? 'Finish unsupported on this vehicle' : 'Part unavailable on this game build');
  if (!cache.has(p.id)) {
    const model = mesh(await (await api('part?code=' + c + '&id=' + encodeURIComponent(p.id))).arrayBuffer(), true);
    const bytes = m => m.paint.byteLength + m.local.byteLength + m.others.byteLength;
    if ([...cache.values(), model].reduce((n, m) => n + bytes(m), 0) > 128 * 1024 * 1024) throw Error('Part preview memory limit');
    cache.set(p.id, model);
  }
}
function syncParts() {
  const unavailable = parts.filter(p => partErrors.has(p));
  r.partError = unavailable.length ? 'Missing parts kept in project · ' +
    unavailable.map(p => p.id+' ('+p.finish+'): '+partErrors.get(p)).join(' · ') +
    '. Check the game build, reapply a supported finish or remove the part.' : '';
  if (!catalog.length && !parts.length) $('partsPanel').open = false;
  const active = $('part').value;
  $('part').replaceChildren(...catalog.map(p => new Option(p.name + ' · ' + p.paintMethod, p.id)));
  $('chosenParts').replaceChildren(...parts.map(p => {
    const button = document.createElement('button');
    button.textContent = '× ' + p.id + ' · ' + p.finish + (partErrors.has(p) ? ' · unavailable' : '');
    button.title = 'Remove '+p.id;
    button.onclick = () => {
      remember();
      parts = parts.filter(x => x !== p);
      syncParts();
      refresh();
    };
    return button;
  }));
  if (catalog.some(p => p.id === active)) $('part').value = active;
  $('part').onchange();
  $('template').disabled = !!r.partError;
  updateStatus();
  r.setParts(parts.filter(p => !partErrors.has(p)).map(part => ({
    part,
    method: catalog.find(p => p.id === part.id).paintMethod,
    model: models.get(part.id)
  })));
}
$('partsPanel').ontoggle = async () => {
  if (!code || catalog.length || !$('partsPanel').open) return;
  const current = code;
  try {
    const result = await json('parts?code=' + code);
    if (code !== current) return;
    catalog = result;
    syncParts();
    if (!catalog.length) say('No body parts available on this build. Saved choices are retained.');
  } catch (e) {
    say(e.message);
  }
};
$('part').onchange = () => {
  const p = parts.find(p => p.id === $('part').value);
  const item = catalog.find(a => a.id === $('part').value);
  for (const option of $('finish').options) option.disabled = !supportsFinish(item, option.value);
  $('applyPart').disabled = !item;
  $('finish').value = p && supportsFinish(item, p.finish) ? p.finish : 'Stock';
  $('partHex').value = $('partColor').value = p?.color || '#e7e8de';
};
$('applyPart').onclick = async () => {
  try {
    const item = catalog.find(a => a.id === $('part').value);
    if (!item) return;
    const p = {
      id: item.id,
      group: item.group,
      finish: $('finish').value,
      color: $('partColor').value
    };
    const cache = models;
    await fetchPart(code, p, catalog, cache);
    if (cache !== models || loading || progress.open) return;
    const replaced = parts.find(a => a.group === p.group);
    if (partErrors.has(replaced) && !confirm('Replace unavailable '+replaced.id+' ('+replaced.finish+') with this choice?')) return;
    const next = parts.filter(a => a.group !== p.group).concat(p);
    validateParts(next);
    remember();
    parts = next;
    syncParts();
    refresh();
  } catch (e) {
    say(e.message);
  }
};
$('publish').onclick = async () => {
  if (loading) return;
  if (!layers.length && !parts.some(p => p.finish !== 'Stock')) return say('Add artwork before publishing');
  if (!confirm(ownedId ? 'Replace the selected wrap? Close PengVIn and the game first.' : 'Add a new livery? Close PengVIn and the game first.')) return;
  let button = $('publish');
  button.disabled = true;
  say('Building and verifying archives… keep this editor open.');
  try {
    r.update(layers);
    let png = r.export().split(',')[1];
    let d = await json('publish', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json'
      },
      body: JSON.stringify({
        name: metadata('name'),
        code,
        id: ownedId,
        parts,
        png
      })
    });
    ownedId = d.id;
    state = await json('status');
    say(d.message);
  } catch (e) {
    say('Build failed: ' + e.message);
  } finally {
    updateStatus();
  }
};
try {
  r = new Renderer($('canvas'));
  r.onViewChange=updateFrame;
  state = await json('status');
  if (state.feedback) {
    $('feedback').href = state.feedback;
    $('feedback').hidden = false;
  }
  all = await json('cars');
  names();
  if (all.length) await loadCar(all.find(c => c.code === 'comet7')?.code || all[0].code);else say('No vehicles returned');
  updateStatus();
} catch (e) {
  say(e.message);
  $('notice').textContent = e.message;
}
