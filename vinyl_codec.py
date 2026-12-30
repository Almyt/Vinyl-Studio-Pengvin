"""Conservative editor codecs. No paths from a project ever reach the filesystem."""
import base64
import hashlib
import io
import json
import re
import struct
import uuid
import zipfile
import zlib

from PIL import Image, ImageOps

MIB = 1024**2
LIMIT = 25 * MIB
PLANES = ('sides','right','left','top','front','rear','wrap','atlas')
SHAPES = ('rect','oval','slash','text','image','chevron','star','ring')
FONTS = ('Segoe UI Black','Arial Black','Bahnschrift','Impact','Georgia')
LINUX = {'rect','oval','image','text'}
RANGES = {'x':(-50,150),'y':(-50,150),'w':(1,200),'h':(1,200),'angle':(-180,180),'opacity':(0,100)}
WINDOWS = dict(RANGES,x=(-200,300),y=(-200,300),w=(.1,500),h=(.1,500),angle=(-360,360))
GUID = r'[a-fA-F0-9]{32}'
COMMON = {'name','visible','flip','readable','color','text','plane','angle','opacity','x','y'}


class Invalid(ValueError):
    pass


def require(ok, message='Invalid project structure'):
    if not ok:
        raise Invalid(message)


def unique(pairs):
    require(len(pairs) == len(dict(pairs)), 'Duplicate JSON keys')
    return dict(pairs)


def parse(raw):
    return json.loads(raw.decode('utf-8'), object_pairs_hook=unique)


def dump(obj):
    return json.dumps(obj,ensure_ascii=False,allow_nan=False,separators=(',',':')).encode()


def string(value, limit, pattern=None):
    require(type(value) is str and len(value.encode('utf-16-le')) <= limit * 2 and '\0' not in value)
    if pattern:
        require(re.fullmatch(pattern, value))
    return value


def color(value):
    return string(value,7,r'#[0-9a-fA-F]{6}')


def number(n, bounds):
    return type(n) in (float,int) and bounds[0] <= n <= bounds[1]


def image(raw, formats=('PNG','JPEG','WEBP')):
    require(0 < len(raw) <= 20*MIB, 'Image exceeds file limits')
    im = Image.open(io.BytesIO(raw),formats=formats)
    require(max(im.size) <= 8192 and im.width*im.height <= 26_000_000 and
            getattr(im,'n_frames',1) == 1, 'Image dimensions or frame count unsupported')
    im.load()
    return im


def preview(raw):
    require(len(raw)<=5*MIB, 'Screenshot too large')
    im = ImageOps.exif_transpose(image(raw)).convert('RGB')
    im.thumbnail((1920,1280))
    out = io.BytesIO()
    im.save(out,'WEBP',quality=89)
    return out.getvalue()


def member(raw,entry):
    """Check that the actual compressed stream ends at the declared length."""
    offset=entry.header_offset
    sig,_,flags,method,_,_,crc,packed,size,nlen,xlen=struct.unpack_from('<4s5H3I2H',raw,offset)
    require(sig==b'PK\x03\x04' and flags==entry.flag_bits and method==entry.compress_type)
    offset+=30
    require(raw[offset:offset+nlen]==entry.filename.encode('ascii'))
    if not flags & 8:
        require((crc,packed,size)==(entry.CRC,entry.compress_size,entry.file_size))
    start=offset+nlen+xlen
    block=raw[start:start+entry.compress_size]
    if method==zipfile.ZIP_DEFLATED:
        stream=zlib.decompressobj(-15)
        block=stream.decompress(block,entry.file_size+1)
        require(stream.eof and not stream.unused_data and not stream.unconsumed_tail,'Malformed deflate stream')
    require(len(block)==entry.file_size and zlib.crc32(block)==entry.CRC,'Invalid archive checksum')
    return block


