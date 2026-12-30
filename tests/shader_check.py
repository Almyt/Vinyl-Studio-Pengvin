"""Optional Mesa EGL/GLES3 shader compilation test (no browser or game needed)."""
import ctypes as C, re, pathlib, os
os.environ.setdefault("EGL_PLATFORM","surfaceless")
egl=C.CDLL("libEGL.so.1");gl=C.CDLL("libGLESv2.so.2")
def fn(lib,name,restype,*argtypes):
    f=getattr(lib,name);f.restype=restype;f.argtypes=argtypes;return f
P=C.c_void_p;I=C.c_int;U=C.c_uint;IP=C.POINTER(I);S=C.c_char_p
display=fn(egl,"eglGetDisplay",P,P)(None)
a,b=I(),I()
assert fn(egl,"eglInitialize",U,P,IP,IP)(display,C.byref(a),C.byref(b))
assert fn(egl,"eglBindAPI",U,U)(0x30A0)
attrs=(I*13)(0x3033,1,0x3040,0x40,0x3024,8,0x3023,8,0x3022,8,0x3021,8,0x3038)
conf=P();n=I()
assert fn(egl,"eglChooseConfig",U,P,IP,C.POINTER(P),I,IP)(display,attrs,C.byref(conf),1,C.byref(n)) and n.value
ctx=fn(egl,"eglCreateContext",P,P,P,P,IP)(display,conf,None,(I*3)(0x3098,3,0x3038))
surf=fn(egl,"eglCreatePbufferSurface",P,P,P,IP)(display,conf,(I*5)(0x3057,1,0x3056,1,0x3038))
assert ctx and surf and fn(egl,"eglMakeCurrent",U,P,P,P,P)(display,surf,surf,ctx)
src=pathlib.Path(__file__).resolve().parents[1]/"web/render.js"
shaders=dict(re.findall(r"const (\w+)\s*=\s*`(.*?)`;",src.read_text(),re.S))
create=fn(gl,"glCreateShader",U,U);source=fn(gl,"glShaderSource",None,U,I,C.POINTER(S),IP)
compile=fn(gl,"glCompileShader",None,U);get=fn(gl,"glGetShaderiv",None,U,U,IP);info=fn(gl,"glGetShaderInfoLog",None,U,I,IP,P)
createp=fn(gl,"glCreateProgram",U);attach=fn(gl,"glAttachShader",None,U,U);link=fn(gl,"glLinkProgram",None,U)
for vert,frag in [("vs","bake"),("vs","preview"),("quadvs","quadfs"),("vs","strokefs")]:
    p=createp()
    for name,kind in [(vert,0x8B31),(frag,0x8B30)]:
        sh=create(kind);s=S(shaders[name].encode());source(sh,1,C.byref(s),None);compile(sh);ok=I();get(sh,0x8B81,C.byref(ok))
        if not ok.value: buf=C.create_string_buffer(8192);info(sh,8192,None,buf);raise RuntimeError(name+': '+buf.value.decode())
        attach(p,sh)
    link(p);ok=I();fn(gl,"glGetProgramiv",None,U,U,IP)(p,0x8B82,C.byref(ok))
    if not ok.value: buf=C.create_string_buffer(8192);fn(gl,"glGetProgramInfoLog",None,U,I,IP,P)(p,8192,None,buf);raise RuntimeError(buf.value.decode())
    print("PASS",vert,frag)

# Render the real bake shader into a small asymmetric grid, with positions
# interpolated from UVs. Compare every texel to Artwork.Ink.Sample coverage.
import math
F=C.c_float
vsrc="""#version 300 es
uniform float side;out vec3 P;out vec3 n;out vec2 tex;
void main(){
 tex=vec2(gl_VertexID==1?2.:0.,gl_VertexID==2?2.:0.);
 P=vec3(side,tex.x,1.-tex.y);n=vec3(1.,0.,0.);
 gl_Position=vec4(tex*2.-1.,0.,1.);
}"""
p=createp()
for code,kind in [(vsrc,0x8B31),(shaders["bake"],0x8B30)]:
    sh=create(kind);source(sh,1,C.byref(S(code.encode())),None);compile(sh);attach(p,sh)
