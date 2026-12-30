import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {basename} from 'node:path';
import {mesh} from '../web/render.js';
import {screenHit,followSurface,topSpot,placeLayer} from '../web/tools.js';
import {openDesign,serialize} from '../web/project.js';

function panel(z){
  return Float32Array.from([[0,0],[2,0],[0,4],[0,4],[2,0],[2,4]].flatMap(([x,y])=>[x,y,z,0,0,1,0,0,0]));
}
const r={m:{size:[2,4,1],min:[0,0,0],paint:panel(1)},basis:{right:[1,0,0],up:[0,1,0],eye:[0,0,1]},
  canvas:{clientWidth:1000,clientHeight:800},view:'top',zoom:2,pan:[10,-10]};
const original={plane:'sides',x:50,y:64,w:20,h:20,angle:24,visible:true,opacity:88,flip:true,readable:true,
  type:'text',name:'test',text:'Car',font:0,italic:true,color:'#ffffff'};
assert.deepEqual(screenHit(r,510,390).point,[.5,.5,1]);
assert.equal(screenHit(r,100,100),null);
const hit=screenHit(r,610,190);
const top=followSurface(original,'sides',hit,r);
assert.deepEqual(top,{plane:'top',x:75,y:25,w:40,h:5});
assert.deepEqual({...original,...top,...placeLayer(top,'sides',{x:50,y:64},r.m.size)},original);
const d={version:2,id:'',paint:'#ffffff',code:'comet7',name:'Test',layers:[{...original,...top}]};
assert.deepEqual(serialize(await openDesign(d,[{code:d.code}] )).layers[0],d.layers[0]);
r.m.others=panel(1.05);
assert.equal(topSpot(r,'roof'),null);
assert.equal(followSurface(original,'top',screenHit(r,610,190),r),null);
r.m.others=panel(.95);
assert.equal(screenHit(r,610,190).paintable,true);
for(const [plane,normal,x] of [['left',[-1,0,0],25],['right',[1,0,0],75],['front',[0,1,0],25],['rear',[0,-1,0],75]]){
  const next=followSurface(top,'top',{paintable:true,normal,point:[.75,.75,.75]},{m:r.m,basis:{eye:normal}});
  assert.deepEqual([next.plane,next.x,next.y],[plane,x,25]);
}
// Optional private VinylBridge mesh captures. Keep vehicle data outside the test suite.
for(const path of process.argv.slice(2)){
  const data=readFileSync(path);
  r.m=mesh(data.buffer.slice(data.byteOffset,data.byteOffset+data.byteLength));
  const [width,length]=r.m.size, scale=400*r.zoom/Math.max(...r.m.size);
  for(const zone of ['hood','roof','trunk']){
    const spot=topSpot(r,zone);
    if(zone==='roof' && basename(path)==='comet7.veh'){
      assert.equal(spot,null);
      continue;
    }
    assert.ok(spot,zone);
    const target=screenHit(r,510+(spot.x/100-.5)*scale*width,390+(spot.y/100-.5)*scale*length);
    const moved=followSurface(original,'sides',target,r);
    assert.equal(moved.plane,'top');
    assert.ok(Math.hypot(moved.x-spot.x,moved.y-spot.y)<1e-5);
  }
  console.log(basename(path),'top placement passed');
}
console.log('Surface placement, scale, occlusion and project round trip passed');
