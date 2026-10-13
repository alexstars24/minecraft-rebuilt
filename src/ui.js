import { B, items, blocks, faceTexture } from "./blocks.js";
import {
  recipes,
  findRecipe,
  craft,
  takeCraftingResult,
  smelting,
  fuelTime,
  sameStack,
  canDistribute,
  distributionPlan,
  catalogStack,
} from "./inventory.js";
import { listWorlds, deleteWorld, saveSettings } from "./storage.js";
import {
  controlGroups,
  controls,
  defaultBindings,
  bindingName,
} from "./controls.js";
import { soundCaption } from "./audio.js";
import { experience } from "./experience.js";
import { gameRules, gameRuleValue, setGameRule } from "./game-rules.js";
import {
  creativeGroups,
  creativeIds,
  SavedHotbars,
  destroyCreativeItems,
} from "./creative.js";
const creativeSelection = (stack, opts, full = true) =>
  opts.preset
    ? { ...stack, count: full ? stack.count : 1 }
    : catalogStack(stack.id, full);
const el = (tag, cls = "", text = "") => {
  const n = document.createElement(tag);
  n.className = cls;
  if (text) n.textContent = text;
  return n;
};
export class UI {
  constructor(game) {
    this.game = game;
    this.root = document.querySelector("#screens");
    this.hud = document.querySelector("#hud");
    this.state = "title";
    this.inventoryType = null;
    this.container = null;
    this.recipeOpen = false;
    this.creativeTab = "building";
    this.creativeScroll = 0;
    this.savedHotbars = new SavedHotbars(
      game.hotbarStorage ?? window.localStorage,
    );
    this.debug = false;
    this.chatLines = [];
    this.soundCaptions = [];
    const capture = (event) => {
      if (!this.bindingCapture) return;
      event.preventDefault();
      event.stopImmediatePropagation();
      const { id, from } = this.bindingCapture;
      this.game.settings.keyBindings[id] =
        event.type === "mousedown"
          ? `Mouse${event.button}`
          : event.code === "Escape"
            ? ""
            : event.code;
      saveSettings(this.game.settings);
      this.bindingCapture = null;
      this.options(from, "bindings");
    };
    window.addEventListener("keydown", capture, true);
    window.addEventListener("mousedown", capture, true);
    this.hideHUD = false;
    this.lastSelected = null;
    this.mouse = { x: 0, y: 0 };
    window.addEventListener("resize", () => this.resize());
    window.addEventListener("mousemove", (e) => {
      this.mouse = { x: e.clientX, y: e.clientY };
      if (this.inventoryDrag) {
        if (!e.buttons) this.cancelInventoryDrag();
        else {
          const target = document
            .elementFromPoint(e.clientX, e.clientY)
            ?.closest(".slot")?.slotData;
          if (target) this.visitDragSlot(target);
        }
      }
      const c = this.root.querySelector(".cursor-item");
      if (c) {
        c.style.left = e.clientX / this.scale - 8 + "px";
        c.style.top = e.clientY / this.scale - 8 + "px";
      }
      const t = document.querySelector("#tooltip");
      t.style.left = e.clientX + 12 + "px";
      t.style.top = e.clientY - 20 + "px";
    });
    window.addEventListener("mouseup", (e) => this.finishInventoryDrag(e));
    window.addEventListener("blur", () => this.cancelInventoryDrag());
    this.resize();
  }
  resize() {
    this.scale = Math.max(
      1,
      Math.min(
        this.game.settings.guiScale || 100,
        Math.floor(innerWidth / 320),
        Math.floor(innerHeight / 240),
      ),
    );
    this.width = innerWidth / this.scale;
    this.height = innerHeight / this.scale;
    for (const n of [this.root, this.hud]) {
      n.style.width = this.width + "px";
      n.style.height = this.height + "px";
      n.style.transform = `scale(${this.scale})`;
    }
    document.querySelector("#tooltip").style.fontSize = 8 * this.scale + "px";
  }
  button(text, fn, width = 200) {
    const b = el("button", "mc-button", text);
    b.style.width = width + "px";
    b.addEventListener("click", () => {
      this.game.audio.click();
      fn();
    });
    return b;
  }
  screen(state, title = "", backdrop = true) {
    if (state !== "playing")
      this.dismissToast("Click the game window to capture the mouse.");
    this.bindingCapture = null;
    if (state !== "inventory") {
      this.inventoryDrag = null;
      this.lastInventoryClick = null;
    }
    this.state = state;
    this.escapeAction = null;
    this.root.replaceChildren();
    this.hud.style.display =
      state === "playing" ||
      state === "inventory" ||
      state === "chat" ||
      state === "sleeping" ||
      state === "pause"
        ? "block"
        : "none";
    const n = el("div", "screen" + (backdrop ? " backdrop" : ""));
    if (!this.game.active && state !== "title") n.classList.add("menu-bg");
    if (title) n.append(el("div", "screen-title", title));
    this.root.append(n);
    document.querySelector("#tooltip").style.display = "none";
    return n;
  }
  row(...children) {
    const r = el("div", "row");
    r.append(...children);
    return r;
  }
  title() {
    this.game.active = false;
    const s = this.screen("title", "", false),
      logo = el("img", "logo");
    logo.src = "textures/gui/title/minecraft.png";
    logo.alt = "Minecraft";
    const ed = el("img", "edition");
    ed.src = "textures/gui/title/edition.png";
    ed.alt = "Java Edition";
    s.append(logo, ed, el("div", "splash", "Also try Terraria!"));
    const stack = el("div", "menu-stack");
    stack.style.top = this.height / 4 + 48 + "px";
    stack.append(
      this.button("Singleplayer", () => this.worlds()),
      this.button("Multiplayer", () =>
        this.message(
          "Multiplayer",
          "Online multiplayer is not implemented in this engine.",
          () => this.title(),
        ),
      ),
      this.button("Minecraft Realms", () =>
        this.message(
          "Minecraft Realms",
          "Realms requires the official Minecraft client.",
          () => this.title(),
        ),
      ),
    );
    const row = this.row(
      this.button("Options...", () => this.options("title"), 98),
      this.button(
        "Quit Game",
        () =>
          this.message(
            "Quit Game",
            "You can close this browser tab to quit.",
            () => this.title(),
          ),
        98,
      ),
    );
    row.style.marginTop = "8px";
    stack.append(row);
    s.append(
      stack,
      el("div", "footer left", "Minecraft Rebuilt (development)"),
      el("div", "footer right", "Independent engine"),
    );
  }
  message(title, msg, back, actionLabel = "Back") {
    const s = this.screen("message", title);
    this.escapeAction = back;
    const stack = el("div", "menu-stack");
    stack.style.top = "100px";
    stack.append(el("div", "note", msg), this.button(actionLabel, back));
    s.append(stack);
  }
  async worlds() {
    const worlds = await listWorlds();
    if (!worlds.length) {
      this.createWorld();
      return;
    }
    const s = this.screen("worlds", "Select World");
    let selected = worlds[0];
    const list = el("div", "world-list");
    const rows = [];
    for (const w of worlds) {
      const r = el("div", "world-row" + (w === selected ? " selected" : ""));
      r.append(
        el("div", "world-icon"),
        el("div", "name", w.meta.name),
        el("div", "", new Date(w.updated).toLocaleString()),
        el("div", "", `${w.meta.mode}, ${w.meta.difficulty}`),
      );
      r.onclick = () => {
        selected = w;
        rows.forEach((n) => n.classList.remove("selected"));
        r.classList.add("selected");
      };
      r.ondblclick = () => this.game.load(w.id);
      rows.push(r);
      list.append(r);
    }
    s.append(list);
    const buttons = el("div", "menu-stack");
    buttons.style.bottom = "14px";
    buttons.append(
      this.row(
        this.button(
          "Play Selected World",
          () => this.game.load(selected.id),
          150,
        ),
        this.button("Create New World", () => this.createWorld(), 150),
      ),
      this.row(
        this.button(
          "Delete",
          () =>
            this.confirm(
              `Delete '${selected.meta.name}'?`,
              async () => {
                await deleteWorld(selected.id);
                this.worlds();
              },
              () => this.worlds(),
            ),
          98,
        ),
        this.button("Re-Create", () => this.createWorld(selected.meta), 98),
        this.button("Cancel", () => this.title(), 98),
      ),
    );
    s.append(buttons);
  }
  confirm(text, yes, no) {
    const s = this.screen("confirm", "");
    this.escapeAction = no;
    const stack = el("div", "menu-stack");
    stack.style.top = "90px";
    stack.append(
      el("div", "note", text),
      this.row(this.button("Yes", yes, 150), this.button("Cancel", no, 150)),
    );
    s.append(stack);
  }
  createWorld(preset = {}) {
    const data = {
      name: preset.name || "New World",
      mode: preset.mode || "Survival",
      difficulty: preset.difficulty || "Normal",
      seed: preset.seed || "",
      type: preset.type || "Default",
      structures: preset.structures !== false,
      bonus: preset.bonus || false,
      commands: preset.commands || false,
      ...Object.fromEntries(
        gameRules.map((r) => [r.key, gameRuleValue(preset, r.key)]),
      ),
    };
    let tab = "Game";
    const render = () => {
      const s = this.screen("create", "Create New World");
      const tabs = this.row(
        ...["Game", "World", "More"].map((t) => {
          const b = this.button(
            t,
            () => {
              tab = t;
              render();
            },
            100,
          );
          if (tab === t) b.classList.add("active");
          return b;
        }),
      );
      tabs.classList.add("tabs");
      s.append(tabs);
      const form = el("div", "form");
      form.style.top = "64px";
      const input = (label, key, placeholder) => {
        form.append(el("label", "", label));
        const f = el("input", "field");
        f.value = data[key];
        f.placeholder = placeholder || "";
        f.ariaLabel = label;
        f.oninput = () => (data[key] = f.value);
        form.append(f);
      };
      const cycle = (label, key, values) =>
        this.button(
          `${label}: ${data[key]}`,
          () => {
            data[key] = values[(values.indexOf(data[key]) + 1) % values.length];
            render();
          },
          150,
        );
      if (tab === "Game") {
        input("World Name", "name");
        form.append(
          el("div", "label", "Will be saved in: " + data.name),
          this.row(
            cycle("Game Mode", "mode", ["Survival", "Hardcore", "Creative"]),
            cycle("Difficulty", "difficulty", [
              "Peaceful",
              "Easy",
              "Normal",
              "Hard",
            ]),
          ),
          el(
            "div",
            "note",
            data.mode === "Creative"
              ? "Unlimited resources, free flying, and instant block breaking"
              : "Search for resources, craft, gain levels, health and hunger",
          ),
          this.button(
            "Allow Commands: " + (data.commands ? "ON" : "OFF"),
            () => {
              data.commands = !data.commands;
              render();
            },
            308,
          ),
        );
      } else if (tab === "World") {
        input(
          "Seed for the world generator",
          "seed",
          "Leave blank for a random seed",
        );
        form.append(
          this.button(
            "World Type: " + data.type,
            () => {
              data.type = data.type === "Default" ? "Superflat" : "Default";
              render();
            },
            308,
          ),
          this.row(
            this.button(
              "Generate Structures: " + (data.structures ? "ON" : "OFF"),
              () => {
                data.structures = !data.structures;
                render();
              },
              150,
            ),
            this.button(
              "Bonus Chest: " + (data.bonus ? "ON" : "OFF"),
              () => {
                data.bonus = !data.bonus;
                render();
              },
              150,
            ),
          ),
        );
      } else
        form.append(
          el("div", "note", "Worlds are saved locally in this browser."),
          this.button(
            "Game Rules...",
            () => this.editGameRules(data, render),
            308,
          ),
        );
      s.append(form);
      const bottom = el("div", "bottom-buttons");
      bottom.append(
        this.button(
          "Create New World",
          () => {
            if (!data.seed)
              data.seed = String(Math.floor(Math.random() * 2 ** 48));
            if (data.mode === "Hardcore") data.difficulty = "Hard";
            this.game.create(data);
          },
          150,
        ),
        this.button("Cancel", () => this.title(), 150),
      );
      s.append(bottom);
    };
    render();
  }
  editGameRules(data, back) {
    const draft = Object.fromEntries(
      gameRules.map((r) => [r.key, gameRuleValue(data, r.key)]),
    );
    const render = () => {
      const screen = this.screen("game-rules", "Edit Game Rules");
      this.escapeAction = back;
      const list = el("div", "game-rule-list"),
        invalid = new Set(),
        done = this.button(
          "Done",
          () => {
            Object.assign(data, draft);
            back();
          },
          100,
        );
      list.append(el("div", "game-rule-heading", "World Updates"));
      for (const rule of gameRules) {
        const row = el("div", "game-rule-row"),
          label = el("label", "", rule.label);
        label.title = rule.key;
        row.append(label);
        if (rule.type === "boolean") {
          const toggle = this.button(
            draft[rule.key] ? "ON" : "OFF",
            () => {
              draft[rule.key] = !draft[rule.key];
              toggle.textContent = draft[rule.key] ? "ON" : "OFF";
              toggle.ariaLabel = rule.label + ": " + toggle.textContent;
            },
            80,
          );
          toggle.ariaLabel = rule.label + ": " + toggle.textContent;
          row.append(toggle);
        } else {
          const input = el("input", "field");
          input.value = draft[rule.key];
          input.inputMode = "numeric";
          input.ariaLabel = rule.label;
          input.oninput = () => {
            const result = setGameRule(draft, rule.key, input.value);
            if (result.ok) invalid.delete(rule.key);
            else invalid.add(rule.key);
            input.setAttribute("aria-invalid", String(!result.ok));
            done.disabled = invalid.size > 0;
          };
          row.append(input);
        }
        list.append(row);
      }
      screen.append(list);
      const bottom = el("div", "bottom-buttons");
      bottom.append(
        this.button(
          "Reset",
          () => {
            for (const rule of gameRules) draft[rule.key] = rule.default;
            render();
          },
          100,
        ),
        done,
        this.button("Cancel", back, 100),
      );
      screen.append(bottom);
    };
    render();
  }
  slider(label, key, min, max, step, onChange) {
    const wrap = el("div", "slider"),
      handle = el("div", "handle"),
      txt = el("span", "slider-label");
    const input = el("input");
    input.type = "range";
    input.min = min;
    input.max = max;
    input.step = step;
    input.value = this.game.settings[key];
    input.ariaLabel = label;
    const render = () => {
      const value = Number(input.value);
      const percent =
        /Volume$/.test(key) ||
        ["volume", "music", "sensitivity", "brightness", "fovEffects"].includes(
          key,
        );
      const display =
        key === "maxFps" && value === 260
          ? "Unlimited"
          : percent
            ? Math.round(value * 100) + "%"
            : key === "renderDistance"
              ? value + " chunks"
              : value;
      txt.textContent = `${label}: ${display}`;
      input.setAttribute("aria-valuetext", String(display));
      handle.style.left = ((value - min) / (max - min)) * 145 + "px";
    };
    input.oninput = () => {
      this.game.settings[key] = Number(input.value);
      render();
      saveSettings(this.game.settings);
      onChange?.();
      this.game.renderer.applySettings?.();
    };
    render();
    wrap.append(handle, txt, input);
    return wrap;
  }
  options(from = "pause", page = "main") {
    const bindingScroll =
      this.root.querySelector(".key-bindings")?.scrollTop || 0;
    const titles = {
      main: "Options",
      video: "Video Settings",
      controls: "Controls",
      bindings: "Key Binds",
      mouse: "Mouse Settings",
      audio: "Music & Sound Options",
      accessibility: "Accessibility Settings",
    };
    const s = this.screen("options", titles[page] || "Options"),
      grid = el("div", "settings-grid");
    this.game.settings.keyBindings ||= { ...defaultBindings };
    const back = () => (from === "title" ? this.title() : this.pause());
    const parent = ["bindings", "mouse"].includes(page) ? "controls" : "main";
    this.escapeAction =
      page === "main" ? back : () => this.options(from, parent);
    const cycle = (label, key, values, labels = values, onChange) =>
      this.button(
        `${label}: ${labels[values.indexOf(this.game.settings[key])] ?? this.game.settings[key]}`,
        () => {
          this.game.settings[key] =
            values[
              (values.indexOf(this.game.settings[key]) + 1) % values.length
            ];
          saveSettings(this.game.settings);
          onChange?.();
          this.game.renderer.applySettings?.();
          this.options(from, page);
        },
        153,
      );
    const toggle = (label, key) =>
      cycle(label, key, [false, true], ["OFF", "ON"]);
    const link = (label, target) =>
      this.button(label, () => this.options(from, target), 153);
    if (page === "main") {
      const difficulty = this.button(
        "Difficulty: " +
          (this.game.active ? this.game.world.meta.difficulty : "Normal"),
        () => {
          const values = ["Peaceful", "Easy", "Normal", "Hard"];
          this.game.world.meta.difficulty =
            values[(values.indexOf(this.game.world.meta.difficulty) + 1) % 4];
          this.options(from);
        },
        153,
      );
      difficulty.disabled =
        !this.game.active || this.game.world.meta.mode === "Hardcore";
      grid.append(
        this.slider("FOV", "fov", 30, 110, 1),
        difficulty,
        link("Music & Sounds...", "audio"),
        link("Video Settings...", "video"),
        link("Controls...", "controls"),
        link("Accessibility Settings...", "accessibility"),
      );
    } else if (page === "video") {
      grid.append(
        this.slider("Render Distance", "renderDistance", 2, 16, 1),
        this.slider("Max Framerate", "maxFps", 10, 260, 10),
        this.slider("Brightness", "brightness", 0, 1, 0.05),
        toggle("Smooth Lighting", "smoothLighting"),
        cycle(
          "GUI Scale",
          "guiScale",
          [0, 1, 2, 3, 4],
          ["Auto", 1, 2, 3, 4],
          () => this.resize(),
        ),
        toggle("View Bobbing", "bobbing"),
        toggle("Clouds", "clouds"),
        cycle("Particles", "particles", ["All", "Decreased", "Minimal"]),
        toggle("Entity Shadows", "entityShadows"),
        this.button(
          "Fullscreen: " + (document.fullscreenElement ? "ON" : "OFF"),
          async () => {
            try {
              if (document.fullscreenElement) await document.exitFullscreen();
              else await document.documentElement.requestFullscreen();
              this.options(from, page);
            } catch {
              this.toast("Fullscreen is unavailable in this browser.");
            }
          },
          153,
        ),
        this.slider("Resolution", "resolution", 0.5, 2, 0.5, () =>
          this.game.renderer.renderer.setPixelRatio(
            Math.min(devicePixelRatio, this.game.settings.resolution),
          ),
        ),
      );
    } else if (page === "audio") {
      grid.append(
        this.slider("Master Volume", "volume", 0, 1, 0.05),
        this.slider("Music", "music", 0, 1, 0.05),
        this.slider("Blocks", "blocksVolume", 0, 1, 0.05),
        this.slider("Hostile Creatures", "hostileVolume", 0, 1, 0.05),
        this.slider("Friendly Creatures", "neutralVolume", 0, 1, 0.05),
        this.slider("Players", "playersVolume", 0, 1, 0.05),
        this.slider("Weather", "weatherVolume", 0, 1, 0.05),
        this.slider("Ambient/Environment", "ambientVolume", 0, 1, 0.05),
        this.slider("UI", "uiVolume", 0, 1, 0.05),
        toggle("Show Subtitles", "subtitles"),
      );
    } else if (page === "controls") {
      grid.append(
        toggle("Auto-Jump", "autoJump"),
        link("Mouse Settings...", "mouse"),
        link("Key Binds...", "bindings"),
        cycle("Sneak", "sneakToggle", [false, true], ["Hold", "Toggle"]),
        cycle("Sprint", "sprintToggle", [false, true], ["Hold", "Toggle"]),
      );
    } else if (page === "mouse") {
      grid.append(
        this.slider("Sensitivity", "sensitivity", 0, 1, 0.01),
        toggle("Invert Mouse Y", "invertMouse"),
        toggle("Invert Mouse X", "invertMouseX"),
      );
    } else if (page === "accessibility") {
      grid.append(
        toggle("Show Subtitles", "subtitles"),
        this.slider("FOV Effects", "fovEffects", 0, 1, 0.05),
        cycle("Sneak", "sneakToggle", [false, true], ["Hold", "Toggle"]),
        cycle("Sprint", "sprintToggle", [false, true], ["Hold", "Toggle"]),
      );
    } else if (page === "bindings") {
      const list = el("div", "controls key-bindings"),
        bindings = this.game.settings.keyBindings;
      for (const [group, entries] of controlGroups) {
        list.append(el("div", "control-heading", group));
        for (const [id, name, original] of entries) {
          const row = el("div", "control-row");
          const button = this.button(
            bindingName(bindings[id]),
            () => {
              this.bindingCapture = { id, from };
              button.textContent = "> " + bindingName(bindings[id]) + " <";
              button.classList.add("binding-selected");
            },
            80,
          );
          button.ariaLabel = `${name}: ${bindingName(bindings[id])}`;
          if (
            bindings[id] &&
            controls.filter(([other]) => bindings[other] === bindings[id])
              .length > 1
          )
            button.classList.add("binding-conflict");
          const reset = this.button(
            "Reset",
            () => {
              bindings[id] = original;
              saveSettings(this.game.settings);
              this.options(from, page);
            },
            40,
          );
          reset.ariaLabel = `Reset ${name}`;
          reset.disabled = bindings[id] === original;
          row.append(el("span", "control-name", name), button, reset);
          list.append(row);
        }
      }
      s.append(list);
      list.scrollTop = bindingScroll;
    }
    s.append(grid);
    const done = el("div", "bottom-buttons");
    if (page === "bindings")
      done.append(
        this.button(
          "Reset Keys",
          () => {
            this.game.settings.keyBindings = { ...defaultBindings };
            saveSettings(this.game.settings);
            this.options(from, page);
          },
          100,
        ),
      );
    done.append(
      this.button(
        "Done",
        page === "main" ? back : () => this.options(from, parent),
        page === "bindings" ? 100 : 200,
      ),
    );
    s.append(done);
  }
  pause() {
    this.game.unlock();
    const s = this.screen("pause", "Game Menu");
    this.refreshHUD();
    const stack = el("div", "menu-stack");
    stack.style.top = this.height / 4 + 8 + "px";
    stack.append(
      this.button("Back to Game", () => this.game.resume()),
      this.row(
        this.button("Advancements", () => this.advancements(), 98),
        this.button("Statistics", () => this.statistics(), 98),
      ),
      this.row(
        this.button("Options...", () => this.options("pause"), 98),
        this.button(
          "Open to LAN",
          () =>
            this.message(
              "Open to LAN",
              "LAN multiplayer is not implemented.",
              () => this.pause(),
            ),
          98,
        ),
      ),
      this.button("Save and Quit to Title", () => this.game.quit()),
    );
    s.append(stack);
  }
  loading(progress = 0, label = "Preparing for world creation...") {
    const s = this.screen("loading", label);
    const stack = el("div", "menu-stack");
    stack.style.top = "90px";
    const square = el("div", "loading-square");
    for (let i = 0; i < 64; i++) {
      const cell = el("i");
      cell.style.opacity = i / 64 < progress ? "1" : ".2";
      square.append(cell);
    }
    stack.append(el("div", "", Math.floor(progress * 100) + "%"), square);
    s.append(stack);
  }
  playing() {
    this.inventoryDrag = null;
    this.lastInventoryClick = null;
    document.querySelector("#tooltip").style.display = "none";
    this.state = "playing";
    this.escapeAction = null;
    this.root.replaceChildren();
    this.hud.style.display = "block";
    this.refreshHUD();
  }
  async ending(onFinish) {
    const screen = this.screen("credits", "", false);
    screen.classList.add("ending-screen");
    this.game.unlock();
    this.game.audio.musicOverride = "credits";
    let finished = false;
    const finish = () => {
      if (finished) return;
      finished = true;
      this.endingContent = null;
      this.endingFast = false;
      this.game.audio.musicOverride = null;
      this.escapeAction = null;
      onFinish();
    };
    this.escapeAction = finish;
    const content = el("div", "ending-content");
    screen.append(content);
    this.endingContent = content;
    this.endingOffset = this.height;
    content.style.transform = `translateY(${this.endingOffset}px)`;
    try {
      const [poem, credits, post] = await Promise.all([
        fetch("assets/end.txt").then((r) => {
          if (!r.ok) throw new Error("End poem missing");
          return r.text();
        }),
        fetch("assets/credits.json").then((r) => {
          if (!r.ok) throw new Error("Credits missing");
          return r.json();
        }),
        fetch("assets/postcredits.txt").then((r) => (r.ok ? r.text() : "")),
      ]);
      if (finished || this.state !== "credits") return;
      const logo = el("img", "ending-logo");
      logo.src = "textures/gui/title/minecraft.png";
      logo.alt = "Minecraft";
      content.append(logo);
      const colors = {
        0: "#000",
        1: "#00a",
        2: "#0a0",
        3: "#0aa",
        4: "#a00",
        5: "#a0a",
        6: "#fa0",
        7: "#aaa",
        8: "#555",
        9: "#55f",
        a: "#5f5",
        b: "#5ff",
        c: "#f55",
        d: "#f5f",
        e: "#ff5",
        f: "#fff",
      };
      const paragraph = (line, cls = "") => {
        const p = el("p", cls);
        let color =
            cls === "ending-section"
              ? "#ff5"
              : cls === "ending-job"
                ? "#aaa"
                : "#fff",
          obfuscated = false;
        for (const part of line
          .replaceAll("PLAYERNAME", this.game.settings.playerName || "Player")
          .split(/(§[0-9a-fklmnor])/gi)) {
          if (part.startsWith("§")) {
            const code = part[1].toLowerCase();
            if (colors[code]) {
              color = colors[code];
              obfuscated = false;
            }
            if (code === "k") obfuscated = true;
            if (code === "r") {
              color = "#fff";
              obfuscated = false;
            }
            continue;
          }
          const span = el(
            "span",
            obfuscated ? "ending-obfuscated" : "",
            part || " ",
          );
          span.style.color = color;
          p.append(span);
        }
        content.append(p);
      };
      for (const line of poem.split(/\r?\n/)) paragraph(line);
      content.append(el("div", "ending-gap"));
      for (const section of credits) {
        paragraph(section.section, "ending-section");
        for (const discipline of section.disciplines || []) {
          paragraph(discipline.discipline, "ending-section");
          for (const title of discipline.titles || []) {
            paragraph(title.title, "ending-job");
            for (const name of title.names || [])
              paragraph(name, "ending-name");
          }
        }
      }
      for (const line of post.split(/\r?\n/)) paragraph(line);
      this.endingFinish = finish;
    } catch (error) {
      console.error(error);
      this.game.audio.musicOverride = null;
      content.replaceChildren(
        el("p", "", "The ending could not be loaded."),
        this.button("Return to game", finish),
      );
      this.endingFinish = null;
    }
  }
  updateEnding(dt) {
    if (this.state !== "credits" || !this.endingContent || !this.endingFinish)
      return;
    this.endingOffset -= Math.min(dt, 0.1) * 6 * (this.endingFast ? 5 : 1);
    this.endingContent.style.transform = `translateY(${this.endingOffset}px)`;
    if (this.endingOffset < -this.endingContent.scrollHeight - 20)
      this.endingFinish();
  }
  icon(slot, parent) {
    if (!slot || !items[slot.id]) return;
    const im = el("img", "item-icon");
    im.src =
      slot.id === "white_bed"
        ? "assets/icons/white_bed.png"
        : typeof slot.id === "number"
          ? `assets/icons/${slot.id}.png`
          : `textures/${items[slot.id].icon}`;
    im.alt = items[slot.id].name;
    parent.append(im);
    if (slot.count > 1) parent.append(el("span", "count", String(slot.count)));
    if (
      slot.durability !== undefined &&
      slot.durability < items[slot.id].durability
    ) {
      const bar = el("div", "durability"),
        fill = el("span");
      const frac = slot.durability / items[slot.id].durability;
      fill.style.width = Math.max(0, frac) * 14 + "px";
      fill.style.background = `hsl(${frac * 120},100%,50%)`;
      bar.append(fill);
      parent.append(bar);
    }
  }
  refreshHUD() {
    const p = this.game.player;
    if (!p) return;
    // Stable hearts, icons and hotbar should not recreate dozens of DOM nodes
    // five times a second. Animated fire is handled by CSS; debug/captions and
    // portal transitions retain their live updates.
    const fight = this.game.entities?.endFight?.state;
    // Java covers the first-person view with the texture of an opaque block
    // the camera is inside, darkened to a tenth of its brightness.
    const eye = this.game.renderer?.camera?.position,
      wallId =
        eye && !this.game.thirdPerson && p.mode !== "Spectator"
          ? this.game.world.get(
              Math.floor(eye.x),
              Math.floor(eye.y),
              Math.floor(eye.z),
              false,
            )
          : 0,
      wall =
        blocks[wallId]?.opaque && !blocks[wallId].shape
          ? faceTexture(wallId, 0)
          : null;
    const snapshot = JSON.stringify([
      wall,
      this.hideHUD,
      this.lastSelected,
      this.debug,
      this.game.settings.subtitles,
      this.game.thirdPerson,
      p.mode,
      p.health,
      p.hunger,
      Math.ceil(p.air / 30),
      p.xp,
      !!p.hurtTime,
      p.fireTicks > 0,
      p.inventory.selected,
      p.inventory.slots.slice(0, 9),
      p.inventory.armor,
      fight && !fight.defeated && Math.hypot(p.pos.x, p.pos.z) < 192
        ? fight.dragon.health
        : null,
      performance.now() < (this.nameTime || 0),
    ]);
    if (
      snapshot === this.lastHUDSnapshot &&
      !this.debug &&
      !this.game.settings.subtitles &&
      !this.game.portals?.progress &&
      !this.lastHUDHadPortal &&
      !this.chatLines.length
    )
      return;
    this.lastHUDSnapshot = snapshot;
    this.lastHUDHadPortal = !!this.game.portals?.progress;
    this.hud.replaceChildren();
    if (this.hideHUD) return;
    if (fight && !fight.defeated && Math.hypot(p.pos.x, p.pos.z) < 192) {
      const boss = el("div", "boss-bar"),
        label = el("div", "boss-name", "Ender Dragon"),
        background = el("div", "boss-background"),
        fill = el("div", "boss-progress");
      fill.style.width = `${Math.max(0, Math.min(1, fight.dragon.health / 200)) * 100}%`;
      background.append(fill);
      boss.append(label, background);
      this.hud.append(boss);
    }
    if (this.game.portals?.progress && p.mode !== "Spectator") {
      const overlay = el("div", "portal-overlay");
      const delay =
        this.game.world.meta[
          p.creative
            ? "playersNetherPortalCreativeDelay"
            : "playersNetherPortalDefaultDelay"
        ] ?? (p.creative ? 1 : 80);
      const amount = Math.min(
        1,
        this.game.portals.progress / Math.max(1, delay),
      );
      overlay.style.opacity = String(0.2 + 0.8 * amount ** 3);
      const frame =
        Math.floor((this.game.renderer.animationTime || 0) * 10) % 32;
      overlay.style.backgroundPositionY = (frame / 31) * 100 + "%";
      this.hud.append(overlay);
    }
    if (wall) {
      const inWall = el("div", "in-wall-overlay");
      inWall.style.backgroundImage = `url("textures/block/${wall}.png")`;
      this.hud.append(inWall);
    }
    if (p.fireTicks > 0 && !p.creative && !this.game.thirdPerson)
      this.hud.append(el("div", "fire-overlay"));
    // Java draws the crosshair only in first person.
    if (!this.game.thirdPerson) this.hud.append(el("div", "crosshair"));
    const hot = el("div", "hotbar"),
      sel = el("div", "hotbar-selected");
    sel.style.left = p.inventory.selected * 20 - 1 + "px";
    hot.append(sel);
    for (let i = 0; i < 9; i++) {
      const slot = el("div", "hotbar-slot");
      this.icon(p.inventory.slots[i], slot);
      hot.append(slot);
    }
    if (p.mode !== "Spectator") this.hud.append(hot);
    if (!p.creative) {
      const armor = p.inventory.armor.reduce(
        (sum, s) => sum + (items[s?.id]?.armor || 0),
        0,
      );
      if (armor) {
        const bar = el("div", "armor-bar");
        for (let i = 0; i < 10; i++) {
          const im = el("img");
          im.src = `textures/gui/sprites/hud/armor_${armor > i * 2 ? (armor >= i * 2 + 2 ? "full" : "half") : "empty"}.png`;
          bar.append(im);
        }
        this.hud.append(bar);
      }
      const bars = el("div", "bars"),
        hearts = el("div", "hearts"),
        food = el("div", "food");
      for (let i = 0; i < 10; i++) {
        const h = el("div", "heart");
        if (p.health > i * 2) {
          const img = el("img");
          img.src = `textures/gui/sprites/hud/heart/${p.health >= i * 2 + 2 ? "full" : "half"}.png`;
          h.append(img);
        }
        hearts.append(h);
        const f = el("div", "food-icon");
        const n = 9 - i;
        if (p.hunger > n * 2) {
          const img = el("img");
          img.src = `textures/gui/sprites/hud/food_${p.hunger >= n * 2 + 2 ? "full" : "half"}.png`;
          f.append(img);
        }
        food.append(f);
      }
      bars.append(hearts, food);
      this.hud.append(bars);
      const xp = el("div", "xp"),
        fill = el("div", "xp-fill");
      const { level, progress } = experience(p.xp);
      fill.style.width = progress * 100 + "%";
      xp.append(fill);
      this.hud.append(xp);
      if (level) this.hud.append(el("div", "xp-level", String(level)));
      if (p.air < 300) {
        const air = el("div", "air");
        for (let i = 0; i < Math.ceil(p.air / 30); i++) {
          const im = el("img");
          im.src = "textures/gui/sprites/hud/air.png";
          air.append(im);
        }
        this.hud.append(air);
      }
    }
    const selected = p.inventory.selected + ":" + (p.inventory.held?.id || "");
    if (this.lastSelected !== selected) {
      this.lastSelected = selected;
      this.nameTime = performance.now() + 1800;
    }
    if (
      performance.now() < this.nameTime &&
      p.inventory.held &&
      p.mode !== "Spectator"
    )
      this.hud.append(
        el("div", "item-name", items[p.inventory.held.id]?.name || ""),
      );
    if (this.debug) {
      const debug = el(
        "div",
        "debug",
        `Minecraft Rebuilt | ${this.game.fps || 0} fps\n${this.game.renderer.chunks.size} chunks | ${this.game.renderer.renderer.info.render.triangles} triangles\nXYZ: ${p.pos.x.toFixed(3)} / ${p.pos.y.toFixed(3)} / ${p.pos.z.toFixed(3)}\nBlock: ${Math.floor(p.pos.x)} ${Math.floor(p.pos.y)} ${Math.floor(p.pos.z)}\nDimension: ${this.game.world.type.name}\nBiome: ${this.game.world.biome(p.pos.x, p.pos.z)}\nFacing: ${["North", "West", "South", "East"][Math.round(((((p.yaw / Math.PI) * 2) % 4) + 4) % 4) % 4]}\nDay: ${Math.floor(this.game.world.day || 0)} | ${p.mode}\nSeed: ${this.game.world.meta.seed}`,
      );
      debug.append(
        document.createTextNode(
          `\nMouse: ${this.game.locked ? "captured" : "free"}${!this.game.locked && this.game.lastCaptureError ? " (capture unavailable)" : ""}`,
        ),
      );
      this.hud.append(debug);
    }
    if (p.hurtTime) this.hud.append(el("div", "hit-tint"));
    if (this.chatLines.length) {
      const chat = el("div", "chat");
      for (const line of this.chatLines.slice(-5))
        if (performance.now() - line.time < 10000 || this.state === "chat")
          chat.append(el("div", "", line.text));
      if (chat.childNodes.length) this.hud.append(chat);
    }
    if (this.game.settings.subtitles) {
      const now = performance.now(),
        box = el("div", "sound-subtitles");
      this.soundCaptions = this.soundCaptions.filter(
        (caption) => now - caption.time < 3000,
      );
      for (const caption of this.soundCaptions) {
        let arrow = "";
        if (caption.position) {
          const dx = caption.position.x - p.pos.x,
            dz = caption.position.z - p.pos.z;
          const side = dx * Math.cos(p.yaw) - dz * Math.sin(p.yaw);
          if (Math.abs(side) > 0.5) arrow = side > 0 ? " >" : " <";
        }
        const row = el("div", "", caption.text + arrow);
        const shade = Math.round(255 - ((now - caption.time) / 3000) * 180);
        row.style.color = `rgb(${shade} ${shade} ${shade})`;
        box.append(row);
      }
      this.hud.append(box);
    }
  }
  soundCaption(name, position, range = 16) {
    if (!this.game.settings.subtitles || !this.game.active) return;
    const text = soundCaption(name),
      p = this.game.player.pos;
    if (
      !text ||
      (position &&
        Math.hypot(position.x - p.x, position.y - p.y, position.z - p.z) >
          range)
    )
      return;
    const previous = this.soundCaptions.find(
      (caption) => caption.text === text,
    );
    const caption = {
      text,
      position: position ? { ...position } : null,
      time: performance.now(),
    };
    if (previous) Object.assign(previous, caption);
    else this.soundCaptions.push(caption);
  }
  tooltip(slot, show) {
    const t = document.querySelector("#tooltip");
    if (show && slot) {
      t.textContent = slot.name || items[slot.id]?.name || "";
      t.style.display = "block";
    } else t.style.display = "none";
  }
  hoveredSlot() {
    return document
      .elementFromPoint(this.mouse.x, this.mouse.y)
      ?.closest(".slot")?.slotData;
  }
  inventoryKey(e) {
    // Java: typing a character in a Creative tab jumps to Search Items and
    // starts the query (E still closes the inventory).
    if (
      this.inventoryType === "inventory" &&
      this.game.player.creative &&
      this.creativeTab !== "search" &&
      e.key?.length === 1 &&
      /\S/.test(e.key) &&
      !e.ctrlKey &&
      !e.metaKey &&
      !["KeyE", "KeyQ", "KeyF"].includes(e.code) &&
      !/^Digit[1-9]$/.test(e.code)
    ) {
      e.preventDefault();
      this.creativeTab = "search";
      this.creativeSearch = e.key;
      this.creativeScroll = 0;
      this.inventory(this.inventoryType, this.container, true);
      const input = this.root.querySelector(".catalog-search");
      input?.focus();
      input?.setSelectionRange(input.value.length, input.value.length);
      return true;
    }
    const hovered = this.hoveredSlot(),
      inv = this.game.player.inventory;
    if (!hovered) return false;
    const { arr, i, opts } = hovered;
    if (!/^Digit[1-9]$/.test(e.code) && !["KeyF", "KeyQ"].includes(e.code))
      return false;
    if (opts.output || opts.furnaceOutput)
      return this.inventoryOutputKey(hovered, e);
    if (opts.placeholder || (opts.creative && !arr[i])) return true;
    this.cancelInventoryDrag();
    if (/^Digit[1-9]$/.test(e.code)) {
      const hotbar = Number(e.code.slice(5)) - 1;
      if (
        opts.accept &&
        inv.slots[hotbar] &&
        !opts.accept(inv.slots[hotbar].id)
      )
        return true;
      if (opts.creative && arr[i])
        inv.slots[hotbar] = creativeSelection(arr[i], opts);
      else [arr[i], inv.slots[hotbar]] = [inv.slots[hotbar], arr[i]];
    } else if (e.code === "KeyF") {
      if (opts.accept && inv.offhand && !opts.accept(inv.offhand.id))
        return true;
      if (opts.creative && arr[i])
        inv.offhand = creativeSelection(arr[i], opts);
      else [arr[i], inv.offhand] = [inv.offhand, arr[i]];
    } else if (e.code === "KeyQ" && arr[i]) {
      const dropped = opts.creative
        ? creativeSelection(arr[i], opts, !!e.ctrlKey)
        : { ...arr[i], count: e.ctrlKey ? arr[i].count : 1 };
      this.game.drop(dropped);
      if (!opts.creative) {
        arr[i].count -= dropped.count;
        if (!arr[i].count) arr[i] = null;
      }
    } else return false;
    e.preventDefault();
    opts.onChange?.();
    this.inventory(this.inventoryType, this.container, true);
    this.refreshHUD();
    return true;
  }
  inventoryOutputKey({ arr, i, opts }, e) {
    const inv = this.game.player.inventory;
    e.preventDefault();
    this.cancelInventoryDrag();
    const recipe = opts.output ? findRecipe(inv.grid, this.craftSize) : null;
    if (opts.output ? !recipe : !arr[i]) return true;
    const take = () => {
      if (opts.output) {
        const result = takeCraftingResult(inv, this.craftSize);
        if (result) this.game.player.stats.crafted++;
        return result;
      }
      const result = arr[i];
      arr[i] = null;
      return result;
    };
    if (/^Digit[1-9]$/.test(e.code)) {
      const hotbar = Number(e.code.slice(5)) - 1;
      if (inv.slots[hotbar]) return true;
      inv.slots[hotbar] = take();
    } else if (e.code === "KeyF") {
      if (inv.offhand) return true;
      inv.offhand = take();
    } else if (opts.output) {
      // Q takes one complete recipe batch. Ctrl+Q repeats that same recipe
      // while ingredients remain, independently of inventory capacity.
      do {
        this.game.drop(take());
      } while (e.ctrlKey && findRecipe(inv.grid, this.craftSize) === recipe);
    } else {
      const result = arr[i],
        count = e.ctrlKey ? result.count : 1;
      this.game.drop({ ...result, count });
      result.count -= count;
      if (!result.count) arr[i] = null;
    }
    opts.onChange?.();
    this.inventory(this.inventoryType, this.container, true);
    this.refreshHUD();
    return true;
  }
  quickMove(arr, i, opts) {
    const inv = this.game.player.inventory,
      s = arr[i];
    if (!s) return;
    if (opts.creativeHotbar) {
      arr[i] = null;
      return;
    }
    if (arr === inv.slots && this.inventoryType === "chest") {
      inv.transfer(arr, i, this.container.slots);
      return;
    }
    if (arr === inv.slots && this.inventoryType === "furnace") {
      const at = smelting[s.id] ? 0 : fuelTime(s.id) ? 1 : -1;
      if (at >= 0) {
        const destination = [this.container.slots[at]];
        inv.transfer(arr, i, destination);
        this.container.slots[at] = destination[0];
        return;
      }
    }
    if (
      arr === inv.slots &&
      this.inventoryType === "inventory" &&
      items[s.id]?.equipment
    ) {
      const at = ["helmet", "chestplate", "leggings", "boots"].indexOf(
        items[s.id].equipment,
      );
      if (!inv.armor[at]) {
        inv.armor[at] = s;
        arr[i] = null;
        return;
      }
    }
    inv.click(arr, i, false, true);
  }
  inventorySlots() {
    return [...this.root.querySelectorAll(".slot")].map((s) => s.slotData);
  }
  collectionSlots(origin) {
    const priority = (ref) => {
      if (ref.opts.area !== origin.opts.area) return 2;
      if ((origin.opts.area || "inventory") !== "inventory") return 0;
      return ref.i < 9 === origin.i < 9 ? 0 : 1;
    };
    return this.inventorySlots().sort((a, b) => priority(a) - priority(b));
  }
  quickMoveMatching(origin, sample) {
    const inv = this.game.player.inventory,
      source = origin.arr,
      routed =
        this.inventoryType === "chest" ||
        (this.inventoryType === "furnace" &&
          (smelting[sample.id] || fuelTime(sample.id))),
      indices = source
        .map((stack, i) => ({ stack, i }))
        .filter(
          ({ stack, i }) =>
            sameStack(stack, sample) &&
            (source !== inv.slots || routed || i < 9 === origin.i < 9),
        )
        .map(({ i }) => i);
    for (const i of indices) this.quickMove(source, i, origin.opts);
    origin.opts.onChange?.();
  }
  cancelInventoryDrag() {
    if (!this.inventoryDrag) return;
    this.inventoryDrag = null;
    this.lastInventoryClick = null;
    if (this.state === "inventory")
      this.inventory(this.inventoryType, this.container, true);
  }
  visitDragSlot(ref) {
    const drag = this.inventoryDrag,
      inv = this.game.player.inventory;
    if (
      !drag ||
      !sameStack(inv.cursor, drag.cursor) ||
      inv.cursor.count !== drag.cursor.count
    )
      return;
    if (ref.key !== drag.origin.key) drag.moved = true;
    if (
      !canDistribute(inv.cursor, ref) ||
      drag.references.some((r) => r.key === ref.key) ||
      (drag.button !== 1 && drag.references.length >= inv.cursor.count)
    )
      return;
    drag.references.push(ref);
    this.previewInventoryDrag();
  }
  previewInventoryDrag() {
    const drag = this.inventoryDrag,
      inv = this.game.player.inventory;
    if (!drag || this.state !== "inventory") return;
    const plan = distributionPlan(
      inv.cursor,
      drag.references,
      drag.button,
      this.game.player.creative,
    );
    for (const element of this.root.querySelectorAll(".slot")) {
      const ref = element.slotData,
        preview = plan.slots.find((entry) => entry.ref.key === ref.key);
      element.replaceChildren();
      this.icon(preview?.stack || ref.arr[ref.i], element);
      element.classList.toggle("drag-preview", !!preview);
    }
    const cursor = this.root.querySelector(".cursor-item");
    if (cursor) {
      cursor.replaceChildren();
      this.icon(
        plan.remaining ? { ...inv.cursor, count: plan.remaining } : null,
        cursor,
      );
    }
    this.tooltip(null, false);
  }
  finishInventoryDrag(e) {
    const drag = this.inventoryDrag;
    if (!drag || e.button !== drag.button) return;
    this.inventoryDrag = null;
    if (this.state !== "inventory") return;
    const inv = this.game.player.inventory;
    if (
      sameStack(inv.cursor, drag.cursor) &&
      inv.cursor.count === drag.cursor.count
    ) {
      if (drag.moved)
        inv.distribute(drag.references, drag.button, this.game.player.creative);
      else if (drag.double && drag.button === 0)
        inv.collect(this.collectionSlots(drag.origin));
      else if (
        drag.button !== 1 &&
        (!drag.origin.opts.accept || drag.origin.opts.accept(inv.cursor.id))
      )
        inv.click(drag.origin.arr, drag.origin.i, drag.button === 2);
      drag.origin.opts.onChange?.();
    }
    this.lastInventoryClick = drag.moved
      ? null
      : {
          key: drag.origin.key,
          button: drag.button,
          time: drag.time,
          stack: drag.cursor,
        };
    this.inventory(this.inventoryType, this.container, true);
    this.refreshHUD();
  }
  slot(arr, i, x, y, panel, opts = {}) {
    const s = el("div", "slot");
    s.style.left = x + "px";
    s.style.top = y + "px";
    s.setAttribute("role", "button");
    s.ariaLabel = opts.output ? "Crafting Result" : `Slot ${i + 1}`;
    s.dataset.index = i;
    s.dataset.area = opts.area || "inventory";
    s.slotData = { arr, i, opts, key: `${opts.area || "inventory"}:${i}` };
    this.icon(arr[i], s);
    s.onmouseenter = () =>
      this.tooltip(
        opts.tooltip ? { id: arr[i]?.id, name: opts.tooltip } : arr[i],
        !this.game.player.inventory.cursor,
      );
    s.onmouseleave = () => this.tooltip(null, false);
    s.onmousedown = (e) => {
      e.preventDefault();
      e.stopPropagation();
      const inv = this.game.player.inventory,
        now = performance.now(),
        previous = this.lastInventoryClick,
        double =
          previous?.key === s.slotData.key &&
          previous.button === e.button &&
          now - previous.time < 250,
        sample = arr[i] || (double && e.shiftKey ? previous.stack : inv.cursor);
      if (opts.placeholder) return;
      if (e.button === 1) {
        if (!this.game.player.creative) return;
        if (!inv.cursor && arr[i]) {
          inv.cursor =
            opts.creative && !opts.preset
              ? catalogStack(arr[i].id)
              : { ...arr[i], count: items[arr[i].id].stack || 64 };
          this.inventory(this.inventoryType, this.container, true);
        } else if (inv.cursor) {
          this.inventoryDrag = {
            origin: s.slotData,
            references: [],
            cursor: { ...inv.cursor },
            button: 1,
            time: now,
          };
          this.visitDragSlot(s.slotData);
        }
        return;
      }
      if (e.button !== 0 && e.button !== 2) return;
      if (opts.accept && inv.cursor && !opts.accept(inv.cursor.id)) return;
      if (opts.output) {
        if (craft(inv, this.craftSize, e.shiftKey))
          this.game.player.stats.crafted++;
      } else if (opts.creative) {
        if (opts.preset && arr[i]) inv.cursor = { ...arr[i] };
        else inv.catalogClick(arr[i], e.button, e.shiftKey);
      } else if (opts.furnaceOutput) {
        if (e.shiftKey) this.quickMove(arr, i, opts);
        else if (double && e.button === 0 && inv.cursor)
          inv.collect(this.collectionSlots(s.slotData));
        else inv.take(arr, i, e.button === 2);
      } else if (e.shiftKey) {
        if (double && inv.cursor && sample)
          this.quickMoveMatching(s.slotData, sample);
        else this.quickMove(arr, i, opts);
      } else if (inv.cursor) {
        this.inventoryDrag = {
          origin: s.slotData,
          references: [],
          cursor: { ...inv.cursor },
          button: e.button,
          time: now,
          double,
        };
        this.visitDragSlot(s.slotData);
        return;
      } else {
        inv.click(arr, i, e.button === 2);
        // The first click can place the carried stack, leaving the cursor
        // empty. The second then picks it up before collecting the rest.
        if (double && e.button === 0 && inv.cursor)
          inv.collect(this.collectionSlots(s.slotData));
      }
      this.lastInventoryClick = {
        key: s.slotData.key,
        button: e.button,
        time: now,
        stack: sample ? { ...sample } : null,
      };
      opts.onChange?.();
      this.inventory(this.inventoryType, this.container, true);
      this.refreshHUD();
    };
    panel.append(s);
    return s;
  }
  inventory(type = "inventory", container = null, redraw = false) {
    if (!redraw) {
      this.inventoryDrag = null;
      this.lastInventoryClick = null;
      this.game.unlock();
      this.recipeOpen = false;
    }
    this.inventoryType = type;
    this.container = container;
    const p = this.game.player,
      inv = p.inventory;
    if (type === "inventory" && p.creative) type = "creative";
    const creativeSurvival =
      type === "creative" && this.creativeTab === "survival";
    const s = this.screen("inventory", "", false);
    s.classList.add("inventory-screen");
    const panel = el("div", "inv-panel");
    s.append(panel);
    const texture =
      type === "crafting"
        ? "crafting_table"
        : type === "furnace"
          ? "furnace"
          : type === "chest"
            ? "generic_54"
            : type === "creative"
              ? `creative_inventory/${creativeSurvival ? "tab_inventory" : this.creativeTab === "search" ? "tab_item_search" : "tab_items"}`
              : "inventory";
    panel.style.backgroundImage = `url('textures/gui/container/${texture}.png')`;
    if (type === "chest") {
      panel.style.height = (container.slots.length === 27 ? 168 : 222) + "px";
      if (container.slots.length === 27)
        panel.style.backgroundImage = "url(assets/gui/chest_27.png)";
    }
    const baseY =
      type === "chest"
        ? container.slots.length === 27
          ? 86
          : 140
        : type === "creative"
          ? 54
          : 84;
    for (
      let i = 9;
      i < (type === "creative" && !creativeSurvival ? 9 : 36);
      i++
    )
      this.slot(
        inv.slots,
        i,
        (type === "creative" ? 9 : 8) + ((i - 9) % 9) * 18,
        baseY + Math.floor((i - 9) / 9) * 18,
        panel,
      );
    for (let i = 0; i < 9; i++)
      this.slot(
        inv.slots,
        i,
        (type === "creative" ? 9 : 8) + i * 18,
        type === "chest"
          ? container.slots.length === 27
            ? 144
            : 198
          : type === "creative"
            ? 112
            : 142,
        panel,
        { creativeHotbar: type === "creative" && !creativeSurvival },
      );
    if (type === "crafting" || type === "inventory") {
      this.craftSize = type === "crafting" ? 3 : 2;
      const n = this.craftSize;
      for (let i = 0; i < n * n; i++)
        this.slot(
          inv.grid,
          i,
          (n === 3 ? 30 : 98) + (i % n) * 18,
          (n === 3 ? 17 : 18) + Math.floor(i / n) * 18,
          panel,
          { area: "craft" },
        );
      const r = findRecipe(inv.grid, n),
        result = [r ? { ...catalogStack(r.out, false), count: r.count } : null];
      this.slot(result, 0, n === 3 ? 124 : 154, n === 3 ? 35 : 28, panel, {
        output: true,
        area: "output",
      });
      panel.append(el("div", "craft-title", "Crafting"));
      if (n === 3) {
        panel.querySelector(".craft-title").style.left = "28px";
        panel.querySelector(".craft-title").style.top = "6px";
        panel.append(el("div", "inventory-title", "Inventory"));
        panel.querySelector(".inventory-title").style.top = "73px";
      } else {
        for (let i = 0; i < 4; i++)
          this.slot(inv.armor, i, 8, 8 + i * 18, panel, {
            area: "armor",
            limit: 1,
            accept: (id) =>
              items[id]?.equipment ===
              ["helmet", "chestplate", "leggings", "boots"][i],
          });
        const off = [inv.offhand];
        this.slot(off, 0, 77, 62, panel, {
          area: "offhand",
          onChange: () => (inv.offhand = off[0]),
        });
        const preview = el("canvas", "inv-player");
        preview.width = 46;
        preview.height = 65;
        this.drawPlayerPreview(preview);
        panel.append(preview);
      }
      const book = el("button", "recipe-button");
      book.title = "Recipe Book";
      book.style.left = (n === 3 ? 5 : 104) + "px";
      book.style.top = (n === 3 ? 34 : 61) + "px";
      book.onclick = () => {
        this.recipeOpen = !this.recipeOpen;
        this.inventory(this.inventoryType, this.container, true);
      };
      panel.append(book);
      if (this.recipeOpen) this.recipeBook(panel, n);
    }
    if (type === "creative") {
      panel.style.height = "136px";
      panel.style.width = "195px";
      this.creativeInventory(panel, creativeSurvival, redraw);
    }
    if (type === "chest") {
      for (let i = 0; i < container.slots.length; i++)
        this.slot(
          container.slots,
          i,
          8 + (i % 9) * 18,
          18 + Math.floor(i / 9) * 18,
          panel,
          { area: "chest" },
        );
      panel.append(el("div", "inventory-title", "Chest"));
    }
    if (type === "furnace") {
      this.slot(container.slots, 0, 56, 17, panel, {
        area: "input",
        accept: (id) => !!smelting[id],
      });
      this.slot(container.slots, 1, 56, 53, panel, {
        area: "fuel",
        accept: (id) => !!fuelTime(id) || id === "bucket",
      });
      this.slot(container.slots, 2, 116, 35, panel, {
        furnaceOutput: true,
        area: "output",
      });
      const fire = el("div", "furnace-fire");
      fire.style.height =
        Math.ceil(
          container.fuel > 0
            ? (14 * container.fuel) / (container.fuelTotal || 1600)
            : 0,
        ) + "px";
      const progress = el("div", "furnace-progress");
      progress.style.width = (container.progress / 200) * 24 + "px";
      const title = el("div", "inventory-title", "Furnace");
      title.style.left = "60px";
      const invLabel = el("div", "inventory-title", "Inventory");
      invLabel.style.top = "73px";
      panel.append(fire, progress, title, invLabel);
    }
    const cursor = el("div", "cursor-item");
    cursor.style.left = this.mouse.x / this.scale - 8 + "px";
    cursor.style.top = this.mouse.y / this.scale - 8 + "px";
    this.icon(inv.cursor, cursor);
    s.append(cursor);
    s.onmousedown = (e) => {
      if (e.target === s && inv.cursor) {
        this.cancelInventoryDrag();
        if (e.button !== 0 && e.button !== 2) return;
        const count = e.button === 2 ? 1 : inv.cursor.count;
        this.game.drop({ ...inv.cursor, count });
        inv.cursor.count -= count;
        if (!inv.cursor.count) inv.cursor = null;
        this.inventory(this.inventoryType, this.container, true);
      }
    };
    this.previewInventoryDrag();
  }
  creativeHotbarKey(e, keys) {
    if (
      this.state !== "playing" ||
      !this.game.player.creative ||
      !/^Digit[1-9]$/.test(e.code)
    )
      return false;
    const save = keys.has("KeyC"),
      load = keys.has("KeyX");
    if (!save && !load) return false;
    e.preventDefault();
    if (e.repeat) return true;
    const row = Number(e.code.slice(5)) - 1;
    if (save) {
      if (this.savedHotbars.save(row, this.game.player.inventory))
        this.toast(`Saved hotbar ${row + 1}. Press X+${row + 1} to load it.`);
      else this.toast("Could not save the hotbar.");
    } else {
      this.savedHotbars.load(row, this.game.player.inventory);
      this.refreshHUD();
    }
    return true;
  }
  creativeInventory(panel, survival, redraw) {
    const inv = this.game.player.inventory;
    for (const group of creativeGroups) {
      const selected = this.creativeTab === group.id;
      const tab = el("button", `creative-tab ${selected ? "selected" : ""}`);
      tab.ariaLabel = group.name;
      tab.setAttribute("aria-pressed", String(selected));
      tab.style.left = group.column * 28 + (group.column === 6 ? 1 : 0) + "px";
      tab.style.top = group.row === "top" ? "-28px" : "132px";
      tab.style.backgroundImage = `url('textures/gui/sprites/container/creative_inventory/tab_${group.row}_${selected ? "selected" : "unselected"}_${group.column + 1}.png')`;
      const icon = el("img");
      icon.src =
        group.blockIcon || group.assetIcon
          ? `assets/icons/${group.assetIcon || group.blockIcon}.png`
          : `textures/${group.icon}`;
      icon.alt = "";
      tab.append(icon);
      tab.onmouseenter = () => this.tooltip({ name: group.name }, true);
      tab.onmouseleave = () => this.tooltip(null, false);
      tab.onclick = () => {
        if (this.creativeTab === group.id) return;
        this.cancelInventoryDrag();
        this.lastInventoryClick = null;
        this.creativeTab = group.id;
        this.creativeScroll = 0;
        this.creativeSearch = "";
        this.inventory(this.inventoryType, this.container, true);
        if (group.id === "search")
          this.root.querySelector(".catalog-search")?.focus();
      };
      panel.append(tab);
    }
    if (survival) {
      for (let i = 0; i < 4; i++)
        this.slot(inv.armor, i, i % 2 ? 108 : 54, i < 2 ? 6 : 33, panel, {
          area: "armor",
          limit: 1,
          accept: (id) =>
            items[id]?.equipment ===
            ["helmet", "chestplate", "leggings", "boots"][i],
        });
      const off = [inv.offhand];
      this.slot(off, 0, 35, 20, panel, {
        area: "offhand",
        onChange: () => (inv.offhand = off[0]),
      });
      const preview = el("canvas", "inv-player creative-player");
      preview.width = 46;
      preview.height = 65;
      this.drawPlayerPreview(preview);
      panel.append(preview);
      const destroy = el("button", "creative-destroy");
      destroy.ariaLabel = "Destroy Item";
      destroy.onmouseenter = () => this.tooltip({ name: "Destroy Item" }, true);
      destroy.onmouseleave = () => this.tooltip(null, false);
      const remove = (e) => {
        e.preventDefault();
        e.stopPropagation();
        if (e.button !== 0 && e.button !== 2) return;
        this.cancelInventoryDrag();
        destroyCreativeItems(inv, e.shiftKey);
        this.inventory(this.inventoryType, this.container, true);
        this.refreshHUD();
      };
      destroy.onmousedown = remove;
      destroy.onmouseup = remove;
      panel.append(destroy);
      return;
    }
    const group = creativeGroups.find((g) => g.id === this.creativeTab);
    panel.append(el("div", "tab-label", group.name));
    const cat = el("div", "catalog");
    const track = el("div", "creative-scroll-track");
    const thumb = el("div", "creative-scroll-thumb");
    track.setAttribute("role", "scrollbar");
    track.ariaLabel = "Creative inventory scroll";
    track.setAttribute("aria-orientation", "vertical");
    track.append(thumb);
    panel.append(cat, track);
    let search,
      catalog = [],
      placeholders = new Set(),
      maxRow = 0;
    const renderRows = () => {
      cat.replaceChildren();
      const start = this.creativeScroll * 9;
      for (let cell = 0; cell < 45; cell++) {
        const index = start + cell;
        this.slot(
          catalog,
          index,
          (cell % 9) * 18,
          Math.floor(cell / 9) * 18,
          cat,
          {
            area: "catalog",
            creative: true,
            preset: this.creativeTab === "saved",
            placeholder: placeholders.has(index),
            ...(placeholders.has(index)
              ? {
                  tooltip: `Save hotbar with C+${Math.floor(index / 9) + 1}\nLoad hotbar with X+${Math.floor(index / 9) + 1}`,
                }
              : {}),
          },
        );
      }
      thumb.style.top =
        (maxRow ? (this.creativeScroll / maxRow) * 95 : 0) + "px";
      thumb.style.backgroundImage = `url('textures/gui/sprites/container/creative_inventory/scroller${maxRow ? "" : "_disabled"}.png')`;
      track.setAttribute("aria-valuemin", "0");
      track.setAttribute("aria-valuemax", String(maxRow));
      track.setAttribute("aria-valuenow", String(this.creativeScroll));
      track.setAttribute("aria-disabled", String(!maxRow));
    };
    const populate = () => {
      if (this.creativeTab === "saved") {
        catalog = this.savedHotbars.rows.flatMap((row, index) =>
          row.some(Boolean)
            ? row
            : row.map((s, col) => {
                if (col !== index) return null;
                placeholders.add(index * 9 + col);
                return { id: "paper", count: 1 };
              }),
        );
      } else
        catalog = creativeIds(this.creativeTab, search?.value || "").map(
          (id) => ({ id, count: 1 }),
        );
      maxRow = Math.max(0, Math.ceil(catalog.length / 9) - 5);
      this.creativeScroll = Math.max(0, Math.min(maxRow, this.creativeScroll));
      renderRows();
    };
    if (this.creativeTab === "search") {
      search = el("input", "catalog-search");
      search.ariaLabel = "Search Items";
      search.value = this.creativeSearch || "";
      search.oninput = () => {
        this.creativeSearch = search.value;
        this.creativeScroll = 0;
        populate();
      };
      panel.append(search);
      if (!redraw) search.focus();
    }
    panel.onwheel = (e) => {
      e.preventDefault();
      if (!e.deltaY || !maxRow || this.inventoryDrag) return;
      this.creativeScroll = Math.max(
        0,
        Math.min(maxRow, this.creativeScroll + Math.sign(e.deltaY)),
      );
      renderRows();
    };
    const scrollTo = (e) => {
      if (!maxRow) return;
      const rect = track.getBoundingClientRect();
      this.creativeScroll = Math.max(
        0,
        Math.min(
          maxRow,
          Math.round(
            (((e.clientY - rect.top) / this.scale - 7.5) / 95) * maxRow,
          ),
        ),
      );
      renderRows();
    };
    track.onpointerdown = (e) => {
      if (e.button !== 0 || !maxRow || this.inventoryDrag) return;
      e.preventDefault();
      e.stopPropagation();
      track.setPointerCapture(e.pointerId);
      scrollTo(e);
    };
    track.onpointermove = (e) => {
      if (track.hasPointerCapture(e.pointerId)) scrollTo(e);
    };
    track.onpointerup = (e) => {
      if (track.hasPointerCapture(e.pointerId))
        track.releasePointerCapture(e.pointerId);
    };
    populate();
  }
  drawPlayerPreview(canvas) {
    const r = this.game.renderer;
    r.previewRenderer ??= r.createPreviewRenderer();
    r.renderAvatarPreview(canvas, this.game.player);
  }
  // Java-style recipe book: every recipe that fits the grid, with search,
  // a craftable-only filter and pages of 20. Clicking fills the grid.
  recipeBook(panel, size) {
    panel.classList.add("with-recipe-book");
    const inv = this.game.player.inventory,
      book = el("div", "recipe-book"),
      grid = el("div", "recipe-grid"),
      search = el("input", "recipe-search"),
      filter = el("button", "recipe-filter"),
      pager = el("div", "recipe-pager");
    search.placeholder = "Search...";
    search.value = this.recipeSearch || "";
    search.spellcheck = false;
    filter.title = this.recipeCraftableOnly
      ? "Showing Craftable"
      : "Showing All";
    filter.classList.toggle("enabled", !!this.recipeCraftableOnly);
    const available = () => {
      const have = new Map();
      for (const s of [...inv.slots, ...inv.grid])
        if (s) have.set(s.id, (have.get(s.id) || 0) + s.count);
      return have;
    };
    const ingredients = (r) =>
      r.input
        ? r.input
        : r.pattern.flatMap((row) =>
            [...row].filter((c) => c !== " ").map((c) => r.keys[c]),
          );
    const craftable = (r, have) => {
      const left = new Map(have);
      for (const need of ingredients(r)) {
        const pick = (Array.isArray(need) ? need : [need]).find(
          (id) => left.get(id) > 0,
        );
        if (pick === undefined) return false;
        left.set(pick, left.get(pick) - 1);
      }
      return true;
    };
    const fits = (r) =>
      r.input
        ? r.input.length <= size * size
        : r.pattern.length <= size && r.pattern[0].length <= size;
    const draw = () => {
      grid.replaceChildren();
      pager.replaceChildren();
      const have = available(),
        query = (this.recipeSearch || "").trim().toLowerCase();
      // One entry per output; prefer a variant the player can craft now.
      const byOut = new Map();
      for (const r of recipes) {
        // As in Java, the 2x2 inventory book lists only 2x2 recipes.
        if (!fits(r) || !items[r.out]) continue;
        if (query && !items[r.out].name.toLowerCase().includes(query)) continue;
        const can = craftable(r, have),
          prev = byOut.get(r.out);
        if (!prev || (can && !prev.can)) byOut.set(r.out, { r, can });
      }
      let list = [...byOut.values()];
      if (this.recipeCraftableOnly) list = list.filter((e) => e.can);
      list.sort((a, b) => b.can - a.can);
      const pages = Math.max(1, Math.ceil(list.length / 20));
      this.recipePage = Math.min(this.recipePage || 0, pages - 1);
      list
        .slice(this.recipePage * 20, this.recipePage * 20 + 20)
        .forEach(({ r, can }, i) => {
          const cell = el("div", "recipe-slot" + (can ? "" : " uncraftable"));
          cell.style.left = 11 + (i % 5) * 25 + "px";
          cell.style.top = 31 + Math.floor(i / 5) * 25 + "px";
          this.icon({ id: r.out, count: r.count }, cell);
          cell.onmouseenter = () =>
            this.tooltip(
              {
                name:
                  items[r.out].name +
                  (can
                    ? ""
                    : "\nNeeds: " +
                      [
                        ...new Set(
                          ingredients(r).map(
                            (need) =>
                              items[Array.isArray(need) ? need[0] : need]?.name,
                          ),
                        ),
                      ].join(", ")),
              },
              true,
            );
          cell.onmouseleave = () => this.tooltip(null, false);
          cell.onclick = () => {
            this.tooltip(null, false);
            if (!can) return this.toast("Missing ingredients");
            this.fillRecipe(r, size);
            this.inventory(this.inventoryType, this.container, true);
          };
          grid.append(cell);
        });
      if (pages > 1) {
        const back = el("button", "recipe-page back"),
          next = el("button", "recipe-page next");
        back.disabled = this.recipePage === 0;
        next.disabled = this.recipePage >= pages - 1;
        back.onclick = () => {
          this.recipePage--;
          draw();
        };
        next.onclick = () => {
          this.recipePage++;
          draw();
        };
        pager.append(
          back,
          el("span", "", `${this.recipePage + 1}/${pages}`),
          next,
        );
      }
    };
    search.oninput = () => {
      this.recipeSearch = search.value;
      this.recipePage = 0;
      draw();
    };
    filter.onclick = () => {
      this.recipeCraftableOnly = !this.recipeCraftableOnly;
      filter.classList.toggle("enabled", this.recipeCraftableOnly);
      filter.title = this.recipeCraftableOnly
        ? "Showing Craftable"
        : "Showing All";
      this.recipePage = 0;
      draw();
    };
    book.append(search, filter, grid, pager);
    panel.append(book);
    draw();
  }
  fillRecipe(r, size) {
    const inv = this.game.player.inventory;
    this.game.closeInventory();
    const required = r.input
      ? r.input
      : r.pattern.flatMap((row) =>
          [...row].filter((c) => c !== " ").map((c) => r.keys[c]),
        );
    const picks = [];
    for (const need of required) {
      const acceptable = Array.isArray(need) ? need : [need];
      const index = inv.slots.findIndex(
        (s) =>
          s &&
          acceptable.includes(s.id) &&
          s.count > picks.filter((p) => p === s).length,
      );
      if (index < 0) {
        this.toast("Missing ingredients");
        return;
      }
      picks.push(inv.slots[index]);
    }
    let k = 0;
    if (r.input) {
      r.input.forEach((_, i) => {
        const src = picks[k++];
        inv.grid[i] = { id: src.id, count: 1 };
        src.count--;
      });
    } else {
      if (r.pattern.length > size || r.pattern[0].length > size) {
        this.toast("Requires a crafting table");
        return;
      }
      for (let y = 0; y < r.pattern.length; y++)
        for (let x = 0; x < r.pattern[y].length; x++)
          if (r.pattern[y][x] !== " ") {
            const src = picks[k++];
            inv.grid[y * size + x] = { id: src.id, count: 1 };
            src.count--;
          }
    }
    inv.slots = inv.slots.map((s) => (s?.count > 0 ? s : null));
  }
  death() {
    const s = this.screen("death", "", false);
    s.classList.add("death");
    const t = el("div", "death-title", "You Died!");
    s.append(t);
    const stack = el("div", "menu-stack");
    stack.style.top = this.height * 0.35 + 30 + "px";
    stack.append(
      el("div", "", `Player ${this.game.player.deathCause}`),
      el("div", "", `Score: ${this.game.player.deathScore || 0}`),
      this.button(
        this.game.player.mode === "Hardcore" ? "Spectate World" : "Respawn",
        () => this.game.respawn(),
      ),
      this.button("Title Screen", () => this.game.quit()),
    );
    s.append(stack);
  }
  chat(prefix = "") {
    this.screen("chat", "", false);
    const input = el("input", "chat-input");
    input.value = prefix;
    this.root.append(input);
    input.focus();
    input.onkeydown = (e) => {
      e.stopPropagation();
      if (e.code === "Escape") {
        e.preventDefault();
        this.game.resume();
        return;
      }
      if (e.code === "Enter") {
        this.game.command(input.value);
        this.game.resume();
      }
    };
    this.refreshHUD();
  }
  sleeping() {
    const screen = this.screen("sleeping", "", false);
    screen.classList.add("sleep-screen");
    this.sleepFade = el("div", "sleep-fade");
    screen.append(this.sleepFade);
    const leave = this.button("Leave Bed", () => this.game.leaveBed());
    leave.classList.add("leave-bed");
    screen.append(leave);
    const input = el("input", "chat-input");
    input.setAttribute("aria-label", "Chat while sleeping");
    this.root.append(input);
    this.escapeAction = () => this.game.leaveBed();
    input.onkeydown = (e) => {
      e.stopPropagation();
      if (e.code === "Escape") {
        e.preventDefault();
        this.game.leaveBed();
      } else if (e.code === "Enter") {
        this.game.command(input.value);
        input.value = "";
      }
    };
    input.focus();
    this.updateSleep(0);
    this.refreshHUD();
  }
  updateSleep(elapsed) {
    if (this.state === "sleeping" && this.sleepFade)
      this.sleepFade.style.opacity = Math.min(0.85, elapsed / 100);
  }
  chatMessage(text) {
    this.chatLines.push({ text, time: performance.now() });
    this.refreshHUD();
  }
  toast(text) {
    const t = document.querySelector("#toast");
    t.textContent = text;
    t.style.display = "block";
    clearTimeout(this.toastTimer);
    this.toastTimer = setTimeout(() => (t.style.display = "none"), 4000);
  }
  dismissToast(text) {
    const toast = document.querySelector("#toast");
    if (toast.textContent === text) {
      toast.style.display = "none";
      clearTimeout(this.toastTimer);
    }
  }
  statistics() {
    const p = this.game.player;
    this.message(
      "Statistics",
      `Blocks mined: ${p.stats.mined}\nBlocks placed: ${p.stats.placed}\nDistance travelled: ${Math.round(p.stats.distance)} m\nItems crafted: ${p.stats.crafted}\nMob kills: ${p.stats.kills}`,
      () => this.pause(),
    );
  }
  advancements() {
    this.message(
      "Advancements",
      `${this.game.player.stats.mined ? "[Done]" : "[ ]"} Getting Wood\n${this.game.player.stats.crafted ? "[Done]" : "[ ]"} Benchmarking\n${this.game.player.inventory.slots.some((s) => s?.id === "stone_pickaxe") ? "[Done]" : "[ ]"} Stone Age`,
      () => this.pause(),
    );
  }
}
