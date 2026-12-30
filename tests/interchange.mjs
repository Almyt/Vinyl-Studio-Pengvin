// Exercise browser file detection and transport, the real Python worker,
// editor open, edit and save. No network, game installation or fixture writes unless VINYL_EDITED_CASE is specified.
import fs from 'node:fs';
import {spawnSync} from 'node:child_process';
import {fileURLToPath} from 'node:url';
import assert from 'node:assert/strict';
import {readProject, writeProject, serialize, shapes} from '../web/project.js';
import {placeLayer} from '../web/tools.js';
import {sprite, installedFaces} from '../web/text.js';
import {portable, applyExtras} from '../web/effects.js';

const cars=[{code:'comet7'},{code:'dominator7'}];
const loadImage=async()=>({width:8,height:8});
const open=async blob=>readProject(blob,api,cars,loadImage);
const save=doc=>writeProject(serialize(doc),api,()=>{throw Error('Unexpected copy warning')});
async function api(path,options){
  assert.equal(options.method,'POST');
  const action=path.split('/')[1];
  const result=spawnSync(process.env.PYTHON||'python3',['-B','-c',[
    'import sys,json,project_io',
    'meta,payload=project_io.translate(sys.stdin.buffer.read(int(sys.argv[2])),sys.argv[1],{"comet7","dominator7"})',
    'sys.stdout.buffer.write(json.dumps(meta).encode()+b"\\n"+payload)'
  ].join('\n'),action,String(options.body.size)],{timeout:25000,cwd:fileURLToPath(new URL('../',import.meta.url)),
      input:Buffer.from(await options.body.arrayBuffer()),maxBuffer:28*1024*1024});
  if(result.status!==0) throw Error(result.stderr.toString());
  const i=result.stdout.indexOf(10);
  return new Response(result.stdout.subarray(i+1),{headers:{'X-Vinyl-Info':result.stdout.subarray(0,i).toString()}});
}
const types=new Set();
for(const path of process.argv.slice(2)){
  const input=new Blob([fs.readFileSync(path)]);
  const {design,format}=await open(input);
  assert.equal(format,path.endsWith('.vinyl')?'vinyl':'vinyl-linux');
  design.layers.forEach(l=>types.add(l.type));
  const baseline=serialize(design);
  const win=await save(design);
  assert.equal(win.format,'vinyl');
  const {design:again}=await open(win.blob);
  assert.deepEqual(serialize(again),baseline);
  const row=again.layers.find(l=>l.type==='text')||again.layers[0];
  row.angle=-21.25;row.flip=!row.flip;row.opacity=72;
  if(row.type==='text'){row.text='Still editable';row.italic=!row.italic}
  // Exercise an actual panel transfer without modifying the input sample.
  if(row.plane==='sides' && row.type==='text'){
    Object.assign(row,placeLayer(row,'top',{x:50,y:16},[2,4,1]));
  }
  const edited=await save(again);
  assert.deepEqual(serialize((await open(edited.blob)).design),serialize(again));
  if(path===process.env.VINYL_WINDOWS_SAMPLE && process.env.VINYL_EDITED_CASE)
    fs.writeFileSync(process.env.VINYL_EDITED_CASE,Buffer.from(await edited.blob.arrayBuffer()),{flag:'wx',mode:0o600});
  console.log('PASS direct open, round trip, edit, shared save, reopen',path);
}
if(process.argv.length>3)assert.deepEqual(types,new Set(shapes));
await assert.rejects(open(new Blob(['broken'])),/Expected a Vinyl Studio/);
const failure=async()=>{throw Error('Test failure')};
await assert.rejects(writeProject({layers:[]},failure,()=>true),/Test failure/);
const fake=async()=>new Response('test',{headers:{'X-Vinyl-Info':JSON.stringify({rasterized:true,warning:'Legacy text'})}});
assert.equal(await writeProject({layers:[]},fake,()=>false),null);
assert.equal((await writeProject({layers:[]},fake,()=>true)).format,'vinyl');
assert.equal(sprite({_mask:123}),123);
let accessed=false;
await assert.rejects(installedFaces([{type:'text',font:0}],async()=>[
  {family:'Unrelated',fullName:'Unrelated',blob(){accessed=true}}
]),/No matching/);
assert.equal(accessed,false);
console.log('PASS malformed input, save failure, copy confirmation and font privacy');

await assert.rejects(installedFaces([{type:'text',font:0}],async()=>{throw Error('Denied')}),/Load font files/);
console.log('PASS denied font access offers file picker');

// A small RGBA lettering mask with one transparent pixel exercises the real
// shared-copy path. Firefox separately checks capture from the Text button.
const mask='data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAIAAAACCAYAAABytg0kAAAAF0lEQVR4nAXBAQ0AAADCIGb/zhdA1argR9wH+weEfm4AAAAASUVORK5CYII=';
const systemText={version:2,code:'comet7',paint:'#ffffff',name:'System',id:'',parts:[],description:'',
  layers:[{type:'text',name:'Text',text:'Hi',visible:true,opacity:80,angle:15,flip:false,readable:true,
    plane:'top',x:50,y:16,w:20,h:10,color:'#223344',family:'DejaVu Serif',italic:true,mask}]};
