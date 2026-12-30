"""Drive the actual editor request handler without opening a listening socket."""
import io
import json
from types import SimpleNamespace
import unittest
from unittest.mock import patch
from email.message import Message

import project_io
import server


def request(action,raw,origin='http://127.0.0.1:8123',token=None):
    handler=server.API.__new__(server.API)
    handler.server=SimpleNamespace(server_port=8123)
    handler.headers=Message()
    handler.headers['Host']='127.0.0.1:8123'
    handler.headers['Content-Length']=str(len(raw))
    handler.headers['Origin']=origin
    handler.headers['X-Vinyl-Token']=server.secret if token is None else token
    handler.path='/api/project/'+action
    handler.rfile=io.BytesIO(raw)
    handler.wfile=io.BytesIO()
    handler.request_version='HTTP/1.1'
    handler.log_request=lambda *args:None
    with patch.object(server,'codes',{'comet7'}),patch.object(server,'preview_only',True):
        handler.do_POST()
    head,body=handler.wfile.getvalue().split(b'\r\n\r\n',1)
    return int(head.split()[1]),head,body


class Projects(unittest.TestCase):
    def test_roundtrip(self):
        doc=dict(version=2,name='Interchange',code='comet7',paint='#738191',id='',description='Test',
                 parts=[],layers=[dict(name='Bold',type='text',plane='left',x=50,y=72,w=21.5,h=13,
                    text='Lettering',font=1,italic=True,color='#ff5511',visible=True,angle=-12.5,
                    opacity=83,flip=True,readable=False)])
        status,headers,zipfile=request('save',json.dumps(doc).encode())
        self.assertEqual(status,200,zipfile[:150])
        self.assertTrue(zipfile.startswith(b'PK\x03\x04'))
        self.assertIn(b'X-Vinyl-Info:',headers)
        status,headers,raw=request('open',zipfile)
        self.assertEqual(status,200)
        self.assertIn(b'Cache-Control: no-store',headers)
        self.assertEqual(json.loads(raw),doc)

    def test_invalid(self):
        for action,payload in [('open',b'{}'),('open',b'PK\x03\x04bad'),('save',b'PK\x03\x04'),('save',b'{}')]:
            self.assertEqual(request(action,payload)[0],400)
        for kwargs in [dict(origin='https://example.org'),dict(token='invalid')]:
            self.assertEqual(request('save',b'{}',**kwargs)[0],403)
        with server.codec_guard:
            self.assertEqual(request('open',b'ignored')[0],409)

    def test_worker_limit(self):
        import subprocess
        with patch.object(project_io.subprocess,'run',side_effect=subprocess.TimeoutExpired('worker',20)):
            self.assertIn(b'time or memory',request('save',b'{}')[2])
        with patch.object(project_io,'MAX_BYTES',2):
            self.assertEqual(request('save',b'123')[0],400)

    def test_feedback_origin(self):
        from argparse import ArgumentTypeError
        self.assertEqual(server.feedback_link('https://gallery.example/'),'https://gallery.example/#feedback')
        for origin in ['https://user:pass@example.org','javascript:alert(1)','http://example.org','https://example.org/path']:
            with self.assertRaises(ArgumentTypeError):
                server.feedback_link(origin)

    def test_portable_lettering(self):
        import base64
        from PIL import Image
        import vinyl_codec
        buf=io.BytesIO()
        mask=Image.new('RGBA',(3,1))
        mask.putalpha(Image.frombytes('L',(3,1),bytes([0,105,255])))
        mask.save(buf,'PNG')
        layer=dict(name='Example',type='text',plane='top',x=50,y=20,w=60,h=12,
                   text='Wrap',color='#123456',visible=True,angle=12,opacity=76,flip=True,readable=False,
                   mask=project_io.PNG+base64.b64encode(buf.getvalue()).decode())
        doc=dict(version=2,name='Interchange',code='comet7',paint='#738191',id='',description='',parts=[])
        for choice in ({},{'family':'DejaVu Serif','italic':True},{'font':2,'italic':False}):
            doc['layers']=[dict(layer,**choice)]
            status,headers,zipfile=request('save',json.dumps(doc).encode())
            self.assertEqual(status,200,zipfile[:150])
            self.assertIn(b'"rasterized": true',headers)
            # Inspect the Windows design independently of Linux restoration.
            platform,_,decoded,issues=vinyl_codec.decode(zipfile,{'comet7'})
            self.assertEqual((platform,issues),('windows',[]))
            decal=decoded['layers'][0]
            self.assertEqual(decal['type'],'image')
            image=Image.open(io.BytesIO(decal['image']))
            self.assertEqual(image.getchannel('A').tobytes(),bytes([0,105,255]))
            self.assertEqual(image.getpixel((1,0)),(18,52,86,105))
            status,_,raw=request('open',zipfile)
            self.assertEqual(status,200)
            result=json.loads(raw)
            result['layers'][0].pop('mask')
            self.assertEqual(result['layers'][0],{k:v for k,v in doc['layers'][0].items() if k!='mask'})
        doc['layers']=[dict(layer,family='bad\nname',italic=False)]
        self.assertEqual(request('save',json.dumps(doc).encode())[0],400)

    def test_font_families(self):
        with patch.object(server.subprocess,'check_output',return_value=b'Zulu\nAlpha\nZulu\nBad"name\n'):
            self.assertEqual(server.font_families(),['Alpha','Zulu'])
        with patch.object(server.subprocess,'check_output',side_effect=FileNotFoundError):
            self.assertEqual(server.font_families(),[])
