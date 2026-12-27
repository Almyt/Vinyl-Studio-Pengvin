// Projection mathematics adapted from Vinyl Studio by drdredd007 and contributors (MIT).
const N=2048;
export function mesh(data){
 const dv=new DataView(data);let o=0;
 function u(){if(o+4>dv.byteLength)throw Error('Truncated vehicle');const v=dv.getUint32(o,true);o+=4;return v}
 function f(){if(o+4>dv.byteLength)throw Error('Truncated vehicle');const v=dv.getFloat32(o,true);o+=4;if(!Number.isFinite(v))throw Error('Invalid coordinate');return v}
 function byte(){return dv.getUint8(o++)}
 if(u()!==0x33484556)throw Error('Bad VEH3');
 const wc=u();if(wc>32)throw Error('Bad wheel count');let wheels=[];for(let i=0;i<wc;i++)wheels.push([f(),f(),f()]);
 const nv=u(),nt=u();if(nv>1200000||nt>1800000||!nv||!nt)throw Error('Bad mesh count');
 let verts=new Float32Array(nv*8),indices=[],kinds=[],done=0,faces=0;
 let min=[Infinity,Infinity,Infinity],max=[-Infinity,-Infinity,-Infinity];
 while(done<nv){let m=u(),n=u();if(!m||m>nv-done||n>nt-faces)throw Error('Bad mesh group');
 for(let i=0;i<m;i++){for(let j=0;j<8;j++)verts[(done+i)*8+j]=f();byte()}
 for(let i=0;i<n;i++){let abc=[u(),u(),u()],k=byte();if(abc.some(v=>v>=m))throw Error('Bad triangle');abc=abc.map(v=>v+done);indices.push(...abc);kinds.push(k);if(k===1)for(let v of abc)for(let j=0;j<3;j++){min[j]=Math.min(min[j],verts[v*8+j]);max[j]=Math.max(max[j],verts[v*8+j]);}}
 done+=m;faces+=n}
 if(faces!==nt||o!==dv.byteLength||min.some((v,i)=>!Number.isFinite(v)||v===max[i]))throw Error('Invalid paintable body');
 const size=max.map((v,i)=>v-min[i]),paint=[],others=[];
 for(let i=0;i<nt;i++){let out=kinds[i]===1?paint:others;for(let j=0;j<3;j++){const v=indices[i*3+j]*8;for(let l=0;l<8;l++)out.push(verts[v+l]);out.push(kinds[i]);}}
 const radius=Math.min(.485,Math.max(.255,size[0]*.18)),depth=Math.min(.155,Math.max(.085,size[0]*.064));
 // Preview-only procedural wheel guides; not included in exported UV artwork.
 for(let c of wheels){let s=c[0]<0?-1:1;
  function ring(x1,r1,x2,r2,k){for(let i=0;i<48;i++){
   let a=i*Math.PI/24,b=(i+1)*Math.PI/24;
   function v(x,r,t){let nn=[s*(r1-r2),Math.cos(t)*(x2-x1),Math.sin(t)*(x2-x1)];let n=Math.hypot(...nn)||1;return [c[0]+s*x*depth,c[1]+r*radius*Math.cos(t),c[2]+r*radius*Math.sin(t),...nn.map(z=>z/n),0,0,k]}
   let p=v(x1,r1,a),q=v(x1,r1,b),r=v(x2,r2,b),z=v(x2,r2,a);others.push(...p,...q,...r,...p,...r,...z);
  }}
  ring(-1,0,-1,.88,4);ring(-1,.88,-.75,1,4);ring(-.75,1,.75,1,4);ring(.75,1,1,.88,4);ring(1,.88,1,.70,4);ring(1,.70,.9,.66,5);ring(.9,.66,.68,0,6);ring(.68,.28,1.05,.17,5);ring(1.05,.17,1.05,0,6);
 }
 return {min,size,paint:new Float32Array(paint),others:new Float32Array(others)};
}
const vs=`#version 300 es
layout(location=0)in vec3 pos;layout(location=1)in vec3 normal;layout(location=2)in vec2 uv;layout(location=3)in float kind;
out vec3 P;out vec3 n;out vec2 tex;out float K;
uniform vec3 lo,sz,right,up,eye;uniform float zoom,aspect;uniform int mode;
void main(){P=(pos-lo)/sz;n=normal;tex=uv;K=kind;
 if(mode==0)gl_Position=vec4(uv*2.-1.,0.,1.);
 else {vec3 p=(pos-lo-sz*.5)/max(max(sz.x,sz.y),sz.z);gl_Position=vec4(dot(p,right)*zoom/aspect,dot(p,up)*zoom,-dot(p,eye)*.8,1.);}
}`;
const bake=`#version 300 es
precision highp float;in vec3 P;in vec3 n;in vec2 tex;out vec4 outColor;
uniform int plane,shape,flip,readable,mask;uniform vec2 center,extent;uniform float ang,alpha,ratio;uniform vec3 color;uniform sampler2D sprite;
void main(){
 if(mask==1){outColor=vec4(1);return;}
 vec3 N=normalize(n);vec2 q;float d=1.;bool mirror=false;
 if(plane==0){q=vec2(P.y,1.-P.z);d=abs(N.x);mirror=P.x<.5&&readable==1&&(shape==2||shape==3);}
 else if(plane==1){q=vec2(1.-P.y,1.-P.z);d=-N.x;}
 else if(plane==2){q=vec2(P.y,1.-P.z);d=N.x;}
 else if(plane==3){q=vec2(P.x,1.-P.y);d=N.z;}
 else if(plane==4){q=vec2(1.-P.x,1.-P.z);d=N.y;}
 else if(plane==5){q=vec2(P.x,1.-P.z);d=-N.y;}
 else if(plane==6){q=vec2(P.y,1.-P.z);}
 else q=tex;
 if(d<.095)discard;
 q=(q-center)*vec2(ratio,1.);
 vec2 r=vec2(q.x*cos(ang)+q.y*sin(ang),q.y*cos(ang)-q.x*sin(ang))/vec2(extent.x*ratio,extent.y);
 if((flip==1)!=mirror)r.x=-r.x;
 if(any(greaterThan(abs(r),vec2(.5))))discard;
 if(shape==1&&dot(r,r)>.25)discard;
 vec4 ink=vec4(color,1.);
 if(shape==2)ink=texture(sprite,r+.5);
 if(shape==3)ink.a=texture(sprite,r+.5).a;
 ink.a*=alpha*min(1.,(d-.095)*7.);
 outColor=ink;
}`;
const preview=`#version 300 es
precision highp float;in vec3 P;in vec3 n;in vec2 tex;in float K;out vec4 outColor;
uniform sampler2D atlas;uniform vec3 paint,eye;
void main(){vec3 N=normalize(n);vec3 c=paint;
 if(K<1.5&&K>.5){vec4 t=texture(atlas,tex);c=t.rgb+paint*(1.-t.a);}
 else if(K<.5)c=vec3(.16,.18,.21);
 else if(K<2.5)c=vec3(.085,.12,.15);
 else if(K<3.5)c=vec3(.18,.19,.2);
 else if(K<4.5)c=vec3(.055,.058,.065);
 else if(K<5.5)c=vec3(.47,.49,.5);
 else c=vec3(.14,.155,.17);
 float light=.40+.57*max(0.,dot(N,normalize(vec3(.4,.6,1.))));
 float shine=pow(max(0.,dot(reflect(-normalize(vec3(.4,.6,1.)),N),eye)),24.);
 outColor=vec4(c*light+vec3(.24)*shine,1.);
}`;
const quadvs=`#version 300 es
out vec2 uv;uniform float aspect;
void main(){vec2 p=vec2((gl_VertexID==1||gl_VertexID==2)?1.:-1.,(gl_VertexID>=2)?1.:-1.);uv=vec2(p.x*.5+.5,.5-p.y*.5);gl_Position=vec4(p.x*min(1.,1./aspect),p.y*min(1.,aspect),0.,1.);}
`;
const quadfs=`#version 300 es
precision highp float;in vec2 uv;out vec4 outColor;uniform sampler2D atlas;
void main(){vec4 c=texture(atlas,uv);float a=mod(floor(uv.x*32.)+floor(uv.y*32.),2.);outColor=vec4(c.rgb+(1.-c.a)*mix(vec3(.16),vec3(.23),a),1.);}
`;
function rgb(x){return [1,3,5].map(i=>parseInt(x.slice(i,i+2),16)/255)}
function norm(a){let d=Math.hypot(...a);return a.map(v=>v/d)}
function cross(a,b){return [a[1]*b[2]-a[2]*b[1],a[2]*b[0]-a[0]*b[2],a[0]*b[1]-a[1]*b[0]]}
export class Renderer{
 constructor(canvas){this.canvas=canvas;const g=this.g=canvas.getContext('webgl2',{antialias:true,alpha:false,preserveDrawingBuffer:true});if(!g)throw Error('WebGL2 unavailable. Enable browser hardware acceleration.');
  function prog(v,f){let p=g.createProgram();for(let [type,src] of [[g.VERTEX_SHADER,v],[g.FRAGMENT_SHADER,f]]){let s=g.createShader(type);g.shaderSource(s,src);g.compileShader(s);if(!g.getShaderParameter(s,g.COMPILE_STATUS))throw Error(g.getShaderInfoLog(s));g.attachShader(p,s);g.deleteShader(s)}g.linkProgram(p);if(!g.getProgramParameter(p,g.LINK_STATUS))throw Error(g.getProgramInfoLog(p));return p}
  this.bakeP=prog(vs,bake);this.previewP=prog(vs,preview);this.quadP=prog(quadvs,quadfs);
  this.atlas=g.createTexture();g.bindTexture(g.TEXTURE_2D,this.atlas);g.texImage2D(g.TEXTURE_2D,0,g.RGBA8,N,N,0,g.RGBA,g.UNSIGNED_BYTE,null);this.params();
  this.fbo=g.createFramebuffer();g.bindFramebuffer(g.FRAMEBUFFER,this.fbo);g.framebufferTexture2D(g.FRAMEBUFFER,g.COLOR_ATTACHMENT0,g.TEXTURE_2D,this.atlas,0);
  let d=g.createRenderbuffer();g.bindRenderbuffer(g.RENDERBUFFER,d);g.renderbufferStorage(g.RENDERBUFFER,g.DEPTH_COMPONENT16,N,N);g.framebufferRenderbuffer(g.FRAMEBUFFER,g.DEPTH_ATTACHMENT,g.RENDERBUFFER,d);
  if(g.checkFramebufferStatus(g.FRAMEBUFFER)!==g.FRAMEBUFFER_COMPLETE)throw Error('Unable to allocate 2048 atlas');g.bindFramebuffer(g.FRAMEBUFFER,null);
  this.sprite=g.createTexture();g.bindTexture(g.TEXTURE_2D,this.sprite);this.params();g.texImage2D(g.TEXTURE_2D,0,g.RGBA,1,1,0,g.RGBA,g.UNSIGNED_BYTE,new Uint8Array([255,255,255,255]));this.view='3d';this.az=.9;this.el=.28;this.zoom=2.0;this.paintColor='#788c97';this.layers=[];new ResizeObserver(()=>this.draw()).observe(canvas);
 }
 params(){let g=this.g;g.texParameteri(g.TEXTURE_2D,g.TEXTURE_MIN_FILTER,g.LINEAR);g.texParameteri(g.TEXTURE_2D,g.TEXTURE_MAG_FILTER,g.LINEAR);g.texParameteri(g.TEXTURE_2D,g.TEXTURE_WRAP_S,g.CLAMP_TO_EDGE);g.texParameteri(g.TEXTURE_2D,g.TEXTURE_WRAP_T,g.CLAMP_TO_EDGE)}
 setMesh(m){this.m=m;let g=this.g;for(let k of ['paint','others']){if(this[k]){g.deleteVertexArray(this[k].vao);g.deleteBuffer(this[k].buf)}let vao=g.createVertexArray(),buf=g.createBuffer();g.bindVertexArray(vao);g.bindBuffer(g.ARRAY_BUFFER,buf);g.bufferData(g.ARRAY_BUFFER,m[k],g.STATIC_DRAW);let off=0;[3,3,2,1].forEach((n,i)=>{g.enableVertexAttribArray(i);g.vertexAttribPointer(i,n,g.FLOAT,false,36,off);off+=4*n});this[k]={vao,buf,n:m[k].length/9}}g.bindVertexArray(null);this.update(this.layers)}
 use(p){this.p=p;this.g.useProgram(p)}
 u(k,t,...v){let g=this.g,l=g.getUniformLocation(this.p,k);if(l!==null)g['uniform'+t](l,...v)}
 bounds(){this.u('lo','3fv',this.m.min);this.u('sz','3fv',this.m.size)}
 drawBuf(b){let g=this.g;if(b?.n){g.bindVertexArray(b.vao);g.drawArrays(g.TRIANGLES,0,b.n)}}
 beginBake(){let g=this.g;g.bindFramebuffer(g.FRAMEBUFFER,this.fbo);g.viewport(0,0,N,N);g.clearColor(0,0,0,0);g.clear(g.COLOR_BUFFER_BIT|g.DEPTH_BUFFER_BIT);g.enable(g.DEPTH_TEST);g.depthFunc(g.LESS);g.disable(g.CULL_FACE);this.use(this.bakeP);this.bounds();this.u('mode','1i',0)}
 update(layers){this.layers=layers;if(!this.m)return;let g=this.g;this.beginBake();this.u('mask','1i',0);g.enable(g.BLEND);g.blendFuncSeparate(g.SRC_ALPHA,g.ONE_MINUS_SRC_ALPHA,g.ONE,g.ONE_MINUS_SRC_ALPHA);g.activeTexture(g.TEXTURE0);g.bindTexture(g.TEXTURE_2D,this.sprite);this.params();this.u('sprite','1i',0);
 for(let l of layers){if(l.visible===false||l.opacity<=0)continue;let pl=['sides','left','right','top','front','rear','wrap','atlas'].indexOf(l.plane);
 this.u('plane','1i',pl);this.u('shape','1i',['rect','oval','image','text'].indexOf(l.type));this.u('center','2f',l.x/100,l.y/100);this.u('extent','2f',Math.max(.01,l.w/100),Math.max(.01,l.h/100));this.u('ang','1f',l.angle*Math.PI/180);this.u('alpha','1f',l.opacity/100);this.u('color','3fv',rgb(l.color));this.u('flip','1i',+l.flip);this.u('readable','1i',+l.readable);
 let s=this.m.size;this.u('ratio','1f',pl===7?1:pl===3?s[0]/s[1]:pl===4||pl===5?s[0]/s[2]:s[1]/s[2]);
 if(l.type==='image'||l.type==='text'){let source=l._image;if(l.type==='text'){const c=document.createElement('canvas'),x=c.getContext('2d');x.font='bold 160px sans-serif';c.width=Math.min(4096,Math.max(1,Math.ceil(x.measureText(l.text||' ').width+20)));c.height=200;x.font='bold 160px sans-serif';x.textBaseline='middle';x.fillStyle='#fff';x.fillText(l.text||' ',10,100);source=c}if(!source)continue;g.texImage2D(g.TEXTURE_2D,0,g.RGBA,g.RGBA,g.UNSIGNED_BYTE,source)}else g.texImage2D(g.TEXTURE_2D,0,g.RGBA,1,1,0,g.RGBA,g.UNSIGNED_BYTE,new Uint8Array([255,255,255,255]));
 g.clear(g.DEPTH_BUFFER_BIT);this.drawBuf(this.paint);
 }
 g.disable(g.BLEND);g.bindFramebuffer(g.FRAMEBUFFER,null);this.draw();
 }
 draw(){let g=this.g,c=this.canvas,w=Math.max(1,Math.round(c.clientWidth*devicePixelRatio)),h=Math.max(1,Math.round(c.clientHeight*devicePixelRatio));if(c.width!==w||c.height!==h){c.width=w;c.height=h}g.bindFramebuffer(g.FRAMEBUFFER,null);g.viewport(0,0,w,h);g.clearColor(.095,.13,.16,1);g.clear(g.COLOR_BUFFER_BIT|g.DEPTH_BUFFER_BIT);if(!this.m)return;
 g.activeTexture(g.TEXTURE0);g.bindTexture(g.TEXTURE_2D,this.atlas);
 if(this.view==='uv'){g.disable(g.DEPTH_TEST);this.use(this.quadP);this.u('aspect','1f',w/h);this.u('atlas','1i',0);g.bindVertexArray(null);g.drawArrays(g.TRIANGLE_FAN,0,4);return}
 let e={left:[-1,0,0],right:[1,0,0],front:[0,1,0],rear:[0,-1,0],top:[0,0,1]}[this.view]||[Math.sin(this.az)*Math.cos(this.el),Math.cos(this.az)*Math.cos(this.el),Math.sin(this.el)];let r=norm(cross(this.view==='top'?[0,1,0]:[0,0,1],e)),up=cross(e,r);
 g.enable(g.DEPTH_TEST);this.use(this.previewP);this.bounds();this.u('mode','1i',1);this.u('eye','3fv',e);this.u('right','3fv',r);this.u('up','3fv',up);this.u('zoom','1f',this.zoom);this.u('aspect','1f',w/h);this.u('paint','3fv',rgb(this.paintColor));this.u('atlas','1i',0);this.drawBuf(this.paint);

 this.drawBuf(this.others);
 }
 read(){let g=this.g,p=new Uint8Array(N*N*4);g.bindFramebuffer(g.FRAMEBUFFER,this.fbo);g.readPixels(0,0,N,N,g.RGBA,g.UNSIGNED_BYTE,p);g.bindFramebuffer(g.FRAMEBUFFER,null);return p}
 export(template=false){let g=this.g,p=this.read();this.beginBake();this.u('mask','1i',1);g.activeTexture(g.TEXTURE0);g.bindTexture(g.TEXTURE_2D,this.sprite);this.u('sprite','1i',0);g.disable(g.BLEND);this.drawBuf(this.paint);let mask=this.read();this.update(this.layers);
 let pixels=new Uint8ClampedArray(p);
 if(template){for(let i=0;i<pixels.length;i+=4){let a=mask[i+3];pixels[i]=pixels[i+1]=pixels[i+2]=a?180:0;pixels[i+3]=255;}}
 else{
  // UV islands plus a 10-pixel gutter. Never fill intentional transparency inside a chart.
  let seen=new Uint8Array(N*N),queue=new Int32Array(N*N),q=0,head=0;
  for(let i=0;i<seen.length;i++)if(mask[i*4+3])seen[i]=1;
  for(let i=0;i<seen.length;i++)if(seen[i]&&((i%N>0&&!seen[i-1])||(i%N<N-1&&!seen[i+1])||(i>=N&&!seen[i-N])||(i<N*(N-1)&&!seen[i+N])))queue[q++]=i;
  for(let step=0;step<10;step++){let end=q;while(head<end){let i=queue[head++];for(let j of [i%N?i-1:-1,i%N<N-1?i+1:-1,i-N,i+N])if(j>=0&&j<seen.length&&!seen[j]){seen[j]=1;queue[q++]=j;pixels.set(pixels.subarray(i*4,i*4+4),j*4)}}}
  for(let i=0;i<pixels.length;i+=4)if(pixels[i+3])for(let j=0;j<3;j++)pixels[i+j]=Math.min(255,Math.round(pixels[i+j]*255/pixels[i+3]));
 }
 const c=document.createElement('canvas');c.width=c.height=N;c.getContext('2d').putImageData(new ImageData(pixels,N,N),0,0);return c.toDataURL('image/png');
 }
}
