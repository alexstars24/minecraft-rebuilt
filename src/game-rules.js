export const gameRules = [
  {
    key: "playersNetherPortalDefaultDelay",
    label: "Survival portal delay",
    type: "integer",
    default: 80,
  },
  {
    key: "playersNetherPortalCreativeDelay",
    label: "Creative portal delay",
    type: "integer",
    default: 1,
  },
  {
    key: "doDaylightCycle",
    label: "Advance time",
    type: "boolean",
    default: true,
  },
  {
    key: "doMobSpawning",
    label: "Spawn mobs",
    type: "boolean",
    default: true,
  },
  {
    key: "doWeatherCycle",
    label: "Update weather",
    type: "boolean",
    default: true,
  },
  {
    key: "randomTickSpeed",
    label: "Random tick speed",
    type: "integer",
    default: 3,
  },
  {
    key: "snowAccumulationHeight",
    label: "Snow accumulation height",
    type: "integer",
    default: 1,
  },
  {
    key: "waterSourceConversion",
    label: "Water source conversion",
    type: "boolean",
    default: true,
  },
  {
    key: "lavaSourceConversion",
    label: "Lava source conversion",
    type: "boolean",
    default: false,
  },
];
export function gameRuleValue(meta, key) {
  const rule = gameRules.find((r) => r.key === key);
  return rule ? (meta[key] ?? rule.default) : undefined;
}
export function setGameRule(meta, key, raw) {
  const rule = gameRules.find((r) => r.key === key);
  if (!rule) return { ok: false, error: "Unknown game rule" };
  let value;
  if (rule.type === "boolean") {
    if (raw !== true && raw !== false && raw !== "true" && raw !== "false")
      return { ok: false, error: "Expected true or false" };
    value = raw === true || raw === "true";
  } else {
    if (typeof raw === "string" && !/^-?\d+$/.test(raw.trim()))
      return { ok: false, error: "Expected a nonnegative integer" };
    value = Number(raw);
    if (
      String(raw).trim() === "" ||
      !Number.isInteger(value) ||
      value < 0 ||
      value > 2147483647
    )
      return { ok: false, error: "Expected a nonnegative integer" };
  }
  meta[key] = value;
  return { ok: true, value };
}
