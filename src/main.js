import * as THREE from "three";
import { World, chunkKey } from "./world.js";
import { B, blocks, items, miningTime, blockDrop, isSolid } from "./blocks.js";
import { placeSnowLayer, snowDrops } from "./snow.js";
import { snowLayers } from "./snow-state.js";
import { MouseCapture } from "./mouse-capture.js";
import { weatherDuration } from "./weather.js";
import { SleepController } from "./sleep.js";
import {
  inputCode,
  mappedKeyEvent,
  movementKeys,
  toggleControl,
} from "./controls.js";
import { Player } from "./player.js";
import { VoxelRenderer } from "./render.js";
import { Entities } from "./entities.js";
import { Projectiles } from "./projectiles.js";
import { UI } from "./ui.js";
import { AudioEngine } from "./audio.js";
import { loadSettings, saveWorld, loadWorld } from "./storage.js";
import { smelting, fuelTime } from "./inventory.js";
import { clamp } from "./math.js";
import { fillBucket, emptyBucket } from "./buckets.js";
import { gameRuleValue, setGameRule } from "./game-rules.js";
import { Dimensions } from "./dimensions.js";
import {
  PortalController,
  ignitePortal,
  findPortal,
  createPortal,
  portalArrival,
} from "./portals.js";
import { raycastWorld, stateAt } from "./shapes.js";
import {
  crops,
  seedToCrop,
  cropDrops,
  boneMeal,
  plantSupported,
} from "./agriculture.js";
import { leafDrops } from "./trees.js";
import { igniteFire } from "./fire.js";
import { fillEndFrame, prepareEndArrival } from "./end-portals.js";
import { torchPlacement } from "./torches.js";
import { teleportDragonEgg } from "./dragon-egg.js";
export class Game {
  constructor() {
    this.settings = loadSettings();
    this.audio = new AudioEngine(this.settings);
    this.renderer = new VoxelRenderer(
      document.querySelector("#game"),
      this.settings,
    );
    this.ui = new UI(this);
    this.audio.onSound = (name, position, range) =>
      this.ui.soundCaption(name, position, range);
    this.keys = new Set();
    this.controlToggles = {};
    this.active = false;
    this.locked = false;
    this.worldInputReady = false;
    this.mouseLeft = false;
    this.mouseRight = false;
    this.mineProgress = 0;
    this.mineKey = null;
    this.useCooldown = 0;
    this.fps = 0;
    this.frames = 0;
    this.fpsTime = performance.now();
    this.lastSave = 0;
    this.raycaster = new THREE.Raycaster();
    this.target = null;
    this.mobTarget = null;
    this.thirdPerson = 0;
    this.changing = false;
    this.id = null;
    this.portals = new PortalController(this);
    this.saving = false;
    this.mouseCapture = new MouseCapture({
      element: () => this.renderer.renderer.domElement,
      document,
      canCapture: () => this.canCapture(),
      onCaptured: () => {
        this.setSoftCapture(false);
        this.locked = true;
        if (this.active) this.worldInputReady = true;
        this.ui.dismissToast("Click the game window to capture the mouse.");
        this.ui.refreshHUD();
      },
      onReleased: (unexpected) => {
        this.locked = false;
        this.keys.clear();
        this.mouseLeft = this.mouseRight = false;
        // A release right after closing a screen with Escape comes from the
        // browser's own Escape handling, not from the player: keep playing.
        const afterEscape =
          performance.now() - (this.escapeCaptureAt || -Infinity) < 1000;
        if (
          unexpected &&
          this.active &&
          this.ui.state === "playing" &&
          !this.changing &&
          !afterEscape
        )
          this.ui.pause();
        else if (unexpected && afterEscape) this.setSoftCapture(true);
      },
      onError: () => {
        if (this.softCapture) return;
        if (this.ui.state === "playing") {
          this.ui.toast("Click the game window to capture the mouse.");
          this.ui.refreshHUD();
        }
      },
    });
    this.events();
  }
  async init() {
    await this.renderer.init();
    this.world = new World({
      seed: "meadow",
      name: "Panorama",
      structures: true,
    });
    const spawn = this.world.spawn();
    this.player = new Player(
      this.world,
      { x: spawn.x, y: spawn.y + 5, z: spawn.z },
      "Creative",
    );
    this.sleep = new SleepController(this.world, this.player);
    this.player.pitch = -0.2;
    this.player.yaw = 0.7;
    this.renderer.bind(this.world);
    this.entities = new Entities(this);
    this.projectiles = new Projectiles(this);
    this.ui.title();
    this.lastFrame = performance.now();
    requestAnimationFrame((t) => this.frame(t));
    window.game = this;
  }
  events() {
    window.addEventListener("contextmenu", (e) => e.preventDefault());
    window.addEventListener("auxclick", (e) => {
      if (e.button === 1) e.preventDefault();
    });
    window.addEventListener("blur", () => {
      this.keys.clear();
      this.mouseLeft = this.mouseRight = false;
      this.setSoftCapture(false);
      if (this.active && this.ui.state === "playing") this.ui.pause();
    });
    this.handleKeyDown = (nativeEvent) => {
      if (this.ui.bindingCapture) return;
      const e = mappedKeyEvent(this.settings, nativeEvent);
      if (e.target.tagName === "INPUT" && e.code !== "Escape") return;
      // F11 toggles fullscreen, as in Java. Page fullscreen (unlike the
      // browser's own F11 mode) allows Keyboard Lock, so Escape and Ctrl+W
      // reach the game and the mouse stays captured when Esc closes a screen.
      if (nativeEvent.code === "F11" && !nativeEvent.repeat) {
        nativeEvent.preventDefault();
        if (document.fullscreenElement) document.exitFullscreen?.();
        else
          document.documentElement
            .requestFullscreen?.()
            .then(() => this.ui.state === "playing" && this.lock())
            .catch(() => {});
        return;
      }
      // In a world, Ctrl/Cmd combos and function keys belong to the game
      // (Ctrl is sprint, so Ctrl+W is common). F12 stays with the browser.
      if (
        this.active &&
        (nativeEvent.ctrlKey ||
          nativeEvent.metaKey ||
          /^F([1-9]|10)$/.test(nativeEvent.code))
      )
        nativeEvent.preventDefault();
      if (
        [
          "Space",
          "Tab",
          "Escape",
          "ArrowUp",
          "ArrowDown",
          "F1",
          "F3",
          "F5",
        ].includes(e.code)
      )
        e.preventDefault();
      if (
        e.repeat &&
        ["KeyE", "Escape", "F1", "F3", "F5", "KeyF", "KeyQ"].includes(e.code)
      )
        return;
      if (e.code === "Escape") {
        if (this.ui.state === "inventory") {
          // Like Java, Escape only closes the screen. Browsers release or
          // refuse mouse capture during an Escape press, so capture again
          // when the key comes back up instead of on the press.
          this.closeInventory();
          this.ui.inventoryType = null;
          this.ui.playing();
          this.setSoftCapture(true);
          this.captureOnEscapeUp = true;
        } else if (this.ui.state === "playing") {
          this.setSoftCapture(false);
          this.ui.pause();
        } else if (this.ui.state === "pause") this.resume();
        else if (this.ui.escapeAction) this.ui.escapeAction();
        else if (this.ui.state === "options")
          this.active ? this.ui.pause() : this.ui.title();
        else if (["create", "worlds", "message"].includes(this.ui.state))
          this.ui.title();
        return;
      }
      if (!this.active) return;
      if (this.ui.state === "credits" && e.code === "Space") {
        this.ui.endingFast = true;
        return;
      }
      if (
        this.ui.state === "playing" &&
        !this.locked &&
        [
          "KeyW",
          "KeyA",
          "KeyS",
          "KeyD",
          "Space",
          "ShiftLeft",
          "ShiftRight",
          "ControlLeft",
          "ControlRight",
        ].includes(e.code)
      )
        this.lock();
      if (this.ui.state === "inventory" && this.ui.inventoryKey(e)) return;
      if (e.code === "F3") {
        this.ui.debug = !this.ui.debug;
        this.ui.refreshHUD();
        return;
      }
      if (e.code === "F1") {
        this.ui.hideHUD = !this.ui.hideHUD;
        this.ui.refreshHUD();
        return;
      }
      if (e.code === "KeyE") {
        e.preventDefault();
        if (this.player.mode === "Spectator") return;
        if (this.ui.state === "inventory") {
          this.closeInventory();
          this.ui.inventoryType = null;
          this.resume();
        } else if (this.ui.state === "playing") this.ui.inventory();
        return;
      }
      if (this.ui.state !== "playing") return;
      if (["Attack", "Use", "Pick"].includes(e.code)) {
        e.preventDefault();
        if (!e.repeat) this.pointerAction(e.code, true);
        return;
      }
      if (!e.repeat)
        toggleControl(this.settings, this.controlToggles, e.code, this.player);
      this.keys.add(e.code);
      if (this.ui.creativeHotbarKey(e, this.keys)) return;
      if (e.code === "Space" && !e.repeat) this.player.spacePress();
      if (e.code === "KeyW" && !e.repeat) this.player.forwardPress();
      if (/^Digit[1-9]$/.test(e.code)) {
        this.player.inventory.selected = Number(e.code.slice(5)) - 1;
        this.ui.refreshHUD();
      }
      if (e.code === "KeyQ") {
        if (this.player.mode === "Spectator") return;
        const s = this.player.inventory.removeSelected(e.ctrlKey ? 64 : 1);
        if (s) this.drop(s);
        this.ui.refreshHUD();
      }
      if (e.code === "KeyF") {
        const inv = this.player.inventory;
        [inv.offhand, inv.slots[inv.selected]] = [
          inv.slots[inv.selected],
          inv.offhand,
        ];
        this.ui.refreshHUD();
      }
      if (e.code === "F5") {
        this.thirdPerson = (this.thirdPerson + 1) % 3;
      }
      if (e.code === "KeyT" || e.code === "Slash") {
        e.preventDefault();
        this.unlock();
        this.ui.chat(e.code === "Slash" ? "/" : "");
        this.keys.clear();
      }
    };
    window.addEventListener("keydown", this.handleKeyDown);
    window.addEventListener("keyup", (e) => {
      const code = inputCode(this.settings, e.code);
      if (code === "Space") this.ui.endingFast = false;
      if (e.code === "Escape" && this.captureOnEscapeUp) {
        this.captureOnEscapeUp = false;
        if (this.ui.state === "playing") {
          this.escapeCaptureAt = performance.now();
          this.lock();
        }
      }
      this.keys.delete(code);
      if (["Attack", "Use", "Pick"].includes(code))
        this.pointerAction(code, false);
    });
    window.addEventListener("mousemove", (e) => {
      if (!this.inputActive || this.ui.state !== "playing") return;
      const sensitivity =
        ((this.settings.sensitivity * 0.6 + 0.2) ** 3 * 8 * 0.15 * Math.PI) /
        180;
      this.player.yaw -=
        e.movementX * sensitivity * (this.settings.invertMouseX ? -1 : 1);
      this.player.pitch = clamp(
        this.player.pitch -
          e.movementY * sensitivity * (this.settings.invertMouse ? -1 : 1),
        -Math.PI / 2 + 0.001,
        Math.PI / 2 - 0.001,
      );
    });
    window.addEventListener("mousedown", (e) => {
      if (this.ui.bindingCapture) return;
      if (e.button === 1) e.preventDefault();
      this.audio.init();
      if (this.ui.state !== "playing") return;
      if (!this.locked) {
        this.lock();
        if (!this.softCapture) return;
      }
      const code = inputCode(this.settings, `Mouse${e.button}`);
      if (["Attack", "Use", "Pick"].includes(code))
        this.pointerAction(code, true);
      else
        this.handleKeyDown({
          code: `Mouse${e.button}`,
          key: "",
          target: e.target,
          repeat: false,
          ctrlKey: e.ctrlKey,
          shiftKey: e.shiftKey,
          preventDefault: () => e.preventDefault(),
        });
    });
    window.addEventListener("mouseup", (e) => {
      const code = inputCode(this.settings, `Mouse${e.button}`);
      this.keys.delete(code);
      this.pointerAction(code, false);
    });
    window.addEventListener(
      "wheel",
      (e) => {
        if (this.ui.state !== "playing") return;
        this.player.inventory.selected =
          (this.player.inventory.selected + (e.deltaY > 0 ? 1 : 8)) % 9;
        this.ui.refreshHUD();
      },
      { passive: true },
    );
    document.addEventListener("pointerlockchange", () =>
      this.mouseCapture.change(),
    );
    document.addEventListener("pointerlockerror", () =>
      this.mouseCapture.error(),
    );
    window.addEventListener("beforeunload", (e) => {
      if (!this.active) return;
      this.save();
      // Browsers reserve Ctrl+W outside fullscreen; ask before closing a world.
      e.preventDefault();
      e.returnValue = "";
    });
    // Keyboard Lock lets fullscreen play receive Ctrl+W, Ctrl+T and similar.
    document.addEventListener("fullscreenchange", () => {
      if (document.fullscreenElement)
        navigator.keyboard?.lock?.().catch(() => {});
      else navigator.keyboard?.unlock?.();
    });
  }
  pointerAction(action, down) {
    if (action === "Attack" && !down) {
      this.mouseLeft = false;
      this.mineProgress = 0;
    }
    if (action === "Use" && !down) {
      this.releaseBow();
      this.mouseRight = false;
      this.player.consumeTime = 0;
      this.player.usingItem = false;
    }
    if (
      !down ||
      this.ui.state !== "playing" ||
      this.player.mode === "Spectator"
    )
      return;
    if (!this.locked) {
      this.lock();
      if (!this.softCapture) return;
    }
    // Aim from the current view: a target from an earlier frame can be a
    // mob that has since died or been removed.
    this.getTarget();
    if (action === "Attack") {
      if (teleportDragonEgg(this, this.target)) {
        this.renderer.swingHand();
        this.mouseLeft = false;
        return;
      }
      this.mouseLeft = true;
      this.renderer.swingHand();
      if (this.mobTarget) {
        this.entities.hit(this.mobTarget);
        this.mouseLeft = false;
      }
    } else if (action === "Use") {
      this.mouseRight = true;
      this.use();
    } else if (action === "Pick" && this.target) {
      const id = this.target.id,
        picked = blocks[id]?.doorLower
          ? blocks[id].doorLower
          : [B.BED, B.BED_HEAD].includes(id)
            ? "white_bed"
            : id === B.WHEAT
              ? "wheat_seeds"
              : id === B.FARMLAND
                ? B.DIRT
                : id;
      this.player.inventory.pick(picked, this.player.creative);
      this.ui.refreshHUD();
    }
  }
  async create(meta) {
    this.sleep?.leave("world changed");
    this.changing = true;
    this.active = false;
    this.worldInputReady = false;
    this.ui.loading();
    this.lock();
    this.id = crypto.randomUUID();
    this.world = new World({ ...meta, id: this.id });
    this.dimensions = new Dimensions(this.world);
    const spawn = this.world.spawn();
    this.player = new Player(this.world, spawn, meta.mode);
    this.sleep = new SleepController(this.world, this.player);
    this.renderer.bind(this.world);
    this.entities.clear();
    this.entities = new Entities(this);
    this.projectiles.clear();
    if (meta.bonus) {
      const x = Math.floor(spawn.x) + 2,
        y = this.world.height(Math.floor(spawn.x) + 2, Math.floor(spawn.z)),
        z = Math.floor(spawn.z);
      this.world.set(x, y, z, B.CHEST);
      const slots = Array(27).fill(null);
      slots[0] = { id: 5, count: 3 };
      slots[1] = { id: 7, count: 4 };
      slots[2] = { id: "wooden_axe", count: 1, durability: 59 };
      slots[3] = { id: "apple", count: 2 };
      this.world.containers.set(`${x},${y},${z}`, { type: "chest", slots });
    }
    await this.prepare();
    await this.save();
    this.ready();
  }
  async load(id) {
    this.sleep?.leave("world changed");
    this.changing = true;
    this.active = false;
    this.worldInputReady = false;
    this.ui.loading();
    this.lock();
    const data = await loadWorld(id);
    if (!data) {
      this.changing = false;
      this.unlock();
      await this.ui.worlds();
      this.ui.toast("World could not be found");
      return;
    }
    this.id = id;
    this.dimensions = Dimensions.restore(data);
    this.world = this.dimensions.world;
    this.player = new Player(this.world, data.player.pos, data.player.mode);
    this.player.restore(data.player);
    this.sleep = new SleepController(this.world, this.player);
    this.renderer.bind(this.world);
    this.entities.clear();
    this.entities = new Entities(this);
    this.projectiles.clear();
    await this.prepare();
    this.ready();
  }
  async prepare() {
    const cx = Math.floor(this.player.pos.x / 16),
      cz = Math.floor(this.player.pos.z / 16),
      jobs = [];
    for (let z = -3; z <= 3; z++)
      for (let x = -3; x <= 3; x++) jobs.push([cx + x, cz + z, x * x + z * z]);
    jobs.sort((a, b) => a[2] - b[2]);
    for (let i = 0; i < jobs.length; i++) {
      this.renderer.build(this.world.generate(jobs[i][0], jobs[i][1]));
      if (i % 2 === 0) {
        this.ui.loading(
          i / jobs.length,
          this.travelLoading ? "Loading terrain..." : undefined,
        );
        await new Promise((resolve) => requestAnimationFrame(resolve));
      }
    }
    if (this.world.meta.entities)
      this.entities.restore(this.world.meta.entities);
    else this.entities.populate();
    // Autosaves may have been written while a crafting grid or cursor was in
    // use. Return those stacks when loading into the world instead of losing
    // them or leaving them on an invisible inventory screen.
    this.closeInventory();
    this.projectiles.restore(this.world.meta.projectiles);
    this.world.onDrop = (id, pos, count = 1, extra = {}) =>
      this.entities.drop(
        id,
        count,
        new THREE.Vector3(pos.x, pos.y, pos.z),
        null,
        10,
        extra,
      );
    this.world.onFluidMix = (pos) =>
      this.audio.play(
        "fizz",
        0.5,
        1.8 + Math.random() * 0.6,
        new THREE.Vector3(pos.x, pos.y, pos.z),
      );
    this.world.onPrimeTNT = (x, y, z) =>
      this.entities.prime(new THREE.Vector3(x + 0.5, y, z + 0.5));
    this.renderer.setHeld(this.player.inventory.held);
  }
  ready(preserveView = false) {
    this.changing = false;
    this.active = true;
    this.worldInputReady = this.locked;
    this.keys.clear();
    this.controlToggles = {};
    this.mineProgress = 0;
    if (!preserveView) this.thirdPerson = 0;
    this.accumulator = 0;
    if (!preserveView) this.ui.chatLines = [];
    this.ui.lastSelected = null;
    this.ui.playing();
    this.lock();
  }
  // After Escape closes a screen Chrome will not recapture the mouse until
  // the next click or key press. Until then the cursor stays hidden and the
  // game keeps playing from raw mouse movement, so closing a screen feels
  // like Java; the next Escape opens the menu and shows the cursor.
  get inputActive() {
    return this.locked || this.softCapture;
  }
  setSoftCapture(on) {
    this.softCapture = on;
    document.body.classList.toggle("soft-capture", on);
    if (on) this.ui.dismissToast("Click the game window to capture the mouse.");
  }
  canCapture() {
    return (
      (this.active && this.ui.state === "playing") ||
      (this.changing && this.ui.state === "loading")
    );
  }
  lock() {
    this.mouseCapture.request();
    this.audio.init();
  }
  get capturePending() {
    return !!this.mouseCapture.pending || this.mouseCapture.requestAfterRelease;
  }
  get captureRetries() {
    return this.mouseCapture.retries;
  }
  get intentionalUnlock() {
    return this.mouseCapture.releasePending;
  }
  get recaptureAfterUnlock() {
    return this.mouseCapture.requestAfterRelease;
  }
  get lastCaptureError() {
    return this.mouseCapture.lastError;
  }
  unlock() {
    this.setSoftCapture(false);
    this.mouseCapture.release();
    this.keys.clear();
    this.mouseLeft = this.mouseRight = false;
    this.mineProgress = 0;
    this.bowDraw = null;
    this.player.usingItem = false;
    this.player.bowDrawTicks = 0;
  }
  resume() {
    this.ui.inventoryType = null;
    this.ui.playing();
    this.lock();
  }
  leaveBed() {
    this.sleep.leave();
    this.resume();
  }
  async save(force = false) {
    if (!this.id) return false;
    if (this.saving) {
      const result = await this.savePromise;
      if (!force) return result;
    }
    this.saving = true;
    const pending = (this.savePromise = (async () => {
      try {
        this.world.meta.entities = this.entities.serialize();
        this.world.meta.projectiles = this.projectiles.serialize();
        await saveWorld(this.id, this.world, this.player, this.dimensions);
        this.lastSave = performance.now();
        if (this.saveErrorText) this.ui.dismissToast(this.saveErrorText);
        this.saveErrorText = null;
        return true;
      } catch (error) {
        console.error(error);
        this.saveErrorText = "World save failed: " + error.message;
        this.ui.toast(this.saveErrorText);
        return false;
      } finally {
        this.saving = false;
      }
    })());
    const result = await pending;
    if (this.savePromise === pending) this.savePromise = null;
    return result;
  }
  async completeEnd(position) {
    if (this.changing) return;
    this.changing = true;
    const returnHome = async () => {
      this.player.seenCredits = true;
      this.changing = false;
      await this.travel("overworld", { position, endPortal: true });
    };
    if (this.player.seenCredits) {
      await returnHome();
      return;
    }
    await this.ui.ending(returnHome);
  }
  async quit() {
    if (this.changing) return;
    this.changing = true;
    this.sleep?.leave("quit");
    const wasDead = this.player.dead;
    this.unlock();
    this.closeInventory();
    if (!(await this.save(true))) {
      this.changing = false;
      if (wasDead) this.ui.death();
      else this.ui.pause();
      return;
    }
    this.active = false;
    this.entities.clear();
    this.ui.title();
    this.projectiles.clear();
    this.changing = false;
  }
  async travel(
    id,
    {
      portal = null,
      target = null,
      position = null,
      respawn = false,
      endPortal = false,
    } = {},
  ) {
    if (this.changing || this.world.dimension === id) return false;
    const old = {
      world: this.world,
      pos: { ...this.player.pos },
      vel: { ...this.player.vel },
      yaw: this.player.yaw,
      pitch: this.player.pitch,
      portalCooldown: this.player.portalCooldown,
      lastGroundY: this.player.lastGroundY,
      fallStart: this.player.fallStart,
      onGround: this.player.onGround,
    };
    this.changing = true;
    this.travelLoading = true;
    this.active = false;
    this.sleep?.leave("dimension travel");
    this.closeInventory();
    this.keys.clear();
    this.mouseLeft = this.mouseRight = false;
    this.bowDraw = null;
    this.player.bowDrawTicks = 0;
    this.player.usingItem = false;
    this.target = this.mobTarget = null;
    this.ui.loading(0, "Loading terrain...");
    if (!(await this.save(true))) {
      this.changing = this.travelLoading = false;
      this.active = true;
      if (this.player.dead) this.ui.death();
      else this.ui.pause();
      return false;
    }
    try {
      const destination = this.dimensions.destination(id);
      let arrival = {
        position,
        yaw: this.player.yaw,
        velocity: { x: 0, y: 0, z: 0 },
      };
      if (endPortal && id === "end") arrival = prepareEndArrival(destination);
      if (portal) {
        const exit =
          findPortal(destination, target) ||
          createPortal(destination, target, portal.axis);
        arrival = portalArrival(portal, exit, this.player);
      }
      if (!arrival.position)
        throw new Error("Dimension travel has no arrival position");
      this.dimensions.enter(destination);
      this.world = destination;
      const p = this.player;
      p.world = destination;
      p.pos = { ...arrival.position };
      p.prev = { ...p.pos };
      p.renderPos = p.pos;
      p.vel = arrival.velocity;
      p.yaw = arrival.yaw;
      if (arrival.pitch !== undefined) p.pitch = arrival.pitch;
      p.lastGroundY = p.fallStart = p.pos.y;
      p.onGround = false;
      p.portalCooldown = respawn ? 0 : 300;
      this.sleep = new SleepController(destination, p);
      this.renderer.bind(destination);
      this.entities.clear();
      this.entities = new Entities(this);
      this.projectiles.clear();
      await this.prepare();
      if (respawn) {
        const result = p.respawn();
        p.deathLooted = false;
        if (result.missingBed)
          this.ui.chatMessage(
            "You have no home bed or respawn anchor, or it was obstructed",
          );
      }
      await this.save(true);
      this.travelLoading = false;
      this.ready(true);
      if (portal)
        this.audio.play("portal.travel", 0.25, 0.8 + Math.random() * 0.4);
      return true;
    } catch (error) {
      console.error(error);
      // Keep both dimension records; recover the source rather than strand the
      // player with destination coordinates interpreted in the wrong terrain.
      if (this.world !== old.world) {
        this.dimensions.enter(old.world);
        this.world = old.world;
        Object.assign(this.player, {
          world: old.world,
          pos: old.pos,
          prev: { ...old.pos },
          renderPos: { ...old.pos },
          vel: old.vel,
          yaw: old.yaw,
          pitch: old.pitch,
          portalCooldown: old.portalCooldown,
          lastGroundY: old.lastGroundY,
          fallStart: old.fallStart,
          onGround: old.onGround,
        });
        this.sleep = new SleepController(old.world, this.player);
        this.renderer.bind(old.world);
        this.entities.clear();
        this.entities = new Entities(this);
        this.projectiles.clear();
        await this.prepare();
      }
      this.changing = this.travelLoading = false;
      this.active = true;
      if (this.player.dead) this.ui.death();
      else this.ui.pause();
      this.ui.toast("Dimension travel failed: " + error.message);
      return false;
    }
  }
  async respawn() {
    const p = this.player;
    if (p.mode === "Hardcore") {
      p.mode = "Spectator";
      p.dead = false;
      p.health = 20;
      p.flying = true;
      p.vel = { x: 0, y: 0, z: 0 };
    } else {
      if (this.world.dimension !== "overworld") {
        await this.travel("overworld", { position: p.spawn, respawn: true });
        return;
      }
      const result = p.respawn();
      if (result.missingBed)
        this.ui.chatMessage(
          "You have no home bed or respawn anchor, or it was obstructed",
        );
    }
    p.deathLooted = false;
    this.resume();
  }
  closeInventory() {
    for (const s of this.player.inventory.close()) this.drop(s);
  }
  drop(s) {
    const p = this.player;
    this.entities.drop(
      s.id,
      s.count,
      new THREE.Vector3(
        p.pos.x - Math.sin(p.yaw) * 0.4,
        p.pos.y + 1.4,
        p.pos.z - Math.cos(p.yaw) * 0.4,
      ),
      new THREE.Vector3(-Math.sin(p.yaw) * 0.2, 0.1, -Math.cos(p.yaw) * 0.2),
      40,
      s.durability === undefined ? {} : { durability: s.durability },
    );
  }
  getTarget() {
    const direction = new THREE.Vector3(0, 0, -1).applyEuler(
        new THREE.Euler(this.player.pitch, this.player.yaw, 0, "YXZ"),
      ),
      origin = new THREE.Vector3(
        this.player.pos.x,
        this.player.pos.y + this.player.eye,
        this.player.pos.z,
      );
    this.target = raycastWorld(
      this.world,
      origin,
      direction,
      this.player.creative ? 5 : 4.5,
    );
    this.mobTarget =
      this.player.mode === "Spectator"
        ? null
        : this.entities.pick(
            origin,
            direction,
            this.player.creative ? 5 : 3,
            this.target?.distance ?? Infinity,
          );
    if (this.mobTarget) this.target = null;
  }
  mine(dt) {
    const h = this.target;
    if (!this.mouseLeft || !h || this.player.mode === "Spectator") {
      this.mineProgress = 0;
      this.mineKey = null;
      return;
    }
    const p = this.player,
      key = `${h.x},${h.y},${h.z}`;
    if (key !== this.mineKey) {
      this.mineProgress = 0;
      this.mineKey = key;
      this.mineHitTick = -Infinity;
    }
    if (p.creative) {
      if (this.useCooldown > 0) return;
      this.mineProgress = 1;
    } else
      this.mineProgress +=
        dt /
        miningTime(
          h.id,
          p.inventory.held?.id,
          this.world.get(p.pos.x, p.pos.y + p.eye, p.pos.z) === B.WATER,
          p.onGround,
        );
    if (this.world.tickCount - (this.mineHitTick ?? -Infinity) >= 4) {
      this.mineHitTick = this.world.tickCount;
      this.renderer.swingHand();
      this.audio.play("hit." + (blocks[h.id].sound || "stone"), 0.25, 0.5);
    }
    if (this.mineProgress >= 1) {
      const harvest = [B.SNOW, B.SNOW_BLOCK].includes(h.id)
        ? snowDrops(
            h.id,
            stateAt(this.world, h.x, h.y, h.z),
            p.inventory.held?.id,
          )
        : blocks[h.id].leaf
          ? leafDrops(h.id)
          : cropDrops(this.world, h.x, h.y, h.z, h.id);
      const dropCount =
        blocks[h.id].shape === "slab" &&
        stateAt(this.world, h.x, h.y, h.z).half === "double"
          ? 2
          : h.id === B.SNOW_BLOCK
            ? 4
            : h.id === B.BOOKSHELF
              ? 3
              : 1;
      this.world.set(h.x, h.y, h.z, 0);
      this.renderer.debris(h, 20);
      this.audio.play("dig." + (blocks[h.id].sound || "stone"), 1, 0.8);
      if (!p.creative) {
        const drop = harvest ? null : blockDrop(h.id, p.inventory.held?.id);
        if (harvest)
          for (const s of harvest)
            this.entities.drop(
              s.id,
              s.count,
              new THREE.Vector3(h.x + 0.5, h.y + 0.25, h.z + 0.5),
            );
        if (h.id === B.TALL_GRASS && Math.random() < 0.125)
          this.entities.drop(
            "wheat_seeds",
            1,
            new THREE.Vector3(h.x + 0.5, h.y + 0.25, h.z + 0.5),
          );
        if (drop)
          this.entities.drop(
            drop,
            blocks[h.id].drop === "lapis_lazuli" ? 4 : dropCount,
            new THREE.Vector3(h.x + 0.5, h.y + 0.5, h.z + 0.5),
          );
        if (items[p.inventory.held?.id]?.tool) p.inventory.damageHeld();
        p.exhaustion += 0.005;
      }
      p.stats.mined++;
      this.mineProgress = 0;
      this.mineKey = null;
      this.useCooldown = 0.2;
      this.ui.refreshHUD();
    }
  }
  use() {
    if (this.player.mode === "Spectator") return;
    if (this.useCooldown > 0 || this.ui.state !== "playing") return;
    const p = this.player,
      h = this.target,
      s = p.inventory.held,
      it = items[s?.id];
    if (teleportDragonEgg(this, h)) {
      this.renderer.swingHand();
      this.useCooldown = 0.25;
      return;
    }
    if (
      this.mobTarget &&
      (this.entities.shear(this.mobTarget) ||
        this.entities.feed(this.mobTarget))
    ) {
      this.useCooldown = 0.25;
      return;
    }
    if (h && blocks[h.id].interact && !p.sneaking) {
      const type = blocks[h.id].interact;
      if (type === "door" || type === "trapdoor") {
        const st = stateAt(this.world, h.x, h.y, h.z),
          open = !st.open;
        this.world.setState(h.x, h.y, h.z, { open });
        if (type === "door") {
          const yy = blocks[h.id].doorUpper ? h.y + 1 : h.y - 1;
          this.world.setState(h.x, yy, h.z, { open });
        }
        this.renderer.swingHand();
        this.useCooldown = 0.3;
        return;
      }
      if (type === "bed") {
        if (this.world.dimension !== "overworld") {
          this.world.set(h.x, h.y, h.z, B.AIR);
          this.entities.explode(
            {
              pos: new THREE.Vector3(h.x + 0.5, h.y + 0.5, h.z + 0.5),
              type: "bed",
            },
            5,
          );
          this.renderer.swingHand();
          this.useCooldown = 0.3;
          return;
        }
        const result = this.sleep.start(h.x, h.y, h.z, this.entities.mobs);
        if (result.spawnChanged) this.ui.chatMessage("Respawn point set");
        if (!result.ok) this.ui.toast(result.reason);
        else {
          this.unlock();
          this.ui.sleeping();
        }
        this.useCooldown = 0.3;
        return;
      }
      const key = `${h.x},${h.y},${h.z}`;
      let container = this.world.containers.get(key);
      if (!container) {
        container = {
          type,
          slots: Array(type === "chest" ? 27 : 3).fill(null),
          fuel: 0,
          progress: 0,
        };
        this.world.containers.set(key, container);
      }
      this.ui.inventory(type, container);
      return;
    }
    if (s?.id === "bow") {
      if (
        p.creative ||
        p.inventory.offhand?.id === "arrow" ||
        p.inventory.slots.some((s) => s?.id === "arrow")
      ) {
        this.bowDraw ??= { start: this.world.tickCount, slot: s };
        p.usingItem = true;
      }
      return;
    }
    if (s?.id === "ender_eye") {
      const used =
        h?.id === B.END_PORTAL_FRAME
          ? fillEndFrame(this, h)
          : this.projectiles.throwEye(p);
      if (used) {
        this.renderer.swingHand();
        this.ui.refreshHUD();
        this.useCooldown = 0.25;
      }
      return;
    }
    if (s?.id === "end_crystal") {
      if (this.entities.endFight?.placeCrystal(h)) {
        this.renderer.swingHand();
        this.ui.refreshHUD();
        this.useCooldown = 0.25;
      }
      return;
    }
    if (s?.id === "ender_pearl") {
      if (this.projectiles.throwPearl(p)) {
        this.renderer.swingHand();
        this.ui.refreshHUD();
        this.useCooldown = 0.25;
      }
      return;
    }
    if (it?.food) {
      if (
        h &&
        seedToCrop[s.id] &&
        h.id === B.FARMLAND &&
        h.normal.y > 0 &&
        !this.world.get(h.x, h.y + 1, h.z)
      ) {
        this.plantCrop(h, seedToCrop[s.id]);
        return;
      }
      if (p.hunger < 20 || p.creative) {
        p.usingItem = true;
        p.consumeTime++;
        if (p.consumeTime >= 32) {
          p.eat();
          this.audio.play("eat", 0.45);
          p.consumeTime = 0;
          this.ui.refreshHUD();
        }
      }
      return;
    }
    if (s?.id === "bucket") {
      const direction = new THREE.Vector3(0, 0, -1).applyEuler(
          new THREE.Euler(p.pitch, p.yaw, 0, "YXZ"),
        ),
        hit = fillBucket(
          p,
          { x: p.pos.x, y: p.pos.y + p.eye, z: p.pos.z },
          direction,
          5,
        );
      if (hit) {
        this.audio.play(
          hit.sound,
          1,
          1,
          new THREE.Vector3(hit.x + 0.5, hit.y + 0.5, hit.z + 0.5),
        );
        this.renderer.swingHand();
        this.useCooldown = 0.25;
        this.ui.refreshHUD();
      }
      return;
    }
    if (!h) return;
    let x = h.x + h.normal.x,
      y = h.y + h.normal.y,
      z = h.z + h.normal.z;
    if (
      h.id === B.SNOW &&
      it?.block !== B.SNOW &&
      snowLayers(stateAt(this.world, h.x, h.y, h.z)) === 1
    ) {
      x = h.x;
      y = h.y;
      z = h.z;
    }
    if (s?.id === "water_bucket" || s?.id === "lava_bucket") {
      const result = emptyBucket(p, h);
      if (!result) return;
      this.audio.play(
        result.sound,
        1,
        1,
        new THREE.Vector3(result.x + 0.5, result.y + 0.5, result.z + 0.5),
      );
      this.renderer.swingHand();
      this.useCooldown = 0.25;
      this.ui.refreshHUD();
      return;
    }
    const igniter = ["flint_and_steel", "fire_charge"].includes(s?.id);
    // Flint and steel wears down; a fire charge is used up.
    const spendIgniter = () => {
      if (p.creative) return;
      if (s.id === "fire_charge") p.inventory.removeSelected();
      else p.inventory.damageHeld();
    };
    if (igniter && h.id === B.TNT) {
      this.world.set(h.x, h.y, h.z, 0);
      const pos = new THREE.Vector3(h.x + 0.5, h.y, h.z + 0.5);
      this.entities.prime(pos);
      spendIgniter();
      this.audio.play("fuse", 1, 1, pos);
      this.renderer.swingHand();
      this.ui.refreshHUD();
      this.useCooldown = 0.5;
      return;
    }
    if (igniter) {
      const rect = ignitePortal(
        this.world,
        h.x + h.normal.x,
        h.y + h.normal.y,
        h.z + h.normal.z,
      );
      if (
        rect ||
        igniteFire(
          this.world,
          h.x + h.normal.x,
          h.y + h.normal.y,
          h.z + h.normal.z,
        )
      ) {
        spendIgniter();
        this.audio.play(
          "fire.ignite",
          1,
          0.8 + Math.random() * 0.4,
          new THREE.Vector3(h.x + 0.5, h.y + 0.5, h.z + 0.5),
        );
        this.renderer.swingHand();
        this.ui.refreshHUD();
        this.useCooldown = 0.25;
        return;
      }
    }
    if (it?.tool === "hoe" && [B.GRASS, B.DIRT].includes(h.id)) {
      if (h.normal.y < 0 || this.world.get(h.x, h.y + 1, h.z)) return;
      this.world.set(h.x, h.y, h.z, B.FARMLAND);
      this.world.setState(h.x, h.y, h.z, { moisture: 0 });
      if (!p.creative) p.inventory.damageHeld();
      this.useCooldown = 0.25;
      this.renderer.swingHand();
      return;
    }
    if (
      seedToCrop[s?.id] &&
      h.id === (s.id === "nether_wart" ? B.SOUL_SAND : B.FARMLAND) &&
      h.normal.y > 0 &&
      !this.world.get(h.x, h.y + 1, h.z)
    ) {
      this.plantCrop(h, seedToCrop[s.id]);
      return;
    }
    if (s?.id === "bone_meal") {
      if (boneMeal(this.world, h.x, h.y, h.z)) {
        if (!p.creative) p.inventory.removeSelected();
        this.renderer.spriteParticles(
          "textures/particle/generic_0.png",
          new THREE.Vector3(h.x + 0.5, h.y + 0.5, h.z + 0.5),
          12,
          0x58b23b,
        );
        this.renderer.swingHand();
        this.useCooldown = 0.25;
        this.ui.refreshHUD();
      }
      return;
    }
    if (
      it?.block === B.SUGAR_CANE &&
      !plantSupported(this.world, x, y, z, B.SUGAR_CANE)
    )
      return;
    if (it?.block === B.SNOW) {
      if (
        !placeSnowLayer(
          this.world,
          h,
          (sx, sy, sz, height) => !p.intersects(sx, sy, sz, height),
        )
      )
        return;
      if (!p.creative) p.inventory.removeSelected();
      p.stats.placed++;
      this.useCooldown = 0.2;
      this.audio.play("dig.snow", 0.35);
      this.renderer.swingHand();
      this.ui.refreshHUD();
      return;
    }
    if (blocks[it?.block]?.shape === "slab") {
      const half =
        h.normal.y < 0 || (h.normal.y === 0 && ((h.point?.y % 1) + 1) % 1 > 0.5)
          ? "top"
          : "bottom";
      const candidates = [
        [
          h.x,
          h.y,
          h.z,
          h.id === it.block &&
            ((stateAt(this.world, h.x, h.y, h.z).half !== "top" &&
              h.normal.y > 0) ||
              (stateAt(this.world, h.x, h.y, h.z).half === "top" &&
                h.normal.y < 0)),
        ],
        [
          x,
          y,
          z,
          this.world.get(x, y, z) === it.block &&
            (stateAt(this.world, x, y, z).half || "bottom") !== half,
        ],
      ];
      for (const [sx, sy, sz, canMerge] of candidates) {
        if (
          !canMerge ||
          stateAt(this.world, sx, sy, sz).half === "double" ||
          p.intersects(sx, sy, sz)
        )
          continue;
        this.world.setState(sx, sy, sz, { half: "double" });
        if (!p.creative) p.inventory.removeSelected();
        p.stats.placed++;
        this.useCooldown = 0.2;
        this.renderer.swingHand();
        this.audio.play("dig." + (blocks[it.block].sound || "stone"), 0.35);
        this.ui.refreshHUD();
        return;
      }
    }
    if (
      !it?.block ||
      (p.intersects(x, y, z) && blocks[it.block]?.solid) ||
      isSolid(this.world.get(x, y, z)) ||
      (this.world.get(x, y, z) === B.SNOW &&
        snowLayers(stateAt(this.world, x, y, z)) > 1)
    )
      return;
    const facing = ((Math.round(p.yaw / (Math.PI / 2)) % 4) + 4) % 4,
      shape = blocks[it.block].shape;
    const torchState =
      it.block === B.TORCH
        ? torchPlacement(this.world, x, y, z, h.normal)
        : null;
    if (it.block === B.TORCH && !torchState) return;
    // Ladders hang on the side face that was clicked, like Java.
    const ladderWall =
      shape === "ladder" && !h.normal.y
        ? [
            [0, -1],
            [-1, 0],
            [0, 1],
            [1, 0],
          ].findIndex(([dx, dz]) => dx === -h.normal.x && dz === -h.normal.z)
        : -1;
    if (shape === "ladder" && (ladderWall < 0 || !isSolid(h.id))) return;
    if (
      shape === "door" &&
      (isSolid(this.world.get(x, y + 1, z)) || p.intersects(x, y + 1, z))
    )
      return;
    if (shape === "bed") {
      const dir = [
          [0, -1],
          [-1, 0],
          [0, 1],
          [1, 0],
        ][facing],
        hx = x + dir[0],
        hz = z + dir[1];
      if (this.world.get(hx, y, hz) !== 0 || p.intersects(hx, y, hz)) return;
      this.world.set(x, y, z, B.BED);
      this.world.set(hx, y, hz, B.BED_HEAD);
      this.world.setState(x, y, z, { facing, partner: [hx, y, hz] });
      this.world.setState(hx, y, hz, { facing, partner: [x, y, z] });
    } else {
      this.world.set(x, y, z, it.block);
      this.world.setState(x, y, z, {
        ...torchState,
        ...(blocks[it.block].log || blocks[it.block].pillar
          ? { axis: h.normal.x ? "x" : h.normal.z ? "z" : "y" }
          : {}),
        ...(blocks[it.block].leaf ? { persistent: true } : {}),
        facing:
          shape === "ladder"
            ? ladderWall
            : ["stairs", "door", "trapdoor"].includes(shape)
              ? facing
              : (facing + 2) % 4,
        half:
          h.normal.y < 0 || (h.normal.y === 0 && h.point?.y % 1 > 0.5)
            ? "top"
            : "bottom",
        open: false,
      });
      if (shape === "door") {
        this.world.set(x, y + 1, z, blocks[it.block].doorUpper);
        this.world.setState(x, y + 1, z, { facing, open: false });
      }
    }
    if (!p.creative) p.inventory.removeSelected();
    p.stats.placed++;
    this.useCooldown = 0.2;
    this.audio.play("dig." + (blocks[it.block].sound || "stone"), 0.35);
    this.renderer.swingHand();
    this.ui.refreshHUD();
  }
  releaseBow() {
    const draw = this.bowDraw;
    if (!draw) return;
    this.bowDraw = null;
    if (draw.slot === this.player.inventory.held && this.ui.state === "playing")
      this.projectiles.fire(this.player, this.world.tickCount - draw.start);
    this.player.bowDrawTicks = 0;
    this.player.usingItem = false;
    this.ui.refreshHUD();
  }
  plantCrop(hit, id) {
    if (
      id !== B.NETHER_WART &&
      this.world.lightAt(hit.x, hit.y + 1, hit.z) < 8 &&
      !this.world.canSeeSky(hit.x, hit.y + 1, hit.z)
    )
      return;
    this.world.set(hit.x, hit.y + 1, hit.z, id);
    this.world.setState(hit.x, hit.y + 1, hit.z, { age: 0 });
    if (!this.player.creative) this.player.inventory.removeSelected();
    this.useCooldown = 0.2;
    this.renderer.swingHand();
    this.audio.play("dig.grass", 0.4);
    this.ui.refreshHUD();
  }
  tick() {
    if (!this.simulating()) return;
    if (this.bowDraw && this.bowDraw.slot !== this.player.inventory.held) {
      this.bowDraw = null;
      this.player.bowDrawTicks = 0;
      this.player.usingItem = false;
    }
    if (!this.mouseRight) this.player.usingItem = false;
    this.player.bowDrawTicks = this.bowDraw
      ? this.world.tickCount - this.bowDraw.start
      : 0;
    // Inventory and chat do not pause a single-player world's simulation.
    this.player.tick(
      this.ui.state === "playing" && this.inputActive
        ? movementKeys(this.keys, this.settings, this.controlToggles)
        : new Set(),
      this.settings,
    );
    this.world.tick(this.player.pos);
    if (this.world.tickCount % 40 === 0) this.entities.populate();
    this.entities.tick();
    this.projectiles.tick();
    this.portals.tick();
    if (this.changing) return;
    const woke = this.sleep.tick();
    if (woke && !this.player.dead) {
      this.ui.playing();
      this.lock();
    } else if (this.sleep.session)
      this.ui.updateSleep(this.sleep.session.elapsed);
    for (const [coordinate, c] of this.world.containers)
      if (c.type === "furnace") {
        const input = c.slots[0],
          fuel = c.slots[1],
          out = c.slots[2],
          product = smelting[input?.id];
        if (c.fuel > 0) c.fuel--;
        if (product && (!out || (out.id === product && out.count < 64))) {
          if (c.fuel <= 0 && fuelTime(fuel?.id)) {
            c.fuel = fuelTime(fuel.id) * 20;
            c.fuelTotal = c.fuel;
            const residue = fuel.id === "lava_bucket" ? "bucket" : null;
            fuel.count--;
            if (!fuel.count)
              c.slots[1] = residue ? { id: residue, count: 1 } : null;
          }
          if (c.fuel > 0) {
            c.progress++;
            if (c.progress >= 200) {
              if (out) out.count++;
              else c.slots[2] = { id: product, count: 1 };
              input.count--;
              if (!input.count) c.slots[0] = null;
              c.progress = 0;
            }
          } else c.progress = Math.max(0, (c.progress || 0) - 2);
        } else c.progress = 0;
        const [x, y, z] = coordinate.split(",").map(Number),
          lit = c.fuel > 0;
        if (!!stateAt(this.world, x, y, z).lit !== lit)
          this.world.setState(x, y, z, { lit });
      }
    if (this.mouseRight && this.ui.state === "playing") this.use();
    if (this.player.dead && this.ui.state !== "death") {
      if (!this.player.deathLooted) {
        this.player.deathScore = this.player.xp;
        this.player.xp = 0;
        for (const { id, count, ...extra } of this.player.inventory.empty())
          this.entities.drop(
            id,
            count,
            new THREE.Vector3(
              this.player.pos.x,
              this.player.pos.y + 0.6,
              this.player.pos.z,
            ),
            null,
            40,
            extra,
          );
        this.player.deathLooted = true;
      }
      this.unlock();
      this.ui.death();
      this.audio.play("hurt", 0.6);
    }
    if (
      this.ui.state === "inventory" &&
      this.ui.inventoryType === "furnace" &&
      this.world.tickCount % 10 === 0
    )
      this.ui.inventory("furnace", this.ui.container, true);
    if (this.player.onGround && !this.player.sneaking && !this.player.flying) {
      const id = this.world.get(
        this.player.pos.x,
        this.player.pos.y - 0.05,
        this.player.pos.z,
      );
      this.audio.step(
        blocks[id]?.sound || "stone",
        Math.hypot(
          this.player.pos.x - this.player.prev.x,
          this.player.pos.z - this.player.prev.z,
        ),
      );
    }
    if (this.world.tickCount % 4 === 0) this.ui.refreshHUD();
  }
  simulating() {
    if (!this.active) return false;
    if (this.ui.state === "playing") return this.inputActive;
    return (
      this.worldInputReady &&
      ["inventory", "chat", "sleeping"].includes(this.ui.state)
    );
  }
  frame(now) {
    // Background tabs must not compete with the world the player is using.
    // Single-player is already paused on focus loss; discard hidden-tab time.
    if (document.hidden) {
      this.lastFrame = now;
      this.accumulator = 0;
      requestAnimationFrame((t) => this.frame(t));
      return;
    }
    const interval =
      this.active && !this.simulating() && this.ui.state !== "playing"
        ? 1000 / 30
        : this.settings.maxFps >= 260
          ? 0
          : 1000 / (this.settings.maxFps || 120);
    if (now - (this.lastRender || 0) < interval - 0.5) {
      requestAnimationFrame((t) => this.frame(t));
      return;
    }
    this.lastRender = now;
    this.audio.update(this.active, this.player?.mode, this.player, this.world);
    const dt = Math.min(0.1, (now - this.lastFrame) / 1000);
    this.ui.updateEnding(dt);
    this.lastFrame = now;
    this.frames++;
    if (now - this.fpsTime > 1000) {
      this.fps = Math.round((this.frames * 1000) / (now - this.fpsTime));
      this.frames = 0;
      this.fpsTime = now;
    }
    if (!this.changing) {
      this.useCooldown = Math.max(0, this.useCooldown - dt);
      if (this.active) {
        this.accumulator = (this.accumulator || 0) + dt;
        let ticks = 0;
        while (this.accumulator >= 0.05 && ticks++ < 5) {
          this.tick();
          this.accumulator -= 0.05;
        }
        if (this.ui.state === "playing") {
          this.getTarget();
          this.mine(dt);
          this.renderer.target(
            this.player.mode === "Spectator" ? null : this.target,
            this.mineProgress,
          );
        } else this.renderer.target(null);
        this.renderer.setHeld(
          this.player.inventory.held,
          this.player.bowDrawTicks,
        );
        if (now - this.lastSave > 30000) this.save();
      } else {
        this.player.yaw += dt * 0.015;
        this.player.pitch = -0.12;
        this.renderer.target(null);
      }
      // Chunk work fills the frame time left after last frame's rendering,
      // between 4 and 12 ms, so loading speeds up on capable machines while
      // the frame rate holds (Java builds chunks on background threads).
      const frameBudget = 1000 / Math.min(this.settings.maxFps || 120, 60);
      if (this.ui.state !== "loading")
        this.renderer.stream(
          this.player.pos,
          this.active ? this.settings.renderDistance : 5,
          clamp(frameBudget - (this.lastRenderCost || 8) - 3, 4, 12),
        );
    }
    const alpha = clamp((this.accumulator || 0) / 0.05, 0, 1);
    const simulating = this.simulating();
    this.player.renderPos = simulating
      ? {
          x:
            this.player.prev.x +
            (this.player.pos.x - this.player.prev.x) * alpha,
          y:
            this.player.prev.y +
            (this.player.pos.y - this.player.prev.y) * alpha,
          z:
            this.player.prev.z +
            (this.player.pos.z - this.player.prev.z) * alpha,
        }
      : this.player.pos;
    this.player.renderEye = simulating
      ? this.player.prevEye + (this.player.eye - this.player.prevEye) * alpha
      : this.player.eye;
    const renderStart = performance.now();
    this.projectiles.render(simulating ? alpha : 1);
    this.entities.render(simulating ? alpha : 1);
    this.renderer.update(
      this.player,
      dt,
      !this.active || this.ui.state !== "playing",
      this.active ? this.thirdPerson : 0,
      simulating ? alpha : 1,
    );
    this.lastRenderCost =
      (this.lastRenderCost ?? 8) * 0.8 +
      (performance.now() - renderStart) * 0.2;
    requestAnimationFrame((t) => this.frame(t));
  }
  command(text) {
    if (!text.startsWith("/")) {
      this.ui.chatMessage("<Player> " + text);
      return;
    }
    if (!this.world.meta.commands && !this.player.creative) {
      this.ui.chatMessage("Commands are disabled in this world.");
      return;
    }
    const [cmd, ...args] = text.slice(1).trim().split(/\s+/),
      p = this.player;
    switch (cmd) {
      case "gamemode": {
        const name = {
          survival: "Survival",
          creative: "Creative",
          spectator: "Spectator",
          0: "Survival",
          1: "Creative",
          3: "Spectator",
        }[args[0]];
        if (name) {
          p.mode = name;
          p.flying = name === "Spectator";
          this.ui.chatMessage("Set game mode to " + name);
        }
        break;
      }
      case "time":
        this.world.time =
          args[0] === "set"
            ? ({ day: 1000, noon: 6000, night: 13000, midnight: 18000 }[
                args[1]
              ] ?? Number(args[1]))
            : this.world.time + Number(args[1]);
        this.ui.chatMessage("Set the time to " + this.world.time);
        break;
      case "weather": {
        const duration = weatherDuration(args[1]);
        if (this.world.weatherState.set(args[0], duration))
          this.ui.chatMessage("Set the weather to " + args[0]);
        else
          this.ui.chatMessage(
            "Usage: /weather clear|rain|thunder [duration in ticks, s or d]",
          );
        break;
      }
      case "gamerule": {
        const rule = args[0],
          value = gameRuleValue(this.world.meta, rule);
        if (value === undefined) this.ui.chatMessage("Unknown game rule");
        else if (args[1] === undefined)
          this.ui.chatMessage(rule + " = " + value);
        else {
          const result = setGameRule(this.world.meta, rule, args[1]);
          this.ui.chatMessage(
            result.ok ? "Set " + rule + " to " + result.value : result.error,
          );
        }
        break;
      }
      case "give": {
        const key = (
          args[0] === "@s" || args[0] === "Player" ? args[1] : args[0]
        ).replace("minecraft:", "");
        const it = Object.values(items).find((i) => i.key === key);
        if (it) {
          p.inventory.add(it.id, Number(args[2] || args[1]) || 1);
          this.ui.chatMessage("Gave " + it.name + " to Player");
        } else this.ui.chatMessage("Unknown item " + key);
        break;
      }
      case "tp": {
        const a = args[0] === "@s" ? args.slice(1) : args;
        if (a.length >= 3) {
          const at = (s, v) =>
            s.startsWith("~") ? v + Number(s.slice(1)) : Number(s);
          p.pos = {
            x: at(a[0], p.pos.x),
            y: at(a[1], p.pos.y),
            z: at(a[2], p.pos.z),
          };
          p.vel = { x: 0, y: 0, z: 0 };
          p.prev = { ...p.pos };
          p.lastGroundY = p.pos.y;
          if (a[3] !== undefined)
            p.yaw = Math.PI - (Number(a[3]) * Math.PI) / 180;
          if (a[4] !== undefined) p.pitch = (-Number(a[4]) * Math.PI) / 180;
          this.ui.chatMessage("Teleported Player");
        }
        break;
      }
      case "setblock": {
        const at = (s, v) =>
          s.startsWith("~") ? Math.floor(v + Number(s.slice(1))) : Number(s);
        const [blockName, properties] =
            args[3]?.replace("minecraft:", "").split("[") || [],
          id = blocks.find((b) => b?.key === blockName)?.id;
        if (id !== undefined) {
          const state = properties
            ? Object.fromEntries(
                properties
                  .replace(/\]$/, "")
                  .split(",")
                  .map((pair) => {
                    const [key, value] = pair.split("=");
                    return [
                      key,
                      value === "true"
                        ? true
                        : value === "false"
                          ? false
                          : /^-?\d+$/.test(value)
                            ? Number(value)
                            : value,
                    ];
                  }),
              )
            : {};
          if (
            blocks[id]?.fluid &&
            state.level !== undefined &&
            (!Number.isInteger(state.level) ||
              state.level < 0 ||
              state.level > 15)
          ) {
            this.ui.chatMessage("Fluid level must be an integer from 0 to 15");
            break;
          }
          const x = at(args[0], p.pos.x),
            y = at(args[1], p.pos.y),
            z = at(args[2], p.pos.z);
          this.world.set(
            x,
            y,
            z,
            id,
            true,
            blocks[id]?.fluid ? state.level : undefined,
          );
          if (properties && this.world.get(x, y, z) === id)
            this.world.setState(x, y, z, state);
          this.ui.chatMessage("Changed the block");
        } else this.ui.chatMessage("Unknown block");
        break;
      }
      case "summon": {
        const type = args[0]?.replace("minecraft:", "");
        if (
          ["pig", "cow", "sheep", "chicken", "zombie", "creeper"].includes(type)
        ) {
          const at = (s, v) =>
            s === undefined
              ? v
              : s.startsWith("~")
                ? v + Number(s.slice(1))
                : Number(s);
          this.entities.mob(type, {
            x: at(args[1], p.pos.x),
            y: at(args[2], p.pos.y),
            z: at(args[3], p.pos.z),
          });
          this.ui.chatMessage("Summoned " + type);
        } else this.ui.chatMessage("Unknown entity");
        break;
      }
      case "seed":
        this.ui.chatMessage("Seed: " + this.world.meta.seed);
        break;
      case "kill":
        p.health = 0;
        p.dead = true;
        p.deathCause = "died";
        break;
      case "help":
        this.ui.chatMessage(
          "/gamemode /time /weather /give /tp /setblock /summon /seed /kill",
        );
        break;
      default:
        this.ui.chatMessage("Unknown command. Type /help");
    }
    this.ui.refreshHUD();
  }
}
if (typeof document !== "undefined" && document.querySelector("#fatal")) {
  const game = new Game();
  game.init().catch((error) => {
    console.error(error);
    const n = document.querySelector("#fatal");
    n.hidden = false;
    n.textContent = "The game could not start: " + error.stack;
  });
}
