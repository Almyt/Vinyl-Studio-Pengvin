// Adapted from drdredd007's Artwork.cs. Font data stays in browser memory.
export const fonts = ['Segoe UI Black', 'Arial Black', 'Bahnschrift', 'Impact', 'Georgia'];
const faces = new Map(),
  cache = new Map();
const key = (id, italic) => 'Vinyl' + id + (italic ? 'I' : 'N');

// Check identity and glyph coverage rather than accepting a browser fallback.
// Only single-face SFNT files with Unicode cmap 4/12 are accepted.
export function inspectFace(buffer) {
  if (buffer.byteLength < 12) throw Error('Incomplete font file. Choose a TTF or OTF face.');
  const view = new DataView(buffer),
    u = i => view.getUint16(i),
    d = i => view.getUint32(i);
  const tables = new Map();
  if (![0x10000, 0x4f54544f].includes(d(0)) || u(4) > 256) throw Error('Choose a single TTF or OTF face');
  for (let i = 12; i < 12 + 16 * u(4); i += 16) tables.set(d(i), d(i + 8));
  const name = tables.get(0x6e616d65),
    cmap = tables.get(0x636d6170),
    os = tables.get(0x4f532f32);
  if (!name || !cmap || !os || u(name + 2) > 1024 || u(cmap + 2) > 64) throw Error('Missing font tables');
  const names = new Set();
  for (let i = name + 6; i < name + 6 + 12 * u(name + 2); i += 12) {
    if (![0, 3].includes(u(i)) || ![1, 4, 16].includes(u(i + 6))) continue;
    const offset = name + u(name + 4) + u(i + 10);
    names.add(new TextDecoder('utf-16be').decode(new Uint8Array(buffer, offset, u(i + 8))));
  }
  const id = fonts.findIndex(n => names.has(n));
  if (id < 0) throw Error('Choose one of the five Windows editor fonts');
  if (id !== 3 && u(os + 6) !== 5) throw Error('Choose the normal-width '+fonts[id]+' face');
  const italic = !!(u(os + 62) & 1),
    variable = tables.has(0x66766172);
  if ((id === 4 || id === 0 || id === 1 || id === 2 && !variable) && u(os + 4) < 700) throw Error('Choose the bold face');
  const maps = [];
  for (let i = cmap + 4; i < cmap + 4 + 8 * u(cmap + 2); i += 8) {
    if (!(u(i) === 0 || u(i) === 3 && [1, 10].includes(u(i + 2)))) continue;
    const start = cmap + d(i + 4),
      format = u(start);
    if (format === 12 || format === 4) maps.push(start);
  }
  function covers(char) {
    const cp = char.codePointAt(0);
    return maps.some(start => {
      const full = u(start) === 12,
        count = full ? d(start + 12) : u(start + 6) / 2;
      let a = 0,
        b = count;
      while (a < b) {
        const mid = Math.floor((a + b) / 2);
        if ((full ? d(start + 20 + 12 * mid) : u(start + 14 + 2 * mid)) < cp) a = mid + 1;else b = mid;
      }
      if (a === count) return false;
      if (full) {
        const pos = start + 16 + 12 * a;
        return cp >= d(pos) && d(pos + 8) + cp - d(pos) > 0;
      }
      const pos = start + 16 + count * 2 + 2 * a,
        first = u(pos);
      if (cp < first) return false;
      const delta = u(pos + count * 2),
        offset = pos + count * 4;
      if (!u(offset)) return (cp + delta & 65535) !== 0;
      const glyph = u(offset + u(offset) + 2 * (cp - first));
      return glyph !== 0 && (glyph + delta & 65535) !== 0;
    });
  }
  return {
    id,
    italic,
    variable,
    covers
  };
}
export async function register(file) {
  if (file.size > 16 * 1024 * 1024) throw Error('Font too large');
  const data = await file.arrayBuffer();
  let info;
  try {
    info = inspectFace(data);
  } catch (e) {
    if (e instanceof RangeError) throw Error('Truncated font tables. Choose a complete TTF or OTF face.');
    throw e;
  }
  const family = key(info.id, info.italic);
  const face = await new FontFace(family, data, {
    weight: info.variable ? '100 900' : '700'
  }).load();
  if (faces.has(family)) document.fonts.delete(faces.get(family).face);
  document.fonts.add(face);
  faces.set(family, {
    ...info,
    face
  });
  cache.clear();
  return fonts[info.id] + (info.italic ? ' Italic' : '');
}
export function fontIssue(l) {
  if(l?.type!=='text'||l.font===undefined||l.mask||!l.text.trim())return '';
  const face=faces.get(key(l.font,l.italic))||faces.get(key(l.font,false));
  const trueItalic=l.italic && [0,4].includes(l.font);
  const name=fonts[l.font]+(l.font===4?' Bold':'')+(trueItalic?' Italic':'');
  if(!face || trueItalic&&!face.italic)
    return 'Missing font · '+name+'. Download a licensed copy and choose Load font files, or choose another typeface.';
  return '';
}
export function familyCSS(name) {
  return name ? JSON.stringify(name)+', sans-serif' : 'sans-serif';
}
export function sprite(l) {
  if (l._mask) return l._mask;
  const id = JSON.stringify([l.text, l.font, l.family, l.italic]);
  if (cache.has(id)) return cache.get(id);
  const c = document.createElement('canvas'),
    x = c.getContext('2d');
  if (l.font === undefined) {
    const font = (l.italic?'italic ':'')+'bold 160px '+familyCSS(l.family);
    x.font = font;
    const m=x.measureText(l.text || ' ');
    const left=Math.max(0,m.actualBoundingBoxLeft);
    const width=Math.ceil(left+Math.max(m.width,m.actualBoundingBoxRight)+20);
    const scale=Math.min(1,4096/width);
    c.width = Math.ceil(width*scale);
    c.height = Math.ceil(200*scale);
    x.scale(scale,scale);
    x.font = font;
    x.textBaseline = 'middle';
    x.fillStyle = '#fff';
    x.fillText(l.text || ' ', 10+left, 100);
  } else if (!l.text.trim()) {
    c.width = c.height = 1;
  } else {
    const face = faces.get(key(l.font, l.italic)) || faces.get(key(l.font, false));
    const missing = fontIssue(l);
    if (missing) throw Error(missing);
    if (/[\r\n]/.test(l.text)) throw Error('Multiple lines need a Windows text mask.');
    const missingChar = [...l.text].find(char=>!face.covers(char));
    if (missingChar) {
      const code=missingChar.codePointAt(0).toString(16).padStart(4,'0').toUpperCase();
      throw Error(fonts[l.font]+' lacks U+'+code+'. Load the matching face or a Windows text mask.');
    }
    const font = '700 110px ' + face.face.family;
    // WPF scales the ink box, never the advance width or padded line height.
    x.font = font;
    x.direction = 'ltr';
    c.lang = 'ru-RU';
    const m = x.measureText(l.text),
      left = m.actualBoundingBoxLeft,
      top = m.actualBoundingBoxAscent;
    const width = left + m.actualBoundingBoxRight,
      height = top + m.actualBoundingBoxDescent;
    if (!(width > 0 && height > 0)) throw Error('Empty text outline');
    const skew = l.italic && !face.italic ? .21256 : 0;
    const w = width + skew * height,
      scale = Math.min(1800 / w, 520 / height);
    c.width = Math.max(2, Math.ceil(w * scale));
    c.height = Math.max(2, Math.ceil(height * scale));
    x.font = font;
    x.direction = 'ltr';
    x.fillStyle = '#fff';
    x.scale(scale, scale);
    x.translate(left + skew * m.actualBoundingBoxDescent, top);
    x.transform(1, 0, -skew, 1, 0, 0);
    x.fillText(l.text, 0, 0);
  }
  if (cache.size >= 12) cache.delete(cache.keys().next().value);
  cache.set(id, c);
  return c;
}

