// Gradient fills. A stop is [position 0-100, '#rrggbb', opacity 0-100].
export const maxStops = 64;
const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
const parts = hex => [1, 3, 5].map(i => parseInt(hex.slice(i, i + 2), 16));
export function colorAt(stops, at) {
  let i = stops.findIndex(s => s[0] >= at);
  if (i < 0) i = stops.length;
  const a = stops[Math.max(0, i - 1)], b = stops[Math.min(stops.length - 1, i)], gap = b[0] - a[0];
  const t = gap > 0 ? clamp((at - a[0]) / gap, 0, 1) : 1, x = parts(a[1]), y = parts(b[1]);
  return [...x.map((v, k) => v + (y[k] - v) * t), a[2] + (b[2] - a[2]) * t];
}
const toHex = c => '#' + c.slice(0, 3).map(v => Math.round(v).toString(16).padStart(2, '0')).join('');
export function rampPixels(stops, size = 1024) {
  const p = new Uint8Array(size * 4);
  for (let i = 0; i < size; i++) {
    const c = colorAt(stops, 100 * i / (size - 1));
    p.set([c[0], c[1], c[2], c[3] * 2.55].map(Math.round), i * 4);
  }
  return p;
}
const css = ([at, hex, opacity]) => hex + Math.round(opacity * 2.55).toString(16).padStart(2, '0') + ' ' + at + '%';
export const cssFill = ({kind, angle, stops}) => kind === 'radial' ? 'radial-gradient(' + stops.map(css) + ')'
  : 'linear-gradient(' + (90 - angle) + 'deg,' + stops.map(css) + ')';
