"""Bounded local editor interchange. Never accepts a filename or extracts files."""
import base64
import io
import json
from pathlib import Path
import resource
import subprocess
import sys

MAX_BYTES=25*1024**2
WORKER=Path(__file__).resolve()


def translate(raw, action, codes):
    if action not in ('open','save') or not 0<len(raw)<=MAX_BYTES:
        raise ValueError('Direct .vinyl interchange accepts projects up to 25 MiB.')
    if raw.startswith(b'PK\x03\x04') != (action=='open'):
        raise ValueError('Expected a Vinyl Studio ZIP project for opening or a Linux design for saving.')
    try:
        result=subprocess.run([sys.executable,'-I','-B',str(WORKER),json.dumps(sorted(codes))],
                              input=raw,capture_output=True,timeout=20,check=True)
    except (subprocess.SubprocessError,OSError) as exc:
        raise ValueError('Project processing failed or exceeded its time or memory budget.') from exc
    header,separator,payload=result.stdout.partition(b'\n')
    if not separator or len(payload)>MAX_BYTES:
        raise ValueError('Invalid codec response')
    meta=json.loads(header)
    if 'error' in meta:
        raise ValueError(meta['error'])
    if meta['status']!='converted' or not payload:
        raise ValueError(meta['warning'] or 'This project cannot be converted safely.')
    return meta,payload


# Windows reads an ordinary transparent PNG. The optional PNG text chunk
# lets this editor recover lettering without adding any ZIP or design fields.
LETTERING='VinylStudio.Lettering.1'
PNG='data:image/png;base64,'


def valid_face(face):
    return (type(face) is int and 0<=face<=4 or
            isinstance(face,str) and len(face)<=128 and face.isprintable()
            and '"' not in face and chr(92) not in face)


def pack_lettering(doc,codec):
    from PIL.PngImagePlugin import PngInfo
    pixels=0
    count=0
    for row in doc['layers']:
        if row.get('type')!='text' or 'mask' not in row:
            continue
        face=row.pop('font',row.get('family',''))
        if 'family' in row:
            codec.require(isinstance(face,str))
            del row['family']
        italic=row.pop('italic',False)
        codec.require(valid_face(face) and type(italic) is bool and doc['version']==2)
        codec.require(row['mask'].startswith(PNG) and 'src' not in row)
        mask=codec.image(base64.b64decode(row.pop('mask')[len(PNG):],validate=True),('PNG',))
        pixels+=mask.width*mask.height
        codec.require(mask.mode=='RGBA' and mask.width<=4096 and mask.height<=520 and pixels<=64_000_000,
                      'Invalid lettering mask')
        alpha=mask.getchannel('A')
        codec.require(not row['text'].strip() or alpha.getbbox(),'Empty lettering mask')
        ink=codec.Image.new('RGBA',mask.size,codec.color(row['color']))
        ink.putalpha(alpha)
        info=PngInfo()
        info.add_text(LETTERING,json.dumps([codec.string(row['text'],120),row['color'],face,italic]))
        out=io.BytesIO()
        ink.save(out,'PNG',pnginfo=info,compress_level=2)
        row.update(type='image',src=PNG+base64.b64encode(out.getvalue()).decode())
        count+=1
    return count


def restore_lettering(doc,codec):
    for row in doc['layers']:
        if row['type']!='image' or not row['src'].startswith(PNG) or 'font' in row:
            continue
        raw=base64.b64decode(row['src'][len(PNG):])
        if LETTERING.encode() not in raw:
            continue
        image=codec.image(raw,('PNG',))
        marker=image.info.get(LETTERING)
        if not isinstance(marker,str) or len(marker)>4096 or image.mode!='RGBA' or image.width>4096 or image.height>520:
            continue
        try:
            values=json.loads(marker)
        except (ValueError,RecursionError):
            continue
        if not isinstance(values,list) or len(values)!=4:
            continue
        text,color,face,italic=values
        if (text!=row['text'] or color!=row['color'] or not valid_face(face) or type(italic) is not bool
                or text.strip() and not image.getchannel('A').getbbox()):
            continue
        # A replaced or recolored bitmap must remain an image.
        rgb=bytes.fromhex(color[1:])
        if any(bounds!=(v,v) for bounds,v in zip(image.getextrema(),rgb)):
            continue
        doc.update(version=2,parts=doc.get('parts',[]),description=doc.get('description',''))
        row.update(type='text',mask=row.pop('src'))
        if isinstance(face,int):
            row.update(font=face,italic=italic)
        elif face or italic:
            row.update(family=face,italic=italic)


def worker():
    for kind,cap in [(resource.RLIMIT_AS,768*1024**2),(resource.RLIMIT_CPU,16)]:
        limit=min(n for n in (*resource.getrlimit(kind),cap) if n!=resource.RLIM_INFINITY)
        resource.setrlimit(kind,(limit,limit))
    sys.path.insert(0,str(WORKER.parent))
    try:
        import vinyl_codec
    except ImportError:
        return {'error':'Direct .vinyl support needs Pillow in the editor Python environment.'},None
    try:
        raw=sys.stdin.buffer.read(MAX_BYTES+1)
        opening=raw.startswith(b'PK')
        lettering=0
        if not opening:
            doc=vinyl_codec.parse(raw)
            lettering=pack_lettering(doc,vinyl_codec)
            if lettering:
                raw=vinyl_codec.dump(doc)
        meta,output=vinyl_codec.convert(raw,set(json.loads(sys.argv[1])))
        if opening and output:
            doc=vinyl_codec.parse(output)
            restore_lettering(doc,vinyl_codec)
            output=vinyl_codec.dump(doc)
        if lettering and output:
            meta['rasterized']=True
            meta['warning']=f'{lettering} lettering layer(s) will be images in Windows and editable in Linux. '+meta['warning']
        return meta,output
    except vinyl_codec.Invalid as exc:
        return {'error':str(exc)},None
    except (ValueError,KeyError,AttributeError,TypeError,OSError,RecursionError):
        return {'error':'Malformed project or lettering data.'},None


if __name__=='__main__':
    info,output=worker()
    sys.stdout.buffer.write(json.dumps(info).encode()+b'\n')
    if output:
        sys.stdout.buffer.write(output)