// Local Font Access requires a user gesture and permission. Never read or
// upload unrelated fonts. The file picker works in browsers without this API.
export async function installedFaces(layers, query) {
  const wanted = new Set(layers.filter(l=>l.type==='text' && l.font!==undefined && !l.mask)
    .map(l=>fonts[l.font]));
  if (!wanted.size) throw Error('Select a Windows typeface first.');
  const result=[];
  let local;
  try {
    local = await query();
  } catch {
    throw Error('Local font access unavailable. Use Load font files to choose a matching TTF or OTF.');
  }
  for (const face of local) {
    if (![...wanted].some(n=>face.family===n || face.fullName===n || face.fullName?.startsWith(n+' '))) continue;
    // Local Font Access can enumerate several weights and widths per family.
    // Avoid loading a condensed variant over the requested normal width.
    if (/condensed|narrow|expanded|extended/i.test(face.fullName)) continue;
    if (result.length>=10) break;
    try {
      result.push(await register(await face.blob()));
    } catch {
      // Reject unrelated weights or unsupported formats, never guess a family.
    }
  }
  if (!result.length) throw Error('No matching bold faces found. Choose the exact font files or use a text mask.');
  return result.join(', ');
}

// Only store the user's rendered words. No typeface programs enter the file.
export function captureLettering(layer){
  if(layer.type!=='text'||layer.font===undefined||!layer.text.trim()||layer.mask)
    throw Error('Choose a Windows text layer without saved lettering.');
  const ink=sprite(layer);
  const mask=ink.toDataURL('image/png');
  if(!mask.startsWith('data:image/png;base64,') || ink.width>4096 || ink.height>520)
    throw Error('Could not capture lettering within project limits.');
  return {mask,_mask:ink};
}
