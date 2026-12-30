import assert from 'node:assert/strict';
import fs from 'node:fs';
import {openDesign,serialize,preset,supportsFinish,shapes,aspectRatio,editNumber} from '../web/project.js';
import {transform} from '../web/tools.js';
import {inspectFace} from '../web/text.js';

const row={type:'rect',x:50,y:64,w:25,h:30,angle:0,opacity:80,name:'Test',color:'#ffffff',
 text:'73',visible:true,flip:false,readable:true,plane:'sides'};
const base={version:1,id:'',paint:'#ffffff',code:'comet7',name:'Test',layers:[row]};
const cars=[{code:'comet7'},{code:'dominator7'}];
const load=d=>openDesign(structuredClone(d),cars,async()=>({width:8,height:8}));
assert.deepEqual(serialize(await load(base)),base);
await assert.rejects(load({...base,version:3}));
await assert.rejects(load({...base,layers:[{...row,type:'star'}]}));
await assert.rejects(load({...base,layers:[{...row,_image:{}}]}));
const part={id:'a',group:'a',finish:'Solid',color:'#fff123'};
await assert.rejects(load({...base,version:2,parts:[part,part]}));
await assert.rejects(load({...base,version:2,layers:[{...row,type:'text',font:6,italic:false}]}));
assert.throws(()=>inspectFace(new ArrayBuffer(16)));
for(const type of shapes){
 const p=preset(type,'3d',[1,3,1]);
 assert.equal(p.y,64);
 if(type==='oval')assert.equal(p.w*3,p.h);
 if(type==='slash')assert.deepEqual([p.w,p.h,p.angle],[8,115,-24]);
}
const axes=[[100,0],[0,200]];
assert.deepEqual(transform('w',row,[0,0],[10,10],[0,0],axes,false),{x:60,y:69});
assert.equal(transform('r',row,[20,0],[1,20],[0,0],axes,true).angle,90);
assert.deepEqual(transform('t',row,[20,0],[40,0],[0,0],axes,false),{w:50,h:60});
assert.throws(()=>transform('w',row,[0,0],[1,1],[0,0],[[0,0],[0,1]],false));
for(const file of process.argv.slice(2)){
 const data=JSON.parse(fs.readFileSync(file,'utf8'));
 const doc=await load(data);
 const saved=serialize(doc);
 assert.deepEqual(saved,data);
 doc.layers[0].angle=12.5;
 assert.equal((await load(serialize(doc))).layers[0].angle,12.5);
 console.log('PASS editor open, save, change and reopen',file);
}
console.log('PASS project validation, presets, transforms');
const {padCharts}=await import('../web/render.js');
const n=360,pixels=new Uint8ClampedArray(n*n*4),seen=new Uint8Array(n*n);
const center=n*n/2+180;
seen[center]=seen[center+1]=1;
pixels[4*center]=234;
padCharts(pixels,seen,n);
assert.equal(pixels[4*(center+1)],0);
assert.equal(pixels[4*(center-2)],234);
assert.equal(pixels[4*(center-3)],0);
console.log('PASS UV gutters preserve clear pixels');
const locked={w:50,h:10};
editNumber(locked,'w',25,true);
assert.equal(locked.h,5);
assert.equal(aspectRatio('wrap',[1,3,2]),1.5);
assert.equal(aspectRatio('rear',[1,3,2]),.5);

// Exercise the real render loop with a recording GL surface. Missing text
// must leave other layers visible, but never allow an incomplete export.
const {Renderer}=await import('../web/render.js');
let uploads=0,draws=0;
const noop=()=>{};
const preview=Object.assign(Object.create(Renderer.prototype),{
  g:new Proxy({texImage2D(){uploads++},getError:()=>0,NO_ERROR:0},{get:(target,k)=>target[k]??noop}),
  projected(){draws++},m:{size:[1,3,2]},parts:[],beginBake:noop,params:noop,u:noop,draw:noop,
  canvas:{setAttribute:noop}
});
const graphic={...row,type:'image',_image:{width:32,height:32}};
const label={...row,type:'text',font:0,italic:false};
globalThis.document={createElement:()=>({getContext:()=>({})})};
preview.update([graphic,label,row]);
assert.match(preview.missing,/Layer 2: Missing font · Segoe UI Black/);
assert.throws(()=>preview.export(),/Layer 2/);
assert.equal(draws,2);
preview.update([{...graphic,x:10},{...label,visible:false}]);
assert.equal(preview.missing,'');
assert.equal(uploads,1);
preview.update([{...graphic,_image:{...graphic._image}}]);
assert.equal(uploads,2);
delete globalThis.document;
console.log('PASS texture reuse, blocked partial export and missing typeface diagnostics');