def archive(raw):
    # Preflight the central directory before letting ZipFile allocate ZipInfo objects.
    require(len(raw)>=22 and raw[-22:-18]==b'PK\x05\x06')
    disk,start,count,n,size,pos,comment = struct.unpack_from('<4H2IH',raw,len(raw)-18)
    require(not (disk or start or comment) and 1<=n==count<=82 and size<=65536
            and pos+size==len(raw)-22, 'Archive limits exceeded')
    files = {}
    total = 0
    with zipfile.ZipFile(io.BytesIO(raw)) as z:
        require(len(z.infolist()) == n)
        for entry in z.infolist():
            name = entry.orig_filename
            require(name not in files and re.fullmatch(r'design\.json|atlas\.png|media/'+GUID,name),
                    'Unsafe, unknown or duplicate archive entry')
            require(entry.compress_type in (0,8) and not entry.flag_bits & ~0x80e
                    and (entry.external_attr >> 28) in (0,8), 'Unsupported archive member')
            cap = (1 if name=='design.json' else 24 if name=='atlas.png' else 20)*MIB
            total += entry.file_size
            require(0 < entry.file_size <= cap and total<=49*MIB and
                    entry.file_size<=max(65536,entry.compress_size*160), 'Archive expansion limit')
            # ZipFile.open also verifies non-overlapping local member offsets.
            with z.open(entry):
                files[name]=member(raw,entry)
    return files


def parts_valid(parts):
    require(type(parts) is list and len(parts)<=24)
    seen = {'group':set(),'id':set()}
    for part in parts:
        require(set(part)=={'group','id','finish','color'} and part['finish'] in ('Stock','Solid','Livery'))
        color(part['color'])
        for key in seen:
            value=string(part[key],96,r'[a-zA-Z0-9_-]+').lower()
            require(value not in seen[key])
            seen[key].add(value)


