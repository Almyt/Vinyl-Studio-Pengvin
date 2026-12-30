import { sprite } from './text.js';
import { portable, applyExtras } from './effects.js';
export const ranges = [['x', 'X', -200, 300], ['y', 'Y', -200, 300], ['w', 'Width', .1, 500], ['h', 'Height', .1, 500], ['angle', 'Rotation', -360, 360], ['opacity', 'Opacity', 0, 100]];
export const shapes = ['rect', 'oval', 'image', 'text', 'slash', 'chevron', 'star', 'ring'];
const planes = ['sides', 'left', 'right', 'top', 'front', 'rear', 'wrap', 'atlas'];
const color = s => typeof s === 'string' && /^#[0-9a-f]{6}$/i.test(s);
function check(ok, message = 'Invalid project') {
  if (!ok) throw Error(message);
}
// Match server.coatings. A material-only surface cannot project a UV layer.
export function supportsFinish(item, finish) {
  if (!item) return false;
  if (finish === 'Stock') return true;
  if (!item.canExport) return false;
  return finish === 'Solid' ? ['material','atlas'].includes(item.paintMethod) :
    finish === 'Livery' && item.paintMethod === 'atlas' && !!item.canProject;
}
export function validateParts(parts) {
  check(Array.isArray(parts) && parts.length <= 24, 'Invalid body parts');
  for (const k of ['id', 'group']) {
    const seen = new Set();
    for (const p of parts) {
      check(Object.keys(p).length === 4 && typeof p[k] === 'string' && /^[a-z0-9_-]{1,96}$/i.test(p[k]) && color(p.color) && ['Stock', 'Solid', 'Livery'].includes(p.finish) && !seen.has(p[k].toLowerCase()), 'Invalid or duplicate part');
      seen.add(p[k].toLowerCase());
    }
  }
}
export async function openDesign(d, cars, loadImage) {
  check(d && typeof d === 'object', 'Expected a project object');
  const old = d.version === 1;
  check(!('id' in d) || typeof d.id === 'string' && (!d.id || /^[0-9a-f]{32}$/i.test(d.id)), 'Invalid library identifier');
  check((old || d.version === 2) && cars.some(c => c.code === d.code) && Array.isArray(d.layers) && d.layers.length <= (old ? 32 : 80));
  check(Object.keys(d).every(k => ['version', 'id', 'name', 'paint', 'code', 'layers', ...(old ? [] : ['description', 'parts'])].includes(k)), 'Unknown project field');
  check(typeof d.name === 'string' && d.name.length <= 80 && color(d.paint));
  d.parts ??= [];
  d.description ??= '';
  check(typeof d.description === 'string' && d.description.length <= 180);
  validateParts(d.parts);
  const assets = new Map();
  let pixels = 0;
  for (const l of d.layers) {
    check(shapes.includes(l.type) && (!old || shapes.indexOf(l.type) < 4) && planes.includes(l.plane) && typeof l.name === 'string' && typeof l.text === 'string' && color(l.color) && ['flip', 'visible', 'readable'].every(k => typeof l[k] === 'boolean') && ranges.every(([k,, min, max]) => Number.isFinite(l[k]) && l[k] >= min && l[k] <= max), 'Invalid layer');
    const keys = ['type', 'name', 'text', 'plane', 'color', 'visible', 'flip', 'readable', ...ranges.map(r => r[0])];
    if (!old && 'font' in l) {
      check(Number.isInteger(l.font) && l.font >= 0 && l.font <= 4 && typeof l.italic === 'boolean', 'Invalid typeface');
      keys.push('font', 'italic');
    }
    if (!old && l.type==='text' && 'family' in l) {
      check(!('font' in l) && typeof l.family==='string' && l.family.length<=128 &&
        !/["\\\x00-\x1f]/.test(l.family) && typeof l.italic==='boolean' && 'mask' in l, 'Invalid local typeface');
      keys.push('family','italic');
    }
    if (l.type === 'image') keys.push('src');
    if (!old && l.type === 'text') keys.push('mask');
    check(Object.keys(l).every(k => keys.includes(k)), 'Unknown layer field');
    if (l.type === 'image' || 'mask' in l) {
      const mask = l.type === 'text',
        src = mask ? l.mask : l.src;
      check(typeof src === 'string' && /^data:image\/(png|jpeg|webp);base64,/.test(src) && (!mask || src.startsWith('data:image/png;')), 'Invalid asset');
      // A repeated decal needs only one decoded bitmap. Still charge each
      // occurrence against the editor pixel limit.
      if (!assets.has(src)) assets.set(src, await loadImage(src));
      const image = assets.get(src);
      if (mask) check(image.width <= 4096 && image.height <= 520, 'Text mask too large');
      pixels += image.width * image.height;
      check(pixels <= 134217728, 'Too many image pixels');
      l[mask ? '_mask' : '_image'] = image;
    }
  }
  return d;
}
export function serialize({
  code,
  name,
  paint,
  id,
  layers,
  parts,
  description,
  size,
  bake
}) {
  const rows = portable(layers, size, bake).rows.map(({
    _image,
    _mask,
    locked,
    blend,
    fx,
    erase,
    paint: painted,
    ...l
  }) => {
    if (l.type === 'text' && l.font === undefined && !l.mask) l.mask = sprite(l).toDataURL('image/png');
    return l;
  });
  const extended = description || parts.length || rows.length > 32 || name.length > 48 || rows.some(l => shapes.indexOf(l.type) > 3 || 'font' in l || 'mask' in l || l.x < -50 || l.x > 150 || l.y < -50 || l.y > 150 || l.w < 1 || l.h < 1 || l.w > 200 || l.h > 200 || Math.abs(l.angle) > 180);
  return {
    version: extended ? 2 : 1,
    code,
    name,
    paint,
    id,
    layers: rows,
    ...(extended ? {
      parts,
      description
    } : {})
  };
}
export function aspectRatio(plane, [x, y, z]) {
  if (plane === 'atlas') return 1;
  if (plane === 'front' || plane === 'rear') return x / z;
  return plane === 'top' ? x / y : y / z;
}
export function editNumber(l, k, v, lock) {
  if (lock && (k === 'w' || k === 'h')) {
    const other = k === 'w' ? 'h' : 'w';
    l[other] = Math.max(.1, Math.min(500, l[other] * v / l[k]));
  }
  l[k] = v;
}
export function preset(type, view, size, aspect) {
  const plane = {
    top: 'top',
    front: 'front',
    rear: 'rear',
    uv: 'atlas'
  }[view] || 'sides';
  const ratio = aspectRatio(plane, size);
  const w = type === 'text' ? 24 : type === 'image' ? 26 : 20;
  const h = w * ratio / (aspect || (type === 'rect' ? 2 : type === 'text' ? 4 : 1));
  const scale = Math.min(1, 65 / h);
  return {
    plane,
    y: plane === 'sides' ? 64 : 50,
    w: Math.max(.1, w * scale),
    h: Math.max(.1, h * scale),
    color: '#FF5929',
    ...(type === 'slash' ? {
      w: 8,
      h: 115,
      angle: -24
    } : {}),
    ...(type === 'text' ? {
      text: 'RACING',
      color: '#ffffff'
    } : {}),
    ...(type === 'image' && plane === 'atlas' ? {
      w: 100,
      h: 100
    } : {})
  };
}

// Locks, blend modes and text effects travel in an optional ZIP extra field on
// design.json. Readers that do not know the field skip it, so older editors and
// the website still open the file.
const FIELD = [0x56, 0x4c];
function zipDesign(bytes) {
  const v = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength), end = bytes.length - 22;
  if (end < 0 || v.getUint32(end, true) !== 0x06054b50) return null;
  let at = v.getUint32(end + 16, true);
  for (let n = v.getUint16(end + 10, true); n > 0 && at + 46 <= end && v.getUint32(at, true) === 0x02014b50; n--) {
    const name = v.getUint16(at + 28, true), extra = v.getUint16(at + 30, true);
    if (new TextDecoder().decode(bytes.subarray(at + 46, at + 46 + name)) === 'design.json')
      return {v, end, at, extra, start: at + 46 + name};
    at += 46 + name + extra + v.getUint16(at + 32, true);
  }
  return null;
}
export function readExtras(bytes, count) {
  const z = zipDesign(bytes);
  if (!z) return [];
  for (let i = z.start, stop = Math.min(z.end, z.start + z.extra); i + 4 <= stop;) {
    const size = z.v.getUint16(i + 2, true), data = i + 4;
    if (data + size > stop) break;
    if (bytes[i] === FIELD[0] && bytes[i + 1] === FIELD[1]) {
      try {
        const saved = JSON.parse(new TextDecoder('utf-8', {fatal: true}).decode(bytes.subarray(data, data + size)));
        if (saved.version === 1 && Array.isArray(saved.layers) && saved.layers.length === count) return saved.layers;
      } catch { /* An unreadable field never blocks the project itself. */ }
      return [];
    }
    i = data + size;
  }
  return [];
}
export function writeExtras(bytes, layers) {
  const z = layers.some(Boolean) && zipDesign(bytes);
  if (!z) return bytes;
  const data = new TextEncoder().encode(JSON.stringify({version: 1, layers}));
  // The whole ZIP directory must stay under 64 KiB for every reader.
  if (data.length > 45000) throw Error('Too many gradients and layer effects to save. Remove some first.');
  const field = new Uint8Array(4 + data.length);
  field.set([...FIELD, data.length & 255, data.length >> 8]);
  field.set(data, 4);
  const out = new Uint8Array(bytes.length + field.length), at = z.start + z.extra;
  out.set(bytes.subarray(0, at));
  out.set(field, at);
  out.set(bytes.subarray(at), at + field.length);
  const v = new DataView(out.buffer), end = z.end + field.length;
  v.setUint16(z.at + 30, z.extra + field.length, true);
  v.setUint32(end + 12, z.v.getUint32(z.end + 12, true) + field.length, true);
  return out;
}

// Older Linux JSON files are import-only. All new saves use the ZIP worker.
const MiB = 1024 ** 2;
export async function readProject(file, api, cars, loadImage, families = []) {
  if (file.size > 100 * MiB) throw Error('Project exceeds the 100 MiB editor limit.');
  const signature = new Uint8Array(await file.slice(0, 4).arrayBuffer());
  const zip = [80, 75, 3, 4].every((v, i) => signature[i] === v);
  let data, warning = '';
  if (zip) {
    if (file.size > 25 * MiB) throw Error('Direct .vinyl import is limited to 25 MiB.');
    const res = await api('project/open', {method:'POST', body:file});
    warning = JSON.parse(res.headers.get('X-Vinyl-Info')).warning;
    data = await res.json();
  } else {
    try {
      data = JSON.parse(new TextDecoder('utf-8', {fatal:true}).decode(await file.arrayBuffer()));
    } catch {
      throw Error('Expected a Vinyl Studio project. Check that the download finished.');
    }
  }
  const design = await openDesign(data, cars, loadImage);
  if (zip) {
    const saved = readExtras(new Uint8Array(await file.arrayBuffer()), design.layers.length);
    design.layers = applyExtras(design.layers, saved, families);
  }
  return {design, format:zip?'vinyl':'vinyl-linux', warning};
}

export async function writeProject(doc, api, ask, extra = []) {
  const json = new Blob([JSON.stringify(doc)], {type:'application/json'});
  if (json.size > 25 * MiB) throw Error('Project data exceeds 25 MiB. Reduce image sizes before saving.');
  const res = await api('project/save', {method:'POST', body:json});
  let {warning,rasterized} = JSON.parse(res.headers.get('X-Vinyl-Info'));
  if ((rasterized || doc.id || doc.layers.some(l=>l.src?.startsWith('data:image/webp;'))) &&
      !ask([warning,doc.id?'This file will be detached from your local game library.':'',
        'Save .vinyl?'].filter(Boolean).join('\n'))) return null;
  let blob = await res.blob();
  if (extra.some(Boolean)) blob = new Blob([writeExtras(new Uint8Array(await blob.arrayBuffer()), extra)]);
  if (extra.some(e => e?.blend)) warning = ['Blend modes show as Normal in the Windows editor.', warning].filter(Boolean).join(' ');
  return {blob, format:'vinyl', warning};
}
