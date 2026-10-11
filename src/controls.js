export const controlGroups = [
  [
    "Movement",
    [
      ["forward", "Move Forward", "KeyW"],
      ["left", "Strafe Left", "KeyA"],
      ["back", "Move Backward", "KeyS"],
      ["right", "Strafe Right", "KeyD"],
      ["jump", "Jump", "Space"],
      ["sneak", "Sneak", "ShiftLeft"],
      ["sprint", "Sprint", "ControlLeft"],
    ],
  ],
  [
    "Gameplay",
    [
      ["attack", "Attack / Destroy", "Mouse0", "Attack"],
      ["use", "Use Item / Place Block", "Mouse2", "Use"],
      ["pick", "Pick Block", "Mouse1", "Pick"],
      ["inventory", "Open Inventory", "KeyE"],
      ["drop", "Drop Selected Item", "KeyQ"],
      ["offhand", "Swap Item With Offhand", "KeyF"],
      ["saveHotbar", "Save Hotbar Activator", "KeyC"],
      ["loadHotbar", "Load Hotbar Activator", "KeyX"],
    ],
  ],
  [
    "Miscellaneous",
    [
      ["perspective", "Toggle Perspective", "F5"],
      ["chat", "Open Chat", "KeyT"],
      ["command", "Open Command", "Slash"],
    ],
  ],
  [
    "Inventory",
    Array.from({ length: 9 }, (_, i) => [
      `hotbar${i + 1}`,
      `Hotbar Slot ${i + 1}`,
      `Digit${i + 1}`,
    ]),
  ],
];
export const controls = controlGroups.flatMap(([, entries]) => entries);
export const defaultBindings = Object.fromEntries(
  controls.map(([id, , physical]) => [id, physical]),
);
export function bindingName(code) {
  if (!code) return "Not Bound";
  if (/^Key[A-Z]$/.test(code)) return code.slice(3);
  if (/^Digit[0-9]$/.test(code)) return code.slice(5);
  const names = {
    Mouse0: "Left Button",
    Mouse1: "Middle Button",
    Mouse2: "Right Button",
    ShiftLeft: "Left Shift",
    ShiftRight: "Right Shift",
    ControlLeft: "Left Control",
    ControlRight: "Right Control",
    AltLeft: "Left Alt",
    AltRight: "Right Alt",
    Slash: "/",
    Space: "Space",
    ArrowUp: "Up",
    ArrowDown: "Down",
    ArrowLeft: "Left",
    ArrowRight: "Right",
  };
  return names[code] || code;
}
export function inputCode(settings, physical) {
  const bindings = settings.keyBindings || defaultBindings;
  const matches = controls.filter(
    ([id, , original]) => (bindings[id] ?? original) === physical,
  );
  if (matches.length) return matches[0][3] || matches[0][2];
  // Escape, debug and HUD remain system shortcuts. Rebinding a default key
  // must not leave its old action active alongside the new binding.
  if (controls.some(([, , original]) => original === physical))
    return "Unbound";
  if (physical === "ShiftRight" && bindings.sneak === "ShiftLeft")
    return "ShiftRight";
  if (physical === "ControlRight" && bindings.sprint === "ControlLeft")
    return "ControlRight";
  return physical;
}
export function mappedKeyEvent(settings, event) {
  return {
    code: inputCode(settings, event.code),
    key: event.key,
    target: event.target,
    repeat: event.repeat,
    ctrlKey: event.ctrlKey,
    shiftKey: event.shiftKey,
    altKey: event.altKey,
    metaKey: event.metaKey,
    preventDefault: () => event.preventDefault(),
  };
}
export function movementKeys(keys, settings, toggles = {}) {
  const result = new Set(keys);
  if (settings.sneakToggle) {
    result.delete("ShiftLeft");
    result.delete("ShiftRight");
    if (toggles.sneak) result.add("ShiftLeft");
  }
  if (settings.sprintToggle) {
    result.delete("ControlLeft");
    result.delete("ControlRight");
    if (toggles.sprint) result.add("Sprint");
  }
  return result;
}
export function toggleControl(settings, toggles, code, player) {
  if (settings.sneakToggle && ["ShiftLeft", "ShiftRight"].includes(code))
    toggles.sneak = !toggles.sneak;
  if (settings.sprintToggle && ["ControlLeft", "ControlRight"].includes(code)) {
    toggles.sprint = !toggles.sprint;
    if (!toggles.sprint) player.sprintRequested = false;
  }
}
