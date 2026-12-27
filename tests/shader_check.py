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
shaders=dict(re.findall(r"const (\w+)=`(.*?)`;",src.read_text(),re.S))
create=fn(gl,"glCreateShader",U,U);source=fn(gl,"glShaderSource",None,U,I,C.POINTER(S),IP)
compile=fn(gl,"glCompileShader",None,U);get=fn(gl,"glGetShaderiv",None,U,U,IP);info=fn(gl,"glGetShaderInfoLog",None,U,I,IP,P)
createp=fn(gl,"glCreateProgram",U);attach=fn(gl,"glAttachShader",None,U,U);link=fn(gl,"glLinkProgram",None,U)
for vert,frag in [("vs","bake"),("vs","preview"),("quadvs","quadfs")]:
    p=createp()
    for name,kind in [(vert,0x8B31),(frag,0x8B30)]:
        sh=create(kind);s=S(shaders[name].encode());source(sh,1,C.byref(s),None);compile(sh);ok=I();get(sh,0x8B81,C.byref(ok))
        if not ok.value: buf=C.create_string_buffer(8192);info(sh,8192,None,buf);raise RuntimeError(name+': '+buf.value.decode())
        attach(p,sh)
    link(p);ok=I();fn(gl,"glGetProgramiv",None,U,U,IP)(p,0x8B82,C.byref(ok))
    if not ok.value: buf=C.create_string_buffer(8192);fn(gl,"glGetProgramInfoLog",None,U,I,IP,P)(p,8192,None,buf);raise RuntimeError(buf.value.decode())
    print("PASS",vert,frag)
