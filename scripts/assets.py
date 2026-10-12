from PIL import Image,ImageDraw,ImageChops
from pathlib import Path
import json,sys
ROOT=Path(__file__).resolve().parent.parent
tex=ROOT/'textures'; out=ROOT/'assets'; out.mkdir(exist_ok=True)
d=json.loads((out/'definitions.json').read_text())
# Retain a transparent border for nearest-neighbor atlasing.
atlas=Image.new('RGBA',(512,512)); item_atlas=Image.new('RGBA',(512,512)); coords={}; pitch=32; padding=8
climate={'Plains':(.8,.4),'Forest':(.7,.8),'Birch Forest':(.6,.6),'Taiga':(.25,.8),'Snowy Plains':(0,.5),'Savanna':(1.2,0),'Desert':(2,0)}
maps={name:Image.open(tex/'colormap'/f'{name}.png').convert('RGB') for name in ['grass','foliage']}
palette={}
for biome,(temperature,rainfall) in climate.items():
    temperature=max(0,min(1,temperature));rainfall=max(0,min(1,rainfall))*temperature
    palette[biome]={name:list(im.getpixel((int((1-temperature)*255),int((1-rainfall)*255)))) for name,im in maps.items()}
(out/'biome-colors.json').write_text(json.dumps(palette))

def load(name,tinted=True):
    if name.startswith('bed_'):
        im=Image.open(tex/'entity/bed/white.png').convert('RGBA')
        return im.crop((6,6,22,22) if name=='bed_head_top' else (6,28,22,44) if name=='bed_foot_top' else (0,6,6,22)).resize((16,16),Image.Resampling.NEAREST)
    if name in ['torch_side','torch_top']:
        im=Image.open(tex/'block/torch.png').convert('RGBA')
        return im.crop((7,6,9,16) if name=='torch_side' else (7,6,9,8)).resize((16,16),Image.Resampling.NEAREST)
    if name.startswith('chest_'):
        skin=Image.open(tex/'entity/chest/normal.png').convert('RGBA')
        # The lid is modelled upside down: its visible top is the (28,0) face, and
        # the front faces with the latch shadow are the x=42 column.
        if name=='chest_top': im=skin.crop((28,0,42,14)).resize((16,16),Image.Resampling.NEAREST)
        else:
            x0=42 if name=='chest_front' else 14
            im=Image.new('RGBA',(16,16));im.paste(skin.crop((x0,14,x0+14,19)).resize((16,6),Image.Resampling.NEAREST),(0,0));im.paste(skin.crop((x0,33,x0+14,43)).resize((16,10),Image.Resampling.NEAREST),(0,6))
            if name=='chest_front': im.paste(skin.crop((1,1,3,5)).resize((2,4),Image.Resampling.NEAREST),(7,5))
        return im
    if name=='grass_block_side' and tinted:
        im=Image.open(tex/'block/grass_block_side.png').convert('RGBA')
        ov=Image.open(tex/'block/grass_block_side_overlay.png').convert('RGBA')
        tint=Image.new('RGBA',ov.size,(124,189,107,255)); tint=ImageChops.multiply(ov,tint);im.alpha_composite(tint);return im
    p=tex/'block'/f'{name}.png'
    if not p.exists(): print('MISSING',name); return Image.new('RGBA',(16,16),(255,0,255,255))
    source=Image.open(p).convert('RGBA')
    im=source.crop((0,0,source.width,source.width)).resize((16,16),Image.Resampling.NEAREST)
    tint=None
    if tinted and name in ['grass_block_top','short_grass']: tint=(124,189,107,255)
    if tinted and name in ['oak_leaves','acacia_leaves']: tint=(72,181,24,255)
    if tinted and name=='birch_leaves':tint=(128,167,85,255)
    if tinted and name=='spruce_leaves':tint=(97,153,97,255)
    if name in ['water_still','water_flow']:tint=(63,118,228,255)
    if tint:im=ImageChops.multiply(im,Image.new('RGBA',im.size,tint))
    return im

