import {
  TextureLoader,
  Vector4,
  NearestFilter,
  NearestMipmapLinearFilter,
  SRGBColorSpace,
  ShaderChunk,
} from "three";

// Timings come from the supplied texture metadata, in 20 Hz client ticks.
export function animationTimeline(meta, count) {
  const defaults = Math.max(1, meta.frametime || 1);
  const frames = (meta.frames || Array.from({ length: count }, (_, i) => i))
    .map((f) =>
      typeof f === "number"
        ? { index: f, time: defaults }
        : { index: f.index, time: Math.max(1, f.time || defaults) },
    )
    .filter((f) => f.index >= 0 && f.index < count);
  return {
    frames,
    duration: frames.reduce((n, f) => n + f.time, 0),
    interpolate: !!meta.interpolate,
  };
}
export function animationFrame(timeline, tick) {
  let remaining =
    ((tick % timeline.duration) + timeline.duration) % timeline.duration;
  for (let i = 0; i < timeline.frames.length; i++) {
    const f = timeline.frames[i];
    if (remaining < f.time)
      return {
        index: f.index,
        next: timeline.frames[(i + 1) % timeline.frames.length].index,
        mix: timeline.interpolate ? remaining / f.time : 0,
      };
    remaining -= f.time;
  }
  return { index: 0, next: 0, mix: 0 };
}
export class AnimatedAtlas {
  constructor(texture, coords) {
    this.texture = texture;
    this.coords = coords;
    this.canvas = document.createElement("canvas");
    this.canvas.width = texture.image.width;
    this.canvas.height = texture.image.height;
    this.ctx = this.canvas.getContext("2d", { willReadFrequently: true });
    this.ctx.imageSmoothingEnabled = false;
    this.ctx.drawImage(texture.image, 0, 0);
    this.tile = document.createElement("canvas");
    this.tile.width = this.tile.height = 16;
    this.tileCtx = this.tile.getContext("2d", { willReadFrequently: true });
    this.tileCtx.imageSmoothingEnabled = false;
    this.entries = [];
    this.tick = -1;
    this.mipmaps = [this.canvas];
    for (let level = 1; level <= 4; level++) {
      const mip = document.createElement("canvas");
      mip.width = this.canvas.width >> level;
      mip.height = this.canvas.height >> level;
      this.mipmaps.push(mip);
    }
  }
  async init() {
    const definitions = await fetch("assets/animations.json").then((r) =>
      r.json(),
    );
    this.entries = await Promise.all(
      definitions.map(async (d) => {
        const image = new Image();
        image.src = `textures/block/${d.name}.png`;
        await image.decode();
        const width = d.animation.width || image.width,
          height = d.animation.height || width;
        const entry = {
          ...d,
          image,
          width,
          height,
          timeline: animationTimeline(
            d.animation,
            Math.floor(image.height / height),
          ),
          last: "",
        };
        // Decode strips once. Reading an image-backed canvas during every
        // texture tick stalls the browser's graphics pipeline.
        entry.pixels = new Map(
          [...new Set(entry.timeline.frames.map((f) => f.index))].map(
            (frame) => [frame, this.pixels(entry, frame)],
          ),
        );
        entry.blended = this.tileCtx.createImageData(16, 16);
        return entry;
      }),
    );
    this.texture.image = this.canvas;
    this.texture.mipmaps = this.mipmaps;
    this.texture.generateMipmaps = false;
    this.rebuildMipmaps();
    this.texture.needsUpdate = true;
    const [animatedTexture, locations] = await Promise.all([
      new TextureLoader().loadAsync("assets/animated-atlas.png"),
      fetch("assets/animated-atlas.json").then((r) => r.json()),
    ]);
    animatedTexture.magFilter = NearestFilter;
    animatedTexture.minFilter = NearestMipmapLinearFilter;
    animatedTexture.colorSpace = SRGBColorSpace;
    const base = document.createElement("canvas");
    base.width = animatedTexture.image.width;
    base.height = animatedTexture.image.height;
    base.getContext("2d").drawImage(animatedTexture.image, 0, 0);
    animatedTexture.image = base;
    animatedTexture.mipmaps = [base];
    for (let level = 1; level <= 4; level++) {
      const c = document.createElement("canvas");
      c.width = base.width >> level;
      c.height = base.height >> level;
      c.getContext("2d").drawImage(
        animatedTexture.mipmaps[level - 1],
        0,
        0,
        c.width,
        c.height,
      );
      animatedTexture.mipmaps.push(c);
    }
    animatedTexture.generateMipmaps = false;
    animatedTexture.needsUpdate = true;
    this.locations = locations;
    this.tileIds = new Map(this.entries.map((e, i) => [e.name, i]));
    this.uniforms = {
      animationMap: { value: animatedTexture },
      animationFrames: { value: this.entries.map(() => new Vector4()) },
      animationNextFrames: { value: this.entries.map(() => new Vector4()) },
      animationMix: { value: this.entries.map(() => 0) },
    };
    this.update(0);
  }
  pixels(e, frame) {
    const c = this.tileCtx;
    c.clearRect(0, 0, 16, 16);
    c.drawImage(e.image, 0, frame * e.height, e.width, e.height, 0, 0, 16, 16);
    const pixels = c.getImageData(0, 0, 16, 16);
    if (e.tint)
      for (let i = 0; i < pixels.data.length; i += 4)
        for (let channel = 0; channel < 3; channel++)
          pixels.data[i + channel] *= e.tint[channel] / 255;
    return pixels;
  }
  rebuildMipmaps() {
    for (let i = 1; i < this.mipmaps.length; i++) {
      const image = this.mipmaps[i],
        c = image.getContext("2d", { willReadFrequently: true });
      c.clearRect(0, 0, image.width, image.height);
      c.drawImage(this.mipmaps[i - 1], 0, 0, image.width, image.height);
    }
  }
  update(seconds) {
    const tick = Math.floor(seconds * 20);
    if (tick === this.tick) return;
    this.tick = tick;
    let changed = false;
    for (let at = 0; at < this.entries.length; at++) {
      const e = this.entries[at];
      const frame = animationFrame(e.timeline, tick),
        key = `${frame.index}:${frame.mix}`;
      if (key === e.last) continue;
      e.last = key;
      if (this.uniforms) {
        this.uniforms.animationFrames.value[at].fromArray(
          this.locations[e.name][frame.index],
        );
        this.uniforms.animationNextFrames.value[at].fromArray(
          this.locations[e.name][frame.next],
        );
        this.uniforms.animationMix.value[at] = frame.mix;
      }
      let pixels = e.pixels.get(frame.index);
      if (frame.mix) {
        const next = e.pixels.get(frame.next),
          data = e.blended.data;
        for (let i = 0; i < data.length; i++)
          data[i] = pixels.data[i] * (1 - frame.mix) + next.data[i] * frame.mix;
        pixels = e.blended;
      }
      this.tileCtx.putImageData(pixels, 0, 0);
      const [u, , , v] = this.coords[e.name],
        x = Math.round(u * this.canvas.width),
        y = Math.round((1 - v) * this.canvas.height),
        c = this.ctx;
      c.clearRect(x - 8, y - 8, 32, 32);
      c.drawImage(this.tile, x, y);
      c.imageSmoothingEnabled = false;
      c.drawImage(this.tile, 0, 0, 1, 16, x - 8, y, 8, 16);
      c.drawImage(this.tile, 15, 0, 1, 16, x + 16, y, 8, 16);
      c.drawImage(this.tile, 0, 0, 16, 1, x, y - 8, 16, 8);
      c.drawImage(this.tile, 0, 15, 16, 1, x, y + 16, 16, 8);
      for (const [tx, ty, px, py] of [
        [0, 0, x - 8, y - 8],
        [15, 0, x + 16, y - 8],
        [0, 15, x - 8, y + 16],
        [15, 15, x + 16, y + 16],
      ])
        c.drawImage(this.tile, tx, ty, 1, 1, px, py, 8, 8);
      changed = true;
    }
    if (changed && !this.uniforms) {
      this.rebuildMipmaps();
      this.texture.needsUpdate = true;
    }
  }
  shader(shader) {
    Object.assign(shader.uniforms, this.uniforms);
    shader.vertexShader =
      "attribute float animationTile;attribute vec2 animationUV;varying float vAnimationTile;varying vec2 vAnimationUV;\n" +
      shader.vertexShader;
    shader.vertexShader = shader.vertexShader.replace(
      "#include <begin_vertex>",
      "#include <begin_vertex>\nvAnimationTile=animationTile;vAnimationUV=animationUV;",
    );
    shader.fragmentShader =
      `uniform sampler2D animationMap;uniform vec4 animationFrames[${this.entries.length}];uniform vec4 animationNextFrames[${this.entries.length}];uniform float animationMix[${this.entries.length}];varying float vAnimationTile;varying vec2 vAnimationUV;\n` +
      shader.fragmentShader;
    const sampling = ShaderChunk.map_fragment.replace(
      "vec4 sampledDiffuseColor = texture2D( map, vMapUv );",
      `vec4 sampledDiffuseColor;
       if(vAnimationTile >= 0.0) {
         int tile = int(vAnimationTile + 0.5);
         vec4 frame = animationFrames[tile], next = animationNextFrames[tile];
         sampledDiffuseColor = texture2D(animationMap, mix(frame.xy, frame.zw, vAnimationUV));
         if(animationMix[tile] > 0.0) sampledDiffuseColor = sRGBTransferEOTF(mix(sRGBTransferOETF(sampledDiffuseColor), sRGBTransferOETF(texture2D(animationMap, mix(next.xy, next.zw, vAnimationUV))), animationMix[tile]));
       } else sampledDiffuseColor = texture2D(map, vMapUv);`,
    );
    shader.fragmentShader = shader.fragmentShader.replace(
      "#include <map_fragment>",
      sampling,
    );
  }
}
