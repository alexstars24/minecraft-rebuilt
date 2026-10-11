import { precipitationKind } from "./weather.js";

export function soundCaption(name) {
  if (name.startsWith("weather.rain")) return "Rain falls";
  if (name.startsWith("dig.")) return "Block broken";
  if (name.startsWith("hit.")) return "Block breaking";
  if (name.startsWith("step.")) return "Footsteps";
  const fixed = {
    eat: "Eating",
    burp: "Burp",
    hurt: "Player hurts",
    fall: "Player hits the ground",
    splash: "Splashing",
    swim: "Swimming",
    bow: "Arrow fired",
    arrow_hit: "Arrow hits",
    fuse: "Creeper hisses",
    explode: "Explosion",
    item_break: "Item breaks",
    fizz: "Lava hisses",
    "portal.ambient": "Portal whooshes",
    "portal.trigger": "Portal noise intensifies",
    "portal.travel": "Portal noise fades",
    "fire.ignite": "Flint and Steel clicks",
    "end_portal.fill": "Eye of Ender attaches",
    "end_portal.open": "End Portal opens",
    "ender_eye.launch": "Eye of Ender shoots",
    "ender_eye.death": "Eye of Ender falls",
    "ender_pearl.throw": "Ender Pearl flies",
    "bucket.fill": "Bucket fills",
    "bucket.fill_lava": "Bucket fills",
    "bucket.empty": "Bucket empties",
    "bucket.empty_lava": "Bucket empties",
  };
  if (fixed[name]) return fixed[name];
  const match = /^mob\.([^.]+)\.(.+)$/.exec(name);
  if (!match) return null;
  const [, species, event] = match,
    animal = species[0].toUpperCase() + species.slice(1);
  if (event === "step") return "Footsteps";
  if (event === "hurt") return animal + " hurts";
  if (event === "death") return animal + " dies";
  if (species === "blaze")
    return event === "shoot" ? "Blaze shoots" : "Blaze breathes";
  if (species === "enderman")
    return event === "portal"
      ? "Enderman teleports"
      : event === "stare" || event === "scream"
        ? "Enderman screams"
        : "Enderman vwoops";
  return (
    {
      cow: "Cow moos",
      pig: "Pig oinks",
      sheep: "Sheep baahs",
      chicken: "Chicken clucks",
      zombie: "Zombie groans",
      silverfish: "Silverfish hisses",
    }[species] || null
  );
}
export function listenerOrientation(yaw, pitch) {
  return {
    forward: [
      -Math.sin(yaw) * Math.cos(pitch),
      Math.sin(pitch),
      -Math.cos(yaw) * Math.cos(pitch),
    ],
    up: [
      Math.sin(yaw) * Math.sin(pitch),
      Math.cos(pitch),
      Math.cos(yaw) * Math.sin(pitch),
    ],
  };
}
export class AudioEngine {
  constructor(settings) {
    this.settings = settings;
    this.ctx = null;
    this.stepDistance = 0;
    this.buffers = new Map();
    this.musicFiles = new Map();
    this.initialized = false;
    this.musicSource = null;
    this.musicContext = null;
    this.nextMusic = 0;
    this.failures = [];
    this.effects = new Set();
  }
  init() {
    if (!this.ctx)
      this.ctx = new (window.AudioContext || window.webkitAudioContext)();
    if (this.ctx.state === "suspended") this.ctx.resume();
    if (this.initialized) return;
    this.initialized = true;
    this.ready = fetch("assets/sounds.json")
      .then((r) => r.json())
      .then(async (names) => {
        const effects = [];
        for (const [name, path] of Object.entries(names)) {
          if (name.startsWith("music.")) this.musicFiles.set(name, path);
          else effects.push([name, path]);
        }
        // Stream long music tracks; keep short effects decoded for immediate input.
        let at = 0;
        await Promise.all(
          Array.from({ length: 6 }, async () => {
            while (at < effects.length) {
              const [name, path] = effects[at++];
              try {
                const data = await fetch(path).then((r) => r.arrayBuffer());
                this.buffers.set(name, await this.ctx.decodeAudioData(data));
              } catch {
                this.failures.push(name);
              }
            }
          }),
        );
      })
      .catch(() => this.failures.push("manifest"));
  }
  category(name) {
    if (name === "portal.trigger" || name === "portal.travel")
      return this.settings.ambientVolume ?? 1;
    if (name.startsWith("weather.")) return this.settings.weatherVolume ?? 1;
    if (
      /^(step|hit|dig)\./.test(name) ||
      name.startsWith("bucket.empty") ||
      name === "portal.ambient" ||
      name.startsWith("end_portal.") ||
      name === "fire.ignite" ||
      name === "fizz"
    )
      return this.settings.blocksVolume ?? 1;
    if (
      /^mob\.(zombie|creeper|blaze|enderman|silverfish|enderdragon)\./.test(
        name,
      )
    )
      return this.settings.hostileVolume ?? 1;
    if (name === "fuse" || name === "explode")
      return this.settings.hostileVolume ?? 1;
    if (name.startsWith("mob.")) return this.settings.neutralVolume ?? 1;
    if (name === "click") return this.settings.uiVolume ?? 1;
    return this.settings.playersVolume ?? 1;
  }
  play(name, volume = 0.5, pitch = 1, position = null) {
    if (!this.ctx) return;
    this.onSound?.(name, position, Math.max(16, volume * 16));
    if (this.settings.volume <= 0) return;
    const aliases = {
      "mob.enderdragon.hurt": "mob.enderdragon.hit",
      "mob.enderdragon.death": "mob.enderdragon.end",
      "mob.enderdragon.flap": "mob.enderdragon.wings",
      "mob.enderdragon.breath": "mob.enderdragon.growl",
      "mob.enderdragon.shoot": "mob.blaze.shoot",
      "mob.blaze.hurt": "mob.blaze.hit",
      "mob.silverfish.hurt": "mob.silverfish.hit",
      "mob.silverfish.death": "mob.silverfish.kill",
      "mob.enderman.hurt": "mob.enderman.hit",
      "weather.rain.above": "weather.rain",
      "mob.cow.death": "mob.cow.hurt",
      "mob.pig.hurt": "mob.pig.say",
      "mob.sheep.hurt": "mob.sheep.say",
      "mob.sheep.death": "mob.sheep.say",
      "mob.chicken.death": "mob.chicken.hurt",
      "mob.creeper.hurt": "mob.creeper.say",
      "mob.creeper.step": "step.stone",
    };
    const event = aliases[name] || name;
    const variants = [...this.buffers.keys()].filter((k) =>
      k.startsWith(event + "."),
    );
    if (!variants.length && this.buffers.has(event)) variants.push(event);
    const key = variants[Math.floor(Math.random() * variants.length)],
      buffer = this.buffers.get(key);
    if (!buffer) return;
    this.recentSounds ??= [];
    this.recentSounds.push({
      name,
      key,
      volume,
      pitch,
      time: this.ctx.currentTime,
      position: position
        ? { x: position.x, y: position.y, z: position.z }
        : null,
    });
    if (this.recentSounds.length > 128) this.recentSounds.shift();
    const source = this.ctx.createBufferSource(),
      gain = this.ctx.createGain();
    source.buffer = buffer;
    source.playbackRate.value = pitch;
    gain.gain.value = volume * this.settings.volume * this.category(name);
    const effect = { name, volume, gain };
    this.effects.add(effect);
    source.connect(gain);
    let panner = null;
    if (position) {
      panner = this.ctx.createPanner();
      panner.panningModel = "equalpower";
      panner.distanceModel = "linear";
      panner.refDistance = 0;
      panner.maxDistance = Math.max(16, volume * 16);
      panner.rolloffFactor = 1;
      panner.positionX.value = position.x;
      panner.positionY.value = position.y;
      panner.positionZ.value = position.z;
      gain.connect(panner).connect(this.ctx.destination);
    } else gain.connect(this.ctx.destination);
    source.onended = () => {
      this.effects.delete(effect);
      source.disconnect();
      gain.disconnect();
      panner?.disconnect();
    };
    source.start();
  }
  step(sound, distance) {
    if (distance <= 0 || distance >= 1) return;
    this.stepDistance += distance;
    if (this.stepDistance < 5 / 3) return;
    this.stepDistance %= 5 / 3;
    this.play("step." + sound, 0.15, 1);
  }
  click() {
    this.init();
    this.play("click", 0.35);
  }
  musicNames(context) {
    const names = [...this.musicFiles.keys()].filter((name) =>
      name.startsWith("music." + context + "."),
    );
    return names.length
      ? names
      : [...this.musicFiles.keys()].filter((name) =>
          context === "menu"
            ? name === "music.menu"
            : /^music\.game[0-9]*$/.test(name),
        );
  }
  stopMusic(now) {
    if (!this.musicSource) return;
    const old = this.musicSource;
    old.gain.gain.cancelScheduledValues(now);
    old.gain.gain.setValueAtTime(old.gain.gain.value, now);
    old.gain.gain.linearRampToValueAtTime(0, now + 1.5);
    setTimeout(() => {
      old.element.pause();
      old.element.removeAttribute("src");
      old.element.load();
      old.node.disconnect();
      old.gain.disconnect();
    }, 1600);
    this.musicSource = null;
  }
  updateWeather(world, player, now) {
    if (
      !world ||
      !player ||
      this.settings.particles === "Minimal" ||
      now < (this.nextRain ?? 0)
    )
      return;
    this.nextRain = now + 0.2 + Math.random() * 0.3;
    const strength = world.weatherState.rainStrength;
    if (strength <= 0) return;
    const x = Math.floor(player.pos.x + (Math.random() - 0.5) * 16);
    const z = Math.floor(player.pos.z + (Math.random() - 0.5) * 16);
    const surface = world.precipitationSurface(x, z);
    const eye = player.pos.y + player.eye;
    if (
      !surface ||
      Math.abs(surface.height - eye) > 16 ||
      precipitationKind(world, x, surface.height, z) !== "rain"
    )
      return;
    const overhead = world.precipitationSurface(
      player.pos.x,
      player.pos.z,
      true,
    );
    const sheltered =
      overhead.height > eye ||
      precipitationKind(world, player.pos.x, eye, player.pos.z) !== "rain";
    this.play(
      sheltered ? "weather.rain.above" : "weather.rain",
      (sheltered ? 0.1 : 0.2) * strength,
      sheltered ? 0.5 : 1,
      { x: x + 0.5, y: surface.height, z: z + 0.5 },
    );
  }
  update(inGame, mode = "Survival", player = null, world = null) {
    if (!this.ctx) return;
    const now = this.ctx.currentTime,
      context =
        this.musicOverride ||
        (inGame
          ? world?.dimension === "nether"
            ? "nether"
            : world?.dimension === "end"
              ? world.meta.endFight && !world.meta.endFight.defeated
                ? "end_fight"
                : "end"
              : mode === "Creative"
                ? "creative"
                : "game"
          : "menu");
    for (const effect of this.effects)
      effect.gain.gain.value =
        effect.volume * this.settings.volume * this.category(effect.name);
    if (inGame) this.updateWeather(world, player, now);
    if (player) {
      const p = player.renderPos || player.pos,
        l = this.ctx.listener;
      l.positionX.value = p.x;
      l.positionY.value = p.y + player.eye;
      l.positionZ.value = p.z;
      const { forward, up } = listenerOrientation(player.yaw, player.pitch);
      [l.forwardX, l.forwardY, l.forwardZ].forEach(
        (v, i) => (v.value = forward[i]),
      );
      [l.upX, l.upY, l.upZ].forEach((v, i) => (v.value = up[i]));
    }
    if (this.musicContext !== context) {
      this.stopMusic(now);
      this.musicContext = context;
      this.nextMusic = now + 2;
    }
    const volume = this.settings.music * this.settings.volume;
    if (this.musicSource) {
      if (this.musicSource.volume !== volume) {
        this.musicSource.gain.gain.cancelScheduledValues(now);
        this.musicSource.gain.gain.setTargetAtTime(volume, now, 0.5);
        this.musicSource.volume = volume;
      }
      return;
    }
    if (now < this.nextMusic || volume <= 0 || !this.musicFiles.size) return;
    const names = this.musicNames(context),
      choices = names.filter((name) => name !== this.lastMusic),
      pool = choices.length ? choices : names;
    const name = pool[Math.floor(Math.random() * pool.length)];
    if (!name) return;
    const element = new Audio(this.musicFiles.get(name));
    element.preload = "auto";
    const node = this.ctx.createMediaElementSource(element),
      gain = this.ctx.createGain();
    gain.gain.setValueAtTime(0, now);
    gain.gain.linearRampToValueAtTime(volume, now + 2);
    node.connect(gain).connect(this.ctx.destination);
    const source = { element, node, gain, name, volume };
    this.musicSource = source;
    this.lastMusic = name;
    const finish = () => {
      if (this.musicSource !== source) return;
      this.musicSource = null;
      node.disconnect();
      gain.disconnect();
      this.nextMusic =
        this.ctx.currentTime +
        (context === "menu"
          ? 20 + Math.random() * 580
          : 600 + Math.random() * 600);
    };
    element.onended = finish;
    element.onerror = () => {
      this.failures.push(name);
      finish();
      this.nextMusic = this.ctx.currentTime + 10;
    };
    element.play().catch(() => {
      finish();
      this.nextMusic = this.ctx.currentTime + 5;
    });
  }
}