def decode(raw, codes, *, notices=None):
    """Return canonical design and any reasons why the other editor cannot represent it."""
    require(0<len(raw)<=LIMIT, 'Project must be at most 25 MiB')
    win=raw.startswith(b'PK\x03\x04')
    files=archive(raw) if win else {}
    doc=parse(files.pop('design.json') if win else raw)
    require(type(doc) is dict and type(doc['version']) is int,'Missing project version')
    require(doc['code'] in codes and type(doc['layers']) is list, 'Unknown vehicle or layers')
    require(doc['version'] in (1,2),'Unsupported project version. Keep the original file.')
    extended=win or doc['version']==2
    name=string(doc['name'],80 if extended else 48)
    parts=doc.get('parts',[])
    parts_valid(parts)
    description=string(doc.get('description',''),180)
    require(name.strip(), 'A project name is required')
    unsupported=[]
    if win:
        require(set(doc)<=set('version id name description code mid base primary layers parts'.split()),
                'Unknown Windows project field. Keep the original and update the editor.')
        string(doc['id'],32,GUID)
        string(doc.get('mid','new'),96)
        require(type(doc.get('primary',False)) is bool)
        if doc.get('mid','new')!='new' or doc.get('primary'):
            unsupported.append('Windows-specific slot settings')
        require(doc['version']==2 or not parts, 'Body parts need project version 2')
        if 'atlas.png' in files:
            if notices is not None:
                notices.append('Published atlas stays in the source file. Export uses the editable layers.')
            # Publication snapshot only. Design.Load reads the layers, never this cache.
            require(image(files.pop('atlas.png'),('PNG',)).size==(2048,2048))
    else:
        keys=set('version id name code paint layers'.split())
        require(set(doc)<=keys|({'description','parts'} if extended else set()))
        if doc.get('id','')!='':
            string(doc['id'],32,GUID)
    require((1<=len(doc['layers']) or parts) and len(doc['layers'])<=(80 if extended else 32),
            'Empty project or too many layers')
    design=dict(name=name,code=doc['code'],paint=color(doc['base' if win else 'paint']),
                layers=[],parts=parts,description=description)
    used=set()
    pixels=encoded=0
    for i,src in enumerate(doc['layers'],1):
        require(type(src) is dict)
        layer={k:src[k] for k in COMMON}
        if win:
            require(set(src)<=COMMON|{'shape','width','height','asset','font','italic'},
                    f'Layer {i}: unknown Windows layer property')
            for key,options in [('shape',SHAPES),('plane',PLANES)]:
                require(type(src[key]) is int and 0<=src[key]<len(options), f'Layer {i}: unknown {key}')
            layer.update(type=SHAPES[src['shape']],plane=PLANES[src['plane']],w=src['width'],h=src['height'])
            if layer['type']!='image':
                require(src['asset']=='')
        else:
            keys=COMMON|{'type','w','h'}|({'src'} if src['type']=='image' else set())
            if extended and 'font' in src:
                keys=keys|{'font','italic'}
            if extended and src['type']=='text' and 'mask' in src:
                keys=keys|{'mask'}
            require(set(src)==keys)
            layer.update(type=src['type'],w=src['w'],h=src['h'])
            require(layer['type'] in (SHAPES if extended else LINUX) and layer['plane'] in PLANES)
        if win or 'font' in src:
            require(type(src['font']) is int and 0<=src['font']<len(FONTS) and type(src['italic']) is bool,
                    f'Layer {i}: invalid typeface or font style')
            if layer['type']=='text' or src['font'] or src['italic']:
                layer.update(font=src['font'],italic=src['italic'])
        for key in ('visible','flip','readable'):
            require(type(layer[key]) is bool)
        for key,bounds in (WINDOWS if extended else RANGES).items():
            require(number(layer[key],bounds),f'Invalid layer {i} {key}')
        color(layer['color'])
        for key,maximum in [('text',120),('name',80)]:
            if len(string(layer[key],maximum if win else 4096).encode('utf-16-le'))>2*maximum:
                unsupported.append(f'Layer {i}: {key} exceeds Windows limits')
        if layer['type']=='text':
            if 'mask' in src:
                prefix,sep,content=src['mask'].partition(',')
                require(sep and prefix=='data:image/png;base64')
                raw_mask=base64.b64decode(content,validate=True)
                mask=image(raw_mask,('PNG',))
                require(mask.mode=='RGBA' and mask.width<=4096 and mask.height<=520 and
                        (not layer['text'].strip() or mask.getchannel('A').getbbox()),'Invalid text mask')
                pixels+=mask.width*mask.height
                require(pixels<=64_000_000,'Project image pixel limit exceeded')
                layer['mask']=raw_mask
            elif 'font' not in layer:
                unsupported.append(f'Layer {i}: open and save in the new PengVIn editor to capture legacy text')
        if layer['type']=='image':
            if win:
                path='media/'+string(src['asset'],32,GUID)
                require(path in files,'Missing embedded image')
                data=files[path]
                used.add(path)
                im=image(data,('JPEG','PNG'))
            else:
                prefix,sep,content=src['src'].partition(',')
                require(sep and prefix in ('data:image/png;base64','data:image/jpeg;base64','data:image/webp;base64'))
                data=base64.b64decode(content,validate=True)
                im=image(data)
                require(prefix=='data:image/'+im.format.lower()+';base64')
            pixels+=im.width*im.height
            require(pixels<=64_000_000,'Project image pixel limit exceeded')
            encoded+=len(data)
            if im.getexif().get(274,1)!=1 or im.info.get('icc_profile'):
                unsupported.append(f'Layer {i}: orientation or color profile requires review')
            layer['image']=data
            layer['format']=im.format.lower()
        design['layers'].append(layer)
    require(set(files)==used,'Missing or unreferenced media')
    if win and encoded*4//3>LIMIT:
        unsupported.append('Embedded images exceed gallery conversion budget')
    return ('windows' if win else 'linux'),doc['version'],design,unsupported


def extended_linux(design):
    return bool(design['parts'] or design['description'] or len(design['name'].encode('utf-16-le'))>96
                or len(design['layers'])>32 or any(
                    layer['type'] not in LINUX or 'font' in layer or 'mask' in layer or
                    any(not number(layer[k],bounds) for k,bounds in RANGES.items())
                    for layer in design['layers']))


