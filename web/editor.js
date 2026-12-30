import { readProject, writeProject, serialize, ranges, preset, supportsFinish, validateParts, aspectRatio, editNumber } from './project.js';
import { fonts, familyCSS, register, installedFaces, fontIssue, captureLettering } from './text.js';
import { installTools, topSpot, placeLayer } from './tools.js';
import { Renderer, mesh } from './render.js';
import { blends, blendGroups, effects, portable, rasterize, visual, coversAtlas } from './effects.js';
import { installColor } from './color.js';
import { installGradient, cssFill } from './gradient.js';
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
    description: metadata('description'),
    size: r.m?.size,
    bake
  });
}
const bake = l => r.bakeLayer(l);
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
$('help').onclick = () => alert(`V select and move · R rotate · S scale · T add text · B brush · E eraser · I eyedropper
Brush and eraser: Ctrl + wheel or [ ] changes the size. Shift + [ ] changes the hardness.
Click artwork to select it, then drag to move. Ctrl + drag moves the selected layer from anywhere.
Drag a corner to scale. Drag just outside a corner to rotate, with Shift for 15° steps.
Alt + drag or Ctrl + J makes a copy. If your desktop uses Alt + drag to move windows, use Ctrl + J.
Ctrl + / locks or unlocks. Ctrl + ] and [ change the layer order, with Shift for front and back.
Arrows nudge · Shift for larger steps · Esc cancels a drag · Delete removes · Ctrl + Z/Y undo and redo
Right-click a layer for more. Double-click its name to rename it. Drag it in the list to reorder.
Right drag orbits · Middle drag or Space + drag pans · Wheel zooms · F resets
Ctrl + O/S/E open, save, export
Use the UV view to move atlas layers.`);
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
    ...(touched && type !== 'image' ? {color: picker.value} : {}),
    ...extra
  };
  if (item.type !== 'image' && item.type !== 'text' && item.plane !== 'atlas') item.cover = true;
  if (item.plane==='top' && r.m?.paint?.length) {
    // The center may be canvas or glass. Start on a usable top panel.
    const spot=topSpot(r,'roof')||topSpot(r,'hood')||topSpot(r,'trunk');
    if(spot)Object.assign(item,spot);
    else say('No clear top panel found. Choose another projection or check the UV atlas.');
  }
  if (oneSide && item.plane === 'sides' && r.basis) Object.assign(item, toSide(item, r.basis.eye[0] < 0 ? 'left' : 'right'));
  layers.push(item);
  selected = layers.length - 1;
  refresh();
}
// ---- Color panel. It edits the selected shape or text, or the next new one.
let touched = false, target = null, editing = false, stroke = null, live = false;
const brush = {size: 60, hard: 70, opacity: 100};
// target is null for the layer itself, or an effect and its color field.
// While painting, the picker sets the brush and leaves the layer alone.
let activeTool = 'w';
const editsColor = l => activeTool !== 'b' && !!l && !l.locked && (!!target || l.type !== 'image');
const targetColor = l => target ? l.fx[target[0]][target[1]] : l.fill ? gradient.color() : l.color;
const inkOf = l => !l.fill ? l.color : ['text', 'ring'].includes(l.type) ? l.fill.stops[0][1] : cssFill(l.fill);
const paintSwatch = l => $('layers').querySelector('.active .swatch')?.style.setProperty('--ink', inkOf(l));
const gradient = installGradient($, {
  get: () => layers[selected]?.fill,
  begin: () => remember(),
  put(fill) {
    const l = layers[selected];
    l.fill = fill;
    paintSwatch(l);
    schedule();
  },
  end: () => refresh(),
  select() { target = null; syncColor(layers[selected]); },
  say
});
$('fillMode').onclick = e => {
  const kind = e.target.dataset.fill, l = layers[selected];
  if (!kind || !l || blocked(l) || kind === (l.fill?.kind || 'solid')) return;
  remember();
  target = null;
  if (kind === 'solid') {
    l.color = l.fill.stops[0][1];
    delete l.fill;
  } else if (l.fill) l.fill = {...l.fill, kind};
  else {
    gradient.reset();
    l.fill = {kind, angle: 0, stops: [[0, l.color, 100], [100, l.color.toLowerCase() === '#6b4ce6' ? '#ff5929' : '#6b4ce6', 100]]};
  }
  refresh();
};
const picker = installColor($, {
  start() {
    editing = editsColor(layers[selected]);
    if (editing) remember();
  },
  change(hex) {
    touched = true;
    const l = layers[selected];
    if (!editing || !l) return;
    if (!target) {
      if (l.fill) gradient.recolor(hex);else l.color = hex;
      paintSwatch(l);
    } else {
      const [kind, key] = target;
      l.fx = {...l.fx, [kind]: {...l.fx[kind], [key]: hex}};
      $('ink-' + kind + '-' + key).style.background = hex;
    }
    schedule();
  },
  end() {
    if (editing) refresh();
    editing = false;
  }
});
function syncColor(l) {
  if (target && (!l?.fx?.[target[0]] || l.plane === 'atlas')) target = null;
  const painting = activeTool === 'b', fills = !!l && !painting && !target && l.type !== 'image';
  $('fillMode').hidden = !fills;
  $('fillMode').inert = $('gradient').inert = !!l?.locked;
  for (const b of $('fillMode').children) b.classList.toggle('on', b.dataset.fill === (l?.fill?.kind || 'solid'));
  $('gradient').hidden = !fills || !l.fill;
  if (!$('gradient').hidden) gradient.draw();
  $('colorTarget').textContent = painting ? 'Brush' : target ? effects[target[0]][0] : !l || l.type === 'image' ? '' : l.name;
  if (l && !painting && (target || l.type !== 'image')) picker.set(targetColor(l));
}
function thumb(l) {
  const c = document.createElement('canvas');
  c.width = c.height = 56;
  const s = visual(l).source, side = Math.min(s.width, s.height);
  c.getContext('2d').drawImage(s, (s.width - side) / 2, (s.height - side) / 2, side, side, 0, 0, 56, 56);
  return c;
}
// ---- Blend mode
blends.forEach((name, i) => {
  if (blendGroups.includes(i)) $('blend').append(document.createElement('hr'));
  $('blend').append(new Option(name, i));
});
$('blend').onchange = () => {
  const l = layers[selected];
  if (!l || blocked(l)) return;
  remember();
  if (+$('blend').value) l.blend = +$('blend').value;else delete l.blend;
  refresh();
  if (l.blend && selected === 0) say('Blend modes mix with the layers below. Add a Solid color layer underneath to see the effect.');
};
// ---- Layer effects
for (const [kind, [title, preset, colors, ranges]] of Object.entries(effects)) {
  const box = document.createElement('div'), head = document.createElement('div'), label = document.createElement('label');
  const on = document.createElement('input'), rows = document.createElement('div');
  box.className = 'effect';
  head.className = 'head';
  label.className = 'inline';
  on.type = 'checkbox';
  on.id = 'on-' + kind;
  label.append(on, ' ' + title);
  head.append(label);
  rows.id = 'rows-' + kind;
  on.onchange = () => {
    const l = layers[selected];
    remember();
    const {[kind]: old, ...rest} = l.fx || {};
    l.fx = on.checked ? {...rest, [kind]: {...preset}} : rest;
    if (!Object.keys(l.fx).length) delete l.fx;
    target = on.checked && colors.length ? [kind, 'color'] : null;
    refresh();
  };
  colors.forEach((key, i) => {
    const ink = document.createElement('button');
    ink.className = 'ink';
    ink.id = 'ink-' + kind + '-' + key;
    ink.title = title + (colors.length > 1 ? ' color ' + (i + 1) : ' color');
    ink.setAttribute('aria-label', ink.title);
    ink.onclick = () => {
      target = target?.[0] === kind && target[1] === key ? null : [kind, key];
      refresh();
    };
    head.append(ink);
  });
  for (const [key, name, min, max] of ranges) {
    const row = document.createElement('div'), text = document.createElement('span'), slider = document.createElement('input');
    const value = document.createElement('output');
    row.className = 'range';
    text.textContent = name;
    Object.assign(slider, {type: 'range', min, max, step: 1, id: kind + '-' + key});
    slider.setAttribute('aria-label', title + ' ' + name);
    value.id = slider.id + '-value';
    let moving = false;
    slider.oninput = () => {
      const l = layers[selected];
      if (!l?.fx?.[kind]) return;
      if (!moving) remember();
      moving = true;
      l.fx = {...l.fx, [kind]: {...l.fx[kind], [key]: +slider.value}};
      syncEffects(l);
      schedule();
    };
    slider.onchange = () => { moving = false; refresh(); };
    row.append(text, slider, value);
    rows.append(row);
  }
  box.append(head, rows);
  $('effects').append(box);
}
function syncEffects(l) {
  $('effectsPanel').hidden = l.plane === 'atlas';
  // Shapes and text have their own gradient fill in the color panel.
  $('on-gradient').closest('.effect').hidden = l.type !== 'image' && !l.fx?.gradient;
  $('effectCount').textContent = l.fx ? Object.keys(l.fx).length : '';
  for (const [kind, [,, colors, ranges]] of Object.entries(effects)) {
    const fx = l.fx?.[kind];
    $('on-' + kind).checked = !!fx;
    $('rows-' + kind).hidden = !fx;
    for (const key of colors) {
      const ink = $('ink-' + kind + '-' + key);
      ink.hidden = !fx;
      if (fx) ink.style.background = fx[key];
      ink.setAttribute('aria-pressed', String(target?.[0] === kind && target[1] === key));
    }
    if (fx) for (const [key,, min, max] of ranges) {
      const slider = $(kind + '-' + key);
      slider.value = fx[key];
      slider.style.setProperty('--fill', 100 * (fx[key] - min) / (max - min) + '%');
      $(slider.id + '-value').textContent = fx[key] + (key === 'angle' ? '°' : key === 'opacity' ? '%' : '');
    }
  }
}
// ---- One side or both
let oneSide = false;
// The three side projections use different axes. Convert so artwork stays put.
function toSide(l, plane) {
  if (l.plane === plane) return {};
  if (l.plane !== 'left' && plane !== 'left') return {plane};
  const reads = l.readable && (l.type === 'image' || l.type === 'text');
  return {plane, x: 100 - l.x, angle: -l.angle || 0, flip: reads ? l.flip : !l.flip};
}
$('sides').onclick = e => {
  const side = e.target.dataset.side, l = layers[selected];
  if (!side || !l || side === l.plane || blocked(l)) return;
  remember();
  Object.assign(l, toSide(l, side));
  oneSide = side !== 'sides';
  refresh();
  if (oneSide && r.view !== '3d' && r.view !== side && ['left', 'right'].includes(r.view)) chooseView(side);
};
// ---- Brush and eraser
// ---- Eraser
function showBrush() {
  $('brushSize').value = brush.size;
  $('brushHard').value = brush.hard;
  $('brushSizeValue').textContent = Math.round(brush.size) + ' px';
  $('brushHardValue').textContent = Math.round(brush.hard) + '%';
  $('brushOpacity').value = brush.opacity;
  $('brushOpacityValue').textContent = brush.opacity + '%';
}
$('brushSize').oninput = () => { brush.size = +$('brushSize').value; showBrush(); };
$('brushHard').oninput = () => { brush.hard = +$('brushHard').value; showBrush(); };
$('brushOpacity').oninput = () => { brush.opacity = +$('brushOpacity').value; showBrush(); };
showBrush();
const paintable = l => coversAtlas(l) && !!l.paint;
function canPaint() {
  const l = layers[selected];
  if (!r?.m) return false;
  if (paintable(l)) {
    if (blocked(l)) return false;
    if (!l.visible) { say('Show ' + l.name + ' before painting.'); return false; }
  } else if (layers.length >= 80) { say('Maximum 80 layers'); return false; }
  return true;
}
// Paint goes to its own layer, so artwork below is never changed.
function paintLayer() {
  const c = document.createElement('canvas');
  c.width = c.height = 1;
  let name = 'Paint';
  for (let i = 2; layers.some(l => l.name === name); i++) name = 'Paint ' + i;
  layers.splice(selected + 1, 0, {type: 'image', name, plane: 'atlas', x: 50, y: 50, w: 100, h: 100, angle: 0, opacity: 100,
    color: '#ffffff', visible: true, flip: false, readable: false, text: '', paint: true, _image: c, src: c.toDataURL('image/png')});
  selected = selected < 0 ? layers.length - 1 : selected + 1;
}
function canErase() {
  const l = layers[selected];
  if (!l || blocked(l)) return false;
  if (!l.visible) { say('Show ' + l.name + ' before erasing.'); return false; }
  if (l.type === 'image') return true;
  if (!confirm('The eraser works on pictures. Turn "' + l.name + '" into a picture?' + (l.type === 'text' ? ' You won\'t be able to change its text afterwards.' : ' You won\'t be able to change its color afterwards.'))) return false;
  try {
    const picture = rasterize({...l, fx: undefined}, r.m.size, bake);
    if (l.fx) picture.fx = l.fx;
    if (l.cover) picture.cover = true;
    remember();
    layers[selected] = picture;
    refresh();
    say(l.name + ' is now a picture. Drag to erase.');
  } catch (e) { say(e.message); }
  return false;
}
const icons = {
  locked: 'M6 11h12v9H6zM8.5 11V7.5a3.5 3.5 0 0 1 7 0V11',
  unlocked: 'M6 11h12v9H6zM8.5 11V7.5a3.5 3.5 0 0 1 6.8-1.2',
  shown: 'M2 12s4-6.5 10-6.5S22 12 22 12s-4 6.5-10 6.5S2 12 2 12zM12 9.2a2.8 2.8 0 1 0 0 5.6 2.8 2.8 0 0 0 0-5.6z',
  hidden: 'M4 4l16 16M9.5 5.8A9.6 9.6 0 0 1 12 5.5c6 0 10 6.5 10 6.5a17 17 0 0 1-3.2 3.8M6 7.8A17 17 0 0 0 2 12s4 6.5 10 6.5a9.500 9.500 0 0 0 4-.9'
};
let lastClick = {};
function choose(ix) {
  if (ix !== selected) { target = null; gradient.reset(); }
  selected = ix;
  refresh();
}
function toggleLock(ix) {
  const l = layers[ix];
  if (!l) return;
  remember();
  if (l.locked) delete l.locked;else l.locked = true;
  refresh();
  say((l.locked ? 'Locked ' : 'Unlocked ') + l.name);
}
function toggleVisible(ix) {
  remember();
  layers[ix].visible = !layers[ix].visible;
  refresh();
}
// Refuse edits that reach a locked layer from a shortcut, button or drag.
function blocked(l = layers[selected]) {
  if (l?.locked) say(l.name + ' is locked. Unlock it to make changes.');
  return !!l?.locked;
}
function moveLayer(from, to) {
  if (from === to || !layers[from] || !layers[to]) return;
  remember();
  const current = layers[selected];
  layers.splice(to, 0, ...layers.splice(from, 1));
  selected = layers.indexOf(current);
  refresh();
}
function copyLayer(offset = 0) {
  if (selected < 0) return false;
  if (layers.length >= 80) { say('Maximum 80 layers'); return false; }
  remember();
  const l = {...layers[selected]};
  delete l.locked;
  l.x = Math.min(300, l.x + offset);
  l.y = Math.min(300, l.y + offset);
  layers.splice(++selected, 0, l);
  refresh();
  return true;
}
function rowAt(y) {
  return [...$('layers').children].find(row => {
    const box = row.getBoundingClientRect();
    return y >= box.top && y <= box.bottom;
  });
}
function renameLayer(ix) {
  const l = layers[ix];
  if (!l || blocked(l)) return;
  choose(ix);
  const box = [...$('layers').children].find(row => Number(row.dataset.index) === ix).querySelector('div');
  const field = document.createElement('input');
  field.value = l.name;
  field.maxLength = 80;
  field.setAttribute('aria-label', 'Layer name');
  let done = false;
  const finish = keep => {
    if (done) return;
    done = true;
    const name = field.value.trim();
    if (keep && name && name !== l.name && layers.includes(l)) {
      remember();
      l.name = name;
    }
    refresh();
  };
  field.onkeydown = e => {
    e.stopPropagation();
    if (e.key === 'Enter' || e.key === 'Escape') finish(e.key === 'Enter');
  };
  field.onblur = () => finish(true);
  field.onclick = field.onpointerdown = e => e.stopPropagation();
  box.replaceChildren(field);
  field.focus();
  field.select();
}
// Reorder by dragging a row. The list shows the top layer first.
let lift = null;
$('layers').addEventListener('pointerdown', e => {
  const row = e.target.closest('.layer');
  if (e.button || !row || e.target.closest('button,input')) return;
  lift = {from: Number(row.dataset.index), y: e.clientY, row, to: null};
});
window.addEventListener('pointermove', e => {
  if (!lift || !lift.moved && Math.abs(e.clientY - lift.y) < 5) return;
  lift.moved = true;
  lift.row.classList.add('lifted');
  for (const row of $('layers').children) row.classList.remove('before', 'after');
  const rows = [...$('layers').children];
  const box = $('layers').getBoundingClientRect();
  const row = rowAt(Math.max(box.top + 4, Math.min(box.bottom - 4, e.clientY))) || lift.row;
  const to = Number(row.dataset.index);
  lift.to = to;
  if (to !== lift.from) row.classList.add(to > lift.from ? 'before' : 'after');
});
window.addEventListener('pointerup', () => {
  const done = lift;
  lift = null;
  if (!done?.moved) return;
  if (done.to === null || done.to === done.from) refresh();else moveLayer(done.from, done.to);
});
window.addEventListener('pointercancel', () => { if (lift) { lift = null; refresh(); } });
$('layers').oncontextmenu = e => {
  const row = e.target.closest('.layer');
  if (!row || e.target.matches('input')) return;
  e.preventDefault();
  openMenu(Number(row.dataset.index), e.clientX, e.clientY);
};
function closeMenu() { $('menu').hidden = true; }
function openMenu(ix, x, y) {
  const l = layers[ix];
  if (!l) return;
  choose(ix);
  const top = layers.length - 1;
  const items = [
    ['Rename', '', () => renameLayer(ix), l.locked],
    ['Duplicate', 'Ctrl+J', () => copyLayer(2), top >= 79],
    null,
    [l.locked ? 'Unlock' : 'Lock', 'Ctrl+/', () => toggleLock(ix)],
    [l.visible ? 'Hide' : 'Show', '', () => toggleVisible(ix)],
    null,
    ['Bring to front', 'Ctrl+Shift+]', () => moveLayer(ix, top), ix === top],
    ['Send to back', 'Ctrl+Shift+[', () => moveLayer(ix, 0), ix === 0],
    null,
    ['Delete', 'Del', () => $('remove').click(), l.locked]
  ];
  $('menu').replaceChildren(...items.map(item => {
    if (!item) return document.createElement('hr');
    const [label, keys, action, off] = item, b = document.createElement('button'), hint = document.createElement('kbd');
    b.setAttribute('role', 'menuitem');
    b.disabled = !!off;
    hint.textContent = keys;
    b.append(label, hint);
    b.onclick = () => { closeMenu(); action(); };
    return b;
  }));
  $('menu').hidden = false;
  const box = $('menu').getBoundingClientRect();
  $('menu').style.left = Math.max(4, Math.min(x, innerWidth - box.width - 4)) + 'px';
  $('menu').style.top = Math.max(4, Math.min(y, innerHeight - box.height - 4)) + 'px';
  $('menu').querySelector('button:not(:disabled)').focus({preventScroll: true, focusVisible: false});
}
$('menu').oncontextmenu = e => e.preventDefault();
window.addEventListener('pointerdown', e => { if (!$('menu').contains(e.target)) closeMenu(); }, true);
window.addEventListener('blur', closeMenu);
window.addEventListener('resize', closeMenu);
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
    sw.style.setProperty('--ink', inkOf(l));
    if(l.type==='image' && l._image)sw.append(thumb(l));
    if(l.type==='text')sw.textContent='Aa';
    let info = document.createElement('div');
    info.textContent = l.name || (l.type === 'text' ? l.text : l.type);
    let small = document.createElement('small');
    small.textContent = [l.plane, l.opacity + '%', l.blend ? blends[l.blend] : ''].filter(Boolean).join(' · ');
    small.dataset.summary=small.textContent;
    info.append(small);
    const button = (icon, label, on, action) => {
      const b = document.createElement('button');
      b.innerHTML = '<svg aria-hidden="true" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="'+icon+'"/></svg>';
      b.title = label;
      b.setAttribute('aria-label', label+' '+l.name);
      b.setAttribute('aria-pressed', String(on));
      b.onclick = e => { e.stopPropagation(); action(ix); };
      return b;
    };
    el.classList.toggle('locked', !!l.locked);
    el.classList.toggle('off', !l.visible);
    const lock = button(l.locked ? icons.locked : icons.unlocked, l.locked ? 'Unlock' : 'Lock', !!l.locked, toggleLock);
    lock.className = 'padlock';
    el.append(sw, info, lock, button(l.visible ? icons.shown : icons.hidden, l.visible ? 'Hide' : 'Show', !l.visible, toggleVisible));
    el.onclick = e => {
      // The first click rebuilds the list, so dblclick has no stable target.
      const again = lastClick.layer === l && e.timeStamp - lastClick.time < 450;
      lastClick = again ? {} : {layer: l, time: e.timeStamp};
      if (again) renameLayer(ix);else choose(ix);
    };
    $('layers').append(el);
  });
  const l = layers[selected];
  $('props').hidden = !l;
  $('layerBlend').inert = !l || !!l.locked;
  $('layerBlend').classList.toggle('idle', !l || !!l.locked);
  $('blend').value = l?.blend || 0;
  syncColor(l);
  $('props').inert = !!l?.locked;
  $('props').classList.toggle('locked', !!l?.locked);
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
    syncEffects(l);
    $('sides').hidden = !['sides', 'left', 'right'].includes(l.plane);
    for (const b of $('sides').children) b.classList.toggle('on', b.dataset.side === l.plane);
    $('coverRow').hidden = !['sides', 'left', 'right'].includes(l.plane);
    $('cover').checked = !!l.cover;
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
        if(!info)continue; // the name is being edited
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
  $(k === 'opacity' ? 'opacityRow' : 'ranges').append(row);
}
for (let [id, key] of [['layerName', 'name'], ['plane', 'plane'], ['content', 'text'], ['italic', 'italic'], ['flip', 'flip'], ['readable', 'readable'], ['cover', 'cover']]) $(id).onchange = () => {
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
  if (key === 'plane' && ['sides', 'left', 'right'].includes(l.plane) && ['sides', 'left', 'right'].includes($(id).value)) {
    oneSide = $(id).value !== 'sides';
    Object.assign(l, toSide(l, $(id).value));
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
$('newLayer').onclick = () => {
  if (!r?.m) return;
  if (layers.length >= 80) { say('Maximum 80 layers'); return; }
  remember();
  if (selected < 0) selected = layers.length - 1;
  paintLayer();
  refresh();
  say('New layer added. Paint on it with the brush (B).');
};
$('duplicate').onclick = () => copyLayer(2);
$('remove').onclick = () => {
  if (selected >= 0 && !blocked()) {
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
for (const [field, picker] of [['paintHex', 'paint'], ['partHex', 'partColor']]) {
  $(field).onchange = () => {
    const hex = $(field).value;
    if (!/^#[a-f0-9]{6}$/i.test(hex)) {
      $(field).value = $(picker).value;
      return say('Use #RRGGBB');
    }
    if (picker === 'paint') remember();
    $(picker).value = hex;
    $(picker).dispatchEvent(new Event('input'));
  };
}
const redrawFrame=installTools($, () => r, () => layers[selected], remember, refresh, say, {
  choose,
  index: () => selected,
  blocked,
  tool: name => { activeTool = name; syncColor(layers[selected]); },
  copy: () => copyLayer(),
  menu: openMenu,
  closeMenu,
  brush: next => {
    if (next) {
      brush.size = Math.max(4, Math.min(400, next.size ?? brush.size));
      brush.hard = Math.max(0, Math.min(100, next.hard ?? brush.hard));
      showBrush();
    }
    return brush;
  },
  canErase,
  canPaint,
  stroke: (segment, paint) => {
    if (!live) {
      remember();
      if (paint && !paintable(layers[selected])) {
        if (selected < 0) selected = layers.length - 1;
        paintLayer();
        refresh();
      }
      live = true;
      r.strokeBegin(layers[selected], paint ? picker.value : null, paint ? brush.opacity / 100 : 1);
    }
    r.strokeTo({...segment, hard: brush.hard / 100});
    schedule();
  },
  erase: dab => {
    const l = layers[selected];
    if (!stroke) {
      remember();
      stroke = {hard: Math.round(brush.hard), dabs: []};
      l.erase = [...(l.erase || []), stroke];
    }
    stroke.dabs.push(dab);
    // The picture changed in place, so upload it again.
    r.lastSprite = null;
    schedule();
  },
  erased: () => {
    if (live) {
      live = false;
      const l = layers[selected], patch = r.strokeEnd();
      if (patch && l) l.erase = [...(l.erase || []), {patch}];
      if (patch?.color) picker.pick(patch.color);
      refresh();
    }
    if (stroke) refresh();
    stroke = null;
  },
  picked: hex => {
    touched = true;
    picker.pick(hex);
    say('Picked ' + hex + (editsColor(layers[selected]) ? '' : ' · New shapes and text will use it'));
  },
  lock: () => toggleLock(selected),
  order: (step, all) => {
    const to = all ? (step > 0 ? layers.length - 1 : 0) : selected + step;
    if (selected >= 0) moveLayer(selected, to);
  }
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
  const result = await writeProject(doc, api, text=>confirm(text), portable(layers, r.m.size, bake).extra);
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
    await loadFamilies();
    const {design:d,format,warning} = await readProject(f, api, all, img, localFamilies);
    if (!(await loadCar(d.code, d.parts))) throw Error($('log').textContent);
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
