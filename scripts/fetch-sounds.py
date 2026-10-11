# Fetch audiovisual assets only from Mojang's official resource CDN. No game code is retrieved.
import urllib.request,json,pathlib,concurrent.futures,re,time,hashlib,sys
root=pathlib.Path(__file__).resolve().parent.parent
out=root/'assets/sounds';out.mkdir(exist_ok=True)
def get(url):
    for attempt in range(4):
        try:
            with urllib.request.urlopen(url,timeout=30) as r:return r.read()
        except Exception:
            if attempt == 3:raise
            time.sleep(1+attempt)
manifest=json.loads(get('https://piston-meta.mojang.com/mc/game/version_manifest_v2.json'))
version=next(v for v in manifest['versions'] if v['id']=='1.21.5')
meta=json.loads(get(version['url']))
objects=json.loads(get(meta['assetIndex']['url']))['objects']
if '--end-entry-media-inventory' in sys.argv:
    for key in objects:
        if key.startswith('minecraft/sounds/') and any(s in key for s in ['endereye','ender_eye','enderpearl','ender_pearl','end_portal']):print(key)
    sys.exit(0)
if '--dimension-media-inventory' in sys.argv:
    for key in objects:
        if key.startswith('minecraft/sounds/music/') and ('end' in key or 'boss' in key) or key.startswith('minecraft/sounds/block/') and any('/'+s+'/' in key for s in ['soul_sand','soul_soil','netherrack','basalt','blackstone','nylium','nether_wood','nether_stem','shroomlight','wart_block','nether_gold_ore','nether_quartz_ore']):print(key)
    sys.exit(0)
names={'click':'random/click.ogg','pop':'random/pop.ogg','hurt':'damage/hit1.ogg','eat':'random/eat1.ogg','explode':'random/explode1.ogg','fuse':'random/fuse.ogg','bow.shoot':'random/bow.ogg','bow.hit':'random/bowhit1.ogg','music.menu':'music/menu/beginning_2.ogg','music.game':'music/game/minecraft.ogg','music.game2':'music/game/sweden.ogg','music.game3':'music/game/mice_on_venus.ogg'}
for sound in ['stone','grass','wood','gravel','sand','snow','glass','wool']:
    surface='cloth' if sound=='wool' else 'stone' if sound=='glass' else sound
    break_path='random/glass' if sound=='glass' else 'dig/'+surface
    names['step.'+sound]='step/'+surface+'1.ogg'
    names['dig.'+sound]=break_path+'1.ogg'
    for i in range(1,5):
        names['step.'+sound+'.'+str(i)]='step/'+surface+str(i)+'.ogg'
        names['hit.'+sound+'.'+str(i)]='step/'+surface+str(i)+'.ogg'
        names['dig.'+sound+'.'+str(i)]=break_path+str(i)+'.ogg'
