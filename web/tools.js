import { layerPoint, coversAtlas } from './effects.js';
// Orthographic projection axes, in world coordinates per unit of artwork.
export function axes(layer, renderer) {
  const {
    size: [x, y, z]
  } = renderer.m;
  const unit = Math.min(renderer.canvas.clientWidth, renderer.canvas.clientHeight);
  if (renderer.view === 'uv') return [[unit, 0], [0, unit]];
  if (layer.plane === 'atlas') return [[renderer.canvas.clientWidth,0],[0,renderer.canvas.clientHeight]];
  const {
    right,
    up
  } = renderer.basis;
  const scale = renderer.canvas.clientHeight * renderer.zoom / (2 * Math.max(x, y, z));
  const down = [0, 0, -z],
    forward = [0, y, 0],
    across = [x, 0, 0];
  const pair = {
    left: [[0, -y, 0], down],
    top: [across, [0, -y, 0]],
    front: [[-x, 0, 0], down],
    rear: [across, down]
  }[layer.plane] || [forward, down];
  const dot = (a, b) => a.reduce((n, t, i) => n + t * b[i], 0) * scale;
  return pair.map(a => [dot(a, right), -dot(a, up)]);
}
const clamp = (v, min, max) => Math.max(min, Math.min(max, v));
export function transform(tool, l, start, point, anchor, [a, b], snap) {
  const dx = point[0] - start[0],
    dy = point[1] - start[1],
    det = a[0] * b[1] - a[1] * b[0];
  if (tool === 'w') {
    if (Math.abs(det) < .01) throw Error('Choose a view facing the projection plane');
    return {
      x: clamp(l.x + 100 * (dx * b[1] - dy * b[0]) / det, -200, 300),
      y: clamp(l.y + 100 * (dy * a[0] - dx * a[1]) / det, -200, 300)
    };
  }
  const x = start[0] - anchor[0],
    y = start[1] - anchor[1],
    radius = Math.hypot(x, y);
  if (tool === 'r') {
    const delta = radius < 8 ? dx : Math.atan2(x * dy - y * dx, x * (x + dx) + y * (y + dy)) * 180 / Math.PI;
    let angle = l.angle + (det < 0 ? -delta : delta);
    if (snap) angle = 15 * Math.round(angle / 15);
    if (Math.abs(angle) > 360) angle -= 360 * Math.round(angle / 360);
    return {
      angle
    };
  }
  const ratio = clamp(radius < 8 ? 2 ** ((dx - dy) / 120) : Math.hypot(x + dx, y + dy) / radius, .1 / Math.min(l.w, l.h), 500 / Math.max(l.w, l.h));
  return {
    w: clamp(l.w * ratio, .1, 500),
    h: clamp(l.h * ratio, .1, 500)
  };
}
// Orthographic selection outline in CSS pixels. Estimate the painted surface
// nearest the layer center, rather than centering the pivot inside the car.
function surfaceOffset(l, r) {
  const {size, min, paint}=r.m;
  if (!paint?.length || !r.basis.eye) return [0,0];
  const axis=l.plane==='top'?2:['front','rear'].includes(l.plane)?1:0;
  const side=['left','rear'].includes(l.plane)?-1:['sides','wrap'].includes(l.plane)?
    Math.sign(r.basis.eye[0])||1:1;
  const u=axis===0?1:0, v=axis===2?1:2;
  const x=['left','front'].includes(l.plane)?1-l.x/100:l.x/100, y=1-l.y/100;
  let best=Infinity, depth=0;
  const step=Math.max(1,Math.floor(paint.length/9/5000))*9;
  for(let i=0;i<paint.length;i+=step){
    if(paint[i+3+axis]*side<.095) continue;
    const dx=(paint[i+u]-min[u])/size[u]-x, dy=(paint[i+v]-min[v])/size[v]-y;
    const z=paint[i+axis]-min[axis]-size[axis]/2;
    const score=dx*dx+dy*dy-.001*side*z/size[axis];
    if(score<best){best=score;depth=z;}
  }
  const scale=r.canvas.clientHeight*r.zoom/(2*Math.max(...size));
  return [r.basis.right[axis]*scale*depth,-r.basis.up[axis]*scale*depth];
}
export function frameGeometry(l,r){
  if(!l?.visible || !l.opacity || !r?.m || (r.view==='uv'&&l.plane!=='atlas') ||
      (r.view!=='uv'&&!r.basis)) return null;
  const basis=axes(l,r), [a,b]=basis;
  if(Math.abs(a[0]*b[1]-a[1]*b[0])<1) return null;
  const uv=l.plane==='atlas', [x,y,z]=r.m.size;
  const ratio=uv?1:l.plane==='top'?x/y:['front','rear'].includes(l.plane)?x/z:y/z;
  const depth=uv?[0,0]:surfaceOffset(l,r);
  const mid=[r.canvas.clientWidth/2,r.canvas.clientHeight/2];
  const center=mid.map((v,i)=>v+depth[i]+(uv?0:r.pan[i])+a[i]*(l.x/100-.5)+b[i]*(l.y/100-.5));
  const angle=l.angle*Math.PI/180, cos=Math.cos(angle), sin=Math.sin(angle);
  const h=a.map((v,i)=>(cos*v+sin*ratio*b[i])*l.w/200);
  const k=b.map((v,i)=>(cos*v-sin*a[i]/ratio)*l.h/200);
  const point=(u,v)=>center.map((c,i)=>c+u*h[i]+v*k[i]);
  const corners=[point(-1,-1),point(1,-1),point(1,1),point(-1,1)];
  const sign=Math.sign(h[0]*k[1]-h[1]*k[0]);
  const stem=point(0,-1), n=sign*26/Math.max(.001,Math.hypot(...h));
  const rotate=[stem[0]+n*h[1],stem[1]-n*h[0]];
  return {basis,center,corners,stem,rotate};
}
export function hitHandle(frame,x,y){
  if(!frame)return null;
  const near=p=>Math.hypot(p[0]-x,p[1]-y)<=11;
  if(near(frame.rotate))return 'r';
  if(frame.corners.some(near))return 't';
  // The outside of each corner rotates. Leave the inside free for Move,
  // including when the outline is mirrored or very narrow.
  if(!insideFrame(frame,x,y) && frame.corners.some(p=>Math.hypot(p[0]-x,p[1]-y)<=26))return 'r';
  return null;
}
// Keep the grab offset inside the outline. Starting elsewhere lets the
// user bring an edge-on or off-screen selection onto a visible panel.
function insideFrame(frame,x,y){
  const [a,b,,d]=frame.corners;
  const cross=(p,q)=>(p[0]-a[0])*(q[1]-a[1])-(p[1]-a[1])*(q[0]-a[0]);
  const det=cross(b,d), u=cross([x,y],d)/det, v=cross(b,[x,y])/det;
  return u>=0 && u<=1 && v>=0 && v<=1;
}
function drawFrame($,frame,locked){
  $('frame').toggleAttribute('hidden',!frame);
  $('frame').classList.toggle('locked',!!locked);
  if(!frame)return;
  $('bounds').setAttribute('points',frame.corners.map(p=>p.join(',')).join(' '));
  ['x1','y1','x2','y2'].forEach((key,i)=>$('stem').setAttribute(key,[...frame.stem,...frame.rotate][i]));
  $('frame').querySelectorAll('circle').forEach((el,i)=>{
    const p=i?frame.corners[i-1]:frame.rotate;
    el.setAttribute('cx',p[0]);
    el.setAttribute('cy',p[1]);
  });
}
export function installTools($, renderer, layer, remember, refresh, say, ops) {
  const c = $('canvas');
  let tool='w',drag=null,frame=null,space=false;
  function follow(l,r){
    return $('follow').checked && l?.visible && l.opacity>0 && !['atlas','wrap'].includes(l.plane)
      && r?.view!=='uv' && r?.basis && r.m.paint?.length;
  }
  const arrow='M6 16a9 9 0 1 1 10 7 M2 12l4 5 5-4';
  const rotateIcon=`<svg xmlns="http://www.w3.org/2000/svg" width="28" height="28" fill="none">
    <path d="${arrow}" stroke="#10171d" stroke-width="5"/>
    <path d="${arrow}" stroke="white" stroke-width="2"/></svg>`;
  const cursors={w:'move',r:`url("data:image/svg+xml,${encodeURIComponent(rotateIcon)}") 14 14, crosshair`,t:'nwse-resize',e:'crosshair',b:'crosshair',i:'crosshair',erase:'crosshair'};
  function redraw(){
    const r=renderer();
    // A full-car texture has no useful outline on the car itself.
    frame=r?.sampling || layer()?.plane==='atlas'&&r?.view!=='uv' ? null:frameGeometry(layer(),r);
    drawFrame($,frame,layer()?.locked||'ebi'.includes(tool));
    const brushing=tool==='e'||tool==='b';
    $('brushBar').hidden=!brushing;
    $('brushOpacityRow').hidden=tool!=='b';
    if(!brushing||space)$('brush').hidden=true;
    if(!drag)c.style.cursor=r?.sampling?'crosshair':space?'grab':'ebi'.includes(tool)?'crosshair':tool==='w'||!frame||layer().locked?'default':cursors[tool];
  }
  function choose(k) {
    tool = k;
    for (const b of $('tools').querySelectorAll('[data-tool]')) {
      b.classList.toggle('chosen', b.dataset.tool === tool);
      b.setAttribute('aria-pressed',String(b.dataset.tool===tool));
    }
    ops.tool?.(tool);
    $('gesture').textContent={w:'Click to select · Drag to move',r:'Drag to rotate · Shift snaps',t:'Drag to scale',e:'Drag to erase · Ctrl + wheel changes the size',b:'Drag to paint · Ctrl + wheel changes the size',i:'Click the car to pick a color'}[k];
    redraw();
  }
  $('tools').onclick = e => {
    const b=e.target.closest('[data-tool]');
    if (b) choose(b.dataset.tool);
  };
  choose(tool);
  window.addEventListener('keydown', e => {
    if ($('progress').open || $('fontBrowser').open) return;
    if (e.altKey) return;
    if (drag && e.key!=='Escape') return;
    if (!$('menu').hidden) {
      if (e.key === 'Escape') { e.preventDefault(); ops.closeMenu(); return; }
      if (['Enter',' ','Tab'].includes(e.key)) return;
      ops.closeMenu();
    }
    const k = e.key.toLowerCase(),
      ctrl = e.ctrlKey || e.metaKey;
    if (e.target.matches('input,textarea,select')) {
      if (e.key === 'Escape' || e.key === 'Enter' && e.target.tagName !== 'TEXTAREA') e.target.blur();
      if (!ctrl || !['s', 'e', 'n', 'o'].includes(k)) return;
      e.target.blur();
    }
    if (k === ' ' && !ctrl) {
      // Keyboard users still press a focused button with Space.
      if (e.target.matches('button,summary,a') && e.target.matches(':focus-visible')) return;
      e.preventDefault();
      space = true;
      if (!drag) c.style.cursor = 'grab';
      return;
    }
    if (!ctrl && 'eb'.includes(tool) && ['BracketRight', 'BracketLeft'].includes(e.code)) {
      e.preventDefault();
      const up = e.code === 'BracketRight' ? 1 : -1;
      if (e.shiftKey) ops.brush({hard: ops.brush().hard + 25 * up});
      else ops.brush({size: ops.brush().size * (up > 0 ? 1.15 : 1 / 1.15)});
      ring();
      return;
    }
    if (ctrl && k === '/') {
      e.preventDefault();
      ops.lock();
      return;
    }
    if (ctrl && ['BracketRight', 'BracketLeft'].includes(e.code)) {
      e.preventDefault();
      ops.order(e.code === 'BracketRight' ? 1 : -1, e.shiftKey);
      return;
    }
    const id = ctrl ? {
      n: 'new',
      o: 'open',
      s: 'save',
      e: 'export',
      d: 'duplicate',
      j: 'duplicate',
      z: e.shiftKey ? 'redo' : 'undo',
      y: 'redo'
    }[k] : {
      delete: 'remove',
      t: 'text',
      f: 'reset',
      f1: 'help'
    }[k];
    if (id) {
      e.preventDefault();
      $(id).click();
      return;
    }
    if (ctrl) return;
    const key = {v: 'w', w: 'w', q: 'w', r: 'r', s: 't', e: 'e', b: 'b', i: 'i'}[k];
    if (key) choose(key);
    if (k === 'escape' && renderer()) renderer().sampling = false;
    if (k === 'escape') cancel();
    if (layer() && k.startsWith('arrow')) {
      e.preventDefault();
      if (ops.blocked()) return;
      remember();
      const field = ['arrowup', 'arrowdown'].includes(k) ? 'y' : 'x';
      layer()[field] = clamp(layer()[field] + (e.shiftKey ? 1 : .1) * (['arrowleft', 'arrowup'].includes(k) ? -1 : 1), -200, 300);
      refresh();
    }
  });
  window.addEventListener('keyup', e => {
    if (e.key !== ' ' || !space) return;
    space = false;
    redraw();
  });
  window.addEventListener('blur', () => { space = false; });
  let pointer=null;
  function ring(){
    const on='eb'.includes(tool) && !space && pointer && !renderer()?.sampling;
    $('brush').hidden=!on;
    if(!on)return;
    const {size,hard}=ops.brush();
    $('brush').style.cssText=`left:${pointer[0]}px;top:${pointer[1]}px;width:${size}px;height:${size}px;--hard:${hard}%`;
  }
  c.addEventListener('pointerleave',()=>{ if(!drag){pointer=null;ring();} });
  // One round dab under the pointer, in the layer's own coordinates.
  function dab(x,y){
    const r=renderer(), l=layer(), half=ops.brush().size/2;
    let hit,radius;
    if(r.view==='uv'){
      if(l.plane!=='atlas')return null;
      const unit=Math.min(c.clientWidth,c.clientHeight);
      hit={uv:[(x-c.clientWidth/2)/unit+.5,(y-c.clientHeight/2)/unit+.5]};
      radius=half/unit;
    }else{
      hit=screenHit(r,x,y);
      if(!hit?.paintable)return null;
      radius=half*2*Math.max(...r.m.size)/(c.clientHeight*r.zoom)*(l.plane==='atlas'?uvDensity(hit):1);
    }
    const p=layerPoint(l,hit,r.m.size);
    if(!p)return null;
    const d={x:p.x,y:p.y,rx:radius/p.w,ry:radius/p.h};
    return d.x+d.rx>0&&d.x-d.rx<1&&d.y+d.ry>0&&d.y-d.ry<1?d:null;
  }
  // The 3D brush measures on the bodywork, or on the flat map in the UV view.
  function surfacePoint(x,y){
    const r=renderer(), half=ops.brush().size/2;
    if(r.view==='uv'){
      const unit=Math.min(c.clientWidth,c.clientHeight);
      return {at:[(x-c.clientWidth/2)/unit+.5,(y-c.clientHeight/2)/unit+.5,0],facing:[0,0,1],radius:half/unit,flat:true};
    }
    const hit=screenHit(r,x,y);
    if(!hit?.paintable)return null;
    return {at:hit.point.map((n,i)=>n*r.m.size[i]),facing:hit.normal,flat:false,
      radius:half*2*Math.max(...r.m.size)/(c.clientHeight*r.zoom)};
  }
  function strokeTo(x,y){
    const [px,py]=drag.last||[x,y], size=ops.brush().size;
    const n=Math.max(1,Math.min(8,Math.ceil(Math.hypot(x-px,y-py)/Math.max(6,size/3))));
    for(let i=1;i<=n;i++){
      const now=surfacePoint(px+(x-px)*i/n,py+(y-py)*i/n), before=drag.dab;
      drag.dab=now;
      if(!now)continue;
      const near=before && Math.hypot(...now.at.map((v,k)=>v-before.at[k]))<now.radius*2+Math.hypot(x-px,y-py)/n*now.radius/size*4;
      ops.stroke({from:near?before.at:now.at,to:now.at,facing:now.facing,radius:now.radius,flat:now.flat},drag.paint);
      drag.target=layer();
      drag.changed=true;
    }
    drag.last=[x,y];
  }
  function eraseTo(x,y){
    const [px,py]=drag.last||[x,y], size=ops.brush().size;
    const n=Math.max(1,Math.min(10,Math.ceil(Math.hypot(x-px,y-py)/Math.max(2,size/8))));
    for(let i=1;i<=n;i++){
      const d=dab(px+(x-px)*i/n,py+(y-py)*i/n), before=drag.dab;
      drag.dab=d;
      if(!d)continue;
      // Fill quick movements. A far jump means a UV seam, not a line.
      const gap=before?Math.hypot((d.x-before.x)/d.rx,(d.y-before.y)/d.ry):0;
      const steps=gap<4?Math.max(1,Math.ceil(gap/.25)):1;
      for(let s=1;s<=steps;s++)ops.erase(steps===1?d:{...d,x:before.x+(d.x-before.x)*s/steps,y:before.y+(d.y-before.y)*s/steps});
      drag.changed=true;
    }
    drag.last=[x,y];
  }
  function pick(x, y) {
    try { return renderer().pick(x, y); }
    catch (error) { say(error.message); return -1; }
  }
  c.oncontextmenu = e => e.preventDefault();
  c.onpointerdown = e => {
    const r = renderer();
    let l = layer();
    if (!r?.m) return;
    if (r.sampling) {
      r.sampling = false;
      redraw();
      try {
        $('partHex').value = $('partColor').value = r.sample(e.offsetX, e.offsetY);
        $('finish').value = 'Solid';
        say('Sampled paint · choose Apply to use it');
      } catch (error) {
        say(error.message);
      }
      return;
    }
    if (drag || e.button>2) return;
    redraw();
    const x=e.offsetX, y=e.offsetY;
    const handle=l?.locked||'ebi'.includes(tool)?null:hitHandle(frame,x,y);
    let mode=e.button===1||e.button===0&&space?'pan':e.button===2?'orbit':handle||tool;
    if(mode==='i'){
      try { ops.picked(r.eyedrop(x,y)); }
      catch(error) { say(error.message); }
      return;
    }
    if(mode==='b'){
      if(!ops.canPaint())return;
      drag={mode:'erase',paint:true,surface:true,start:[e.clientX,e.clientY],id:e.pointerId,target:layer(),button:0};
      c.setPointerCapture(e.pointerId);
      strokeTo(x,y);
      if(!drag.changed)say('Paint on the painted bodywork.');
      return;
    }
    if(mode==='e'){
      if(!l){
        const index=pick(x,y);
        if(index<0){say('Select a layer to erase.');return;}
        ops.choose(index);
        redraw();
      }
      if(!ops.canErase())return;
      drag={mode:'erase',surface:coversAtlas(layer()),start:[e.clientX,e.clientY],id:e.pointerId,target:layer(),button:0};
      c.setPointerCapture(e.pointerId);
      (drag.surface?strokeTo:eraseTo)(x,y);
      if(!drag.changed)say(r.view==='uv'?'Switch to a vehicle view to erase this layer.':'Drag over the selected layer to erase it.');
      return;
    }
    let grabbed=false,empty=false;
    if(mode==='w' && !e.ctrlKey && !e.metaKey){
      const index=pick(x,y), own=ops.index();
      // Transparent areas inside the current selection still belong to it,
      // unless other artwork lies on top.
      const inside=frame && l.plane!=='atlas' && !l.locked && insideFrame(frame,x,y);
      if(index>=0 && index!==own && !(inside && index<own)){
        ops.choose(index);
        l=layer();
        redraw();
      }else if(index<0 && !inside){
        empty=true;
        mode='orbit';
      }
      grabbed=!empty;
      if(grabbed && l.plane==='atlas' && r.view!=='uv'){
        say('Use the UV view to move '+l.name+'.');
        mode='orbit';
      }
    }
    if(['w','r','t'].includes(mode) && ops.blocked(l))mode='orbit';
    const tracking=mode==='w'&&follow(l,r);
    if (mode!=='pan' && mode!=='orbit' && !frame && !tracking) {
      if(l?.visible && l.opacity){
        say(l.plane==='atlas'?'Use the UV view to move '+l.name+'.':r.view==='uv'?
          'Switch to a vehicle view to edit projected artwork.':'Turn the car to face the selected projection.');
      }
      mode='orbit';
    }
    const start=[e.clientX,e.clientY];
    drag={mode,start,id:e.pointerId,az:r.az,el:r.el,pan:[...r.pan],
      empty,button:e.button,copy:mode==='w'&&e.altKey};
    if (mode !== 'orbit' && mode !== 'pan') {
      const box=c.getBoundingClientRect();
      const center=frame && (grabbed || !tracking || insideFrame(frame,e.offsetX,e.offsetY))
        ? frame.center : [e.offsetX,e.offsetY];
      Object.assign(drag,{original:{...l},target:l,basis:frame?.basis,
        anchor:[box.left+center[0],box.top+center[1]],center,tracking});
    }
    c.style.cursor=cursors[mode]||'grabbing';
    c.setPointerCapture(e.pointerId);
  };
  c.onpointermove = e => {
    pointer=[e.offsetX,e.offsetY];
    ring();
    if (!drag) {
      if('ebi'.includes(tool)){c.style.cursor=space?'grab':'crosshair';return;}
      const free=!layer()?.locked, handle=free?hitHandle(frame,e.offsetX,e.offsetY):null;
      const over=free && frame && (tool!=='w' || layer().plane!=='atlas' && insideFrame(frame,e.offsetX,e.offsetY));
      if(tool==='w')$('gesture').textContent=handle==='r'?'Rotate · Shift snaps':handle==='t'?'Scale · move outward to rotate':'Click to select · Drag to move';
      c.style.cursor=renderer()?.sampling?'crosshair':space?'grab':handle?cursors[handle]:over?cursors[tool]:'default';
      return;
    }
    if(e.pointerId!==drag.id)return;
    if(drag.mode==='erase'){
      if(layer()===drag.target)(drag.surface?strokeTo:eraseTo)(e.offsetX,e.offsetY);
      return;
    }
    const r = renderer(),
      dx = e.clientX - drag.start[0],
      dy = e.clientY - drag.start[1];
    // A click with a slightly shaky hand must not nudge the artwork.
    if (!drag.moved && Math.hypot(dx, dy) < 3) return;
    drag.moved = true;
    if (drag.mode === 'orbit') {
      if (r.view === '3d') {
        r.az = drag.az + dx * .01;
        r.el = clamp(drag.el + dy * .01, -.25, 1.45);
        r.draw();
      }
    } else if (drag.mode === 'pan') {
      r.pan = [drag.pan[0] + dx, drag.pan[1] + dy];
      r.draw();
    } else {
      try {
        if(layer()!==drag.target){drag=null;return;}
        let fields;
        if(drag.tracking){
          const hit=screenHit(r,drag.center[0]+dx,drag.center[1]+dy);
          fields=followSurface(drag.original,layer().plane,hit,r);
          if(!fields){
            const reason=hit&&!hit.paintable?'This surface cannot take a livery. Drag onto painted bodywork.':'Move over a paintable panel, or uncheck Follow surface to move freely.';
            if($('surfaceNote').textContent!==reason){
              $('surfaceNote').textContent=reason;
              say(reason);
            }
            drag.blocked=true;
            return;
          }
          $('surfaceNote').textContent='';
        }else{
          fields=transform(drag.mode, drag.original, drag.start, [e.clientX, e.clientY], drag.anchor, drag.basis, e.shiftKey);
        }
        if (!drag.changed) {
          if (drag.copy) {
            if (!ops.copy()) { drag = null; return; }
            drag.target = layer();
          } else remember();
        }
        drag.changed = true;
        const switched=fields.plane && fields.plane!==layer().plane;
        Object.assign(layer(), fields);
        if(switched || drag.blocked)say('Projection · '+$('plane').querySelector('[value="'+layer().plane+'"]').textContent);
        drag.blocked=false;
        refresh(!switched);
      } catch (error) {
        drag = null;
        say(error.message);
      }
    }
  };
  function cancel(){
    const previous=drag;
    drag=null;
    if(previous?.mode==='erase')ops.erased();
    if(previous?.changed && layer()===previous.target)$('undo').click();
    if(previous && c.hasPointerCapture(previous.id)) c.releasePointerCapture(previous.id);
    redraw();
  }
  c.onpointercancel = c.onlostpointercapture = e => {
    if(drag?.id===e.pointerId)cancel();
  };
  c.onpointerup = e => {
    if(drag?.id!==e.pointerId)return;
    const last=drag;
    drag=null;
    if(last.mode==='erase'){
      ops.erased();
      redraw();
      return;
    }
    if(!last.moved && last.button===2){
      const index=pick(e.offsetX,e.offsetY);
      if(index>=0)ops.menu(index,e.clientX,e.clientY);
    }else if(!last.moved && last.empty && layer())ops.choose(-1);
    redraw();
  };
  c.addEventListener('wheel', e => {
    e.preventDefault();
    const r = renderer();
    if (!r || drag) return;
    if (e.ctrlKey && 'eb'.includes(tool)) {
      ops.brush({size: ops.brush().size * Math.exp(-Math.sign(e.deltaY) * .12)});
      ring();
      return;
    }
    r.zoom = clamp(r.zoom * Math.exp(-e.deltaY * .001), .6, 6);
    r.draw();
  }, {
    passive: false
  });
  return redraw;
}
// Texture length per unit of bodywork at a hit, so a brush keeps its size.
function uvDensity({buf,at}){
  const v=k=>[0,1,2].map(n=>buf[at+9*k+n]), t=k=>[buf[at+9*k+6],buf[at+9*k+7]];
  const [a,b,c]=[v(0),v(1),v(2)], [p,q,s]=[t(0),t(1),t(2)];
  const e=b.map((n,i)=>n-a[i]), f=c.map((n,i)=>n-a[i]);
  const area=Math.hypot(e[1]*f[2]-e[2]*f[1],e[2]*f[0]-e[0]*f[2],e[0]*f[1]-e[1]*f[0]);
  return Math.sqrt(Math.abs((q[0]-p[0])*(s[1]-p[1])-(q[1]-p[1])*(s[0]-p[0]))/Math.max(area,1e-12));
}
// Orthographic ray through the pointer. Use the same positions, interpolated
// normals and draw categories as the preview. Trim and glass occlude paint.
const overhead={right:[1,0,0],up:[0,1,0],eye:[0,0,1]};
export function surfaceHit(r,u,v,basis) {
  const {min,size}=r.m, {right,up,eye}=basis;
  const [rx,ry,rz]=right, [ux,uy,uz]=up;
  const ox=min[0]+size[0]/2+rx*u+ux*v, oy=min[1]+size[1]/2+ry*u+uy*v, oz=min[2]+size[2]/2+rz*u+uz*v;
  let nearest=-Infinity,hit=null;
  function scan(buf,paintable) {
    if(!buf)return;
    for(let i=0;i+26<buf.length;i+=27) {
      const ax=buf[i]-ox,ay=buf[i+1]-oy,az=buf[i+2]-oz;
      const bx=buf[i+9]-ox,by=buf[i+10]-oy,bz=buf[i+11]-oz;
      const cx=buf[i+18]-ox,cy=buf[i+19]-oy,cz=buf[i+20]-oz;
      const a=ax*rx+ay*ry+az*rz, b=bx*rx+by*ry+bz*rz, c=cx*rx+cy*ry+cz*rz;
      if(Math.min(a,b,c)>0||Math.max(a,b,c)<0) continue;
      const d=ax*ux+ay*uy+az*uz, e=bx*ux+by*uy+bz*uz, f=cx*ux+cy*uy+cz*uz;
      if(Math.min(d,e,f)>0||Math.max(d,e,f)<0) continue;
      const det=(b-a)*(f-d)-(c-a)*(e-d);
      if(Math.abs(det)<1e-12)continue;
      const wa=(b*f-c*e)/det, wb=(c*d-a*f)/det, wc=1-wa-wb;
      if(Math.min(wa,wb,wc)<-1e-6)continue;
      const z=eye[0]*(ax*wa+bx*wb+cx*wc)+eye[1]*(ay*wa+by*wb+cy*wc)+eye[2]*(az*wa+bz*wb+cz*wc);
      if(z<=nearest)continue;
      nearest=z;
      const normal=[3,4,5].map(k=>wa*buf[i+k]+wb*buf[i+9+k]+wc*buf[i+18+k]);
      const len=Math.hypot(...normal)||1;
      const uv=[6,7].map(k=>wa*buf[i+k]+wb*buf[i+9+k]+wc*buf[i+18+k]);
      hit={paintable,buf,at:i,uv,normal:normal.map(n=>n/len),
        point:[ox,oy,oz].map((n,k)=>(n+z*eye[k]-min[k])/size[k])};
    }
  }
  scan(r.m.paint,true);
  scan(r.m.others,false);
  for(const p of r.parts||[]){
    scan(p.model.paint,p.method==='atlas'&&p.part.finish==='Livery');
    scan(p.model.local,false);
    scan(p.model.others,false);
  }
  return hit;
}
export function screenHit(r,x,y) {
  const c=r.canvas, scale=2*Math.max(...r.m.size)/(c.clientHeight*r.zoom);
  return surfaceHit(r,(x-c.clientWidth/2-r.pan[0])*scale,(c.clientHeight/2+r.pan[1]-y)*scale,r.basis);
}
// A narrow windshield border is not a usable roof. Check neighboring
// points as well as the center when finding a quick placement.
export function topSpot(r,zone) {
  const [width,length]=r.m.size;
  const samples={hood:[.16,.2,.12,.24],roof:[.52,.47,.57,.62],trunk:[.84,.88,.8,.92]};
  for(const pos of samples[zone]){
    const clear=[[0,0],[0,.025],[0,-.025],[-.045,0],[.045,0]].every(([dx,dy])=>{
      const hit=surfaceHit(r,dx*width,(.5-pos-dy)*length,overhead);
      return hit?.paintable&&hit.normal[2]>.35;
    });
    if(clear)return {x:50,y:pos*100};
  }
  return null;
}

