// Layer pixels beyond the shared format: eraser, text effects and blend modes.
import { sprite, fontIssue } from './text.js';
import { fillCanvas, validFill } from './gradient.js';
export const blends = ['Normal', 'Darken', 'Multiply', 'Color Burn', 'Linear Burn', 'Lighten', 'Screen', 'Color Dodge',
  'Linear Dodge (Add)', 'Overlay', 'Soft Light', 'Hard Light', 'Vivid Light', 'Linear Light', 'Pin Light',
  'Difference', 'Exclusion', 'Subtract', 'Divide', 'Hue', 'Saturation', 'Color', 'Luminosity'];
export const blendGroups = [1, 5, 9, 15, 19];
// Every effect: title, defaults, color fields and sliders. Lengths are in
// thousandths of the vehicle height, so resizing a layer keeps its outline.
const num = (key, label, min, max) => [key, label, min, max];
export const effects = {
  fill: ['Fill opacity', {opacity: 0}, [], [num('opacity', 'Fill', 0, 100)]],
  stroke: ['Stroke', {color: '#10141a', size: 10, opacity: 100}, ['color'], [num('size', 'Size', 1, 60), num('opacity', 'Opacity', 0, 100)]],
  shadow: ['Drop shadow', {color: '#000000', opacity: 70, angle: 120, distance: 14, blur: 12}, ['color'],
    [num('opacity', 'Opacity', 0, 100), num('angle', 'Angle', -180, 180), num('distance', 'Distance', 0, 100), num('blur', 'Blur', 0, 100)]],
  inner: ['Inner shadow', {color: '#000000', opacity: 70, angle: 120, distance: 10, blur: 12}, ['color'],
    [num('opacity', 'Opacity', 0, 100), num('angle', 'Angle', -180, 180), num('distance', 'Distance', 0, 100), num('blur', 'Blur', 0, 100)]],
  glow: ['Outer glow', {color: '#ffd23f', opacity: 85, blur: 30}, ['color'], [num('opacity', 'Opacity', 0, 100), num('blur', 'Size', 1, 100)]],
  inglow: ['Inner glow', {color: '#fff3b0', opacity: 80, blur: 20}, ['color'], [num('opacity', 'Opacity', 0, 100), num('blur', 'Size', 1, 100)]],
  bevel: ['Bevel & emboss', {color: '#ffffff', color2: '#000000', opacity: 65, angle: 120, distance: 8, blur: 8}, ['color', 'color2'],
    [num('opacity', 'Depth', 0, 100), num('angle', 'Angle', -180, 180), num('distance', 'Size', 1, 60), num('blur', 'Soften', 0, 60)]],
  overlay: ['Color overlay', {color: '#c22a35', opacity: 100}, ['color'], [num('opacity', 'Opacity', 0, 100)]],
  gradient: ['Gradient overlay', {color: '#ff5929', color2: '#6b4ce6', opacity: 100, angle: 0}, ['color', 'color2'],
    [num('opacity', 'Opacity', 0, 100), num('angle', 'Angle', -180, 180)]]
};
const canvas = (w, h) => {
  const c = document.createElement('canvas');
  c.width = Math.max(1, Math.round(w));
  c.height = Math.max(1, Math.round(h));
  return c;
};
const resized = new WeakMap();
export function imageSprite(image) {
  if (!image || Math.max(image.width, image.height) <= 2048) return image;
  if (!resized.has(image)) {
    const scale = 2048 / Math.max(image.width, image.height);
    const c = canvas(image.width * scale, image.height * scale);
    const ctx = c.getContext('2d');
    ctx.imageSmoothingQuality = 'high';
    ctx.drawImage(image, 0, 0, c.width, c.height);
    resized.set(image, c);
  }
  return resized.get(image);
}
// ---- Eraser. Strokes stay a list, so undo only drops the last one.
const erased = new Map();
function stamp(ctx, c, d, hard) {
  ctx.save();
  ctx.globalCompositeOperation = 'destination-out';
  ctx.translate(d.x * c.width, d.y * c.height);
  ctx.scale(Math.max(.5, d.rx * c.width), Math.max(.5, d.ry * c.height));
  const g = ctx.createRadialGradient(0, 0, 0, 0, 0, 1), core = Math.min(.98, hard / 100);
  g.addColorStop(0, '#000');
  g.addColorStop(core, '#000');
  // A smooth falloff avoids the visible rim of a linear gradient.
  for (const t of [.25, .5, .75]) g.addColorStop(core + (1 - core) * t, `rgba(0,0,0,${(1 + Math.cos(Math.PI * t)) / 2})`);
  g.addColorStop(1, 'rgba(0,0,0,0)');
  ctx.fillStyle = g;
  ctx.fillRect(-1, -1, 2, 2);
  ctx.restore();
}
// A painted or erased area from the 3D brush, stored as coverage per texel.
function applyPatch(ctx, {x, y, w, h, cover, color}) {
  const area = ctx.getImageData(x, y, w, h), px = area.data, ink = color && [1, 3, 5].map(i => parseInt(color.slice(i, i + 2), 16));
  for (let i = 0, k = 0; i < cover.length; i++, k += 4) {
    const a = cover[i] / 255;
    if (!a) continue;
    const under = px[k + 3] / 255 * (1 - a);
    if (ink) {
      const sum = a + under;
      for (let j = 0; j < 3; j++) px[k + j] = (ink[j] * a + px[k + j] * under) / sum;
      px[k + 3] = 255 * sum;
    } else px[k + 3] = 255 * under;
  }
  ctx.putImageData(area, x, y);
}
const units = s => s.patch ? 1 : s.dabs.length;
// Brush coverage lines up with the atlas only while the layer covers all of it.
export const coversAtlas = l => l?.type === 'image' && l.plane === 'atlas' && l.x === 50 && l.y === 50 && l.w === 100 &&
  l.h === 100 && !l.angle && !l.flip;
