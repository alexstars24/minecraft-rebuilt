"""Pack supplied animation frames without reducing 32px flowing-fluid artwork."""
from pathlib import Path
from PIL import Image, ImageChops
import json, math

def build(root):
    root=Path(root);out=root/'assets'
    definitions=json.loads((out/'animations.json').read_text())
    tiles=[];indices={}
    for entry in definitions:
        source=Image.open(root/'textures/block'/f"{entry['name']}.png").convert('RGBA')
        width=entry['animation'].get('width',source.width)
        height=entry['animation'].get('height',width)
        indices[entry['name']]=[]
        for i in range(source.height//height):
            tile=source.crop((0,i*height,width,(i+1)*height))
            if 'tint' in entry:
                tile=ImageChops.multiply(tile,Image.new('RGBA',tile.size,tuple(entry['tint'])+(255,)))
            indices[entry['name']].append(len(tiles));tiles.append(tile)
    padding=8;pitch=max(max(t.size) for t in tiles)+2*padding;columns=16
    size=lambda n:2**math.ceil(math.log2(n))
    width=size(columns*pitch);height=size(math.ceil(len(tiles)/columns)*pitch)
    atlas=Image.new('RGBA',(width,height));locations=[]
    for i,tile in enumerate(tiles):
        x=(i%columns)*pitch;y=(i//columns)*pitch;tw,th=tile.size
        for dz in range(th+2*padding):
            for dx in range(tw+2*padding):
                atlas.putpixel((x+dx,y+dz),tile.getpixel((max(0,min(tw-1,dx-padding)),max(0,min(th-1,dz-padding)))))
        locations.append([(x+padding)/width,1-(y+padding+th)/height,(x+padding+tw)/width,1-(y+padding)/height])
    atlas.save(out/'animated-atlas.png')
    (out/'animated-atlas.json').write_text(json.dumps({name:[locations[i] for i in frames] for name,frames in indices.items()}))
    print('Packed',len(tiles),'original-size animation frames into',width,'x',height)

if __name__=='__main__':build(Path(__file__).resolve().parent.parent)
