// Photoshop-style color panel. Recent colors use a cookie because the editor
// gets a new port, and so new browser storage, at every start.
const swatches = ['#ffffff', '#c9ced3', '#8b949c', '#4b545c', '#1f252b', '#000000', '#7a1420', '#c22a35', '#ff5a5f', '#ff5929',
  '#f59a23', '#ffd23f', '#fff3b0', '#b7e04a', '#3fae5a', '#12685b', '#56d6c6', '#3ec6ff', '#2f6fe0', '#1c2f73',
  '#6b4ce6', '#a35bd6', '#ff7ac6', '#8a5a3b'];
const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
export function toHSV(hex) {
  const [r, g, b] = [1, 3, 5].map(i => parseInt(hex.slice(i, i + 2), 16) / 255), max = Math.max(r, g, b), d = max - Math.min(r, g, b);
  const h = !d ? 0 : max === r ? ((g - b) / d + 6) % 6 : max === g ? (b - r) / d + 2 : (r - g) / d + 4;
  return [h * 60, max ? d / max : 0, max];
}
export function toHex([h, s, v]) {
  const f = n => { const k = (n + h / 60) % 6; return v - v * s * Math.max(0, Math.min(k, 4 - k, 1)); };
  return '#' + [5, 3, 1].map(n => Math.round(f(n) * 255).toString(16).padStart(2, '0')).join('');
}
export function installColor($, {start, change, end}) {
  let hsv = [15, .84, 1], value = '#ff5929';
  let recent = (document.cookie.match(/(?:^|; )vinyl_colors=([0-9a-f.]*)/)?.[1] || '').split('.')
    .filter(h => /^[0-9a-f]{6}$/.test(h)).map(h => '#' + h);
  function draw() {
    $('sv').style.setProperty('--hue', toHex([hsv[0], 1, 1]));
    $('svDot').style.cssText = `left:${hsv[1] * 100}%;top:${100 - hsv[2] * 100}%;background:${value}`;
    $('hueDot').style.top = hsv[0] / 3.6 + '%';
    $('current').style.background = value;
    if (document.activeElement !== $('hex')) $('hex').value = value;
  }
  function list(box, colors) {
    box.replaceChildren(...colors.map(hex => {
      const b = document.createElement('button');
      b.style.background = hex;
      b.title = hex;
      b.setAttribute('aria-label', 'Use ' + hex);
      b.onclick = () => pick(hex);
      return b;
    }));
  }
  function used(hex) {
    if (recent[0] === hex) return;
    recent = [hex, ...recent.filter(h => h !== hex)].slice(0, 12);
    document.cookie = 'vinyl_colors=' + recent.map(h => h.slice(1)).join('.') + '; max-age=31536000; path=/; SameSite=Strict';
    list($('recent'), recent);
  }
  function set(hex) {
    hex = hex.toLowerCase();
    if (hex === value) return;
    const next = toHSV(hex);
    // Grays have no hue. Keep the slider where the user left it.
    if (!next[1] || !next[2]) next[0] = hsv[0];
    hsv = next;
    value = hex;
    draw();
  }
  function pick(hex) {
    set(hex);
    start();
    change(value);
    used(value);
    end();
  }
  function drags(el, move) {
    let active = null;
    const update = e => {
      const box = el.getBoundingClientRect();
      move(clamp((e.clientX - box.left) / box.width, 0, 1), clamp((e.clientY - box.top) / box.height, 0, 1));
      value = toHex(hsv);
      draw();
      change(value);
    };
    el.onpointerdown = e => {
      if (e.button) return;
      e.preventDefault();
      el.focus({focusVisible: false});
      active = e.pointerId;
      el.setPointerCapture(active);
      start();
      update(e);
    };
    el.onpointermove = e => { if (e.pointerId === active) update(e); };
    el.onlostpointercapture = () => { if (active === null) return; active = null; used(value); end(); };
  }
  drags($('sv'), (x, y) => { hsv[1] = x; hsv[2] = 1 - y; });
  drags($('hue'), (x, y) => { hsv[0] = Math.min(359.9, y * 360); });
  $('hex').onchange = () => {
    const hex = $('hex').value.trim().replace(/^#?/, '#');
    if (/^#[0-9a-f]{6}$/i.test(hex)) pick(hex);
    $('hex').value = value;
  };
  list($('swatches'), swatches);
  list($('recent'), recent);
  draw();
  return {set, pick, get value() { return value; }};
}