function erasedImage(l) {
  let hit = erased.get(l.erase);
  if (!hit || hit.base !== l._image) {
    const base = imageSprite(l._image), full = l.erase.some(s => s.patch);
    const c = canvas(full ? 2048 : base.width, full ? 2048 : base.height);
    const before = [...erased.entries()].find(([k, v]) => v.base === l._image && k.length === l.erase.length - 1 &&
      k.every((s, i) => s === l.erase[i]) && v.done === k.reduce((n, s) => n + units(s), 0));
    c.getContext('2d').drawImage(before ? before[1].canvas : base, 0, 0, c.width, c.height);
    hit = {base: l._image, canvas: c, done: before ? before[1].done : 0};
    erased.set(l.erase, hit);
    while (erased.size > 4) erased.delete(erased.keys().next().value);
  }
  let i = 0;
  const ctx = hit.canvas.getContext('2d');
  for (const s of l.erase) {
    if (s.patch) { if (i++ >= hit.done) applyPatch(ctx, s.patch); }
    else for (const d of s.dabs) if (i++ >= hit.done) stamp(ctx, hit.canvas, d, s.hard);
  }
  hit.done = i;
  return hit.canvas;
}
// ---- Layer effects, drawn from the layer's own alpha.
const styled = new Map();
export const hasEffects = l => l.plane !== 'atlas' && !!l.fx && Object.keys(l.fx).length > 0;
function tint(source, color) {
  const c = canvas(source.width, source.height), x = c.getContext('2d');
  x.drawImage(source, 0, 0);
  x.globalCompositeOperation = 'source-in';
  x.fillStyle = color;
  x.fillRect(0, 0, c.width, c.height);
  return c;
}
// The same outlines as the shape tests in the bake shader.
function drawShape(x, type) {
  x.beginPath();
  if (type === 'oval' || type === 'ring') {
    x.arc(0, 0, .5, 0, 7);
    if (type === 'ring') { x.closePath(); x.moveTo(.40125, 0); x.arc(0, 0, .40125, 0, 7); }
  } else if (type === 'chevron') [[-.495, -.5], [-.125, -.5], [.495, 0], [-.125, .5], [-.495, .5], [.125, 0]].forEach(p => x.lineTo(...p));
  else if (type === 'star') for (let i = 0; i < 10; i++) {
    const r = i % 2 ? .19098 : .5, t = Math.PI * i / 5;
    x.lineTo(r * Math.sin(t), -r * Math.cos(t));
  } else x.rect(-.5, -.5, 1, 1);
  x.fill('evenodd');
}
function plainArt(l, w, h, pad = 0) {
  const c = canvas(w + 2 * pad, h + 2 * pad), x = c.getContext('2d');
  x.imageSmoothingQuality = 'high';
  if (l.type === 'image') x.drawImage(l.erase?.length ? erasedImage(l) : imageSprite(l._image), pad, pad, w, h);
  else if (l.type === 'text') x.drawImage(l.fill ? sprite(l) : tint(sprite(l), l.color), pad, pad, w, h);
  else {
    x.translate(pad + w / 2, pad + h / 2);
    x.scale(w, h);
    x.fillStyle = l.color;
    drawShape(x, l.type);
  }
  if (l.fill && l.type !== 'image') fillCanvas(c, l.fill, pad, w, h);
  return c;
}
const extents = (plane, [x, y, z]) => plane === 'top' ? [x, y] : ['front', 'rear'].includes(plane) ? [x, z] : plane === 'atlas' ? [1, 1] : [y, z];
const alphaHex = v => Math.round(v * 2.55).toString(16).padStart(2, '0');
// Photoshop's angle points at the light. The shadow falls opposite.
const away = (angle, length) => [-Math.cos(angle * Math.PI / 180) * length, Math.sin(angle * Math.PI / 180) * length];
function dropped(art, color, opacity, [dx, dy], blur) {
  const c = canvas(art.width, art.height), x = c.getContext('2d'), far = art.width * 2;
  // Draw the source outside the canvas so only its shadow lands inside.
  x.shadowColor = color + alphaHex(opacity);
  x.shadowBlur = blur;
  x.shadowOffsetX = far + dx;
  x.shadowOffsetY = dy;
  x.drawImage(art, -far, 0);
  return c;
}
function inside(art, color, opacity, shift, blur) {
  const hole = canvas(art.width, art.height), h = hole.getContext('2d');
  h.fillRect(0, 0, hole.width, hole.height);
  h.globalCompositeOperation = 'destination-out';
  h.drawImage(art, 0, 0);
  // The far edges need surroundings, or the blur fades at the canvas border.
  const c = dropped(hole, color, opacity, shift, blur), x = c.getContext('2d');
  x.globalCompositeOperation = 'destination-in';
  x.drawImage(art, 0, 0);
  return c;
}
function styledLayer(l, size) {
  const glyphs = l.type === 'text' ? sprite(l) : l._image, [U, V] = extents(l.plane, size);
  const ww = l.w / 100 * U, hh = l.h / 100 * V, fx = l.fx;
  const id = JSON.stringify([l.type, l.text, l.font, l.family, l.italic, l.color, l.fill, fx, +ww.toFixed(5), +hh.toFixed(5), l.erase?.length]);
  let hit = styled.get(id);
  if (hit && hit.glyphs === glyphs && hit.erase === l.erase) return hit;
  const density = 1200 / Math.max(ww, hh), w = Math.max(4, ww * density), h = Math.max(4, hh * density);
  const k = density * size[2] / 1000, line = (fx.stroke?.size || 0) * k;
  const reach = Math.max(0, fx.shadow ? (fx.shadow.distance + fx.shadow.blur) * k : 0, fx.glow ? fx.glow.blur * k * 1.2 : 0);
  const pad = Math.min(1200, Math.ceil(line + reach + 3));
  const art = plainArt(l, w, h, pad), body = canvas(art.width, art.height), b = body.getContext('2d');
  const clear = fx.fill ? fx.fill.opacity / 100 : 1;
  b.globalAlpha = clear;
  b.drawImage(art, 0, 0);
  b.globalAlpha = 1;
  const cover = (image, opacity = 100) => { b.globalAlpha = opacity / 100; b.drawImage(image, 0, 0); b.globalAlpha = 1; };
  if (fx.gradient) {
    const {color, color2, opacity, angle} = fx.gradient, t = angle * Math.PI / 180;
    const half = (Math.abs(Math.cos(t)) * w + Math.abs(Math.sin(t)) * h) / 2, cx = pad + w / 2, cy = pad + h / 2;
    const c = canvas(art.width, art.height), x = c.getContext('2d');
    const g = x.createLinearGradient(cx - Math.cos(t) * half, cy + Math.sin(t) * half, cx + Math.cos(t) * half, cy - Math.sin(t) * half);
    g.addColorStop(0, color);
    g.addColorStop(1, color2);
    x.drawImage(art, 0, 0);
    x.globalCompositeOperation = 'source-in';
    x.fillStyle = g;
    x.fillRect(0, 0, c.width, c.height);
    cover(c, opacity);
  }
  if (fx.overlay) cover(tint(art, fx.overlay.color), fx.overlay.opacity);
  if (fx.inglow) cover(inside(art, fx.inglow.color, fx.inglow.opacity, [0, 0], fx.inglow.blur * k));
  if (fx.inner) cover(inside(art, fx.inner.color, fx.inner.opacity, away(fx.inner.angle, fx.inner.distance * k), fx.inner.blur * k));
  if (fx.bevel) {
    const {color, color2, opacity, angle, distance, blur} = fx.bevel;
    cover(inside(art, color2, opacity, away(angle + 180, distance * k), blur * k));
    cover(inside(art, color, opacity, away(angle, distance * k), blur * k));
  }
  let solid = art, ring = null;
  if (fx.stroke) {
    const ink = tint(art, fx.stroke.color);
    solid = canvas(art.width, art.height);
    const x = solid.getContext('2d');
    for (let r = line; r > 0; r -= Math.max(2, line / 5)) {
      const steps = Math.max(16, Math.min(56, Math.ceil(r * 3)));
      for (let i = 0; i < steps; i++) x.drawImage(ink, r * Math.cos(2 * Math.PI * i / steps), r * Math.sin(2 * Math.PI * i / steps));
    }
    x.drawImage(ink, 0, 0);
    ring = solid;
    if (clear < 1) {
      ring = canvas(art.width, art.height);
      const y = ring.getContext('2d');
      y.drawImage(solid, 0, 0);
      y.globalCompositeOperation = 'destination-out';
      y.drawImage(art, 0, 0);
    }
  }
  const source = canvas(art.width, art.height), o = source.getContext('2d');
  if (fx.shadow) o.drawImage(dropped(solid, fx.shadow.color, fx.shadow.opacity, away(fx.shadow.angle, fx.shadow.distance * k), fx.shadow.blur * k), 0, 0);
  if (fx.glow) for (let i = 0; i < 2; i++) o.drawImage(dropped(solid, fx.glow.color, fx.glow.opacity, [0, 0], fx.glow.blur * k), 0, 0);
  if (clear < 1 && (fx.shadow || fx.glow)) {
    // See-through artwork must not reveal its own shadow.
    o.globalCompositeOperation = 'destination-out';
    o.drawImage(art, 0, 0);
    o.globalCompositeOperation = 'source-over';
  }
  if (ring) { o.globalAlpha = fx.stroke.opacity / 100; o.drawImage(ring, 0, 0); o.globalAlpha = 1; }
  o.drawImage(body, 0, 0);
  hit = {glyphs, erase: l.erase, source, sx: source.width / w, sy: source.height / h};
  if (styled.size >= 12) styled.delete(styled.keys().next().value);
  styled.set(id, hit);
  return hit;
}
// What to upload for a layer. Tinted sources carry only alpha. Plain shapes
// are drawn by the shader and need no upload.
export function visual(l, size) {
  if (size && hasEffects(l)) return styledLayer(l, size);
  if (l.type === 'image') return {source: l.erase?.length ? erasedImage(l) : imageSprite(l._image), sx: 1, sy: 1};
  return {source: l.type === 'text' ? sprite(l) : null, tinted: true, sx: 1, sy: 1};
}
const limit = v => Math.max(.1, Math.min(500, v));
const plain = ({erase, fx, fill, cover, font, family, italic, mask, _mask, paint, ...l}) => l;
const picture = l => l.type === 'image' || l.type === 'text';
// `bake` draws a layer on the vehicle's own UV map, where a canvas cannot.
export function rasterize(l, size, bake) {
  if (l.type === 'image' && !hasEffects(l)) return l;
  if (l.plane === 'atlas' && l.fill) {
    const c = bake(l);
    return {...plain(l), type: 'image', _image: c, src: c.toDataURL('image/png'), x: 50, y: 50, w: 100, h: 100, angle: 0, flip: false, readable: false};
  }
  let c, sx = 1, sy = 1;
  if (hasEffects(l)) ({source: c, sx, sy} = styledLayer(l, size));
  else if (l.type === 'text') c = plainArt(l, sprite(l).width, sprite(l).height);
  else {
    const [U, V] = extents(l.plane, size), aspect = l.w * U / (l.h * V);
    c = plainArt(l, Math.max(48, aspect > 1 ? 1024 : 1024 * aspect), Math.max(48, aspect > 1 ? 1024 / aspect : 1024));
  }
  // Only pictures and text are mirrored for reading. Shapes never were.
  return {...plain(l), type: 'image', _image: c, src: c.toDataURL('image/png'), w: limit(l.w * sx), h: limit(l.h * sy),
    readable: picture(l) && l.readable};
}
// ---- Saving. Other programs get finished pictures; extras restore editing here.
const hex = v => typeof v === 'string' && /^#[0-9a-f]{6}$/i.test(v);
const baked = l => l.type === 'image' && l.erase?.length ? {...plain(l), src: erasedImage(l).toDataURL('image/png')} : plain(l);
// Shapes that wrap over edges match the "Across body" projection elsewhere.
const across = (row, l) => l.cover && row.plane === 'sides' && !(row.readable && picture(row)) ? {...row, plane: 'wrap'} : row;
export function portable(layers, size, bake) {
  const rows = [], extra = [];
  for (const l of layers) {
    const e = {};
    if (l.locked) e.lock = 1;
    if (l.blend) e.blend = l.blend;
    if (l.paint) e.paint = 1;
    if (l.cover) e.cover = 1;
    const fill = l.type !== 'image' && l.fill;
    if (!hasEffects(l) && !fill) {
      rows.push(across(l.type === 'image' ? baked(l) : (({erase, fx, fill, cover, ...rest}) => rest)(l), l));
      // Effects wait unused while a layer sits on the UV atlas.
      extra.push(Object.keys(e).length ? e : null);
      continue;
    }
    e.effects = {type: l.type, w: l.w, h: l.h, readable: l.readable, ...(hasEffects(l) ? {fx: l.fx} : {}), ...(fill ? {fill} : {}),
      ...(l.plane === 'atlas' ? {x: l.x, y: l.y, angle: l.angle, flip: l.flip} : {}),
      ...(l.type !== 'text' ? {} : {italic: !!l.italic, ...(l.font === undefined ? {family: l.family || ''} : {font: l.font})})};
    rows.push(across(rasterize(l, size, bake), l));
    extra.push(e);
    if (l.type === 'image') {
      // Keep the untouched picture as a hidden layer, so effects stay editable.
      rows.push({...baked(l), visible: false, name: (l.name + ' (original)').slice(0, 80)});
      extra.push({original: 1});
    }
  }
  if (rows.length > 80) throw Error('Pictures with effects need two layers in the file, and this project would pass 80. Remove a layer first.');
  return {rows, extra};
}
// Values come from a file. Ignore anything unexpected and keep the picture.
function validEffects(fx) {
  if (!fx || typeof fx !== 'object' || !Object.keys(fx).length) return null;
  const out = {};
  for (const [kind, value] of Object.entries(fx)) {
    if (!Object.hasOwn(effects, kind) || !value || typeof value !== 'object') return null;
    const [, , colors, ranges] = effects[kind];
    if (!colors.every(k => hex(value[k])) || !ranges.every(([k,, min, max]) => Number.isFinite(value[k]) && value[k] >= min && value[k] <= max)) return null;
    out[kind] = Object.fromEntries([...colors, ...ranges.map(r => r[0])].map(k => [k, value[k]]));
  }
  return out;
}
export function applyExtras(layers, saved, families) {
  const out = [];
  for (let i = 0; i < layers.length; i++) {
    const e = saved[i];
    let l = layers[i];
    if (!e || typeof e !== 'object') { out.push(l); continue; }
    const s = l.type === 'image' && e.effects, atlas = l.plane === 'atlas';
    const fx = s && !atlas && validEffects(s.fx), fill = s && validFill(s.fill), within = (v, a, b) => Number.isFinite(v) && v >= a && v <= b;
    const place = atlas ? {x: s?.x, y: s?.y, angle: s?.angle, flip: s?.flip} : {};
    if ((fx || fill) && (fx || !s.fx) && (fill || !s.fill) && within(s.w, .1, 500) && within(s.h, .1, 500) && typeof s.readable === 'boolean' &&
        (!atlas || within(s.x, -200, 300) && within(s.y, -200, 300) && within(s.angle, -360, 360) && typeof s.flip === 'boolean')) {
      const {src, _image, ...rest} = l;
      const base = {...rest, ...place, type: s.type, w: s.w, h: s.h, readable: s.readable, ...(fx ? {fx} : {}), ...(fill && s.type !== 'image' ? {fill} : {})};
      if (s.type === 'text' && typeof s.italic === 'boolean') {
        const known = s.family === undefined ? Number.isInteger(s.font) && s.font >= 0 && s.font <= 4
          : typeof s.family === 'string' && (!s.family || families.includes(s.family));
        const text = {...base, italic: s.italic, ...(s.family === undefined ? {font: s.font} : {family: s.family})};
        if (known && !fontIssue(text)) l = text;
      } else if (['rect', 'oval', 'slash', 'chevron', 'star', 'ring'].includes(s.type)) l = base;
      else if (s.type === 'image' && saved[i + 1]?.original && layers[i + 1]?.type === 'image') {
        l = {...base, src: layers[i + 1].src, _image: layers[i + 1]._image};
        i++;
      }
    }
    if (e.cover) { l.cover = true; if (l.plane === 'wrap') l.plane = 'sides'; }
    if (e.lock) l.locked = true;
    if (e.paint && l.type === 'image') l.paint = true;
    if (Number.isInteger(e.blend) && e.blend > 0 && e.blend < blends.length) l.blend = e.blend;
    out.push(l);
  }
  return out;
}
// ---- Where a surface point lands inside a layer, matching the bake shader.
export function layerPoint(l, hit, size) {
  const [X, Y, Z] = hit.point || [0, 0, 0], [nx, ny, nz] = hit.normal || [0, 0, 0];
  let q, d = 1, mirror = false;
  if (l.plane === 'sides') { q = [Y, 1 - Z]; d = Math.abs(nx); mirror = X < .5 && l.readable && (l.type === 'image' || l.type === 'text'); }
  else if (l.plane === 'left') { q = [1 - Y, 1 - Z]; d = -nx; }
  else if (l.plane === 'right') { q = [Y, 1 - Z]; d = nx; }
  else if (l.plane === 'top') { q = [X, 1 - Y]; d = nz; }
  else if (l.plane === 'front') { q = [1 - X, 1 - Z]; d = ny; }
  else if (l.plane === 'rear') { q = [X, 1 - Z]; d = -ny; }
  else if (l.plane === 'wrap') q = [Y, 1 - Z];
  else q = hit.uv;
  if (l.cover) d = l.plane === 'sides' ? 1 : l.plane === 'left' ? +(X <= .5) : l.plane === 'right' ? +(X >= .5) : d;
  if (!q || d < .095) return null;
  const [x, y, z] = size;
  const across = l.plane === 'atlas' ? 1 : ['front', 'rear', 'top'].includes(l.plane) ? x : y;
  const down = l.plane === 'atlas' ? 1 : l.plane === 'top' ? y : z;
  const u = (q[0] - l.x / 100) * across, v = (q[1] - l.y / 100) * down;
  const t = l.angle * Math.PI / 180, w = l.w / 100 * across, h = l.h / 100 * down;
  let a = (u * Math.cos(t) + v * Math.sin(t)) / w;
  if (l.flip !== mirror) a = -a;
  return {x: a + .5, y: (v * Math.cos(t) - u * Math.sin(t)) / h + .5, w, h};
}