def encode(design, target):
    doc={**design,'version':1,'id':'','layers':[]}
    media={}
    if target=='windows':
        doc.update(base=doc.pop('paint'),id=uuid.uuid4().hex,primary=False,mid='new',
                   version=2 if design['parts'] else 1)
    elif extended_linux(design):
        doc['version']=2
    else:
        del doc['parts'],doc['description']
    for layer in design['layers']:
        row={key:layer[key] for key in COMMON}
        if 'font' in layer:
            row.update(font=layer['font'],italic=layer['italic'])
        if target=='windows':
            asset=''
            if 'image' in layer:
                asset=hashlib.sha256(layer['image']).hexdigest()[:32]
                media['media/'+asset]=layer['image']
            row.update(shape=SHAPES.index(layer['type']),plane=PLANES.index(layer['plane']),
                       width=layer['w'],height=layer['h'],asset=asset,
                       font=layer.get('font',0),italic=layer.get('italic',False))
        else:
            row.update(type=layer['type'],w=layer['w'],h=layer['h'])
            if 'image' in layer:
                row['src']='data:image/'+layer['format']+';base64,'+base64.b64encode(layer['image']).decode()
        doc['layers'].append(row)
    if target=='linux':
        return dump(doc)
    out=io.BytesIO()
    with zipfile.ZipFile(out,'w') as z:
        z.writestr('design.json',dump(doc))
        for path,raw in media.items():
            z.writestr(path,raw)
    return out.getvalue()


def prepare(design,target):
    """Produce the expected destination independently of the serialization step."""
    result={**design,'layers':[]}
    raster=[]
    fonts=set()
    cached_text=False
    webp=False
    media_bytes=0
    for i,source in enumerate(design['layers'],1):
        layer=source.copy()
        sprite=None
        if layer['type']=='text':
            mask=layer.pop('mask',None)
            if 'font' in layer:
                fonts.add(FONTS[layer['font']])
                cached_text |= mask is not None
            else:
                # The original browser captured this alpha plane. Never guess its font.
                alpha=image(mask,('PNG',)).getchannel('A')
                sprite=Image.new('RGBA',alpha.size,layer['color'])
                sprite.putalpha(alpha)
                layer['type']='image'
                raster.append(str(i))
        elif target=='windows' and layer.get('format')=='webp':
            webp=True
            sprite=image(layer['image'],('WEBP',)).convert('RGBA')
        if sprite is not None:
            out=io.BytesIO()
            sprite.save(out,'PNG',compress_level=2)
            layer.update(image=out.getvalue(),format='png')
            require(len(layer['image'])<=20*MIB,'Decoded PNG exceeds Windows image limits')
        media_bytes+=len(layer.get('image',b''))
        require(media_bytes<=LIMIT,'Converted media exceed the gallery limit')
        result['layers'].append(layer)
    notices=[]
    if fonts:
        notices.append('Editable text requires '+', '.join(sorted(fonts))+'. Compare lettering in both editors.')
    if webp:
        notices.append('WebP images are stored as lossless PNG in the Windows file.')
    if cached_text:
        notices.append('Windows draws the editable words again. Check them against the cached text mask.')
    if raster:
        notices.append('Legacy text saved as transparent images on layers '+', '.join(raster)+'. Edit text in the original.')
    if design['parts']:
        notices.append('Check body part availability and finishes against local game files.')
    return result, bool(raster), ' '.join(notices)


def convert(raw, codes):
    notices=[]
    try:
        platform,version,design,reasons=decode(raw, codes, notices=notices)
    except Invalid:
        raise
    except (ValueError,TypeError,AttributeError,KeyError,IndexError,OverflowError,RecursionError,
            OSError,RuntimeError,zipfile.BadZipFile,zlib.error,struct.error,Image.DecompressionBombError) as err:
        raise Invalid('Malformed or unsupported project') from err
    target='windows' if platform=='linux' else 'linux'
    meta=dict(platform=platform,version=version,vehicle=design['code'],name=design['name'],
              layers=len(design['layers']),target=target,status='unsupported',warning='; '.join(reasons))
    if reasons:
        return meta,None
    try:
        expected,raster,warning=prepare(design,target)
        output=encode(expected,target)
        require(len(output)<=LIMIT,'Converted file exceeds 25 MiB')
        other,v,check,issues=decode(output, codes)
        require(other==target and not issues and check==expected,'Destination fields differ after validation')
    except Invalid as exc:
        meta.update(status='failed',warning=str(exc))
        return meta,None
    except Exception:
        meta.update(status='failed',warning='Target failed validation. Only the original is available.')
        return meta,None
    meta.update(status='converted',target_version=v,rasterized=raster,warning=' '.join(filter(None,[warning,*notices])))
    return meta,output