for i,name in enumerate(d['names']):
    x=(i%16)*pitch+padding;y=(i//16)*pitch+padding
    for image,tinted in [(atlas,False),(item_atlas,True)]:
        im=load(name,tinted);image.paste(im,(x,y))
        image.paste(im.crop((0,0,1,16)).resize((padding,16)),(x-padding,y));image.paste(im.crop((15,0,16,16)).resize((padding,16)),(x+16,y));image.paste(im.crop((0,0,16,1)).resize((16,padding)),(x,y-padding));image.paste(im.crop((0,15,16,16)).resize((16,padding)),(x,y+16))
        for xx,yy,px,py in [(0,0,x-padding,y-padding),(15,0,x+16,y-padding),(0,15,x-padding,y+16),(15,15,x+16,y+16)]: image.paste(Image.new('RGBA',(padding,padding),im.getpixel((xx,yy))),(px,py))
    coords[name]=[x/512,1-(y+16)/512,(x+16)/512,1-y/512]
atlas.save(out/'atlas.png');item_atlas.save(out/'item-atlas.png');(out/'atlas.json').write_text(json.dumps(coords))
animations=[]
for name in d['names']:
    meta=tex/'block'/f'{name}.png.mcmeta'
    if meta.exists():
        info=json.loads(meta.read_text())
        if 'animation' in info:
            animations.append({'name':name,'animation':info['animation'], **({'tint':[63,118,228]} if name.startswith('water_') else {})})
(out/'animations.json').write_text(json.dumps(animations))
icons=out/'icons';icons.mkdir(exist_ok=True)
(out/'item-textures').mkdir(exist_ok=True)
load('short_grass').save(out/'item-textures/short_grass.png')
def cube_icon(side,top):
    im=Image.new('RGBA',(48,48));st=load(side);tp=load(top)
    # Isometric cube: top diamond, with two complete textured side faces.
    for y in range(48):
        for x in range(48):
            px=x-24
            u=(y/.75+px/1.5)/2;v=(y/.75-px/1.5)/2
            if 0<=u<16 and 0<=v<16: im.putpixel((x,y),tp.getpixel((int(u),int(v))))
            if x<24:
                u=x/1.5;v=(y-12-x*.5)/1.5
                if 0<=u<16 and 0<=v<16:
                    p=st.getpixel((int(u),int(v)));im.putpixel((x,y),tuple(int(c*.78) for c in p[:3])+(p[3],))
            else:
                u=(x-24)/1.5;v=(y-24+(x-24)*.5)/1.5
                if 0<=u<16 and 0<=v<16:
                    p=st.getpixel((int(u),int(v)));im.putpixel((x,y),tuple(int(c*.60) for c in p[:3])+(p[3],))
    return im
for b in d['blocks']:
    if not b or not b.get('id'): continue
    t=b['texture'];side=t if isinstance(t,str) else t['side'];top=t if isinstance(t,str) else t.get('top',side)
    if b.get('plant') or b.get('layer') or b.get('fluid'):
        load(side).resize((48,48),Image.Resampling.NEAREST).save(icons/f'{b["id"]}.png');continue
    cube_icon(side,top).save(icons/f'{b["id"]}.png')
cube_icon('cyan_wool','cyan_wool').save(icons/'creative_cyan_wool.png')
def shape_icon(b):
    shape=b.get('shape'); boxes=[]
    if shape=='end_frame': boxes=[(0,0,0,1,.8125,1)]
    elif shape=='slab': boxes=[(0,0,0,1,.5,1)]
    elif shape=='stairs': boxes=[(0,0,0,1,.5,1),(0,.5,0,1,1,.5)]
    elif shape=='trapdoor': boxes=[(0,0,0,1,.1875,1)]
    elif shape=='pane': boxes=[(0,0,.4375,1,1,.5625)]
    elif shape=='fence': boxes=[(.375,0,.375,.625,1,.625),(.5,.375,.4375,1,.5625,.5625),(.5,.75,.4375,1,.9375,.5625)]
    elif shape=='chest': boxes=[(.0625,0,.0625,.9375,.875,.9375)]
    else:return
    texture=b['texture'];names=[texture]*3 if isinstance(texture,str) else [texture.get('front',texture['side']),texture.get('top',texture['side']),texture['side']]
    faces=[load(n) for n in names];im=Image.new('RGBA',(48,48))
    # Orthographic rays preserve the shape and the original pixel textures.
    for py in range(48):
        for px in range(48):
            d=(px+.5-24)/24;s=(py+.5-24)/24;o=(d+4,.5*d-s+4,4);best=None
            for box in boxes:
                near=-1e10;far=1e10;axis=0
                for a in range(3):
                    enter=o[a]-box[a+3];leave=o[a]-box[a]
                    if enter>near:near=enter;axis=a
                    far=min(far,leave)
                if near>far or far<0:continue
                if best is None or near<best[0]:best=(near,axis,box)
            if best is None:continue
            at,axis,box=best;q=[o[a]-at for a in range(3)]
            if shape=='chest':q=[(q[a]-box[a])/(box[a+3]-box[a]) for a in range(3)]
            u,v=(1-q[2],1-q[1]) if axis==0 else (q[0],q[2]) if axis==1 else (q[0],1-q[1])
            color=faces[axis].getpixel((min(15,max(0,int(u*16))),min(15,max(0,int(v*16)))))
            shade=[.78,1,.60][axis];im.putpixel((px,py),tuple(int(c*shade) for c in color[:3])+(color[3],))
    box=im.getbbox()
    if box:
        centered=Image.new('RGBA',(48,48));piece=im.crop(box);centered.paste(piece,((48-piece.width)//2,(48-piece.height)//2));im=centered
    im.save(icons/f'{b["id"]}.png')
for b in d['blocks']:
    if b and b.get('shape'):
        if b['shape']=='door': Image.open(tex/'item/oak_door.png').convert('RGBA').resize((48,48),Image.Resampling.NEAREST).save(icons/f'{b["id"]}.png')
        else:shape_icon(b)
# Modern texture packs sometimes carry empty panorama placeholders. Use the actual world renderer instead.
try:
    sys.path.insert(0,str(ROOT/'.tools'))
    from fontTools.fontBuilder import FontBuilder
    from fontTools.pens.ttGlyphPen import TTGlyphPen
    img=Image.open(tex/'font/ascii.png').convert('RGBA')
    fb=FontBuilder(800,isTTF=True);order=['.notdef']+[f'g{n}' for n in range(32,127)];fb.setupGlyphOrder(order)
    cmap={n:f'g{n}' for n in range(32,127)};glyphs={};metrics={}
    for name in order:
        pen=TTGlyphPen(None);n=int(name[1:]) if name!='.notdef' else 32
        ox=n%16*8;oy=n//16*8;right=2 if n==32 else 0
        for yy in range(8):
            for xx in range(8):
                if img.getpixel((ox+xx,oy+yy))[3]>128:
                    right=max(right,xx+1);a=xx*100;b=(7-yy)*100
                    pen.moveTo((a,b));pen.lineTo((a,b+100));pen.lineTo((a+100,b+100));pen.lineTo((a+100,b));pen.closePath()
        glyphs[name]=pen.glyph();metrics[name]=((right+1)*100,0)
    fb.setupCharacterMap(cmap);fb.setupGlyf(glyphs);fb.setupHorizontalMetrics(metrics);fb.setupHorizontalHeader(ascent=800,descent=-100);fb.setupOS2(sTypoAscender=800,sTypoDescender=-100,usWinAscent=800,usWinDescent=100);fb.setupNameTable({'familyName':'Minecraft Bitmap','styleName':'Regular','uniqueFontIdentifier':'MinecraftBitmap','fullName':'Minecraft Bitmap','psName':'MinecraftBitmap'});fb.setupPost();fb.setupMaxp();fb.save(out/'minecraft.ttf');print('Font generated')
except ImportError:print('Font library pending')
print('Built atlas with',len(coords),'tiles and',len(list(icons.glob('*.png'))),'icons')

# Bed item derives from the supplied entity texture rather than a missing item sprite.
bed=Image.open(tex/'entity/bed/white.png').convert('RGBA');bi=Image.new('RGBA',(32,32))
bi.paste(bed.crop((6,6,22,22)).resize((24,20),Image.Resampling.NEAREST),(4,3));bi.paste(bed.crop((6,28,22,44)).resize((24,8),Image.Resampling.NEAREST),(4,20));bi.save(icons/'white_bed.png')

(out/'gui').mkdir(exist_ok=True)
c=Image.open(tex/'gui/container/generic_54.png').convert('RGBA');single=Image.new('RGBA',(256,256));single.paste(c.crop((0,0,176,72)),(0,0));single.paste(c.crop((0,126,176,222)),(0,72));single.save(out/'gui/chest_27.png')

# Preserve the original 32px flowing-fluid frames in the GPU animation atlas.
from animated_assets import build as build_animated_assets
build_animated_assets(ROOT)