// Plane fractions have different physical dimensions. Carry the original
// world-space width/height across seams without accumulating rounding errors.
export function placeLayer(l,plane,pos,[x,y,z]){
  const extents=p=>p==='top'?[x,y]:['front','rear'].includes(p)?[x,z]:[y,z];
  const [a,b]=extents(l.plane), [u,v]=extents(plane);
  const w=l.w*a/u,h=l.h*b/v;
  const factor=Math.min(1,500/Math.max(w,h));
  return {...pos,plane,w:clamp(w*factor,.1,500),h:clamp(h*factor,.1,500)};
}

export function followSurface(original,current,hit,r){
  if(!hit?.paintable)return null;
  const [nx,ny,nz]=hit.normal, [x,y,z]=hit.point;
  const [ex,ey,ez]=r.basis.eye;
  // Favor the current surface at a rounded seam. Reject back-facing
  // projections and edge-on planes that have no usable drag axes.
  const side=original.plane==='sides'?'sides':nx<0?'left':'right';
  const score=(plane,n,e)=>n>.095&&e>.08?n*(current===plane?1.18:1):0;
  const choices=[
    [side,score(side,Math.abs(nx),Math.sign(nx)*ex)],
    ['top',score('top',nz,ez)],
    ['front',score('front',ny,ey)],
    ['rear',score('rear',-ny,-ey)]
  ].sort((a,b)=>b[1]-a[1]);
  if(!choices[0][1])return null;
  const plane=choices[0][0];
  const u=plane==='top'||plane==='rear'?x:plane==='front'?1-x:plane==='left'?1-y:y;
  const v=plane==='top'?1-y:1-z;
  return placeLayer(original,plane,{x:100*u,y:100*v},r.m.size);
}