const prompts=[];
const copy=await writeProject(systemText,api,message=>{prompts.push(message);return true});
assert.equal(copy.format,'vinyl');
assert.equal(prompts.length,1);
assert.match(prompts[0],/images in Windows/);
const restored=(await open(copy.blob)).design;
const decal=restored.layers[0];
assert.equal(decal.type,'text');
assert.ok(decal.mask.startsWith('data:image/png;base64,'));
assert.deepEqual([decal.family,decal.italic,decal.text],['DejaVu Serif',true,'Hi']);
assert.deepEqual([decal.plane,decal.y,decal.opacity,decal.angle],['top',16,80,15]);
const resaved=await writeProject(serialize(restored),api,()=>true);
assert.deepEqual(serialize((await open(resaved.blob)).design),serialize(restored));
console.log('PASS portable text, typeface, italic, placement and repeated .vinyl save');

// Editing extras survive save and reopen, and stay invisible to other readers.
{
  const shape=n=>({type:'rect',name:'Layer '+n,plane:'left',x:50,y:50,w:20,h:20,angle:0,opacity:100,
    color:'#ffffff',visible:true,flip:false,readable:true,text:''});
  for(const [count,extra] of [[1,{0:{locked:true}}],[9,{0:{locked:true,blend:2},8:{blend:22}}],[80,{3:{locked:true},79:{blend:1}}],[3,{}]]){
    const layers=Array.from({length:count},(_,i)=>({...shape(i),...extra[i]}));
    const doc=serialize({code:'comet7',name:'Extras',paint:'#788c97',id:'',layers,parts:[],description:''});
    assert.ok(doc.layers.every(l=>!('locked' in l)&&!('blend' in l)));
    const saved=await writeProject(doc,api,()=>true,portable(layers).extra);
    const {design}=await open(saved.blob);
    assert.deepEqual(design.layers,layers);
    if(process.env.VINYL_LOCK_CASE && count===9)
      fs.writeFileSync(process.env.VINYL_LOCK_CASE,Buffer.from(await saved.blob.arrayBuffer()),{mode:0o600});
  }
  const image={...shape(0),type:'image',src:'x',_image:{},text:'Hi'}, stroke={size:8,color:'#112233',opacity:100};
  const saved={type:'text',w:10,h:5,readable:true,italic:false,family:'',fx:{stroke}};
  const apply=(e,...more)=>applyExtras([image,...more],[e,...more.map(()=>({original:1}))],[]);
  assert.deepEqual(apply({effects:saved})[0].fx,{stroke});
  assert.equal(apply({effects:saved})[0].type,'text');
  assert.equal(apply({effects:{...saved,type:'star'}})[0].type,'star');
  const hidden={...image,src:'original',visible:false};
  const merged=apply({effects:{...saved,type:'image'}},hidden);
  assert.deepEqual([merged.length,merged[0].src,merged[0].visible],[1,'original',true]);
  for(const bad of [{...saved,family:'Absent'},{...saved,fx:{stroke:{...stroke,size:999}}},{...saved,fx:{stroke:{...stroke,color:'red'}}},
    {...saved,fx:{constructor:{}}},{...saved,fx:{}},{...saved,font:0,family:undefined},{...saved,type:'image'},{...saved,w:null}])
    assert.deepEqual(apply({effects:bad}),[image]);
  assert.deepEqual(apply({blend:99,lock:0,effects:7}),[image]);
  const fill={kind:'linear',angle:30,stops:[[0,'#112233',100],[40,'#ffffff',0],[100,'#445566',50]]};
  const box={type:'rect',w:20,h:20,readable:true,fill};
  assert.deepEqual(apply({effects:box})[0].fill,fill);
  assert.equal(apply({effects:box})[0].type,'rect');
  for(const bad of [{...fill,kind:'x'},{...fill,angle:null},{...fill,stops:fill.stops.slice(0,1)},{...fill,stops:[...fill.stops].reverse()},
    {...fill,stops:[[0,'red',100],[1,'#ffffff',100]]},{...fill,stops:Array(65).fill([0,'#ffffff',100])}])
    assert.deepEqual(apply({effects:{...box,fill:bad}}),[image]);
  const atlas={...image,plane:'atlas'};
  assert.deepEqual(applyExtras([atlas],[{effects:box}],[]),[atlas]);
  assert.equal(applyExtras([atlas],[{effects:{...box,x:50,y:50,angle:0,flip:false}}],[])[0].type,'rect');
  const wrapped=portable([{...shape(0),plane:'sides',cover:true}]);
  assert.equal(wrapped.rows[0].plane,'wrap');
  assert.ok(!('cover' in wrapped.rows[0]));
  assert.equal(applyExtras(wrapped.rows,wrapped.extra,[])[0].plane,'sides');
  console.log('PASS layer extras round trip and rejected values');
}
