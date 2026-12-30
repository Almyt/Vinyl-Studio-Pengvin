"""Generate a local DOM smoke test on stdout. Renderer, vehicle and server are simulated."""
import argparse
import base64
import sys
from pathlib import Path
parser=argparse.ArgumentParser(description=__doc__)
parser.add_argument('--windows',type=Path,help='Private Comet S2 fixture. Output HTML contains private artwork.')
args=parser.parse_args()
w=Path(__file__).resolve().parents[1]/'web'
html=(w/'index.html').read_text().replace('<link rel="stylesheet" href="/style.css">','<style>'+(w/'style.css').read_text()+'</style>')
code=''
for name in ['text','project','tools','editor']:
 s=(w/(name+'.js')).read_text()
 s='\n'.join(l for l in s.splitlines() if not l.startswith('import ')).replace('export function ','function ').replace('export async function ','async function ').replace('export const ','const ')
 code+=s+'\n'
code=code[:code.rindex('try {\n  r = new Renderer')]
code+="""
r={m:{size:[1,3,1]},paintColor:'#788c97',view:'3d',update(){},draw(){},setParts(){}};
state={works:[],ready:false,supported:[],preview:true};all=[{code:'comet7',name:'Comet S2'}];code='comet7';
names();updateStatus();refresh();
for(const id of ['rect','oval','slash','ring','chevron','star','text'])$(id).click();
check(layers.length===7);
check($('importedFont').hidden && !$('legacy') && layers[6].font===undefined);
check(serialized().layers[6].mask.startsWith('data:image/png;base64,'));
Object.assign(layers[6],{font:4,italic:false});refresh();
check(!$('importedFont').hidden && $('fontName').textContent==='Georgia');
$('italic').click();
check(serialized().layers[6].font===4&&layers[6].italic);
$('duplicate').click();$('remove').click();$('undo').click();check(layers.length===8);
$('redo').click();check(layers.length===7);
$('text').click();check(serialized().layers[7].mask.startsWith('data:image/png;base64,'));
$('undo').click();check(layers.length===7);
let failed=false;
try{sprite(layers[6])}catch(e){failed=e.message.includes('Georgia')}
check(failed);
setMetadata('Wrap','First\\r\\nSecond');
const unavailable={id:'splitter_01',group:'splitter',color:'#ffffff',finish:'Livery'};
parts=[unavailable];partErrors.set(unavailable,'No geometry');syncParts();
check(r.partError.includes('splitter_01') && $('template').disabled && $('applyPart').disabled);
catalog=[{id:'mirror',group:'mirror',name:'Mirror',paintMethod:'material',canExport:true,canProject:true}];
syncParts();
check(!$('applyPart').disabled && $('finish').options[2].disabled && !$('finish').options[1].disabled);
check(serialized().parts[0]===unavailable);
$('chosenParts').firstChild.click();
check(!r.partError && !parts.length);
$('undo').click();
check(r.partError && serialized().parts[0]===unavailable && serialized().description==='First\\r\\nSecond');
$('redo').click();check(!r.partError);
r.canvas=$('canvas'); r.pan=[0,0]; r.zoom=2;
r.view='right';r.basis={right:[0,1,0],up:[0,0,1],eye:[1,0,0]};
r.draw=updateFrame;r.update=updateFrame;
const c=r.canvas;
c.setPointerCapture=()=>{};
function pointer(event,x,y){
  const rect=c.getBoundingClientRect();
  c.dispatchEvent(new PointerEvent('pointer'+event,{clientX:x+rect.left,clientY:y+rect.top,pointerId:91,button:0}));
}
function gestureTest(origin,destination){
  pointer('down',...origin);pointer('move',...destination);pointer('up',...destination);updateFrame();
}
check($('tools').querySelector('[data-tool=w]').classList.contains('chosen'));
check($('libraryChoice').hidden);
const chosen=layers[selected];
const frameTest=()=>frameGeometry(chosen,r);
updateFrame();check(!$('frame').hasAttribute('hidden'));
const [cx,cy]=frameTest().center, oldX=chosen.x;
gestureTest([cx,cy],[cx+20,cy]);check(chosen.x>oldX);
const {corners,center}=frameTest(), oldWidth=chosen.w;
gestureTest(corners[0],corners[0].map((v,i)=>2*v-center[i]));
check(chosen.w>oldWidth*1.8);
const outside=frameTest().corners[1].map((v,i)=>v+(i?-12:12));
pointer('move',...outside);check($('gesture').textContent.includes('Rotate'));
gestureTest(outside,[center[0]+center[1]-outside[1],center[1]+outside[0]-center[0]]);
check(Math.abs(chosen.angle-90)<3 && chosen.w>oldWidth*1.8);
$('undo').click();
const handle=frameGeometry(layers[selected],r).rotate;
gestureTest(handle,[center[0]+50,center[1]]);
check(Math.abs(layers[selected].angle-90)<3);
$('tools').querySelector('[data-tool=q] svg').dispatchEvent(new MouseEvent('click',{bubbles:true}));
check($('frame').hasAttribute('hidden'));
$('tools').querySelector('[data-tool=w]').click();
check(fontIssue(chosen).includes('Georgia'));
$('feedback').hidden=false;
$('undo').click();$('undo').click();$('undo').click();
check(layers[selected].x===oldX && layers[selected].angle===0);
const panel=(z,lo,hi)=>Float32Array.from([[0,lo],[1,lo],[0,hi],[0,hi],[1,lo],[1,hi]]
  .flatMap(([x,y])=>[x,y,z,0,0,1,0,0,0]));
Object.assign(r.m,{min:[0,0,0],paint:panel(1,0,3),others:panel(1.05,1,2)});
r.basis={right:[1,0,0],up:[0,1,0],eye:[0,0,1]};
$('views').querySelector('[data-view=top]').click();
const before=JSON.stringify(layers[selected]);
check(layers[selected].plane==='sides' && $('frame').hasAttribute('hidden'));
const mx=c.clientWidth/2,my=c.clientHeight/2;
gestureTest([mx,my],[mx+5,my]);
check(JSON.stringify(layers[selected])===before && $('surfaceNote').textContent.includes('cannot'));
gestureTest([mx,my],[mx,my-c.clientHeight*.24]);
check(layers[selected].plane==='top' && layers[selected].y<30 && layers[selected].font===4);
check(!$('frame').hasAttribute('hidden'));
$('undo').click();
check(layers[selected].plane==='sides' && layers[selected].x===oldX);
const clickZone=zone=>$('placement').querySelector('[data-zone='+zone+']').click();
clickZone('trunk');
check(layers[selected].plane==='top' && layers[selected].y>70);
const last=JSON.stringify(layers[selected]);
clickZone('roof');
check(JSON.stringify(layers[selected])===last && $('surfaceNote').textContent.includes('unchanged'));
clickZone('hood');
check(layers[selected].y<30);
$('text').click();
check(layers[selected].plane==='top' && layers[selected].y<30 && $('importedFont').hidden);
check(serialized().layers[selected].mask.startsWith('data:image/png;base64,'));
updateFrame();
localFamilies=['DejaVu Sans','DejaVu Serif'];
$('browseFonts').click();
$('windowsFonts').click();
check($('fontList').querySelectorAll('button').length===5);
$('allFonts').click();
$('fontSearch').value='serif';
$('fontSearch').dispatchEvent(new Event('input'));
check($('fontList').querySelectorAll('button').length===1);
$('fontList').querySelector('button').click();
check(!$('fontBrowser').open && layers[selected].family==='DejaVu Serif');
$('italic').click();
const label=serialized().layers[selected];
check(label.family==='DejaVu Serif' && label.italic && label.mask.startsWith('data:image/png;base64,'));
check(sprite(layers[selected])!==sprite({...layers[selected],family:'DejaVu Sans'}));
$('undo').click();check(!layers[selected].italic);
$('undo').click();check(!layers[selected].family);
$('redo').click();
$('zoomIn').click();check($('zoom').textContent==='101%');
$('palette').children[3].click();check(r.paintColor==='#c03936');
$('undo').click();check(r.paintColor==='#788c97');
check(!$('format') && $('r-opacity').style.getPropertyValue('--fill')==='100%');
check(!document.querySelectorAll('aside').length || [...document.querySelectorAll('aside')].every(a=>a.scrollWidth<=a.clientWidth+1));
say('PASS · Move, corner rotate, scaling, undo, fonts, zoom, sliders and paint');
"""
if args.windows:
 sys.path.insert(0,str(w.parent))
 from project_io import translate
 _,payload=translate(args.windows.read_bytes(),'open',{'comet7'})
 # Embed bytes as base64. Project strings must never enter script markup.
 code+='const decoded=Uint8Array.from(atob("'+base64.b64encode(payload).decode()+'"),x=>x.charCodeAt(0));\n'
 code+="""
(async()=>{
 const d=await openDesign(JSON.parse(new TextDecoder().decode(decoded)),all,img);
 check(d.code==='comet7'&&d.layers[0]._image.naturalWidth>0&&d.layers[1].type==='text');
 check(d.layers[1].text==='windows!'&&d.layers[1].font===0);
 check(serialize(d).layers[0].src===JSON.parse(new TextDecoder().decode(decoded)).layers[0].src);
 say('PASS · supplied project decoded with browser JPEG loader');
 document.body.style.border='4px solid #00ff00';
})().catch(e=>say(e.message));
"""
else:
 code+="document.body.style.border='4px solid #00ff00';"

html=html[:html.index('<script type="module"')]+'''<script>window.onerror=function(m,s,l){document.getElementById('notice').textContent=m+' at '+l};</script><script>'''+code+'</script>'
print(html)
