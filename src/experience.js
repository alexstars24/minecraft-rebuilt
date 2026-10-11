// Total collected XP, with the three Java level curves. XP remains a single
// saved total; spending it can use this same conversion later.
export function xpForLevel(level) {
  return level <= 16
    ? level * level + 6 * level
    : level <= 31
      ? 2.5 * level * level - 40.5 * level + 360
      : 4.5 * level * level - 162.5 * level + 2220;
}
export function experience(total) {
  const value = Math.max(0, total || 0);
  let level = 0;
  while (xpForLevel(level + 1) <= value) level++;
  const start = xpForLevel(level),
    next = xpForLevel(level + 1);
  return { level, progress: (value - start) / (next - start) };
}