link(p)
fn(gl,"glGetProgramiv",None,U,U,IP)(p,0x8B82,C.byref(ok))
assert ok.value
fn(gl,"glUseProgram",None,U)(p)
w,h=103,87
surface=fn(egl,"eglCreatePbufferSurface",P,P,P,IP)(display,conf,(I*5)(0x3057,w,0x3056,h,0x3038))
assert fn(egl,"eglMakeCurrent",U,P,P,P,P)(display,surface,surface,ctx)
fn(gl,"glViewport",None,I,I,I,I)(0,0,w,h)
def uniform(name, *values):
    loc=fn(gl,"glGetUniformLocation",I,U,S)(p,name.encode())
    assert loc>=0,name
    integer=type(values[0]) is int
    fn(gl,"glUniform"+str(len(values))+("i" if integer else "f"),None,I,*([I if integer else F]*len(values)))(loc,*values)
uniform("center",.43,.57)
uniform("extent",.83,.72)
uniform("ang",.392)
uniform("alpha",.6)
uniform("ratio",1.24)
uniform("color",.2,.4,.6)
uniform("plane",7)
uniform("flip",1)
for shape in [0,1,4,5,6,7]:
    uniform("shape",shape)
    fn(gl,"glClear",None,U)(0x4000)
    fn(gl,"glDrawArrays",None,U,I,I)(4,0,3)
    buf=(C.c_ubyte*(w*h*4))()
    fn(gl,"glReadPixels",None,I,I,I,I,U,U,P)(0,0,w,h,0x1908,0x1401,buf)
    errors=0
    for i in range(w*h):
        dx=((i%w+.5)/w-.43)*1.24
        dy=(i//w+.5)/h-.57
        x=-(dx*math.cos(.392)+dy*math.sin(.392))/(.83*1.24)
        y=(dy*math.cos(.392)-dx*math.sin(.392))/.72
        r=x*x+y*y
        covered=abs(x)<=.5 and abs(y)<=.5
        if shape==1: covered &= r<=.25
        if shape==5: covered &= abs(x+abs(y)*1.24-.31)<=.185
        if shape==6:
            sector=abs(math.remainder(math.atan2(x,-y),math.tau/5))
            covered &= math.sqrt(r)*math.cos(sector-1.256637)<=.1545085
        if shape==7: covered &= .161<=r<=.25
        expected=(51,102,153,153) if covered else (0,0,0,0)
        if max(abs(a-b) for a,b in zip(buf[4*i:4*i+4],expected))>1:errors+=1
    # Allow one boundary pixel for implementation-specific float precision.
    assert errors<=1,(shape,errors,list(buf[:4]))
    print("PASS shape",shape,"different pixels",errors,"of",w*h)

# Texture and text use the same local coordinates. Upload two premultiplied
# texels with different alpha, then stack layers with source-over blending.
texture=U()
fn(gl,"glGenTextures",None,I,C.POINTER(U))(1,C.byref(texture))
fn(gl,"glBindTexture",None,U,U)(0x0de1,texture)
for flag in (0x2800,0x2801):
    fn(gl,"glTexParameteri",None,U,U,I)(0x0de1,flag,0x2600)
fn(gl,"glTexImage2D",None,U,I,I,I,I,I,U,U,P)(0x0de1,0,0x1908,2,1,0,0x1908,0x1401,
    (C.c_ubyte*8)(128,0,0,128,0,255,0,255))
uniform("center",.5,.5)
uniform("extent",1.,1.)
uniform("ang",0.)
uniform("ratio",1.)
uniform("alpha",1.)
uniform("flip",0)
uniform("plane",0)
uniform("side",.75)
uniform("readable",1)
fn(gl,"glEnable",None,U)(0x0be2)
fn(gl,"glBlendFuncSeparate",None,U,U,U,U)(0x302,0x303,1,0x303)
def sample(x,y):
    px=(C.c_ubyte*4)()
    fn(gl,"glReadPixels",None,I,I,I,I,U,U,P)(x,y,1,1,0x1908,0x1401,px)
    return list(px)
def draw(kind):
    uniform("shape",kind)
    fn(gl,"glDrawArrays",None,U,I,I)(4,0,3)
fn(gl,"glClear",None,U)(0x4000)
draw(2)
assert sample(15,35)==[128,0,0,128] and sample(90,35)==[0,255,0,255]
uniform("flip",1)
uniform("color",0.,0.,1.)
uniform("alpha",.5)
draw(3)
for x,expected in [(15,[64,0,128,192]),(90,[0,191,64,255])]:
    actual=sample(x,35)
    assert max(abs(a-b) for a,b in zip(actual,expected))<=1,(actual,expected)
print("PASS flipped glyph alpha, transparent sprite and overlapping layers")
uniform("side",.25)
uniform("alpha",1.)
for flip in [0,1]:
    uniform("flip",flip)
    fn(gl,"glClear",None,U)(0x4000)
    draw(2)
    assert sample(15,35)==([128,0,0,128] if flip else [0,255,0,255])
print("PASS readable mirror XOR flip")
