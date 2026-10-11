import { defaultBindings } from "./controls.js";
let dbPromise;
function db() {
  return (dbPromise ??= new Promise((resolve, reject) => {
    const req = indexedDB.open("minecraft-rebuilt", 1);
    req.onupgradeneeded = () =>
      req.result.createObjectStore("worlds", { keyPath: "id" });
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error);
  }));
}
export async function saveWorld(id, world, player, dimensions = null) {
  const database = await db(),
    record = {
      id,
      ...(dimensions ? dimensions.serialize() : world.serialize()),
      player: player.serialize(),
      updated: Date.now(),
    };
  return new Promise((resolve, reject) => {
    const tx = database.transaction("worlds", "readwrite");
    tx.objectStore("worlds").put(record);
    tx.oncomplete = () => resolve(record);
    tx.onerror = () => reject(tx.error);
    tx.onabort = () => reject(tx.error || new Error("World save was aborted"));
  });
}
export async function loadWorld(id) {
  const database = await db();
  return new Promise((resolve, reject) => {
    const r = database.transaction("worlds").objectStore("worlds").get(id);
    r.onsuccess = () => resolve(r.result);
    r.onerror = () => reject(r.error);
  });
}
export async function listWorlds() {
  const database = await db();
  return new Promise((resolve, reject) => {
    const r = database.transaction("worlds").objectStore("worlds").getAll();
    r.onsuccess = () => resolve(r.result.sort((a, b) => b.updated - a.updated));
    r.onerror = () => reject(r.error);
  });
}
export async function deleteWorld(id) {
  const database = await db();
  return new Promise((resolve, reject) => {
    const tx = database.transaction("worlds", "readwrite");
    tx.objectStore("worlds").delete(id);
    tx.oncomplete = resolve;
    tx.onerror = () => reject(tx.error);
  });
}
export const defaults = {
  fov: 70,
  sensitivity: 0.5,
  renderDistance: 8,
  volume: 0.7,
  music: 0.25,
  blocksVolume: 1,
  hostileVolume: 1,
  neutralVolume: 1,
  playersVolume: 1,
  weatherVolume: 1,
  ambientVolume: 1,
  guiScale: 3,
  bobbing: true,
  fovEffects: 1,
  clouds: true,
  entityShadows: true,
  resolution: 1,
  autoJump: false,
  invertMouse: false,
  fullscreen: false,
  brightness: 0.5,
  smoothLighting: true,
  particles: "All",
  maxFps: 120,
  uiVolume: 1,
  subtitles: false,
  sneakToggle: false,
  sprintToggle: false,
  invertMouseX: false,
  keyBindings: defaultBindings,
  graphicsRevision: 2,
  performanceRevision: 1,
};
export function loadSettings() {
  try {
    const saved = JSON.parse(localStorage.getItem("mc-settings") || "{}");
    if (!saved.graphicsRevision && saved.renderDistance === 6)
      saved.renderDistance = 8;
    // Replace the former supersampling default with the responsive preset once.
    // Subsequent resolution choices are retained, along with view distance.
    if (
      !saved.performanceRevision &&
      (saved.resolution === undefined || saved.resolution === 1.5)
    )
      saved.resolution = 1;
    return normalizeSettings(saved);
  } catch {
    return { ...defaults, keyBindings: { ...defaultBindings } };
  }
}
export function normalizeSettings(saved = {}) {
  const settings = { ...defaults, keyBindings: { ...defaultBindings } };
  const ranges = {
    fov: [30, 110],
    sensitivity: [0, 1],
    renderDistance: [2, 16],
    volume: [0, 1],
    music: [0, 1],
    blocksVolume: [0, 1],
    hostileVolume: [0, 1],
    neutralVolume: [0, 1],
    playersVolume: [0, 1],
    weatherVolume: [0, 1],
    ambientVolume: [0, 1],
    uiVolume: [0, 1],
    guiScale: [0, 4],
    fovEffects: [0, 1],
    resolution: [0.5, 2],
    brightness: [0, 1],
    maxFps: [10, 260],
  };
  for (const [key, value] of Object.entries(defaults)) {
    const candidate = saved[key];
    if (
      ranges[key] &&
      typeof candidate === "number" &&
      Number.isFinite(candidate)
    ) {
      const [min, max] = ranges[key];
      settings[key] = Math.max(min, Math.min(max, candidate));
      if (["renderDistance", "guiScale", "maxFps"].includes(key))
        settings[key] = Math.round(settings[key]);
    } else if (typeof value === "boolean" && typeof candidate === "boolean")
      settings[key] = candidate;
  }
  if (["All", "Decreased", "Minimal"].includes(saved.particles))
    settings.particles = saved.particles;
  for (const id of Object.keys(defaultBindings)) {
    const code = saved.keyBindings?.[id];
    if (
      typeof code === "string" &&
      (code === "" || /^[A-Za-z][A-Za-z0-9]*$/.test(code))
    )
      settings.keyBindings[id] = code;
  }
  return settings;
}
export function saveSettings(s) {
  localStorage.setItem("mc-settings", JSON.stringify(s));
}