// Recolor the artwork already on a canvas. Must match the bake shader.
export function fillCanvas(c, fill, pad, w, h) {
  const x = c.getContext('2d');
  x.setTransform(1, 0, 0, 1, pad + w / 2, pad + h / 2);
  x.globalCompositeOperation = 'source-in';
  let g;
  if (fill.kind === 'radial') {
    x.scale(w / 2, h / 2);
    g = x.createRadialGradient(0, 0, 0, 0, 0, 1);
  } else {
    const t = fill.angle * Math.PI / 180, half = (Math.abs(Math.cos(t)) * w + Math.abs(Math.sin(t)) * h) / 2;
    g = x.createLinearGradient(-Math.cos(t) * half, Math.sin(t) * half, Math.cos(t) * half, -Math.sin(t) * half);
  }
  for (const [at, hex, opacity] of fill.stops) g.addColorStop(at / 100, hex + Math.round(opacity * 2.55).toString(16).padStart(2, '0'));
  x.fillStyle = g;
  x.fillRect(-9999, -9999, 19998, 19998);
  x.setTransform(1, 0, 0, 1, 0, 0);
  x.globalCompositeOperation = 'source-over';
  return c;
}
export function validFill(f) {
  const range = (v, a, b) => Number.isFinite(v) && v >= a && v <= b;
  if (!f || typeof f !== 'object' || !['linear', 'radial'].includes(f.kind) || !range(f.angle, -180, 180)) return null;
  if (!Array.isArray(f.stops) || f.stops.length < 2 || f.stops.length > maxStops) return null;
  if (!f.stops.every((s, i) => Array.isArray(s) && s.length === 3 && range(s[0], i ? f.stops[i - 1][0] : 0, 100) &&
    typeof s[1] === 'string' && /^#[0-9a-f]{6}$/i.test(s[1]) && range(s[2], 0, 100))) return null;
  return {kind: f.kind, angle: f.angle, stops: f.stops.map(s => [...s])};
}
// `get` returns the fill being edited, `put` stores a changed copy.
export function installGradient($, {get, begin, put, end, select, say}) {
  let at = 0, moving = false;
  const stops = () => get().stops;
  function draw() {
    const fill = get();
    if (!fill) return;
    at = clamp(at, 0, fill.stops.length - 1);
    $('rampColor').style.background = 'linear-gradient(90deg,' + fill.stops.map(css) + ')';
    while ($('stops').children.length > fill.stops.length) $('stops').lastChild.remove();
    while ($('stops').children.length < fill.stops.length) $('stops').append(document.createElement('button'));
    fill.stops.forEach(([pos, hex], i) => {
      const b = $('stops').children[i];
      b.style.left = pos + '%';
      b.style.background = hex;
      b.setAttribute('aria-label', 'Color ' + (i + 1) + ' at ' + Math.round(pos) + '%');
      b.setAttribute('aria-pressed', String(i === at));
    });
    $('stopRemove').disabled = fill.stops.length < 3;
    $('fillAngle').parentElement.hidden = fill.kind !== 'linear';
    for (const [id, value, min, max, unit] of [['fillAngle', fill.angle, -180, 180, '°'], ['stopAt', fill.stops[at][0], 0, 100, '%'], ['stopOpacity', fill.stops[at][2], 0, 100, '%']]) {
      $(id).value = value;
      $(id).style.setProperty('--fill', 100 * (value - min) / (max - min) + '%');
      $(id + 'Value').textContent = Math.round(value) + unit;
    }
  }
  function pick(i) { at = i; draw(); select(); }
  // Stops stay sorted, so a dragged one can change its index.
  function store(list, chosen) {
    const sorted = [...list].sort((a, b) => a[0] - b[0]);
    at = sorted.indexOf(chosen);
    put({...get(), stops: sorted});
    draw();
  }
  const edit = change => {
    const next = [...stops()[at]];
    change(next);
    store(stops().map((s, i) => i === at ? next : s), next);
  };
  const once = action => { begin(); action(); end(); };
  function add(pos) {
    if (stops().length >= maxStops) return say('Maximum ' + maxStops + ' colors');
    const c = colorAt(stops(), pos), s = [Math.round(pos), toHex(c), Math.round(c[3])];
    store([...stops(), s], s);
  }
  function remove() {
    if (stops().length < 3) return say('A gradient needs two colors.');
    once(() => { put({...get(), stops: stops().filter((_, i) => i !== at)}); at = Math.max(0, at - 1); draw(); });
    select();
  }
  const place = e => { const b = $('ramp').getBoundingClientRect(); return clamp(100 * (e.clientX - b.left) / b.width, 0, 100); };
  $('ramp').onpointerdown = e => {
    if (e.button) return;
    const i = [...$('stops').children].indexOf(e.target);
    if (i >= 0) { pick(i); moving = 'ready'; } else {
      if (stops().length >= maxStops) return say('Maximum ' + maxStops + ' colors');
      begin();
      add(place(e));
      moving = true;
      select();
    }
    $('ramp').setPointerCapture(e.pointerId);
    $('stops').children[at].focus({focusVisible: false});
    e.preventDefault();
  };
  $('ramp').onpointermove = e => {
    if (!moving) return;
    if (moving === 'ready') { if (Math.abs(place(e) - stops()[at][0]) < 1.2) return; begin(); moving = true; }
    edit(s => { s[0] = Math.round(place(e)); });
  };
  $('ramp').onlostpointercapture = () => { if (moving === true) end(); moving = false; };
  $('ramp').onkeydown = e => {
    const step = {ArrowLeft: -1, ArrowRight: 1}[e.key];
    if (!step && e.key !== 'Delete' && e.key !== 'Backspace') return;
    // Without this, Delete would remove the whole layer.
    e.preventDefault();
    e.stopPropagation();
    if (step) once(() => edit(s => { s[0] = clamp(s[0] + step, 0, 100); }));else remove();
    $('stops').children[at]?.focus();
  };
  for (const [id, change] of [['fillAngle', v => { put({...get(), angle: v}); draw(); }], ['stopAt', v => edit(s => { s[0] = v; })], ['stopOpacity', v => edit(s => { s[2] = v; })]]) {
    let active = false;
    $(id).oninput = () => { if (!active) begin(); active = true; change(+$(id).value); };
    $(id).onchange = () => { active = false; end(); };
  }
  $('stopAdd').onclick = () => {
    // Use the widest gap, so the new color is easy to grab.
    const s = stops(), gap = k => s[k + 1][0] - s[k][0];
    const i = s.slice(1).reduce((best, _, k) => gap(k) > gap(best) ? k : best, 0);
    once(() => add((s[i][0] + s[i + 1][0]) / 2));
    select();
  };
  $('stopRemove').onclick = remove;
  $('stopReverse').onclick = () => { once(() => { at = stops().length - 1 - at; put({...get(), stops: stops().map(([p, ...rest]) => [100 - p, ...rest]).reverse()}); draw(); }); select(); };
  return {draw, reset() { at = 0; }, color: () => stops()[at][1],
    recolor(hex) { edit(s => { s[1] = hex; }); }};
}