await assert.rejects(load({...base,id:'corrupt'}),/identifier/);
const repeated={...row,type:'image',src:'data:image/png;base64,QQ=='};
let decodes=0;
const duplicate=await openDesign({...base,layers:[{...repeated},{...repeated}]},cars,async()=>{
  decodes++;
  return {width:16,height:16};
});
assert.equal(decodes,1);
assert.deepEqual(serialize(duplicate).layers,[repeated,repeated]);
preview.partError='Unavailable splitter';
preview.update([row]);
assert.throws(()=>preview.export(true),/Unavailable splitter/);
assert.throws(()=>preview.export(false),/Unavailable splitter/);
console.log('PASS repeated bitmap reuse, library id checks and incomplete part export guards');

for (const [method,exp,project,allowed] of [
  ['atlas',true,true,['Stock','Solid','Livery']],['atlas',true,false,['Stock','Solid']],
  ['material',true,true,['Stock','Solid']],['atlas',false,true,['Stock']],['unknown',true,true,['Stock']]
]) {
  const part={paintMethod:method,canExport:exp,canProject:project};
  assert.deepEqual(['Stock','Solid','Livery','unknown'].filter(k=>supportsFinish(part,k)),allowed);
}
assert.equal(supportsFinish(undefined,'Stock'),false);
console.log('PASS part finishes mirror native publish rules');
const {frameGeometry,hitHandle}=await import('../web/tools.js');
const surface={canvas:{clientWidth:800,clientHeight:600},m:{size:[1,3,1],min:[0,0,0],
 paint:[1,1.5,.5,1,0,0,0,0,1]},zoom:2,pan:[4,-5],view:'right',
 basis:{right:[0,1,0],up:[0,0,1],eye:[1,0,0]}};
const shape={...row,x:50,y:50,w:25,h:30};
const frame=frameGeometry(shape,surface);
assert.deepEqual(frame.center,[404,295]);
assert.deepEqual(frame.corners[0],[329,265]);
assert.equal(hitHandle(frame,...frame.rotate),'r');
assert.equal(hitHandle(frame,...frame.corners[1]),'t');
assert.equal(hitHandle(frame,...frame.center),null);
const rotated=frameGeometry({...shape,angle:90},surface);
assert.deepEqual(rotated.corners[0],[434,220]);
for(const guide of [frame,rotated]){
  for(const [x,y] of guide.corners){
    const dx=Math.sign(x-guide.center[0]),dy=Math.sign(y-guide.center[1]);
    assert.equal(hitHandle(guide,x+dx*4,y+dy*4),'t');
    assert.equal(hitHandle(guide,x+dx*12,y+dy*12),'r');
    assert.equal(hitHandle(guide,x-dx*12,y-dy*12),null);
    assert.equal(hitHandle(guide,x+dx*25,y+dy*25),null);
  }
}
assert.equal(frameGeometry({...shape,visible:false},surface),null);
const atlasOnCar=frameGeometry({...shape,plane:'atlas'},surface);
assert.deepEqual(transform('w',shape,[0,0],[80,60],atlasOnCar.center,atlasOnCar.basis,false),{x:60,y:60});
assert.equal(frameGeometry(shape,{...surface,view:'uv'}),null);
const uv=frameGeometry({...shape,plane:'atlas'},{...surface,view:'uv'});
assert.deepEqual(uv.center,[400,300]);
assert.deepEqual(uv.corners[0],[325,210]);
assert.equal(transform('r',shape,[30,0],[20,15],[0,0],[[1,0],[0,1]],true).angle,30);
assert.equal(transform('r',shape,[30,0],[20,15],[0,0],[[-1,0],[0,1]],true).angle,-30);
console.log('PASS projected frame, rotated extents, UV, handles, visibility, snap and mirror');
