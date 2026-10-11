"""Read only the three ending resource entries from the official client ZIP.
HTTP ranges retrieve ZIP metadata and those media entries; no game code is
requested, unpacked, inspected, or used.
"""
import urllib.request,json,struct,zlib,binascii,pathlib,hashlib
root=pathlib.Path(__file__).resolve().parent.parent

def get(url,headers=None):
    with urllib.request.urlopen(urllib.request.Request(url,headers=headers or {}),timeout=40) as r:
        return r.status,r.read()

def doc(url):return json.loads(get(url)[1])
manifest=doc('https://piston-meta.mojang.com/mc/game/version_manifest_v2.json')
meta=doc(next(v['url'] for v in manifest['versions'] if v['id']=='1.21.5'))
client=meta['downloads']['client'];url=client['url'];size=client['size']

def read(start,length):
    status,data=get(url+'?media_range='+str(start),{'Range':f'bytes={start}-{start+length-1}'})
    if status!=206 or len(data)!=length:raise RuntimeError('CDN did not honor a media-only range; refusing full archive')
    return data

tail=read(size-65557,65557);end=tail.rfind(b'PK\x05\x06')
if end<0:raise RuntimeError('ZIP directory absent')
_,_,_,entries,_,central_size,central_start,_=struct.unpack_from('<4s4H2IH',tail,end)
central=read(central_start,central_size);at=0;found={}
wanted={'assets/minecraft/texts/end.txt','assets/minecraft/texts/credits.json','assets/minecraft/texts/postcredits.txt'}
while at<len(central):
    values=struct.unpack_from('<4s6H3I5H2I',central,at)
    if values[0]!=b'PK\x01\x02':raise RuntimeError('Invalid ZIP directory')
    method=values[4];crc=values[7];compressed=values[8];uncompressed=values[9];name_len=values[10];extra_len=values[11];comment_len=values[12];offset=values[16]
    name=central[at+46:at+46+name_len].decode('utf-8')
    if name in wanted:found[name]=(method,crc,compressed,uncompressed,offset)
    at+=46+name_len+extra_len+comment_len
if set(found)!=wanted:raise RuntimeError('Ending resources missing: '+str(wanted-set(found)))
sources={}
for name,(method,crc,compressed,uncompressed,offset) in found.items():
    header=read(offset,30);v=struct.unpack('<4s5H3I2H',header)
    if v[0]!=b'PK\x03\x04':raise RuntimeError('Invalid media header')
    data=read(offset+30+v[9]+v[10],compressed)
    data=zlib.decompress(data,-15) if method==8 else data
    if len(data)!=uncompressed or binascii.crc32(data)&0xffffffff!=crc:raise RuntimeError('Media integrity mismatch')
    filename=name.rsplit('/',1)[-1];(root/'assets'/filename).write_bytes(data)
    sources[filename]={'version':'1.21.5','resource':name,'source':url,'sha256':hashlib.sha256(data).hexdigest(),'crc32':crc,'range': [offset+30+v[9]+v[10],compressed]}
(root/'assets/ending-sources.json').write_text(json.dumps(sources,indent=2))
print('Fetched and verified only',len(sources),'ending media entries')