# Expand only original media, using the official asset inventory.
classic={'minecraft','sweden','mice_on_venus','subwoofer_lullaby','living_mice','haggstrom','danny','key','oxygene','dry_hands','wet_hands','clark'}
creative={'aria_math','biome_fest','blind_spots','haunt_muskie','dreiton','taswell'}
menus={'beginning_2','mutation','moog_city_2','floating_trees'}
for key in objects:
    prefix='minecraft/sounds/'
    if not key.startswith(prefix) or not key.endswith('.ogg'):continue
    path=key[len(prefix):];stem=path.rsplit('/',1)[-1][:-4]
    if path == 'random/fizz.ogg':names['fizz']=path
    if path.startswith('portal/') and stem in ['portal','travel','trigger']:
        names['portal.'+('ambient' if stem=='portal' else stem)]=path
    if path == 'fire/ignite.ogg':names['fire.ignite']=path
    if path.startswith('block/end_portal/'):
        if stem.startswith('eyeplace'):names['end_portal.fill.'+re.search(r'[0-9]+$',stem).group()]=path
        elif stem=='endportal':names['end_portal.open']=path
    if path.startswith('block/end_portal_frame/'):
        names['end_portal.fill'+('.'+re.search(r'[0-9]+$',stem).group() if re.search(r'[0-9]+$',stem) else '')]=path
    if path.startswith('entity/ender_eye/') or path.startswith('item/ender_eye/'):
        names['ender_eye.'+re.sub(r'([0-9]+)$',r'.\1',stem)]=path
    if path.startswith('entity/endereye/'):
        event='death' if stem.startswith('dead') else 'launch'
        names['ender_eye.'+event+'.'+re.search(r'[0-9]+$',stem).group()]=path
    if path=='random/bow.ogg':names['ender_pearl.throw']=path
    if path.startswith('entity/ender_pearl/') or path.startswith('item/ender_pearl/'):
        names['ender_pearl.throw'+('.'+re.search(r'[0-9]+$',stem).group() if re.search(r'[0-9]+$',stem) else '')]=path
    if path.startswith('music/game/nether/'):
        names['music.nether.'+stem]=path
    if path == 'music/game/end/the_end.ogg':names['music.end.the_end']=path
    if path == 'music/game/end/boss.ogg':names['music.end_fight.boss']=path
    if path == 'music/game/end/alpha.ogg':names['music.credits.alpha']=path
    if path.startswith('block/'):
        surface=path.split('/')[1]
        if surface in ['soul_sand','soul_soil','netherrack','basalt','nylium','nether_wood','shroomlight']:
            event=re.fullmatch(r'(break|step)([0-9]+)',stem)
            if event:
                for kind in ['dig'] if event[1]=='break' else ['step','hit']:
                    names[kind+'.'+surface+'.'+event[2]]=path
    if path.startswith('item/bucket/'):
        names['bucket.'+re.sub(r'([0-9]+)$',r'.\1',stem)]=path
    if path.startswith('ambient/weather/') and re.fullmatch(r'rain[0-9]+',stem):
        names['weather.rain.'+re.search(r'[0-9]+$',stem).group()]=path
    if path.startswith('music/game/') and stem in classic:names['music.game.'+stem]=path
    if path.startswith('music/game/') and stem in creative:names['music.creative.'+stem]=path
    if path.startswith('music/menu/') and stem in menus:names['music.menu.'+stem]=path
    if path.startswith('mob/ghast/fireball'):names['mob.blaze.shoot.'+re.search(r'[0-9]+$',stem).group()]=path
    if path=='random/orb.ogg':names['xp.pickup']=path
    for mob in ['pig','cow','sheep','chicken','zombie','creeper','blaze','enderman','silverfish','enderdragon']:
        folder='endermen' if mob=='enderman' else mob
        if path.startswith('mob/'+folder+'/'):
            match=re.fullmatch(r'([a-z_]+?)([0-9]*)',stem)
            if match:names['mob.'+mob+'.'+match[1]+('.'+match[2] if match[2] else '')]=path
result={}
def download(pair):
    name,path=pair;entry=objects.get('minecraft/sounds/'+path)
    if not entry:return name,None
    h=entry['hash'];filename=name.replace('.','_')+'.ogg';p=out/filename
    if not p.exists() or hashlib.sha1(p.read_bytes()).hexdigest()!=h:
        data=get('https://resources.download.minecraft.net/'+h[:2]+'/'+h)
        if hashlib.sha1(data).hexdigest()!=h:raise ValueError('Media hash mismatch: '+name)
        p.write_bytes(data)
    return name,'assets/sounds/'+filename
with concurrent.futures.ThreadPoolExecutor(max_workers=6) as pool:
    for name,path in pool.map(download,names.items()):
        if path:result[name]=path
(root/'assets/sounds.json').write_text(json.dumps(result,indent=2));print('Downloaded',len(result),'official sound/music assets')
(root/'assets/sound-sources.json').write_text(json.dumps({name:{'path':path,'hash':objects['minecraft/sounds/'+path]['hash']} for name,path in names.items() if name in result},indent=2))
# Text and credits are resource assets only, not game implementation source.
ending={}
for key in ['minecraft/texts/end.txt','minecraft/texts/credits.json','minecraft/texts/postcredits.txt']:
    entry=objects.get(key)
    if not entry:continue
    h=entry['hash'];data=get('https://resources.download.minecraft.net/'+h[:2]+'/'+h)
    if hashlib.sha1(data).hexdigest()!=h:raise ValueError('Text resource hash mismatch')
    target=root/'assets'/key.rsplit('/',1)[-1];target.write_bytes(data)
    ending[target.name]={'resource':key,'hash':h}
(root/'assets/ending-sources.json').write_text(json.dumps(ending,indent=2))
